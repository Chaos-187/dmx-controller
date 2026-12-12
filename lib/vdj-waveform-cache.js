/**
 * Read waveform envelopes from VirtualDJ cache.db (waveforms table).
 * Type 1 / v4: 4-byte header + int16 min/max pairs at valuesPerSecond.
 */

const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const vdjParser = require('../vdj-parser');
const { configureSqliteBusyTimeout, isSqliteBusyError, runWithBusyRetry } = require('./sqlite-busy');
const { yieldToEventLoop } = require('./yield');

let _db = null;
let _dbPath = null;

function resolveCacheDbPath(explicitPath, vdjDbPath) {
  if (explicitPath && fs.existsSync(explicitPath)) return explicitPath;

  const tryDirs = [];
  if (vdjDbPath) {
    const resolved = vdjParser.resolveDatabasePath(vdjDbPath);
    if (resolved.path) tryDirs.push(path.dirname(resolved.path));
  }
  const autoDb = vdjParser.findVdjDatabase();
  if (autoDb) tryDirs.push(path.dirname(autoDb));

  if (process.env.APPDATA) {
    tryDirs.push(path.join(process.env.APPDATA, 'VirtualDJ'));
  }
  if (process.env.USERPROFILE) {
    tryDirs.push(path.join(process.env.USERPROFILE, 'Documents', 'VirtualDJ'));
  }

  for (const dir of tryDirs) {
    const candidate = path.join(dir, 'Cache', 'cache.db');
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function openCache(cacheDbPath) {
  if (!cacheDbPath) return null;
  if (_dbPath === cacheDbPath && _db) return _db;
  if (_db) {
    try { _db.close(); } catch { /* ignore */ }
    _db = null;
  }
  try {
    _db = new Database(cacheDbPath, { readonly: true, fileMustExist: true });
    configureSqliteBusyTimeout(_db);
    _dbPath = cacheDbPath;
    return _db;
  } catch {
    _db = null;
    _dbPath = null;
    return null;
  }
}

function normalizePathForLookup(filePath) {
  if (!filePath) return '';
  return path.win32.normalize(String(filePath).replace(/\//g, '\\'));
}

function blobDataOffset(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8) return 0;
  let off = 0;
  if (buf.length >= 4 && buf.readUInt32LE(0) === 0) off = 4;
  while (off + 3 < buf.length) {
    if (buf[off] || buf[off + 1] || buf[off + 2] || buf[off + 3]) break;
    off += 4;
  }
  return off;
}

/**
 * @returns {{ valuesPerSecond: number, amps: number[], durationSec: number, pointCount: number, rowType: number } | null}
 */
function decodeType1WaveformBlob(buf, valuesPerSecond) {
  const off = blobDataOffset(buf);
  const amps = [];
  for (let i = off; i + 3 < buf.length; i += 4) {
    const min = buf.readInt16LE(i);
    const max = buf.readInt16LE(i + 2);
    amps.push(Math.max(Math.abs(min), Math.abs(max)) / 32767);
  }
  if (!amps.length || !valuesPerSecond) return null;
  const durationSec = amps.length / valuesPerSecond;
  return { valuesPerSecond, amps, durationSec, pointCount: amps.length, rowType: 1 };
}

function pickBestWaveformRows(rows) {
  if (!rows?.length) return null;

  const type1 = rows.filter((r) => r.type === 1 && r.version === 4);
  const pool = type1.length ? type1 : rows.filter((r) => r.version === 4);
  if (!pool.length) return rows[0] || null;

  pool.sort((a, b) => {
    const pa = (a.waveform?.length || 0) - blobDataOffset(a.waveform);
    const pb = (b.waveform?.length || 0) - blobDataOffset(b.waveform);
    return pb - pa;
  });
  return pool[0];
}

function lookupWaveformRow(db, filePath, fileSize = 0) {
  return runWithBusyRetry(() => lookupWaveformRowOnce(db, filePath, fileSize));
}

function lookupWaveformRowOnce(db, filePath, fileSize = 0) {
  const norm = normalizePathForLookup(filePath);
  if (!norm) return null;

  const selectCols = 'id, filepath, filename, filesize, type, version, valuesPerSecond, waveform';
  const sizeClause = fileSize > 0 ? ' AND filesize = ?' : '';
  const sizeArgs = fileSize > 0 ? [fileSize] : [];

  let rows = db.prepare(
    `SELECT ${selectCols} FROM waveforms WHERE filepath = ? COLLATE NOCASE${sizeClause}`,
  ).all(norm, ...sizeArgs);

  if (!rows.length) {
    const base = path.win32.basename(norm);
    const dir = path.win32.dirname(norm);
    const dirSlash = dir.endsWith('\\') ? dir : `${dir}\\`;
    rows = db.prepare(
      `SELECT ${selectCols} FROM waveforms
       WHERE filepath COLLATE NOCASE IN (?, ?)
         AND filename = ? COLLATE NOCASE${sizeClause}`,
    ).all(dir, dirSlash, base, ...sizeArgs);
  }

  if (!rows.length && fileSize > 0) {
    const base = path.win32.basename(norm);
    rows = db.prepare(
      `SELECT ${selectCols} FROM waveforms WHERE filename = ? COLLATE NOCASE AND filesize = ?`,
    ).all(base, fileSize);
  }

  return pickBestWaveformRows(rows);
}

function resampleAmplitudes(amps, targetCount) {
  if (!amps.length || targetCount < 1) return [];
  if (amps.length === targetCount) return amps.slice();

  const out = [];
  if (amps.length > targetCount) {
    const ratio = amps.length / targetCount;
    for (let i = 0; i < targetCount; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.max(start + 1, Math.floor((i + 1) * ratio));
      let peak = 0;
      for (let j = start; j < end && j < amps.length; j++) peak = Math.max(peak, amps[j]);
      out.push(peak);
    }
    return out;
  }

  for (let i = 0; i < targetCount; i++) {
    const pos = (i / Math.max(1, targetCount - 1)) * (amps.length - 1);
    const i0 = Math.floor(pos);
    const i1 = Math.min(amps.length - 1, i0 + 1);
    const frac = pos - i0;
    out.push(amps[i0] * (1 - frac) + amps[i1] * frac);
  }
  return out;
}

function normalizePeaksToAnalysisShape(amps, normPct) {
  const sorted = amps.slice().sort((a, b) => a - b);
  const pct = Math.max(1, Math.min(100, normPct || 99));
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * pct / 100));
  const ref = sorted[idx] || 1;

  return amps.map((peak) => {
    const p = Math.min(1, peak / ref);
    const v = parseFloat(p.toFixed(3));
    return { peak: v, rms: v, bass: v, mid: v, treble: v };
  });
}

function ampsToEnergyLevels(amps, durationMs, segmentMs = 50) {
  const n = amps.length;
  const segments = [];
  for (let t = 0; t < durationMs; t += segmentMs) {
    const tEnd = Math.min(durationMs, t + segmentMs);
    const i0 = Math.floor((t / durationMs) * n);
    const i1 = Math.max(i0 + 1, Math.ceil((tEnd / durationMs) * n));
    let sumSq = 0;
    let c = 0;
    for (let i = i0; i < i1 && i < n; i++) {
      sumSq += amps[i] * amps[i];
      c++;
    }
    const rms = c ? Math.sqrt(sumSq / c) : 0;
    segments.push({
      time_ms: t,
      energy: parseFloat(rms.toFixed(4)),
      bass: parseFloat((rms * 0.55).toFixed(4)),
      mid: parseFloat(rms.toFixed(4)),
      treble: parseFloat((rms * 0.45).toFixed(4)),
      sub_bass: parseFloat((rms * 0.35).toFixed(4)),
      upper_mid: parseFloat((rms * 0.65).toFixed(4)),
    });
  }
  return segments;
}

function buildAnalysisFromDecoded(decoded, opts = {}) {
  const cfg = opts.config || {};
  const audioAnalyzer = require('../audio-analyzer');
  const targetPeaks = parseInt(cfg.TARGET_PEAKS || '2000', 10);
  const normPct = parseInt(cfg.NORMALIZE_PERCENTILE || '99', 10);
  const sampleRate = parseInt(cfg.DECODE_SAMPLE_RATE || '22050', 10);
  const segmentMs = audioAnalyzer.DEFAULTS?.ENERGY_SEGMENT_MS || 50;

  const resampled = resampleAmplitudes(decoded.amps, Math.max(targetPeaks, decoded.pointCount));
  const waveform_peaks = normalizePeaksToAnalysisShape(resampled, normPct);

  let durationMs = opts.durationMs > 0
    ? Math.round(opts.durationMs)
    : Math.round(decoded.durationSec * 1000);
  const channels = opts.channels || 2;

  const energy_levels = ampsToEnergyLevels(decoded.amps, durationMs, segmentMs);

  const bpm = opts.bpm || 0;
  const firstBeatMs = (opts.beatgridPos || 0) * 1000;
  const anchorPoints = opts.anchorPoints || [];
  const beats = bpm > 0
    ? audioAnalyzer.detectBeats(energy_levels, bpm, durationMs, firstBeatMs, anchorPoints)
    : [];
  const sections = audioAnalyzer.detectSections(
    energy_levels,
    beats,
    durationMs,
    bpm,
    cfg,
    firstBeatMs,
  );

  return {
    waveform_peaks,
    energy_levels,
    beats,
    sections,
    sample_rate: sampleRate,
    channels,
    duration_ms: durationMs,
    peak_count: waveform_peaks.length,
    analysis_version: audioAnalyzer.ANALYSIS_VERSION,
    waveform_source: 'vdj_cache',
    vdj_cache_points: decoded.pointCount,
    vdj_cache_vps: decoded.valuesPerSecond,
  };
}

function buildAnalysisFromCacheRow(row, opts = {}) {
  if (!row?.waveform || row.type !== 1) return null;
  const decoded = decodeType1WaveformBlob(row.waveform, row.valuesPerSecond);
  if (!decoded) return null;
  return buildAnalysisFromDecoded(decoded, opts);
}

/**
 * Bulk-import waveform analysis from cache.db for hub track rows.
 * Yields periodically so satellite OS2L / WebSocket stay responsive on large libraries.
 */
async function importWaveformsForTracks(tracks, opts = {}) {
  const cfg = opts.config || {};
  const cachePath = resolveCacheDbPath(cfg.VDJ_CACHE_DB_PATH, cfg.VDJ_DB_PATH || opts.vdjDbPath);
  const sqlite = openCache(cachePath);
  if (!sqlite) {
    return { ok: false, error: 'VirtualDJ cache.db not found', cachePath: cachePath || null };
  }

  const onlyMissing = opts.onlyMissing !== false;
  const upsert = opts.upsertAnalysis;
  if (typeof upsert !== 'function') {
    return { ok: false, error: 'upsertAnalysis callback required' };
  }

  let imported = 0;
  let skippedHasAnalysis = 0;
  let skippedNoCacheRow = 0;
  let skippedDecode = 0;
  const total = tracks.length;
  const getAnchors = opts.getAnchorPoints || (() => []);
  const batchSize = Math.max(1, opts.batchSize ?? 50);
  const yieldStride = Math.max(1, opts.yieldStride ?? 8);
  const logEvery = Math.max(batchSize, opts.logEvery ?? 500);

  const statsSnapshot = (done) => ({
    done,
    total,
    imported,
    skippedHasAnalysis,
    skippedNoCacheRow,
    skippedDecode,
  });

  for (let start = 0; start < total; start += batchSize) {
    if (opts.signal?.aborted) {
      return {
        ok: true, cancelled: true, imported, skippedHasAnalysis, skippedNoCacheRow, skippedDecode, total, cachePath,
      };
    }
    const end = Math.min(start + batchSize, total);
    for (let i = start; i < end; i++) {
      const track = tracks[i];
      if (onlyMissing && (track.peak_count > 0 || track.has_analysis)) {
        skippedHasAnalysis++;
      } else {
        const row = lookupWaveformRow(sqlite, track.filepath, track.file_size || 0);
        if (!row) {
          skippedNoCacheRow++;
        } else {
          const songSec = parseFloat(track.song_length) || 0;
          const durationMs = songSec > 0 ? Math.round(songSec * 1000) : 0;
          const analysis = buildAnalysisFromCacheRow(row, {
            config: cfg,
            bpm: track.bpm || 0,
            beatgridPos: track.beatgrid_pos || 0,
            anchorPoints: getAnchors(track),
            durationMs: durationMs || undefined,
          });
          if (!analysis) {
            skippedDecode++;
          } else {
            upsert(track.id, analysis);
            imported++;
          }
        }
      }

      const done = i + 1;
      const posInBatch = i - start + 1;
      if (opts.onStats && (posInBatch % yieldStride === 0 || done === total)) {
        opts.onStats(statsSnapshot(done));
      }
      if (posInBatch % yieldStride === 0 || done === total) {
        await yieldToEventLoop();
      }
    }

    const batchStats = statsSnapshot(end);
    if (opts.onProgress) opts.onProgress(batchStats);
    if (opts.onLog && end % logEvery === 0) opts.onLog(batchStats);
    await yieldToEventLoop();
  }

  return {
    ok: true,
    imported,
    skippedHasAnalysis,
    skippedNoCacheRow,
    skippedDecode,
    total,
    cachePath,
  };
}

/**
 * Build a full analysis object using VDJ cache waveform (live read of cache.db).
 * Not used during normal deck analysis — use importWaveformsForTracks + stored track_analysis instead.
 * @returns {Promise<object|null>}
 */
async function tryBuildAnalysis(filePath, opts = {}) {
  const cfg = opts.config || {};
  if (cfg.USE_VDJ_WAVEFORM === false || cfg.ANALYSIS_WAVEFORM_SOURCE === 'ffmpeg') return null;

  const cachePath = resolveCacheDbPath(cfg.VDJ_CACHE_DB_PATH, cfg.VDJ_DB_PATH || opts.vdjDbPath);
  const db = openCache(cachePath);
  if (!db) return null;

  let fileSize = opts.fileSize || 0;
  if (!fileSize && filePath && fs.existsSync(filePath)) {
    try { fileSize = fs.statSync(filePath).size; } catch { /* ignore */ }
  }

  let row;
  try {
    row = lookupWaveformRow(db, filePath, fileSize);
  } catch (e) {
    if (isSqliteBusyError(e)) return null;
    throw e;
  }
  if (!row?.waveform) return null;

  let analysis = buildAnalysisFromCacheRow(row, {
    config: cfg,
    bpm: opts.bpm || 0,
    beatgridPos: opts.beatgridPos || 0,
    anchorPoints: opts.anchorPoints || [],
  });
  if (!analysis) return null;

  if (filePath && fs.existsSync(filePath) && opts.probeDuration !== false) {
    try {
      const audioAnalyzer = require('../audio-analyzer');
      const probe = await audioAnalyzer.probeFile(filePath);
      if (probe.duration > 0) {
        analysis.duration_ms = Math.round(probe.duration * 1000);
        analysis.channels = probe.channels || analysis.channels;
      }
    } catch { /* keep cache duration */ }
  }

  console.log(
    `[Analysis] VirtualDJ waveform cache: ${analysis.peak_count} peaks `
    + `(source ${analysis.vdj_cache_points} @ ${analysis.vdj_cache_vps.toFixed(1)}/s, cache=${path.basename(cachePath)})`,
  );

  return analysis;
}

function lookupWaveform(filePath, options = {}) {
  const cachePath = resolveCacheDbPath(options.cacheDbPath, options.vdjDbPath);
  const db = openCache(cachePath);
  if (!db) return null;
  const row = lookupWaveformRow(db, filePath, options.fileSize || 0);
  if (!row || row.type !== 1) return null;
  const decoded = decodeType1WaveformBlob(row.waveform, row.valuesPerSecond);
  if (!decoded) return null;
  return { ...decoded, cacheDbPath: cachePath, row };
}

module.exports = {
  resolveCacheDbPath,
  decodeType1WaveformBlob,
  buildAnalysisFromCacheRow,
  importWaveformsForTracks,
  lookupWaveform,
  tryBuildAnalysis,
  closeCache() {
    if (_db) {
      try { _db.close(); } catch { /* ignore */ }
    }
    _db = null;
    _dbPath = null;
  },
};