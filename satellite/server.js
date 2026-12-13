/**
 * Thaluxis Satellite
 *
 * Lightweight node for the VirtualDJ laptop. Connects to VirtualDJ via OS2L,
 * analyzes tracks locally, and syncs metadata + analysis to the Thaluxis Hub.
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const { WebSocketServer } = require('ws');
const Bonjour = require('bonjour-service').Bonjour;

function satelliteInstallRoot() {
  if (process.pkg) return path.dirname(process.execPath);
  return __dirname;
}

function satelliteWritableRoot() {
  const installRoot = satelliteInstallRoot();
  if (process.pkg && /Program Files/i.test(installRoot)) {
    return path.join(process.env.ProgramData || 'C:\\ProgramData', 'EYUP Events', 'ThaluxisSatellite');
  }
  if (process.pkg) return installRoot;
  return __dirname;
}

const DATA_DIR = path.join(satelliteWritableRoot(), 'data');
const CONFIG_PATH = path.join(satelliteWritableRoot(), 'config.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

process.env.DMX_DB_PATH = path.join(DATA_DIR, 'satellite.db');

const db = require('../db');
const { runWithBusyRetry } = require('../lib/sqlite-busy');
const os2l = require('../os2l');
const audioAnalyzer = require('../audio-analyzer');
const vdjWaveformCache = require('../lib/vdj-waveform-cache');
const vdjParser = require('../vdj-parser');
const networkDrives = require('../network-drives');
const HubClient = require('./lib/hub-client');
const { HubRegistry, normalizeUrl, urlKey } = require('./lib/hub-registry');
const eventLog = require('./lib/event-log');

eventLog.installConsoleHook();
const brand = require('../thaluxis-brand');
const crypto = require('crypto');
const os = require('os');

const DEVICE_ID_PATH = path.join(DATA_DIR, 'device.json');
const HUBS_PATH = path.join(DATA_DIR, 'hubs.json');

// ─── Config ─────────────────────────────────────────────────────────────────

function loadConfig() {
  let file = {};
  if (fs.existsSync(CONFIG_PATH)) {
    try {
      file = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    } catch (e) {
      console.warn(`[Satellite] Invalid config.json: ${e.message}`);
    }
  }

  return {
    satellite_name: process.env.DMX_SATELLITE_NAME || file.satellite_name || `${brand.SATELLITE_DEFAULT_NAME} (${os.hostname()})`,
    web_port: parseInt(process.env.DMX_SATELLITE_WEB_PORT || file.web_port || '8788', 10),
    os2l_port: parseInt(process.env.DMX_SATELLITE_OS2L_PORT || file.os2l_port || '8787', 10),
    auto_analyze: file.auto_analyze !== false,
    use_vdj_waveform: file.use_vdj_waveform !== false,
    vdj_cache_db_path: process.env.DMX_VDJ_CACHE_DB || file.vdj_cache_db_path || '',
    vdj_db_path: process.env.DMX_VDJ_DB_PATH || file.vdj_db_path || '',
    vdj_deck_count: parseInt(process.env.DMX_VDJ_DECK_COUNT || file.vdj_deck_count || '4', 10) === 2 ? 2 : 4,
    vdj_deck_map: Array.isArray(file.vdj_deck_map) ? file.vdj_deck_map : null,
    subscription_frequency: parseInt(file.subscription_frequency || '25', 10) || 25,
    network_drives: Array.isArray(file.network_drives) ? file.network_drives : [],
    ping_interval_ms: parseInt(file.ping_interval_ms || '10000', 10),
    pair_interval_ms: parseInt(file.pair_interval_ms || '3000', 10),
    // Legacy — migrated into hubs.json on first run
    hub_url: process.env.DMX_HUB_URL || file.hub_url || '',
    satellite_token: process.env.DMX_SATELLITE_TOKEN || file.satellite_token || '',
  };
}

function loadOrCreateDeviceId() {
  if (fs.existsSync(DEVICE_ID_PATH)) {
    try {
      const data = JSON.parse(fs.readFileSync(DEVICE_ID_PATH, 'utf8'));
      if (data.device_id) return data.device_id;
    } catch { /* regenerate */ }
  }
  const device_id = crypto.randomUUID();
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DEVICE_ID_PATH, JSON.stringify({ device_id }, null, 2));
  return device_id;
}

function maskNetworkDrivesForClient(drives) {
  return (drives || []).map((d) => ({
    letter: d.letter || 'W',
    unc: d.unc || '',
    username: d.username || '',
    password: d.password ? '••••••••' : '',
  }));
}

function mergeNetworkDriveConfig(next, prev) {
  if (!Array.isArray(next)) return prev || [];
  return next.map((d, i) => {
    const letter = (d.letter || 'W').replace(':', '').toUpperCase();
    const prevMatch = (prev || []).find((p) => (p.letter || 'W').replace(':', '').toUpperCase() === letter)
      || (prev || [])[i];
    let password = d.password;
    if (!password || password === '••••••••') password = prevMatch?.password || '';
    return {
      letter,
      unc: (d.unc || '').trim(),
      username: (d.username || '').trim(),
      password,
    };
  }).filter((d) => d.unc);
}

function applyNetworkDrivesFromConfig() {
  if (!config.network_drives?.length) return [];
  return networkDrives.connectNetworkDrives(config.network_drives);
}

function saveConfigFile() {
  const legacy = hubRegistry.getLegacyConfigFields();
  fs.writeFileSync(CONFIG_PATH, JSON.stringify({
    hub_url: legacy.hub_url,
    satellite_token: legacy.satellite_token,
    satellite_name: config.satellite_name,
    web_port: config.web_port,
    os2l_port: config.os2l_port,
    auto_analyze: config.auto_analyze,
    use_vdj_waveform: config.use_vdj_waveform,
    vdj_cache_db_path: config.vdj_cache_db_path,
    vdj_db_path: config.vdj_db_path,
    vdj_deck_count: config.vdj_deck_count,
    vdj_deck_map: config.vdj_deck_map,
    subscription_frequency: config.subscription_frequency,
    network_drives: config.network_drives || [],
    ping_interval_ms: config.ping_interval_ms,
    pair_interval_ms: config.pair_interval_ms,
  }, null, 2));
}

function getActiveHubEntry() {
  return hubRegistry.getActive();
}

function rebuildHubClient() {
  const active = getActiveHubEntry();
  hub = new HubClient({
    baseUrl: active?.hub_url || '',
    token: active?.token || '',
    name: config.satellite_name,
    deviceId: config.device_id,
  });
}

function applyEnvHubOverrides() {
  const envUrl = process.env.DMX_HUB_URL;
  const envToken = process.env.DMX_SATELLITE_TOKEN;
  if (!envUrl && !envToken) return;

  let active = getActiveHubEntry();
  if (!active && envUrl) {
    active = hubRegistry.add({ hub_url: envUrl, name: 'Environment hub' });
    hubRegistry.setActive(active.id);
  }
  if (!active) return;

  if (envUrl) hubRegistry.update(active.id, { hub_url: envUrl });
  if (envToken) hubRegistry.setPairStatus(active.id, 'approved', envToken);
  rebuildHubClient();
  saveConfigFile();
}

let config = loadConfig();
config.device_id = loadOrCreateDeviceId();
let networkDriveResults = applyNetworkDrivesFromConfig();

let hubRegistry = new HubRegistry({
  dataPath: HUBS_PATH,
  legacyConfig: { hub_url: config.hub_url, satellite_token: config.satellite_token },
});
applyEnvHubOverrides();

let hub;
rebuildHubClient();

const pairMessages = new Map(); // hub id → message

const hubConnection = {
  activeWasConnected: false,
  lastDiscoveryAt: 0,
  pendingSyncs: new Map(), // filepath → { localTrack, filePath, deckNum }
};

const RECONNECT_SCAN_MS = 10000;

function isNetworkError(message) {
  return /ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EHOSTUNREACH|ECONNRESET|EPIPE|socket hang up|timed out/i.test(message || '');
}

function queuePendingSync(localTrack, filePath, deckNum) {
  if (!filePath) return;
  hubConnection.pendingSyncs.set(filePath, { localTrack, filePath, deckNum });
}

function analysisRowToPayload(row) {
  if (!row) return null;
  const parseJson = (value, fallback = []) => {
    if (Array.isArray(value)) return value;
    try { return JSON.parse(value || '[]'); } catch { return fallback; }
  };
  return {
    waveform_peaks: parseJson(row.waveform_peaks),
    energy_levels: parseJson(row.energy_levels),
    beats: parseJson(row.beats),
    sections: parseJson(row.sections),
    sample_rate: row.sample_rate || 0,
    channels: row.channels || 0,
    duration_ms: row.duration_ms || 0,
    peak_count: row.peak_count || 0,
    analysis_version: row.analysis_version || 0,
  };
}

function hasCurrentLocalAnalysis(trackId) {
  const row = db.getTrackAnalysis(trackId);
  if (!row || !(row.peak_count > 0)) return null;
  if ((row.analysis_version || 0) < audioAnalyzer.ANALYSIS_VERSION) return null;
  return row;
}

async function pushAnalysisResultToHub(localTrack, filePath, deckNum, result) {
  const hubTrackId = hubTrackIds.get(filePath)
    || hubTrackIds.get(localTrack.filepath);
  if (!hubTrackId) return;
  const push = await hub.pushAnalysis(hubTrackId, result);
  if (push.ok) {
    state.stats.analyses_pushed++;
    setDeckHubStatus(deckNum, {
      status: 'ready',
      hub_track_id: hubTrackId,
      hub_sequence: !!push.data?.has_sequence,
      hub_sequence_name: push.data?.sequence_id ? '' : '',
      error: null,
    });
    if (push.data?.has_sequence) {
      setDeckHubStatus(deckNum, { hub_sequence: true });
    }
    const seqNote = push.data?.sequence_generated
      ? `, sequence generated (${push.data.cue_count || '?'} cues)`
      : (push.data?.sequence_skipped === 'exists'
        ? `, sequence already on hub (${push.data.cue_count || '?'} cues)`
        : (push.data?.has_sequence ? ', sequence already on hub' : ''));
    console.log(`[Satellite] Pushed analysis to hub for track ${hubTrackId}${seqNote}`);
  } else {
    state.stats.analyze_errors++;
    setDeckHubStatus(deckNum, { status: 'error', error: push.data?.error || 'Hub push failed' });
    console.warn(`[Satellite] Hub analysis push failed: ${push.data?.error}`);
  }
}

async function pushLocalAnalysisToHub(localTrack, hubTrackId) {
  const payload = analysisRowToPayload(db.getTrackAnalysis(localTrack.id));
  if (!payload || !hubTrackId) return false;

  const push = await hub.pushAnalysis(hubTrackId, payload);
  if (push.ok) {
    state.stats.analyses_pushed++;
    const seqNote = push.data?.sequence_generated
      ? `, sequence generated (${push.data.cue_count || '?'} cues)`
      : '';
    console.log(`[Satellite] Re-pushed analysis to hub for track ${hubTrackId}${seqNote}`);
    return true;
  }
  console.warn(`[Satellite] Analysis re-push failed: ${push.data?.error}`);
  return false;
}

async function forwardDeckStateToHub(logicalDeckNum) {
  const vdjDeck = logicalToVdjDeck(logicalDeckNum);
  const deck = state.decks[logicalDeckNum];
  if (!vdjDeck || !deck?.filepath) return;

  const keys = ['filepath', 'genre', 'bpm', 'beatpos', 'firstbeat', 'time', 'play', 'loop'];
  for (const key of keys) {
    let value = deck[key];
    if (key === 'filepath' && !value) return;
    if (key !== 'filepath' && (value === '' || value == null)) continue;

    if (key === 'play' || key === 'loop') {
      value = value ? 'on' : 'off';
    }

    const res = await hub.forwardOs2l({
      evt: 'subscribed',
      trigger: `deck ${vdjDeck} ${key}`,
      value,
    });
    if (res.ok) state.stats.os2l_forwarded++;
  }
}

async function resyncHubAfterReconnect() {
  const active = getActiveHubEntry();
  if (!active?.hub_url) return;
  if (!active.token && active.pair_status !== 'approved') return;

  console.log('[Satellite] Resyncing tracks and deck state with hub…');

  const pending = [...hubConnection.pendingSyncs.values()];
  hubConnection.pendingSyncs.clear();

  const seen = new Set();
  const items = [...pending];

  for (let deck = 1; deck <= getDeckCount(); deck++) {
    const deckState = state.decks[deck];
    if (!deckState?.filepath || seen.has(deckState.filepath)) continue;
    seen.add(deckState.filepath);
    items.push({
      localTrack: ensureLocalTrack(deckState.filepath, deck),
      filePath: deckState.filepath,
      deckNum: deck,
    });
  }

  // Forward play/time/filepath first so hub can load sequences without blacking out
  for (let deck = 1; deck <= getDeckCount(); deck++) {
    if (state.decks[deck]?.filepath) {
      await forwardDeckStateToHub(deck);
    }
  }

  for (const item of items) {
    await syncTrackToHub(item.localTrack, item.filePath, item.deckNum, { resync: true });
  }

  console.log(`[Satellite] Hub resync complete (${items.length} track(s), deck state forwarded)`);
}

function hubUrlPort(hubUrl) {
  try {
    const u = new URL(hubUrl);
    return parseInt(u.port || '80', 10);
  } catch {
    return 80;
  }
}

async function probeHubCandidate(baseUrl, active) {
  const client = new HubClient({
    baseUrl,
    token: active.token || '',
    name: config.satellite_name,
    deviceId: config.device_id,
  });
  const ping = await client.ping();
  if (!ping.ok) return null;
  const meta = {
    hub_url: baseUrl.replace(/\/+$/, ''),
    name: ping.data?.name || '',
    bonjour_name: ping.data?.bonjour_name || '',
    mdns_hostname: (ping.data?.mdns_hostname || '').replace(/\.local$/i, ''),
  };
  if (!active.token) return meta;
  const hb = await client.heartbeat({
    webPort: config.web_port,
    os2lPort: config.os2l_port,
  });
  if (!hb.ok) return null;
  if (hb.data?.bonjour_name) meta.bonjour_name = hb.data.bonjour_name;
  if (hb.data?.name) meta.name = hb.data.name;
  if (hb.data?.mdns_hostname) meta.mdns_hostname = hb.data.mdns_hostname;
  return meta;
}

function hubIdentityMatches(active, candidate) {
  if (!candidate) return false;
  if (active.hub_bonjour_name && candidate.bonjour_name) {
    return active.hub_bonjour_name === candidate.bonjour_name;
  }
  if (active.hub_product_name && candidate.name) {
    return active.hub_product_name === candidate.name;
  }
  return false;
}

async function tryRediscoverActiveHub() {
  const active = getActiveHubEntry();
  if (!active) return false;

  const now = Date.now();
  if (now - hubConnection.lastDiscoveryAt < RECONNECT_SCAN_MS) return false;
  hubConnection.lastDiscoveryAt = now;

  console.log(`[Satellite] Hub unreachable at ${active.hub_url} — scanning LAN…`);

  const candidates = [];
  const seen = new Set([urlKey(active.hub_url)]);

  if (active.hub_mdns_hostname) {
    const port = hubUrlPort(active.hub_url);
    const hostUrl = port === 80
      ? normalizeUrl(`http://${active.hub_mdns_hostname}.local`)
      : normalizeUrl(`http://${active.hub_mdns_hostname}.local:${port}`);
    const probed = await probeHubCandidate(hostUrl, active);
    if (probed) {
      candidates.push(probed);
      seen.add(urlKey(probed.hub_url));
    }
  }

  const found = await discoverHubs();
  for (const item of found) {
    const key = urlKey(item.hub_url);
    if (seen.has(key)) continue;
    seen.add(key);
    const probed = await probeHubCandidate(item.hub_url, active);
    if (probed) candidates.push({ ...probed, name: probed.name || item.name });
  }

  if (!candidates.length) {
    console.log('[Satellite] No reachable hubs on LAN — will retry');
    return false;
  }

  let match = candidates.find((c) => hubIdentityMatches(active, c));
  if (!match) {
    match = candidates.find((c) => hubRegistry.findByUrl(c.hub_url)?.id === active.id);
  }
  if (!match && candidates.length === 1) {
    match = candidates[0];
  }

  if (!match) {
    console.log('[Satellite] Hubs on LAN but none matched this pairing — will retry');
    return false;
  }

  if (match.hub_url !== active.hub_url) {
    console.log(`[Satellite] Hub moved to ${match.hub_url} (was ${active.hub_url})`);
    hubRegistry.update(active.id, { hub_url: match.hub_url, name: match.name || active.name });
    rebuildHubClient();
    saveConfigFile();
  }
  hubRegistry.setHubInfo(active.id, {
    hub_product_name: match.name || active.hub_product_name,
    hub_bonjour_name: match.bonjour_name || active.hub_bonjour_name,
    hub_mdns_hostname: match.mdns_hostname || active.hub_mdns_hostname,
  });

  return true;
}

// ─── State ──────────────────────────────────────────────────────────────────

function normalizeDeckCount(value) {
  return parseInt(value, 10) === 2 ? 2 : 4;
}

function getDeckCount() {
  return normalizeDeckCount(config?.vdj_deck_count || 4);
}

function createEmptyDeck() {
  return {
    filepath: '', filename: '', genre: '', bpm: 0, beatpos: 0,
    firstbeat: 0, time: 0, play: 0, loop: 0, level: 1, track_id: null,
    hub_status: 'idle',
    hub_error: null,
    hub_track_id: null,
    hub_sequence: false,
    hub_sequence_name: '',
  };
}

function defaultVdjDeckMap(count) {
  return count === 2 ? [1, 2] : [1, 2, 3, 4];
}

function normalizeVdjDeckMap(map, count) {
  const n = normalizeDeckCount(count);
  if (Array.isArray(map) && map.length === n) {
    const nums = map.map((d) => parseInt(d, 10)).filter((d) => d >= 1 && d <= 4);
    if (nums.length === n && new Set(nums).size === n) return nums;
  }
  return defaultVdjDeckMap(n);
}

function getVdjDeckMap() {
  return normalizeVdjDeckMap(config.vdj_deck_map, getDeckCount());
}

function vdjDeckToLogical(vdjDeck) {
  const map = getVdjDeckMap();
  const idx = map.indexOf(parseInt(vdjDeck, 10));
  return idx >= 0 ? idx + 1 : null;
}

function logicalToVdjDeck(logicalDeck) {
  return getVdjDeckMap()[logicalDeck - 1] || null;
}

function normalizeVdjFilepath(value) {
  if (typeof value !== 'string' || !value) return value;
  return value.replace(/^\\\\\?\\+/i, '').replace(/\//g, '\\');
}

function initDeckState(count) {
  const n = normalizeDeckCount(count);
  for (let d = 1; d <= n; d++) {
    if (!state.decks[d]) state.decks[d] = createEmptyDeck();
  }
  for (const key of Object.keys(state.decks)) {
    if (parseInt(key, 10) > n) delete state.decks[key];
  }
}

const state = {
  decks: {},
  connected: false,
  vdjAddress: null,
  hub_connected: false,
  hub_last_error: null,
  stats: {
    tracks_synced: 0,
    analyses_pushed: 0,
    os2l_forwarded: 0,
    analyze_errors: 0,
  },
};

initDeckState(getDeckCount());

const analysisInProgress = new Set();
const hubTrackIds = new Map(); // local filepath → hub track_id
const wsClients = new Set();
const timeForwardByDeck = {};
let timeForwardTimer = null;
const TIME_FORWARD_COALESCE_MS = 20;

function setDeckHubStatus(deckNum, patch) {
  const deck = state.decks[deckNum];
  if (!deck) return;
  if (patch.status != null) deck.hub_status = patch.status;
  if (patch.error !== undefined) deck.hub_error = patch.error;
  if (patch.hub_track_id !== undefined) deck.hub_track_id = patch.hub_track_id;
  if (patch.hub_sequence !== undefined) deck.hub_sequence = patch.hub_sequence;
  if (patch.hub_sequence_name !== undefined) deck.hub_sequence_name = patch.hub_sequence_name;
}

function buildDecksStatusPayload() {
  const out = {};
  const n = getDeckCount();
  for (let d = 1; d <= n; d++) {
    const deck = state.decks[d] || createEmptyDeck();
    const playing = deck.play === 1 || deck.play === true;
    const title = deck.title || deck.filename?.replace(/\.[^.]+$/, '') || '';
    out[d] = {
      ...deck,
      vdj_deck: logicalToVdjDeck(d),
      display_title: title || '(empty)',
      playing,
      time_sec: typeof deck.time === 'number' ? Math.round(deck.time / 1000) : 0,
    };
  }
  return out;
}

function hubForwardOs2l(data) {
  const active = getActiveHubEntry();
  if (!active?.token && active?.pair_status !== 'approved') return;
  hub.forwardOs2l(data).then((res) => {
    if (res.ok) {
      state.stats.os2l_forwarded++;
      if (!state.hub_connected) {
        state.hub_connected = true;
        state.hub_last_error = null;
      }
    } else {
      state.hub_last_error = res.data?.error;
      if (isNetworkError(state.hub_last_error)) state.hub_connected = false;
    }
  });
}

function flushOs2lTimeForwards() {
  timeForwardTimer = null;
  for (const data of Object.values(timeForwardByDeck)) hubForwardOs2l(data);
  for (const k of Object.keys(timeForwardByDeck)) delete timeForwardByDeck[k];
}

function scheduleOs2lTimeForward(deckNum, data) {
  timeForwardByDeck[deckNum] = data;
  if (!timeForwardTimer) {
    timeForwardTimer = setTimeout(flushOs2lTimeForwards, TIME_FORWARD_COALESCE_MS);
  }
}

function broadcast(msg) {
  const raw = JSON.stringify(msg);
  for (const ws of wsClients) {
    if (ws.readyState === 1) ws.send(raw);
  }
  if (msg.type === 'connection') {
    setImmediate(() => broadcastStatusSnapshot());
  }
}

function noop() {}

// ─── Analysis helpers ───────────────────────────────────────────────────────

function preferImportedVdjWaveforms() {
  return config.use_vdj_waveform !== false;
}

function getAnalysisConfig() {
  const preferVdj = preferImportedVdjWaveforms();
  return {
    TARGET_PEAKS: parseInt(db.getConfig('analysis_target_peaks') || '2000', 10),
    DECODE_SAMPLE_RATE: parseInt(db.getConfig('analysis_sample_rate') || '22050', 10),
    SECTION_SENSITIVITY: parseFloat(db.getConfig('analysis_section_sensitivity') || '1.2'),
    NORMALIZE_PERCENTILE: parseInt(db.getConfig('analysis_normalize_pct') || '99', 10),
    ANALYSIS_WAVEFORM_SOURCE: preferVdj ? 'vdj' : 'ffmpeg',
    USE_VDJ_WAVEFORM: preferVdj,
    VDJ_CACHE_DB_PATH: config.vdj_cache_db_path || db.getConfig('vdj_cache_db_path') || '',
    VDJ_DB_PATH: config.vdj_db_path || db.getConfig('vdj_db_path') || '',
  };
}

function getAnchorPoints(track) {
  try {
    const pois = JSON.parse(track.poi_json || '[]');
    return pois
      .filter(p => p.type === 'beatgrid' && p.pos)
      .map(p => ({
        pos_ms: parseFloat(p.pos) * 1000,
        bpm: p.bpm > 0 ? parseFloat(p.bpm) : undefined,
      }))
      .filter(p => !isNaN(p.pos_ms))
      .sort((a, b) => a.pos_ms - b.pos_ms);
  } catch {
    return [];
  }
}

function trackFromDeck(deckNum) {
  const deck = state.decks[deckNum];
  if (!deck?.filepath) return null;
  return db.getTrackByPath(deck.filepath);
}

function ensureLocalTrack(filepath, deckNum) {
  let track = db.getTrackByPath(filepath);
  if (track) return track;

  const deck = state.decks[deckNum] || {};
  const parts = filepath.replace(/\\\\/g, '\\').split('\\');
  const filename = parts[parts.length - 1] || filepath;
  let fileSize = 0;
  try {
    if (fs.existsSync(filepath)) fileSize = fs.statSync(filepath).size;
  } catch { /* ignore */ }

  const stub = {
    filepath,
    filename,
    file_size: fileSize,
    flag: 0,
    author: '',
    title: filename.replace(/\.[^.]+$/, ''),
    remix: '',
    genre: deck.genre || '',
    album: '',
    year: '',
    tag_flag: 0,
    song_length: 0,
    bitrate: 0,
    last_modified: 0,
    first_seen: 0,
    cover: '',
    bpm: deck.bpm || 0,
    key: '',
    volume: 0,
    audio_sig: '',
    beatgrid_pos: 0,
    automix_point: 0,
    poi_json: '[]',
    netsearch: '',
    source_type: 'local',
  };

  runWithBusyRetry(() => {
    db.importTracks([stub]);
  });
  return db.getTrackByPath(filepath);
}

/** One analysis at a time — avoids concurrent large writes to satellite.db. */
let analyzeQueueTail = Promise.resolve();
let vdjWaveformImportInProgress = false;
let vdjLibraryImportInProgress = false;
/** Latest import job for UI + WebSocket snapshot (late reconnects). */
let activeImportJob = null;
let importProgressTicker = null;
const IMPORT_PROGRESS_TICK_MS = 250;

function stopImportProgressTicker() {
  if (importProgressTicker) {
    clearInterval(importProgressTicker);
    importProgressTicker = null;
  }
}

function startImportProgressTicker(job) {
  stopImportProgressTicker();
  importProgressTicker = setInterval(() => {
    if (!activeImportJob || activeImportJob.job !== job) return;
    if (activeImportJob.phase !== 'progress' && activeImportJob.phase !== 'started') return;
    const { job: j, phase, done, total, imported, skippedHasAnalysis, skippedNoCacheRow, skippedDecode } = activeImportJob;
    broadcast({
      type: 'import_progress',
      job: j,
      phase: 'progress',
      done,
      total,
      imported,
      skippedHasAnalysis,
      skippedNoCacheRow,
      skippedDecode,
    });
  }, IMPORT_PROGRESS_TICK_MS);
}

function patchActiveImportJob(job, patch) {
  activeImportJob = {
    job,
    phase: 'progress',
    done: 0,
    total: 0,
    imported: 0,
    skippedHasAnalysis: 0,
    skippedNoCacheRow: 0,
    skippedDecode: 0,
    ...activeImportJob,
    ...patch,
    job,
    updated_at: Date.now(),
  };
}

function getSatelliteStatusPayload() {
  const active = getActiveHubEntry();
  const activePublic = active ? hubRegistry._publicHub(active) : null;
  return {
    role: 'thaluxis_satellite',
    product: brand.SATELLITE_DEFAULT_NAME,
    name: config.satellite_name,
    device_id: config.device_id,
    active_hub: activePublic,
    hubs: hubRegistry.getAll(),
    hub_url: active?.hub_url || '',
    hub_connected: state.hub_connected,
    hub_last_error: state.hub_last_error || hub.lastError,
    pair_status: activePublic?.pair_status || 'unpaired',
    pair_message: active ? (pairMessages.get(active.id) || '') : '',
    vdj_connected: state.connected,
    vdj_deck_count: getDeckCount(),
    vdj_deck_map: getVdjDeckMap(),
    os2l_port: config.os2l_port,
    auto_analyze: config.auto_analyze,
    use_vdj_waveform: config.use_vdj_waveform !== false,
    stats: state.stats,
    decks: buildDecksStatusPayload(),
    analysis_version: audioAnalyzer.ANALYSIS_VERSION,
    import: activeImportJob,
  };
}

function importUiBusy() {
  return !!(activeImportJob || vdjLibraryImportInProgress || vdjWaveformImportInProgress);
}

function broadcastStatusSnapshot() {
  if (importUiBusy()) {
    broadcast({
      type: 'status_lite',
      hub_connected: state.hub_connected,
      hub_last_error: state.hub_last_error || hub.lastError,
      vdj_connected: state.connected,
      import: activeImportJob,
    });
    return;
  }
  broadcast({ type: 'status', ...getSatelliteStatusPayload() });
}

function broadcastImportProgress(job, payload) {
  const terminal = payload.phase === 'done' || payload.phase === 'error';
  if (terminal) {
    stopImportProgressTicker();
    activeImportJob = null;
    broadcast({ type: 'import_progress', job, ...payload });
    return;
  }

  patchActiveImportJob(job, payload);

  if (payload.phase === 'started' || payload.phase === 'parse') {
    startImportProgressTicker(job);
    broadcast({ type: 'import_progress', job, ...payload });
    return;
  }

  // phase === 'progress': UI refresh via import progress ticker only (avoids WS floods).
}

function scheduleAnalyzeAndPush(localTrack, filePath, deckNum) {
  analyzeQueueTail = analyzeQueueTail
    .then(() => analyzeAndPush(localTrack, filePath, deckNum))
    .catch(() => {});
}

async function analyzeAndPush(localTrack, filePath, deckNum) {
  if (!config.auto_analyze || !localTrack) return;
  if (analysisInProgress.has(localTrack.id)) return;

  const resolvedPath = filePath || localTrack.filepath;
  if (!resolvedPath || !fs.existsSync(resolvedPath)) {
    console.warn(`[Satellite] Audio not found for analysis: ${resolvedPath}`);
    return;
  }

  analysisInProgress.add(localTrack.id);
  setDeckHubStatus(deckNum, { status: 'analyzing', error: null });
  broadcast({ type: 'analysis_started', track_id: localTrack.id, filepath: resolvedPath, deck: deckNum });
  broadcast({ type: 'deck_update', deck: deckNum, state: state.decks[deckNum] });

  try {
    const analysisCfg = getAnalysisConfig();
    const existingRow = preferImportedVdjWaveforms()
      ? hasCurrentLocalAnalysis(localTrack.id)
      : null;
    let result;
    if (existingRow) {
      result = analysisRowToPayload(existingRow);
      console.log(
        `[Satellite] Using imported analysis for "${localTrack.title || localTrack.filename}" `
        + `(${result.peak_count} peaks — run Import waveforms from cache to refresh)`,
      );
    } else {
      const ffmpegOk = await audioAnalyzer.checkFfmpeg();
      if (!ffmpegOk) throw new Error('ffmpeg not found');

      const deck = state.decks[deckNum] || {};
      let beatgridPos = localTrack.beatgrid_pos || 0;
      if (!beatgridPos && deck.firstbeat > 0) {
        beatgridPos = deck.firstbeat > 60 ? deck.firstbeat / 1000 : deck.firstbeat;
      }

      console.log(`[Satellite] Analyzing "${localTrack.title || localTrack.filename}"...`);
      result = await audioAnalyzer.analyzeTrack(resolvedPath, {
        bpm: localTrack.bpm || deck.bpm || 0,
        beatgridPos,
        anchorPoints: getAnchorPoints(localTrack),
        fileSize: localTrack.file_size || 0,
        config: analysisCfg,
      });

      db.upsertTrackAnalysis(localTrack.id, result);
    }

    await pushAnalysisResultToHub(localTrack, resolvedPath, deckNum, result);

    broadcast({
      type: 'analysis_complete',
      track_id: localTrack.id,
      peak_count: result.peak_count,
      section_count: (result.sections || []).length,
    });
  } catch (e) {
    state.stats.analyze_errors++;
    setDeckHubStatus(deckNum, { status: 'error', error: e.message });
    console.error(`[Satellite] Analysis failed: ${e.message}`);
    broadcast({ type: 'analysis_error', track_id: localTrack.id, error: e.message, deck: deckNum });
  } finally {
    analysisInProgress.delete(localTrack.id);
    broadcast({ type: 'deck_update', deck: deckNum, state: state.decks[deckNum] });
  }
}

async function syncTrackToHub(localTrack, filePath, deckNum, { resync = false } = {}) {
  const active = getActiveHubEntry();
  if (!active?.hub_url) return;
  if (!active.token && active.pair_status !== 'approved') return;

  setDeckHubStatus(deckNum, { status: 'syncing', error: null });
  broadcast({ type: 'deck_update', deck: deckNum, state: state.decks[deckNum] });

  const res = await hub.syncTrack(localTrack);
  if (!res.ok) {
    state.hub_connected = false;
    state.hub_last_error = res.data?.error || 'Sync failed';
    hubRegistry.setRuntime(active.id, { connected: false, last_error: state.hub_last_error });
    if (isNetworkError(state.hub_last_error)) {
      queuePendingSync(localTrack, filePath, deckNum);
    }
    setDeckHubStatus(deckNum, { status: 'error', error: state.hub_last_error });
    broadcast({ type: 'deck_update', deck: deckNum, state: state.decks[deckNum] });
    console.warn(`[Satellite] Hub track sync failed: ${state.hub_last_error}`);
    return;
  }

  state.hub_connected = true;
  state.hub_last_error = null;
  hubRegistry.setRuntime(active.id, { connected: true, last_error: null, last_seen_at: Date.now() });
  state.stats.tracks_synced++;

  const hubTrackId = res.data.track_id;
  hubTrackIds.set(filePath, hubTrackId);
  hubTrackIds.set(localTrack.filepath, hubTrackId);
  if (state.decks[deckNum]) state.decks[deckNum].track_id = hubTrackId;

  setDeckHubStatus(deckNum, {
    hub_track_id: hubTrackId,
    hub_sequence: !!res.data.has_sequence,
    hub_sequence_name: res.data.sequence_name || '',
    status: res.data.needs_analysis ? 'queued_analyze' : (res.data.has_sequence ? 'ready' : 'synced'),
    error: null,
  });
  broadcast({ type: 'deck_update', deck: deckNum, state: state.decks[deckNum] });

  if (res.data.needs_analysis) {
    scheduleAnalyzeAndPush(localTrack, filePath, deckNum);
  } else if (resync && !res.data.has_sequence && res.data.has_analysis) {
    setImmediate(() => pushLocalAnalysisToHub(localTrack, hubTrackId));
  } else if (res.data.has_sequence) {
    console.log(`[Satellite] Hub already has sequence for track ${hubTrackId}${res.data.sequence_name ? ` ("${res.data.sequence_name}")` : ''}${res.data.sequence_cue_count ? ` (${res.data.sequence_cue_count} cues)` : ''}`);
  }
}

// ─── OS2L handler ───────────────────────────────────────────────────────────

function handleOs2lSubscribed(data) {
  const trigger = data.trigger;
  const value = data.value;
  if (!trigger) return;

  const { deck: vdjDeck, key } = os2l.parseTrigger(trigger);

  // OS2L → hub first (play/time latency-sensitive; time coalesced ~50 Hz).
  if (key === 'play' || key === 'filepath' || key === 'crossfader') {
    hubForwardOs2l(data);
  } else if (key === 'time') {
    const deck = vdjDeckToLogical(vdjDeck);
    if (deck != null) scheduleOs2lTimeForward(deck, data);
    else hubForwardOs2l(data);
  } else {
    hubForwardOs2l(data);
  }

  if (vdjDeck === null) return;

  const deck = vdjDeckToLogical(vdjDeck);
  if (deck === null || !state.decks[deck]) return;

  let nextValue = os2l.normalizeSubscribedValue(key, value);
  if (key === 'filepath' && typeof nextValue === 'string') {
    nextValue = normalizeVdjFilepath(nextValue);
  }

  if (typeof nextValue === 'string') state.decks[deck][key] = nextValue;
  else state.decks[deck][key] = nextValue;

  if (key === 'filepath' && typeof nextValue === 'string' && nextValue) {
    const parts = nextValue.split('\\');
    state.decks[deck].filename = parts[parts.length - 1] || nextValue;

    const localTrack = ensureLocalTrack(nextValue, deck);
    state.decks[deck].track_id = localTrack?.id || null;
    if (localTrack?.title) state.decks[deck].title = localTrack.title;
    setDeckHubStatus(deck, { status: 'loading', error: null, hub_sequence: false, hub_sequence_name: '' });
    setImmediate(() => {
      syncTrackToHub(localTrack, nextValue, deck).catch((e) => {
        setDeckHubStatus(deck, { status: 'error', error: e.message });
        broadcast({ type: 'deck_update', deck, state: state.decks[deck] });
      });
    });
    console.log(`[Satellite] Deck ${deck} (VDJ ${vdjDeck}) loaded: ${state.decks[deck].filename}`);
  }

  broadcast({ type: 'deck_update', deck, vdj_deck: vdjDeck, key, value: nextValue, state: state.decks[deck] });
}

function handleOs2lButton(data) {
  hubForwardOs2l({ evt: 'btn', ...data });
}

// ─── HTTP API ─────────────────────────────────────────────────────────────────

const app = express();
app.use(express.json({ limit: '2mb' }));

app.get('/api/logs', (req, res) => {
  const since = parseInt(req.query.since || '0', 10) || 0;
  const limit = parseInt(req.query.limit || '200', 10) || 200;
  const items = eventLog.getEntries({ since, limit });
  res.json({
    entries: items,
    latest: items.length ? items[items.length - 1].id : since,
  });
});

app.delete('/api/logs', (req, res) => {
  eventLog.clear();
  eventLog.add('info', '[Satellite] Log cleared');
  res.json({ ok: true });
});

app.get('/api/status', (req, res) => {
  res.json(getSatelliteStatusPayload());
});

app.get('/api/hubs', (req, res) => {
  res.json({ hubs: hubRegistry.getAll(), active_hub_id: hubRegistry.activeHubId });
});

app.post('/api/hubs', (req, res) => {
  try {
    const { hub_url, name } = req.body || {};
    const hubEntry = hubRegistry.add({ hub_url, name });
    saveConfigFile();
    rebuildHubClient();
    pairHubEntry(hubEntry);
    res.json({ ok: true, hub: hubRegistry._publicHub(hubEntry) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get('/api/hubs/discover', async (req, res) => {
  const found = await discoverHubs();
  res.json({ hubs: found });
});

app.put('/api/hubs/:id', (req, res) => {
  try {
    const hubEntry = hubRegistry.update(req.params.id, req.body || {});
    if (hubEntry.id === hubRegistry.activeHubId) {
      rebuildHubClient();
      saveConfigFile();
    }
    res.json({ ok: true, hub: hubRegistry._publicHub(hubEntry) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.delete('/api/hubs/:id', (req, res) => {
  try {
    const wasActive = hubRegistry.activeHubId === req.params.id;
    hubRegistry.remove(req.params.id);
    pairMessages.delete(req.params.id);
    if (wasActive) {
      hubTrackIds.clear();
      rebuildHubClient();
      saveConfigFile();
    }
    res.json({ ok: true, hubs: hubRegistry.getAll() });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post('/api/hubs/:id/activate', (req, res) => {
  try {
    const hubEntry = hubRegistry.setActive(req.params.id);
    hubTrackIds.clear();
    rebuildHubClient();
    saveConfigFile();
    state.hub_connected = false;
    state.hub_last_error = null;
    pairHubEntry(hubEntry);
    pingHubEntry(hubEntry);
    res.json({ ok: true, hub: hubRegistry._publicHub(hubEntry), hubs: hubRegistry.getAll() });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.post('/api/hubs/:id/ping', async (req, res) => {
  const hubEntry = hubRegistry.getById(req.params.id);
  if (!hubEntry) return res.status(404).json({ error: 'Hub not found' });
  const result = await pingHubEntry(hubEntry);
  res.json({
    ok: result.ok,
    hub: hubRegistry._publicHub(hubEntry),
    error: result.ok ? null : result.data?.error,
  });
});

app.get('/api/config', (req, res) => {
  const legacy = hubRegistry.getLegacyConfigFields();
  res.json({
    ...config,
    network_drives: maskNetworkDrivesForClient(config.network_drives),
    network_drive_status: networkDriveResults,
    hub_url: legacy.hub_url,
    satellite_token: legacy.satellite_token ? '••••••••' : '',
    active_hub_id: hubRegistry.activeHubId,
    hubs: hubRegistry.getAll(),
  });
});

function applyDeckCountFromConfig({ resubscribe = false } = {}) {
  const count = getDeckCount();
  config.vdj_deck_count = count;
  config.vdj_deck_map = getVdjDeckMap();
  const result = db.syncSubscriptionsForDecks(config.vdj_deck_map);
  initDeckState(count);
  if (resubscribe && os2l.isConnected()) os2l.sendSubscription();
  return result;
}

function applyOs2lSettingsFromConfig() {
  if (config.subscription_frequency != null) {
    db.setConfig('subscription_frequency', String(config.subscription_frequency));
  }
  db.setConfig('os2l_port', String(config.os2l_port));
  db.setConfig('vdj_deck_count', String(getDeckCount()));
}

app.put('/api/config', (req, res) => {
  const prevDeckCount = getDeckCount();
  const prevDeckMap = getVdjDeckMap();
  const prevOs2lPort = config.os2l_port;
  const next = { ...config, ...req.body };
  delete next.hub_url;
  delete next.satellite_token;
  delete next.hubs;
  delete next.active_hub_id;
  delete next.network_drive_status;
  if (next.network_drives != null) {
    next.network_drives = mergeNetworkDriveConfig(next.network_drives, config.network_drives);
  }
  if (next.vdj_deck_count != null) {
    next.vdj_deck_count = normalizeDeckCount(next.vdj_deck_count);
  }
  if (next.vdj_deck_map != null) {
    next.vdj_deck_map = normalizeVdjDeckMap(next.vdj_deck_map, next.vdj_deck_count ?? config.vdj_deck_count);
  } else if (next.vdj_deck_count != null) {
    next.vdj_deck_map = normalizeVdjDeckMap(config.vdj_deck_map, next.vdj_deck_count);
  }
  if (next.os2l_port != null) {
    next.os2l_port = parseInt(next.os2l_port, 10) || config.os2l_port;
  }
  if (next.subscription_frequency != null) {
    next.subscription_frequency = Math.min(Math.max(parseInt(next.subscription_frequency, 10) || 25, 1), 100);
  }
  if (next.use_vdj_waveform != null) {
    next.use_vdj_waveform = next.use_vdj_waveform !== false;
  }
  config = { ...config, ...next };
  networkDriveResults = applyNetworkDrivesFromConfig();
  if (next.vdj_db_path != null && String(next.vdj_db_path).trim()) {
    const resolved = vdjParser.resolveDatabasePath(String(next.vdj_db_path).trim());
    if (resolved.path) config.vdj_db_path = resolved.path;
  }
  applyOs2lSettingsFromConfig();
  const deckSync = prevDeckCount !== getDeckCount() || JSON.stringify(prevDeckMap) !== JSON.stringify(getVdjDeckMap())
    ? applyDeckCountFromConfig({ resubscribe: true })
    : null;
  if (next.subscription_frequency != null && os2l.isConnected()) {
    os2l.sendSubscription();
  }
  saveConfigFile();
  rebuildHubClient();
  console.log('[Satellite] Settings saved');
  if (deckSync) {
    console.log(`[Satellite] OS2L deck count set to ${deckSync.deck_count} (${deckSync.added} subs added, ${deckSync.removed} removed)`);
  }
  if (networkDriveResults.length) {
    for (const r of networkDriveResults) {
      if (r.ok) console.log(`[Satellite] Network drive ${r.letter}: mapped to ${r.unc}`);
      else console.warn(`[Satellite] Network drive ${r.letter}: ${r.error}`);
    }
  }
  res.json({
    ok: true,
    vdj_db_path: config.vdj_db_path,
    vdj_deck_count: getDeckCount(),
    vdj_deck_map: getVdjDeckMap(),
    os2l_port: config.os2l_port,
    subscription_frequency: config.subscription_frequency,
    network_drive_status: networkDriveResults,
    os2l_restart_required: prevOs2lPort !== config.os2l_port,
    deck_sync: deckSync,
  });
});

function resolveVdjPathOrError(xmlPath) {
  const resolved = vdjParser.resolveDatabasePath(xmlPath);
  if (resolved.path) return { path: resolved.path, resolvedFrom: resolved.resolvedFrom };
  return { error: resolved.error || 'VDJ database not found', hint: resolved.hint || null };
}

app.post('/api/hub/ping', async (req, res) => {
  const active = getActiveHubEntry();
  if (!active) return res.status(400).json({ error: 'No active hub configured' });
  const result = await pingHubEntry(active);
  state.hub_connected = result.ok;
  state.hub_last_error = result.ok ? null : result.data?.error;
  res.json({ ok: result.ok, hub: hubRegistry._publicHub(active), error: state.hub_last_error });
});

app.post('/api/vdj/import-waveform-cache', (req, res) => {
  if (vdjWaveformImportInProgress) {
    return res.status(409).json({ error: 'Waveform cache import already running' });
  }
  const onlyMissing = !(req.body && req.body.force);
  res.json({ ok: true, started: true, onlyMissing });

  (async () => {
    vdjWaveformImportInProgress = true;
    try {
      const tracks = db.getTracksForWaveformCacheImport();
      console.log(`[Satellite] Importing waveforms from cache.db for ${tracks.length} local track(s)…`);
      broadcastImportProgress('waveform_cache', { phase: 'started', total: tracks.length, done: 0 });
      const result = await vdjWaveformCache.importWaveformsForTracks(tracks, {
        config: getAnalysisConfig(),
        vdjDbPath: config.vdj_db_path || db.getConfig('vdj_db_path') || '',
        onlyMissing,
        batchSize: 50,
        yieldStride: 8,
        getAnchorPoints,
        upsertAnalysis: (trackId, data) => db.upsertTrackAnalysis(trackId, data),
        onStats: (stats) => {
          patchActiveImportJob('waveform_cache', { phase: 'progress', ...stats });
        },
        onProgress: (stats) => {
          patchActiveImportJob('waveform_cache', { phase: 'progress', ...stats });
        },
        onLog: ({ done, total, imported, skippedNoCacheRow }) => {
          console.log(
            `[Satellite] Waveform cache import ${done}/${total} `
            + `(${imported} imported, ${skippedNoCacheRow} not in cache)…`,
          );
        },
      });
      if (result.ok && !result.cancelled) {
        console.log(
          `[Satellite] Waveform cache import: ${result.imported} imported, `
          + `${result.skippedHasAnalysis} already had analysis, ${result.skippedNoCacheRow} not in cache`,
        );
      } else if (result.error) {
        console.warn(`[Satellite] Waveform cache import: ${result.error}`);
      }
      broadcastImportProgress('waveform_cache', { phase: 'done', ...result });
      broadcastStatusSnapshot();
    } catch (e) {
      console.error(`[Satellite] Waveform cache import failed: ${e.message}`);
      broadcastImportProgress('waveform_cache', { phase: 'error', error: e.message });
    } finally {
      vdjWaveformImportInProgress = false;
    }
  })();
});

app.post('/api/tracks/import', (req, res) => {
  if (vdjLibraryImportInProgress) {
    return res.status(409).json({ error: 'VDJ library import already running' });
  }
  try {
    let xmlPath = config.vdj_db_path || db.getConfig('vdj_db_path');
    if (!xmlPath) xmlPath = vdjParser.findVdjDatabase();
    if (!xmlPath) return res.status(400).json({ error: 'VDJ database not found — set the path in Settings or use Auto-detect' });

    const check = resolveVdjPathOrError(xmlPath);
    if (check.error) return res.status(400).json({ error: check.error, hint: check.hint });

    res.json({ ok: true, started: true, path: check.path });

    (async () => {
      vdjLibraryImportInProgress = true;
      try {
        console.log(`[Satellite] Opening VDJ database: ${check.path}`);
        broadcastImportProgress('vdj_library', { phase: 'parse', detail: 'Reading database.xml…' });
        const tracks = vdjParser.parseVdjDatabase(check.path);
        console.log(`[Satellite] VDJ database closed after read (${tracks.length} tracks)`);
        broadcastImportProgress('vdj_library', { phase: 'started', total: tracks.length, done: 0 });

        const result = await db.importTracksBatched(tracks, {
          batchSize: 150,
          onProgress: (done, total) => {
            broadcastImportProgress('vdj_library', { phase: 'progress', done, total });
          },
        });

        config.vdj_db_path = check.path;
        saveConfigFile();
        console.log(
          `[Satellite] VDJ import via UI: ${result.total} tracks `
          + `(${result.inserted} new) from ${check.path}`,
        );
        broadcastImportProgress('vdj_library', {
          phase: 'done',
          ...result,
          path: check.path,
          resolved_from: check.resolvedFrom || undefined,
        });
        broadcastStatusSnapshot();
      } catch (e) {
        console.error(`[Satellite] VDJ library import failed: ${e.message}`);
        broadcastImportProgress('vdj_library', { phase: 'error', error: e.message });
      } finally {
        vdjLibraryImportInProgress = false;
      }
    })();
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/vdj/detect', (req, res) => {
  const path = config.vdj_db_path || vdjParser.findVdjDatabase();
  if (!path) return res.json({ path: '', found: false });
  const check = resolveVdjPathOrError(path);
  if (check.path) return res.json({ path: check.path, found: true, resolved_from: check.resolvedFrom || undefined });
  res.json({ path: '', found: false, error: check.error, hint: check.hint });
});

app.post('/api/vdj/resolve-path', (req, res) => {
  const input = (req.body?.path || req.query?.path || '').trim();
  if (!input) return res.status(400).json({ error: 'path required' });
  const check = resolveVdjPathOrError(input);
  if (check.path) return res.json({ path: check.path, found: true, resolved_from: check.resolvedFrom || undefined });
  res.status(400).json({ error: check.error, hint: check.hint });
});

app.post('/api/library/sync-to-hub', async (req, res) => {
  const active = getActiveHubEntry();
  if (!active?.hub_url) return res.status(400).json({ error: 'No active hub configured' });

  const limit = Math.min(parseInt(req.body?.limit || '500', 10), 5000);
  const all = db.getTracks({ limit });
  const tracks = all.filter((t) => {
    const an = db.getTrackAnalysis(t.id);
    return !an || (an.analysis_version || 0) < audioAnalyzer.ANALYSIS_VERSION;
  }).slice(0, limit);

  res.json({ status: 'started', count: tracks.length });

  (async () => {
    for (const track of tracks) {
      await syncTrackToHub(track, track.filepath, 0);
    }
    console.log(`[Satellite] Library sync batch complete (${tracks.length} tracks)`);
    broadcast({ type: 'library_sync_complete', count: tracks.length });
  })();
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use(express.static(path.join(__dirname, 'public')));

// ─── Startup ──────────────────────────────────────────────────────────────────

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

db.init();
applyOs2lSettingsFromConfig();
const deckSyncOnStart = applyDeckCountFromConfig({ resubscribe: false });
console.log(`[Satellite] OS2L configured for ${deckSyncOnStart.deck_count} logical deck(s), VDJ decks [${deckSyncOnStart.deck_numbers.join(', ')}]`);

os2l.init({
  db,
  broadcast,
  state,
  artnetServer: { setChannels: noop },
  dmxUsbServer: { setChannels: noop },
  touchOverrides: {
    smokeOverrideFixtures: new Set(),
    colorOverrideFixtures: new Set(),
    os2lOverrideFixtures: new Set(),
    movementOverrideFixtures: new Set(),
    atmosphereOverrideFixtures: new Set(),
  },
  runningQaEffects: {},
  getDmxOutputEnabled: () => false,
  getEffectSlot: () => null,
  stopRunningEffect: noop,
  activateScene: noop,
  deactivateScene: noop,
  buildChannelCtx: () => ({}),
  computeEffectValue: () => 0,
  isFixtureCompatibleWithEffect: () => false,
  applyMasterDimmer: (v) => v,
  applyInvert: (v) => v,
  isAnySequencePlaying: () => false,
  onMessage: handleOs2lSubscribed,
  onButton: handleOs2lButton,
});

const httpServer = http.createServer(app);
const wss = new WebSocketServer({ server: httpServer });

wss.on('connection', (ws) => {
  wsClients.add(ws);
  ws.send(JSON.stringify({ type: 'status', ...getSatelliteStatusPayload() }));
  ws.on('close', () => wsClients.delete(ws));
});

httpServer.listen(config.web_port, () => {
  console.log(`[Satellite] Status UI at http://localhost:${config.web_port}`);
});

os2l.startServer(config.os2l_port);

function getLocalIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return '127.0.0.1';
}

async function discoverHubs() {
  return new Promise((resolve) => {
    const found = [];
    const seen = new Set();

    const finish = () => {
      resolve(found);
    };

    try {
      const b = new Bonjour();
      const browser = b.find({ type: 'dmx-hub' }, (service) => {
        const nets = service.addresses || [];
        const ip = nets.find(a => a.includes('.') && !a.startsWith('127.')) || nets[0] || service.host;
        const port = service.port || 80;
        if (!ip) return;
        const url = normalizeUrl(`http://${ip}${port !== 80 ? ':' + port : ''}`);
        const key = url.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        found.push({
          hub_url: url,
          name: service.name || service.txt?.name || 'Thaluxis Hub',
          bonjour_name: service.name,
        });
      });
      setTimeout(() => {
        try { b.destroy(); } catch { /* ignore */ }
        finish();
      }, 4000);
    } catch {
      finish();
    }
  });
}

function clientForHubEntry(hubEntry) {
  return new HubClient({
    baseUrl: hubEntry.hub_url,
    token: hubEntry.token || '',
    name: config.satellite_name,
    deviceId: config.device_id,
  });
}

async function pingHubEntry(hubEntry) {
  const client = hubEntry.id === hubRegistry.activeHubId
    ? hub
    : clientForHubEntry(hubEntry);
  const res = await client.ping();
  let linked = res.ok;
  let linkError = linked ? null : (res.data?.error || client.lastError);

  if (linked) {
    hubRegistry.setHubInfo(hubEntry.id, {
      hub_product_name: res.data?.name || hubEntry.hub_product_name,
      hub_bonjour_name: res.data?.bonjour_name || hubEntry.hub_bonjour_name,
      hub_mdns_hostname: (res.data?.mdns_hostname || hubEntry.hub_mdns_hostname || '').replace(/\.local$/i, ''),
    });
    if (hubEntry.token && hubEntry.pair_status === 'approved') {
      const hb = await client.heartbeat({
        webPort: config.web_port,
        os2lPort: config.os2l_port,
      });
      if (!hb.ok) {
        linked = false;
        linkError = hb.data?.error || client.lastError || 'Heartbeat failed';
        client.connected = false;
        client.lastError = linkError;
      }
    }
  }

  hubRegistry.setRuntime(hubEntry.id, {
    connected: linked,
    last_error: linkError,
    last_seen_at: linked ? Date.now() : null,
    hub_product_name: res.data?.name || hubEntry.hub_product_name,
  });
  if (hubEntry.id === hubRegistry.activeHubId) {
    state.hub_connected = linked;
    state.hub_last_error = linkError;
  }
  return { ...res, ok: linked };
}

async function pairHubEntry(hubEntry) {
  if (!hubEntry?.hub_url) return;
  if (hubEntry.token && hubEntry.pair_status === 'approved') {
    pairMessages.set(hubEntry.id, 'Connected to hub');
    return;
  }

  const client = clientForHubEntry(hubEntry);
  const ip = getLocalIp();
  const req = await client.requestPairing({
    deviceId: config.device_id,
    ip,
    webPort: config.web_port,
    os2lPort: config.os2l_port,
  });

  if (req.ok) {
    const status = req.data.status || 'pending';
    hubRegistry.setPairStatus(hubEntry.id, status);
    pairMessages.set(hubEntry.id, status === 'approved'
      ? 'Already approved on hub'
      : 'Waiting for approval on hub (Config → Thaluxis Satellites)');

    if (status === 'approved') {
      const st = await client.pairStatus(config.device_id);
      if (st.ok && st.data.token) {
        hubRegistry.setPairStatus(hubEntry.id, 'approved', st.data.token);
        pairMessages.set(hubEntry.id, 'Approved — connected to hub');
        if (hubEntry.id === hubRegistry.activeHubId) {
          rebuildHubClient();
          saveConfigFile();
          broadcast({ type: 'paired', hub_id: hubEntry.id, hub_url: hubEntry.hub_url });
        }
        console.log(`[Satellite] Paired with hub ${hubEntry.hub_url}`);
        return;
      }
    }
  } else {
    const msg = req.data?.error || 'Pairing request failed';
    if (isNetworkError(msg)) {
      pairMessages.set(hubEntry.id, `Hub offline — retrying (${msg})`);
    } else {
      hubRegistry.setPairStatus(hubEntry.id, 'error');
      pairMessages.set(hubEntry.id, msg);
    }
    return;
  }

  const poll = await client.pairStatus(config.device_id);
  if (poll.ok && poll.data.status === 'approved' && poll.data.token) {
    hubRegistry.setPairStatus(hubEntry.id, 'approved', poll.data.token);
    pairMessages.set(hubEntry.id, 'Approved — connected to hub');
    if (hubEntry.id === hubRegistry.activeHubId) {
      rebuildHubClient();
      saveConfigFile();
      broadcast({ type: 'paired', hub_id: hubEntry.id, hub_url: hubEntry.hub_url });
    }
    console.log(`[Satellite] Paired with hub ${hubEntry.hub_url}`);
    return;
  }

  if (poll.ok && poll.data.status === 'rejected') {
    hubRegistry.setPairStatus(hubEntry.id, 'rejected');
    pairMessages.set(hubEntry.id, 'Connection rejected on hub');
  }
}

async function runPairingLoop() {
  let hubs = hubRegistry.hubs;

  if (hubs.length === 0) {
    const found = await discoverHubs();
    if (found.length) {
      for (const item of found) {
        const existing = hubRegistry.findByUrl(item.hub_url);
        if (!existing) {
          hubRegistry.add({ hub_url: item.hub_url, name: item.name });
          console.log(`[Satellite] Discovered hub at ${item.hub_url}`);
        }
      }
      saveConfigFile();
      rebuildHubClient();
      hubs = hubRegistry.hubs;
    }
  }

  if (hubs.length === 0) {
    setTimeout(runPairingLoop, config.pair_interval_ms);
    return;
  }

  for (const hubEntry of hubs) {
    if (!hubEntry.token || hubEntry.pair_status !== 'approved') {
      await pairHubEntry(hubEntry);
    } else if (!state.hub_connected && hubEntry.id === hubRegistry.activeHubId) {
      await pingHubEntry(hubEntry);
    }
  }

  setTimeout(runPairingLoop, config.pair_interval_ms);
}

let satBonjour = null;
let lastSatAdvertiseIp = null;

function publishSatelliteMdns() {
  const bonjourName = brand.getSatelliteBonjourName(config.satellite_name);
  if (satBonjour) {
    try { satBonjour.destroy(); } catch { /* ignore */ }
    satBonjour = null;
  }
  satBonjour = new Bonjour();
  satBonjour.publish({
    name: bonjourName,
    type: 'os2l',
    protocol: 'tcp',
    port: config.os2l_port,
    txt: { role: 'thaluxis_satellite', txtvers: '1', product: 'Thaluxis Satellite' },
  });
  satBonjour.publish({
    name: bonjourName,
    type: 'dmx-satellite',
    protocol: 'tcp',
    port: config.web_port,
    txt: {
      txtvers: '1',
      device_id: config.device_id,
      name: config.satellite_name,
      web_port: String(config.web_port),
      os2l_port: String(config.os2l_port),
      product: 'Thaluxis Satellite',
    },
  });
  console.log(`[Thaluxis Satellite] mDNS: _os2l._tcp :${config.os2l_port}, _dmx-satellite._tcp :${config.web_port}`);
}

function startSatelliteNetworkWatch() {
  lastSatAdvertiseIp = getLocalIp();
  setInterval(() => {
    const ip = getLocalIp();
    if (!ip || ip === lastSatAdvertiseIp) return;
    const prev = lastSatAdvertiseIp;
    lastSatAdvertiseIp = ip;
    console.log(`[Satellite] LAN address changed ${prev} → ${ip} — refreshing mDNS`);
    try {
      publishSatelliteMdns();
    } catch (e) {
      console.warn(`[Satellite] mDNS refresh failed: ${e.message}`);
    }
  }, 30000);
}

try {
  publishSatelliteMdns();
  startSatelliteNetworkWatch();
} catch (e) {
  console.warn(`[Thaluxis Satellite] mDNS registration failed: ${e.message}`);
}

async function hubPingLoop() {
  const active = getActiveHubEntry();
  let activeConnected = false;

  for (const hubEntry of hubRegistry.hubs) {
    const res = await pingHubEntry(hubEntry);
    if (hubEntry.id === hubRegistry.activeHubId) activeConnected = res.ok;
  }

  if (active && !activeConnected) {
    const relocated = await tryRediscoverActiveHub();
    if (relocated) {
      const retry = await pingHubEntry(getActiveHubEntry());
      activeConnected = retry.ok;
    }
  }

  if (active) {
    if (activeConnected && !hubConnection.activeWasConnected) {
      console.log(`[Satellite] Hub reconnected: ${active.hub_url}`);
      pairMessages.set(active.id, 'Connected to hub');
      await resyncHubAfterReconnect();
    } else if (!activeConnected && hubConnection.activeWasConnected) {
      console.warn(`[Satellite] Hub offline: ${active.hub_url} (${state.hub_last_error || hub.lastError || 'unreachable'}) — retrying every ${config.ping_interval_ms / 1000}s`);
      pairMessages.set(active.id, `Hub offline — retrying (${state.hub_last_error || 'unreachable'})`);
    } else if (!activeConnected && !hubConnection.activeWasConnected) {
      pairMessages.set(active.id, `Hub offline — retrying (${state.hub_last_error || 'unreachable'})`);
    }
    hubConnection.activeWasConnected = activeConnected;
  }

  broadcastStatusSnapshot();
  setTimeout(hubPingLoop, config.ping_interval_ms);
}

runPairingLoop();
hubPingLoop();

console.log(`[Satellite] OS2L listening on port ${config.os2l_port}`);
const activeAtStart = getActiveHubEntry();
if (!activeAtStart) {
  console.log('[Satellite] No hubs configured — open the status UI to add venues');
} else {
  console.log(`[Satellite] Active hub: ${activeAtStart.hub_url} (${hubRegistry.hubs.length} saved)`);
}

process.on('SIGINT', () => {
  os2l.stopServer();
  httpServer.close();
  process.exit(0);
});
