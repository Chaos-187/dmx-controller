const Database = require('better-sqlite3');
const path = require('path');
const vdjWaveformCache = require('../lib/vdj-waveform-cache');

const dbPath = process.argv[2] || 'D:\\VirtualDJ\\Cache\\cache - Copy.db';
const db = new Database(dbPath, { readonly: true });
const row = db.prepare('SELECT * FROM waveforms WHERE id = 1').get();
console.log('row1 filepath:', row.filepath);
console.log('row1 filename:', row.filename);

function combinePath(dir, name) {
  if (!dir || !name) return null;
  if (/\.(mp3|flac|wav|m4a|aac|ogg|opus|mp4|mkv|avi)$/i.test(dir)) return dir;
  return path.win32.join(dir.replace(/[\\/]+$/, ''), name);
}

const full = combinePath(row.filepath, row.filename);
console.log('combined:', full);

vdjWaveformCache.tryBuildAnalysis(full, {
  fileSize: row.filesize,
  bpm: 105,
  config: {
    USE_VDJ_WAVEFORM: true,
    VDJ_CACHE_DB_PATH: dbPath,
    TARGET_PEAKS: 4000,
    NORMALIZE_PERCENTILE: 99,
  },
}).then((r) => {
  console.log('analysis:', r ? {
    peaks: r.peak_count,
    vdj_pts: r.vdj_cache_points,
    dur: r.duration_ms,
  } : null);
  db.close();
  vdjWaveformCache.closeCache();
});