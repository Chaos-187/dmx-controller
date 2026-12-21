// ═══════════════════════════════════════════════════════════════
//  Config Page — Standalone JavaScript
//  Extracted from index.html for the dedicated config page
// ═══════════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════════
//  Utility Functions
// ═══════════════════════════════════════════════════════════════
function esc(s) { if (!s) return ''; const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }
function showError(id, msg) {
  const el = document.getElementById(id);
  el.textContent = msg;
  if (msg) setTimeout(() => { if (el.textContent === msg) el.textContent = ''; }, 5000);
}

/** Show a subtle loading shimmer inside a tbody or container */
function showLoading(el, cols) {
  if (typeof el === 'string') el = document.getElementById(el);
  if (!el) return;
  if (el.tagName === 'TBODY') {
    const c = cols || el.closest('table')?.querySelector('thead tr')?.children.length || 3;
    el.innerHTML = `<tr><td colspan="${c}" class="loading-cell"><div class="loading-shimmer"></div></td></tr>`;
  } else {
    el.innerHTML = '<div class="loading-cell"><div class="loading-shimmer"></div></div>';
  }
}

/** Show an empty-state message inside a tbody or container */
function showEmpty(el, msg, cols) {
  if (typeof el === 'string') el = document.getElementById(el);
  if (!el) return;
  if (el.tagName === 'TBODY') {
    const c = cols || el.closest('table')?.querySelector('thead tr')?.children.length || 3;
    el.innerHTML = `<tr><td colspan="${c}" style="text-align:center;padding:24px;color:var(--text-dim);font-size:12px">${msg}</td></tr>`;
  } else if (el.classList?.contains('sat-device-list')) {
    el.innerHTML = `<div class="sat-empty">${esc(msg)}</div>`;
  } else {
    el.innerHTML = `<div style="text-align:center;padding:24px;color:var(--text-dim);font-size:12px">${msg}</div>`;
  }
}

// ═══════════════════════════════════════════════════════════════
//  Constants
// ═══════════════════════════════════════════════════════════════
const CHANNEL_TYPES = [
  'dimmer','dimmer_fine','red','green','blue','white','amber','uv',
  'pan','pan_fine','tilt','tilt_fine',
  'speed','fixture_speed','strobe','gobo','gobo_rotation','gobo_rotation_fine','color_wheel','color_wheel_fine',
  'prism','focus','focus_fine','zoom','frost','smoke','atmosphere','macro',
  'motor','motor_stop','motor_cw','motor_ccw',
  'shutter_open','shutter_off','lamp_on','lamp_off','reset',
  'other'
];
const CATEGORY_LABELS = {
  par:'Par Can', moving_head:'Moving Head', moving_head_wash:'Moving Head Wash', moving_head_spot:'Moving Head Spot',
  strobe:'Strobe', laser:'Laser',
  fog:'Fog/Haze', dimmer:'Dimmer', led_bar:'LED Bar', pixel_tape:'Pixel Tape', multi_cell:'Multi-Cell',
  mirror_ball:'Mirror Ball / Disco Ball', effect:'Effect', other:'Other'
};

// ═══════════════════════════════════════════════════════════════
//  Authentication
// ═══════════════════════════════════════════════════════════════
let _authToken = sessionStorage.getItem('authToken') || null;
let _authEnabled = false;
let _authChecked = false;

function authHeaders() {
  const h = { 'Content-Type': 'application/json' };
  if (_authToken) h['Authorization'] = 'Bearer ' + _authToken;
  return h;
}

/** Fetch wrapper that injects the auth token */
async function authFetch(url, opts = {}) {
  opts.headers = { ...authHeaders(), ...(opts.headers || {}) };
  const res = await fetch(url, opts);
  if (res.status === 401) {
    // Session expired — prompt re-login
    _authToken = null;
    sessionStorage.removeItem('authToken');
    showLoginModal();
    throw new Error('Authentication required');
  }
  return res;
}

async function checkAuthStatus() {
  try {
    const res = await fetch('/api/auth/status', { headers: authHeaders() });
    const data = await res.json();
    _authEnabled = data.enabled;
    _authChecked = true;
    if (data.enabled && !data.authenticated) {
      _authToken = null;
      sessionStorage.removeItem('authToken');
    }
    return data;
  } catch {
    _authChecked = true;
    return { enabled: false, authenticated: false };
  }
}

function showLoginModal(onSuccess) {
  const overlay = document.getElementById('loginOverlay');
  const errEl = document.getElementById('loginError');
  const userEl = document.getElementById('loginUsername');
  const passEl = document.getElementById('loginPassword');
  errEl.textContent = '';
  userEl.value = '';
  passEl.value = '';
  overlay.classList.add('open');
  overlay._onSuccess = onSuccess || null;
  setTimeout(() => userEl.focus(), 50);
}

function hideLoginModal() {
  document.getElementById('loginOverlay').classList.remove('open');
}

document.getElementById('loginSubmitBtn').addEventListener('click', doLogin);
document.getElementById('loginPassword').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') doLogin();
});
document.getElementById('loginCancelBtn').addEventListener('click', () => {
  hideLoginModal();
  // Navigate back to main page instead of switching tabs
  window.location.href = 'index.html';
});

async function doLogin() {
  const userEl = document.getElementById('loginUsername');
  const passEl = document.getElementById('loginPassword');
  const errEl = document.getElementById('loginError');
  const btn = document.getElementById('loginSubmitBtn');
  errEl.textContent = '';
  btn.disabled = true;
  btn.textContent = 'Logging in...';
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: userEl.value.trim(), password: passEl.value }),
    });
    const data = await res.json();
    if (!res.ok) {
      errEl.textContent = data.error || 'Login failed';
      return;
    }
    _authToken = data.token;
    sessionStorage.setItem('authToken', data.token);
    hideLoginModal();
    const cb = document.getElementById('loginOverlay')._onSuccess;
    if (cb) cb();
  } catch (e) {
    errEl.textContent = 'Connection error';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Log In';
  }
}

async function doLogout() {
  try {
    await fetch('/api/auth/logout', { method: 'POST', headers: authHeaders() });
  } catch {}
  _authToken = null;
  sessionStorage.removeItem('authToken');
}

/**
 * Gate function: checks auth before allowing config access.
 * Returns true if access is allowed, false if login modal was shown.
 */
async function ensureConfigAuth(onSuccess) {
  if (!_authEnabled) return true;
  if (_authToken) {
    // Verify token is still valid
    const status = await checkAuthStatus();
    if (status.authenticated) return true;
  }
  showLoginModal(onSuccess);
  return false;
}

HubConnection.init({
  onRetry: () => {
    try {
      if (ws && ws.readyState !== WebSocket.CLOSED) ws.close();
    } catch { /* ignore */ }
    connect();
  },
});

// ═══════════════════════════════════════════════════════════════
//  WebSocket
// ═══════════════════════════════════════════════════════════════
let ws;
function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}`);

  ws.onopen = () => {
    console.log('[WS] Connected');
    HubConnection.notifyOpen();
    const dot = document.getElementById('statusDot');
    const txt = document.getElementById('statusText');
    if (dot) dot.classList.add('connected');
    if (txt) txt.textContent = 'Connected';
  };

  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);

    if (msg.type === 'stem_progress') {
      const fill = document.getElementById('stemProgressFill');
      const lbl = document.getElementById('stemProgressLabel');
      if (fill) fill.style.width = msg.progress + '%';
      if (lbl) lbl.textContent = `Separating stems... ${msg.progress}%`;
    }
    else if (msg.type === 'stem_complete') {
      const btn = document.getElementById('btnSeparateTrackStems');
      if (btn) { btn.textContent = '🎵 Separate Stems'; btn.disabled = false; }
      const bar = document.getElementById('stemProgressBar');
      if (bar) bar.style.display = 'none';
      const methods = { demucs: 'Demucs (ML)', spectral: 'Spectral (FFmpeg)' };
      const result = document.getElementById('dbTrackActionResult');
      if (result) result.innerHTML =
        `<span style="color:var(--green)">✅ Stems separated via ${methods[msg.method] || msg.method}</span>`;
    }
    else if (msg.type === 'stem_error') {
      const btn = document.getElementById('btnSeparateTrackStems');
      if (btn) { btn.textContent = '🎵 Separate Stems'; btn.disabled = false; }
      const bar = document.getElementById('stemProgressBar');
      if (bar) bar.style.display = 'none';
      const result = document.getElementById('dbTrackActionResult');
      if (result) result.innerHTML =
        `<span style="color:var(--danger)">Stem separation failed: ${esc(msg.error)}</span>`;
    }
    else if (msg.type === 'midi_led_state') {
      if (typeof renderLiveMidiState === 'function') renderLiveMidiState(msg);
    }
    else if (msg.type === 'midi_status') {
      if (typeof updateMidiStatus === 'function') updateMidiStatus(msg);
      if (typeof fetchAndRenderMidiState === 'function') fetchAndRenderMidiState();
    }
    else if (msg.type === 'midi_mappings_changed' || msg.type === 'midi_mapping_created') {
      if (typeof loadMidiMappings === 'function') loadMidiMappings();
      if (typeof fetchAndRenderMidiState === 'function') fetchAndRenderMidiState();
    }
    else if (msg.type === 'os2l_button_map_created') {
      if (typeof loadButtonMaps === 'function') loadButtonMaps();
    }
    else if (msg.type === 'audio_input_level') {
      updateAudioMeter(msg.levels);
    }
    else if (msg.type === 'audio_input_status') {
      updateAudioStatus(msg);
    }
    else if (msg.type === 'plugin_config') {
      if (document.getElementById('cfgpage-experimental')?.classList.contains('active')) {
        loadExperimentalConfig(true);
      }
    }
    else if (msg.type === 'seq_stale_regen_progress') {
      const statusEl = document.getElementById('cfgStaleSeqRegenStatus');
      if (statusEl) {
        statusEl.textContent = `Re-sequencing… ${msg.regenerated + msg.failed}/${msg.total}`;
      }
    }
    else if (msg.type === 'vdj_import') {
      if (msg.phase === 'import' && msg.done != null && msg.total != null) {
        updateVdjImportProgress(`Importing ${msg.done}/${msg.total}…`);
      } else if (msg.phase === 'parse') {
        updateVdjImportProgress(
          msg.detail
            || (msg.total ? `Processing ${Number(msg.total).toLocaleString()} tracks…` : 'Parsing VirtualDJ library…'),
        );
      } else if (msg.phase === 'waveform_cache' && msg.total != null) {
        const imported = msg.imported != null ? ` · ${msg.imported} imported` : '';
        updateVdjImportProgress(`Waveforms ${msg.done || 0}/${msg.total}${imported}…`);
        updateVdjWaveformImportProgress(`Waveforms ${msg.done || 0}/${msg.total}${imported}…`);
      } else if (msg.phase === 'waveform_cache_done') {
        updateVdjWaveformImportProgress('');
        const btnWf = document.getElementById('btnVdjImportWaveformCache');
        if (btnWf) btnWf.disabled = false;
        loadVdjImportStatus();
      } else if (msg.phase === 'done') {
        updateVdjImportProgress('');
        loadVdjImportStatus();
        const btn = document.getElementById('btnVdjImportLibrary');
        if (btn) btn.disabled = false;
      } else if (msg.phase === 'error') {
        updateVdjImportProgress(`Failed: ${msg.error || 'unknown error'}`);
        const btn = document.getElementById('btnVdjImportLibrary');
        if (btn) btn.disabled = false;
      }
    }
    else if (msg.type === 'seq_stale_regen_complete') {
      const statusEl = document.getElementById('cfgStaleSeqRegenStatus');
      const btn = document.getElementById('btnRegenerateStaleSeqs');
      if (statusEl) {
        statusEl.textContent = `Finished: ${msg.regenerated} updated, ${msg.failed} failed.`;
      }
      if (typeof refreshStaleSequenceSummary === 'function') refreshStaleSequenceSummary();
      else if (btn) btn.disabled = false;
    }
    else if (['connection', 'server_log', 'log_history', 'log', 'beat'].includes(msg.type)) {
      HubEventLog.handleWsMessage(msg);
    }
    else if (msg.type === 'satellite_pair_request' || msg.type === 'satellite_device_approved'
      || msg.type === 'satellite_device_rejected' || msg.type === 'satellite_device_revoked'
      || msg.type === 'satellite_discovered') {
      if (document.getElementById('cfgpage-satellites')?.classList.contains('active')) {
        loadSatelliteConfig();
      }
    }
  };

  ws.onerror = () => HubConnection.notifyClose();

  ws.onclose = () => {
    console.log('[WS] Disconnected');
    HubConnection.notifyClose();
    const dot = document.getElementById('statusDot');
    const txt = document.getElementById('statusText');
    if (dot) dot.classList.remove('connected');
    if (txt) txt.textContent = 'Disconnected';
    setTimeout(connect, 2000);
  };
}

// ═══════════════════════════════════════════════════════════════
//  Event Log (see js/hub-event-log.js)
// ═══════════════════════════════════════════════════════════════
HubEventLog.init();
function loadEventLog(full = false) {
  return HubEventLog.loadEventLog(full);
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.getElementById('ppOverlay')?.classList.remove('open');
});

// ═══════════════════════════════════════════════════════════════
//  DMX Dependencies (for strobe test / mover positioning)
// ═══════════════════════════════════════════════════════════════
let qaChannelMap = [];
let strobeDefaultSpeed = 200;
let strobeOverrideState = { groups: {}, fixtures: {} };
let strobeFixtureRows = [];

function getFilteredChannelMap() { return qaChannelMap; }

function getStrobeTargets(value) {
  const filtered = getFilteredChannelMap();
  const targets = [];
  for (const fix of filtered) {
    for (const ch of fix.channels) {
      const hasShutter = ch.ranges && ch.ranges.some(r => r.type === 'shutter_open');
      if (ch.type === 'strobe' && !hasShutter) {
        targets.push({ universe: fix.universe, address: ch.dmx_address, val: value });
        continue;
      }
      if (ch.ranges) {
        const strobeRange = ch.ranges.find(r => r.type === 'strobe');
        if (strobeRange || hasShutter) {
          let mapped;
          if (value === 0) {
            const off = ch.ranges.find(r => r.type === 'shutter_off');
            mapped = off ? Math.round((off.min + off.max) / 2) : 0;
          } else if (strobeRange) {
            mapped = Math.round(strobeRange.min + (value / 255) * (strobeRange.max - strobeRange.min));
          } else {
            const open = ch.ranges.find(r => r.type === 'shutter_open');
            mapped = open ? Math.round((open.min + open.max) / 2) : value;
          }
          targets.push({ universe: fix.universe, address: ch.dmx_address, val: mapped });
        }
      }
    }
  }
  return targets;
}

async function sendStrobeValue(value) {
  await fetch('/api/strobe/apply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ activate: value !== 0 }),
  });
}

// ═══════════════════════════════════════════════════════════════
//  Config — Sub-tab Switching
// ═══════════════════════════════════════════════════════════════
document.querySelectorAll('.config-sidebar-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.config-sidebar-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.config-sub-page').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('cfgpage-' + btn.dataset.cfgtab).classList.add('active');
    loadActiveTabData();
  });
});

document.querySelectorAll('.device-tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.device-tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.device-tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('devtab-' + btn.dataset.devtab).classList.add('active');
    if (btn.dataset.devtab === 'usb')     loadUsbDevices();
    if (btn.dataset.devtab === 'artnet')  loadArtnetNodes();
    if (btn.dataset.devtab === 'network') loadNetworkConfig();
    if (btn.dataset.devtab === 'audio')   loadAudioInputConfig();
  });
});

function switchAudioSubTab(tab) {
  document.querySelectorAll('.audio-sub-tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.audiotab === tab);
  });
  document.querySelectorAll('.audio-sub-panel').forEach((p) => p.classList.remove('active'));
  const panel = document.getElementById('audiotab-' + tab);
  if (panel) panel.classList.add('active');
}

document.querySelectorAll('.audio-sub-tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => switchAudioSubTab(btn.dataset.audiotab));
});
document.querySelectorAll('[data-audiotab-jump]').forEach((btn) => {
  btn.addEventListener('click', () => switchAudioSubTab(btn.dataset.audiotabJump));
});

const _seqGenTabs = new Set(['colors','genres','movement','intensity','effects','templates']);
document.querySelectorAll('.seq-tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.seq-tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.seq-tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('seqtab-' + btn.dataset.seqtab).classList.add('active');
    if (_seqGenTabs.has(btn.dataset.seqtab)) loadGeneratorConfig();
    if (btn.dataset.seqtab === 'movement') renderSeqMotionPresetList();
  });
});

document.getElementById('cfgpage-sequencer').addEventListener('click', async (e) => {
  if (e.target.classList.contains('btn-save-gen')) {
    document.getElementById('btnSaveGenConfig').click();
    const canonical = document.getElementById('btnSaveGenConfig');
    const mirror = () => { e.target.textContent = canonical.textContent; e.target.style.borderColor = canonical.style.borderColor; e.target.style.color = canonical.style.color; };
    const obs = new MutationObserver(mirror);
    obs.observe(canonical, { childList: true, attributes: true, attributeFilter: ['style'] });
    setTimeout(() => obs.disconnect(), 3000);
  }
  if (e.target.classList.contains('btn-reset-gen')) {
    document.getElementById('btnResetGenConfig').click();
    const canonical = document.getElementById('btnResetGenConfig');
    const mirror = () => { e.target.textContent = canonical.textContent; e.target.style.borderColor = canonical.style.borderColor; e.target.style.color = canonical.style.color; };
    const obs = new MutationObserver(mirror);
    obs.observe(canonical, { childList: true, attributes: true, attributeFilter: ['style'] });
    setTimeout(() => obs.disconnect(), 3000);
  }
});

// ═══════════════════════════════════════════════════════════════
//  Config — Load All Settings
// ═══════════════════════════════════════════════════════════════
function syncOs2lEnabledCheckboxes(enabled) {
  const on = enabled !== false && enabled !== '0';
  const vdj = document.getElementById('cfgVdjOs2lEnabled');
  const hub = document.getElementById('cfgHubOs2lLocal');
  if (vdj) vdj.checked = on;
  if (hub) hub.checked = on;
}

function readOs2lEnabledCheckbox() {
  const vdj = document.getElementById('cfgVdjOs2lEnabled');
  const hub = document.getElementById('cfgHubOs2lLocal');
  if (vdj) return vdj.checked;
  if (hub) return hub.checked;
  return true;
}

function applyDjProviderUi(snap) {
  const sel = document.getElementById('cfgDjProvider');
  const statusEl = document.getElementById('cfgDjRuntimeStatus');
  const notesEl = document.getElementById('cfgDjProviderNotes');
  const betaPanel = document.getElementById('cfgDjBetaPanel');
  if (!sel || !snap) return;

  const selectedId = sel.value || snap.active;
  const selected = (snap.providers || []).find((p) => p.id === selectedId) || snap.activeProvider;

  if (statusEl) {
    if (snap.runtimeUsesActiveProvider && selectedId === snap.effective) {
      statusEl.textContent = `Using ${snap.effectiveLabel} (${selected?.transport || '—'})`;
      statusEl.style.color = 'var(--green)';
    } else {
      statusEl.textContent = `Saved: ${selected?.label || selectedId} — live hub still uses ${snap.effectiveLabel}`;
      statusEl.style.color = 'var(--yellow)';
    }
  }
  if (notesEl) notesEl.textContent = selected?.notes || '';
  const devList = document.getElementById('cfgDjSupportedDevices');
  if (devList) {
    devList.innerHTML = '';
    const items = [
      ...(selected?.supportedDevices || []),
      ...(selected?.supportedProducts || []),
    ];
    for (const name of items) {
      const li = document.createElement('li');
      li.textContent = name;
      devList.appendChild(li);
    }
    if (selected?.referenceUrl) {
      const li = document.createElement('li');
      li.innerHTML = `<a href="${selected.referenceUrl}" target="_blank" rel="noopener">Documentation on GitHub</a>`;
      devList.appendChild(li);
    }
  }
  if (betaPanel) {
    betaPanel.hidden = !(selected && (selected.status === 'beta' || selected.status === 'planned'));
  }
  const denonOpts = document.getElementById('cfgDenonOptions');
  if (denonOpts) denonOpts.hidden = selectedId !== 'denon_engine';
  const seratoOpts = document.getElementById('cfgSeratoOptions');
  if (seratoOpts) seratoOpts.hidden = selectedId !== 'serato';
  const vdjOpts = document.getElementById('cfgVdjOptions');
  if (vdjOpts) vdjOpts.hidden = selectedId !== 'virtualdj';

  const betaTitle = document.getElementById('cfgDjBetaTitle');
  const betaDesc = document.getElementById('cfgDjBetaDesc');
  if (betaTitle && selected?.status === 'beta') {
    betaTitle.innerHTML = `<span class="config-beta-badge">Beta</span> ${selected.label}`;
  }
  if (betaDesc && selected?.referenceUrl) {
    if (selectedId === 'denon_engine') {
      betaDesc.innerHTML = `LAN integration via <a href="${selected.referenceUrl}" target="_blank" rel="noopener">StageLinq</a>. Enable StageLinQ above, save, and restart.`;
    } else if (selectedId === 'serato') {
      betaDesc.innerHTML = `Uses <a href="${selected.referenceUrl}" target="_blank" rel="noopener">serato-connect</a>. <strong>History polling</strong> works on current Serato without the discontinued iOS Remote apps. Optional <strong>live OSC</strong> uses the legacy Remote protocol — only if your desktop Serato DJ Pro still offers Remote pairing. See <code>docs/dj-integrations-serato.md</code>.`;
    } else {
      betaDesc.textContent = selected.notes || '';
    }
  }

}

async function loadDjSoftwareConfig() {
  try {
    const [snap, config] = await Promise.all([
      fetch('/api/dj/providers').then((r) => r.json()),
      fetch('/api/config').then((r) => r.json()).catch(() => ({})),
    ]);
    const sel = document.getElementById('cfgDjProvider');
    if (!sel) return;
    sel.innerHTML = '';
    for (const p of snap.providers || []) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.status === 'stable' ? p.label : `${p.label} (Beta)`;
      sel.appendChild(opt);
    }
    sel.value = config.dj_active_provider || snap.active || 'virtualdj';
    if (!sel.querySelector(`option[value="${sel.value}"]`)) sel.value = snap.active || 'virtualdj';
    const denonOn = document.getElementById('cfgDenonStagelinqEnabled');
    const denonMode = document.getElementById('cfgDenonPlayerMode');
    const denonLib = document.getElementById('cfgDenonDownloadLibrary');
    if (denonOn) denonOn.checked = config.denon_stagelinq_enabled === '1';
    if (denonMode) denonMode.value = config.denon_player_mode === '2' ? '2' : '4';
    if (denonLib) denonLib.checked = config.denon_download_library === '1';
    const seratoOn = document.getElementById('cfgSeratoIntegrationEnabled');
    const seratoRemote = document.getElementById('cfgSeratoRemoteEnabled');
    const seratoHist = document.getElementById('cfgSeratoHistoryPoll');
    const seratoPath = document.getElementById('cfgSeratoLibraryPath');
    const seratoPort = document.getElementById('cfgSeratoRemotePort');
    const seratoPeer = document.getElementById('cfgSeratoPeerName');
    if (seratoOn) seratoOn.checked = config.serato_integration_enabled === '1';
    if (seratoRemote) seratoRemote.checked = config.serato_remote_enabled !== '0';
    if (seratoHist) seratoHist.checked = config.serato_history_poll !== '0';
    if (seratoPath) seratoPath.value = config.serato_library_path || '';
    if (seratoPort) seratoPort.value = config.serato_remote_port != null ? config.serato_remote_port : '0';
    if (seratoPeer) seratoPeer.value = config.serato_peer_name || 'Thaluxis-Hub';
    populateVdjConfigFields(config);
    applyDjProviderUi(snap);
    loadVdjImportStatus();
  } catch (e) {
    console.error('Failed to load DJ provider config:', e);
  }
}

function populateVdjConfigFields(config) {
  const os2lPort = document.getElementById('cfgOs2lPort');
  if (!os2lPort) return;
  os2lPort.value = config.os2l_port || 8787;
  document.getElementById('cfgOs2lServiceName').value = config.os2l_service_name || 'DMX-Controller';
  document.getElementById('cfgWebPort').value = config.web_port || 80;
  document.getElementById('cfgFrequency').value = config.subscription_frequency || 25;
  document.getElementById('cfgVdjDbPath').value = config.vdj_db_path || '';
  document.getElementById('cfgVdjFolder').value = config.vdj_folder || '';
  document.getElementById('cfgVdjAutoMeta').checked = config.vdj_auto_meta === '1';
  document.getElementById('cfgVdjDecks').value = config.vdj_deck_count || '4';
  const importMode = document.getElementById('cfgVdjImportMode');
  if (importMode) {
    const mode = config.vdj_import_mode || (config.vdj_import_on_startup === '0' ? 'off' : config.vdj_import_on_startup === '1' ? 'always' : 'smart');
    importMode.value = mode === 'off' || mode === 'always' ? mode : 'smart';
  }
  const cachePath = document.getElementById('cfgVdjCacheDbPath');
  if (cachePath) cachePath.value = config.vdj_cache_db_path || '';
  const importWf = document.getElementById('cfgVdjImportWaveformCache');
  if (importWf) importWf.checked = config.vdj_import_waveform_cache !== '0';
  document.getElementById('cfgNowPlayingEnabled').checked = config.now_playing_enabled === '1';
  document.getElementById('cfgNowPlayingBaseUrl').value = config.now_playing_base_url || '';
  document.getElementById('cfgNowPlayingEventId').value = config.now_playing_event_id || '';
  document.getElementById('cfgNowPlayingArtwork').checked = config.now_playing_artwork !== '0';
  syncOs2lEnabledCheckboxes(config.hub_os2l_local !== '0');
}

function collectVdjConfigPairs() {
  const os2lOn = readOs2lEnabledCheckbox();
  const importModeEl = document.getElementById('cfgVdjImportMode');
  return [
    ['hub_os2l_local', os2lOn ? '1' : '0'],
    ['os2l_port', document.getElementById('cfgOs2lPort').value],
    ['os2l_service_name', document.getElementById('cfgOs2lServiceName').value],
    ['web_port', document.getElementById('cfgWebPort').value],
    ['subscription_frequency', document.getElementById('cfgFrequency').value],
    ['vdj_db_path', document.getElementById('cfgVdjDbPath').value],
    ['vdj_folder', document.getElementById('cfgVdjFolder').value],
    ['vdj_auto_meta', document.getElementById('cfgVdjAutoMeta').checked ? '1' : '0'],
    ['vdj_deck_count', document.getElementById('cfgVdjDecks').value],
    ['vdj_import_mode', importModeEl ? importModeEl.value : 'smart'],
    ['now_playing_enabled', document.getElementById('cfgNowPlayingEnabled').checked ? '1' : '0'],
    ['now_playing_base_url', document.getElementById('cfgNowPlayingBaseUrl').value.replace(/\/+$/, '')],
    ['now_playing_event_id', document.getElementById('cfgNowPlayingEventId').value.trim()],
    ['now_playing_artwork', document.getElementById('cfgNowPlayingArtwork').checked ? '1' : '0'],
  ];
}

function formatVdjImportStatusLine(data) {
  const parts = [];
  const xml = data.xmlCount || 0;
  const hub = data.hubCount ?? data.trackCount ?? 0;
  const merged = data.mergedCount || 0;
  if (xml > 0) {
    parts.push(`${xml.toLocaleString()} in XML → ${hub.toLocaleString()} in hub (${merged.toLocaleString()} merged)`);
  } else {
    parts.push(`${hub.toLocaleString()} tracks in hub`);
  }
  const lastAt = parseInt(data.lastAt || '0', 10);
  const lastStr = lastAt ? new Date(lastAt).toLocaleString() : 'Never';
  parts.push(`Last import: ${lastStr}`);
  if (data.plan?.run) parts.push('would import on next startup');
  if (data.inProgress) parts.push('Import running…');
  return parts.join(' · ');
}

function formatVdjWaveformImportStatusLine(data) {
  const parts = [];
  if (data.waveformCachePath) parts.push(`cache: ${data.waveformCachePath}`);
  else parts.push('cache: not found — set path or fix VDJ database location');
  const wfAt = parseInt(data.waveformImportLastAt || '0', 10);
  const wfCount = data.waveformImportLastCount || 0;
  parts.push(`Last waveform import: ${wfAt ? `${wfCount.toLocaleString()} tracks · ${new Date(wfAt).toLocaleString()}` : 'Never'}`);
  if (data.waveformImportInProgress) parts.push('Running…');
  return parts.join(' · ');
}

function updateVdjWaveformImportProgress(msg) {
  const el = document.getElementById('cfgVdjWaveformImportProgress');
  if (el) el.textContent = msg || '';
}

async function loadVdjImportStatus() {
  const statusEl = document.getElementById('cfgVdjImportStatus');
  const wfStatusEl = document.getElementById('cfgVdjWaveformImportStatus');
  try {
    const data = await fetch('/api/vdj/import-status').then((r) => r.json());
    if (data.error) {
      if (statusEl) statusEl.textContent = data.error;
      return;
    }
    if (statusEl) statusEl.textContent = formatVdjImportStatusLine(data);
    if (wfStatusEl) wfStatusEl.textContent = formatVdjWaveformImportStatusLine(data);
  } catch {
    if (statusEl) statusEl.textContent = 'Could not load import status';
    if (wfStatusEl) wfStatusEl.textContent = 'Could not load cache status';
  }
}

function updateVdjImportProgress(msg) {
  const el = document.getElementById('cfgVdjImportProgress');
  if (el) el.textContent = msg || '';
}

async function loadConfigPage() {
  try {
    const config = await fetch('/api/config').then(r => r.json());
    document.getElementById('cfgArtnetRefreshRate').value = config.artnet_refresh_rate || 44;
    document.getElementById('cfgOs2lPort').value = config.os2l_port || 8787;
    document.getElementById('cfgOs2lServiceName').value = config.os2l_service_name || 'DMX-Controller';
    document.getElementById('cfgWebPort').value = config.web_port || 80;
    document.getElementById('cfgFrequency').value = config.subscription_frequency || 25;
    populateVdjConfigFields(config);
  } catch (e) {
    console.error('Failed to load config:', e);
  }
  // Always load the active tab's data regardless of config fetch success
  loadActiveTabData();
}

/** Load data for whatever sidebar tab + sub-tab is currently active */
function loadActiveTabData() {
  const activeBtn = document.querySelector('.config-sidebar-btn.active');
  if (!activeBtn) return;
  const tab = activeBtn.dataset.cfgtab;
  const loaders = {
    devices: () => {
      const dt = document.querySelector('.device-tab-btn.active');
      if (!dt || dt.dataset.devtab === 'usb')     loadUsbDevices();
      if (dt && dt.dataset.devtab === 'artnet')   loadArtnetNodes();
      if (dt && dt.dataset.devtab === 'network')  loadNetworkConfig();
      if (dt && dt.dataset.devtab === 'audio')    loadAudioInputConfig();
    },
    os2l:            () => { loadSubscriptions(); loadButtonMaps(); },
    'dj-software':   () => loadDjSoftwareConfig(),
    lighting:        () => loadLightingConfig(),
    movers:          () => loadMoverConfig(),
    sequencer:       () => { loadSequencerConfig(); const st = document.querySelector('.seq-tab-btn.active'); if (st && _seqGenTabs.has(st.dataset.seqtab)) loadGeneratorConfig(); },
    effects:         () => loadEffectsConfig(),
    'touch-actions':  () => loadTouchActionsConfig(),
    database:        () => loadDatabaseConfig(),
    'app-settings':   () => loadAppSettings(),
    'fixtures-rig':    () => loadFixturesRigConfig(),
    'fixture-library': () => loadTypes(),
    'gobo-sets':       () => loadGoboSetsConfig(),
    about:           () => loadAboutInfo(),
    midi:            () => { loadMidiStatus(); loadMidiMappings(); },
    companion:       () => loadCompanionExportDefaults(),
    satellites:      () => loadSatelliteConfig(),
    'event-log':     () => loadEventLog(true),
    experimental:    () => loadExperimentalConfig(),
  };
  if (loaders[tab]) loaders[tab]();
}

// ═══════════════════════════════════════════════════════════════
//  USB Devices — CRUD + Connect/Disconnect
// ═══════════════════════════════════════════════════════════════
async function loadUsbDevices() {
  const tbody = document.getElementById('usbDevicesBody');
  showLoading(tbody);
  try {
    const devices = await fetch('/api/usb-devices').then(r => r.json());
    document.getElementById('usbDeviceCount').textContent = `${devices.length} device(s)`;
    tbody.innerHTML = '';
    if (devices.length === 0) { showEmpty(tbody, 'No USB devices configured. Click "+ Add USB Device" or "Scan Hardware" to get started.'); return; }
    for (const d of devices) {
    const tr = document.createElement('tr');
    if (!d.enabled) tr.style.opacity = '0.4';
    const identifier = d.serial_number || d.description || '—';
    const vidPid = (d.source === 'usb' && d.vid && d.pid) ? ` (${d.vid}:${d.pid})` : '';
    tr.innerHTML = `
      <td><input type="checkbox" class="usb-dev-toggle" data-id="${d.id}" ${d.enabled ? 'checked' : ''} style="accent-color:var(--accent);width:16px;height:16px;cursor:pointer"></td>
      <td>${esc(d.label || '—')}</td>
      <td><span class="sub-cat ${d.source === 'ftdi' ? 'transport' : 'soundswitch'}">${d.source === 'ftdi' ? 'FTDI' : 'USB'}</span></td>
      <td style="font-family:monospace;font-size:11px">${esc(identifier)}${esc(vidPid)}</td>
      <td>${d.local_universe}</td>
      <td>${d.auto_connect ? '✓' : '—'}</td>
      <td>${d.connected
        ? '<span style="color:var(--green)">● Connected</span>'
        : '<span style="color:var(--text-dim)">○ Offline</span>'}</td>
      <td>
        ${d.connected
          ? `<button class="btn btn-danger btn-sm" onclick="disconnectUsbDevice(${d.id})">Disconnect</button>`
          : `<button class="btn btn-primary btn-sm" onclick="connectUsbDevice(${d.id})" ${!d.enabled ? 'disabled' : ''}>Connect</button>`}
        <button class="btn btn-secondary btn-sm" onclick="editUsbDevice(${d.id})">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteUsbDevice(${d.id})">Del</button>
      </td>`;
    tbody.appendChild(tr);
  }
  tbody.querySelectorAll('.usb-dev-toggle').forEach(cb => {
    cb.addEventListener('change', async () => {
      await fetch(`/api/usb-devices/${cb.dataset.id}/toggle`, { method: 'POST' });
      loadUsbDevices();
    });
  });
  } catch (e) {
    console.error('Failed to load USB devices:', e);
    showEmpty(tbody, 'Failed to load USB devices. Check the server connection.');
  }
}

window.connectUsbDevice = async function(id) {
  try {
    const res = await fetch(`/api/usb-devices/${id}/connect`, { method: 'POST' });
    const data = await res.json();
    if (data.error) alert('Connect failed: ' + data.error);
  } catch (e) {
    alert('Connect error: ' + e.message);
  }
  loadUsbDevices();
};

window.disconnectUsbDevice = async function(id) {
  await fetch(`/api/usb-devices/${id}/disconnect`, { method: 'POST' });
  loadUsbDevices();
};

window.deleteUsbDevice = async function(id) {
  if (!confirm('Delete this USB device?')) return;
  await fetch(`/api/usb-devices/${id}`, { method: 'DELETE' });
  loadUsbDevices();
};

function openUsbDeviceModal(device) {
  document.getElementById('usbDeviceModalTitle').textContent = device ? 'Edit USB Device' : 'Add USB Device';
  document.getElementById('usbDeviceEditId').value = device ? device.id : '';
  document.getElementById('usbDevLabel').value = device ? device.label : '';
  document.getElementById('usbDevSource').value = device ? device.source : 'ftdi';
  document.getElementById('usbDevSerial').value = device ? (device.serial_number || '') : '';
  document.getElementById('usbDevDescription').value = device ? (device.description || '') : '';
  document.getElementById('usbDevVid').value = device ? (device.vid || '') : '';
  document.getElementById('usbDevPid').value = device ? (device.pid || '') : '';
  document.getElementById('usbDevUniverse').value = device ? device.local_universe : 1;
  document.getElementById('usbDevRefreshRate').value = device ? device.refresh_rate : 10;
  document.getElementById('usbDevAutoConnect').checked = device ? !!device.auto_connect : true;
  toggleVidPidRow();
  document.getElementById('usbDeviceModal').classList.add('open');
}

function closeUsbDeviceModal() { document.getElementById('usbDeviceModal').classList.remove('open'); }

function toggleVidPidRow() {
  const show = document.getElementById('usbDevSource').value === 'usb';
  document.getElementById('usbDevVidPidRow').style.display = show ? '' : 'none';
}
document.getElementById('usbDevSource').addEventListener('change', toggleVidPidRow);

window.editUsbDevice = async function(id) {
  const device = await fetch(`/api/usb-devices/${id}`).then(r => r.json());
  openUsbDeviceModal(device);
};

document.getElementById('btnAddUsbDevice').addEventListener('click', () => openUsbDeviceModal(null));

document.getElementById('btnSaveUsbDevice').addEventListener('click', async () => {
  const id = document.getElementById('usbDeviceEditId').value;
  const body = {
    label: document.getElementById('usbDevLabel').value,
    source: document.getElementById('usbDevSource').value,
    serial_number: document.getElementById('usbDevSerial').value,
    description: document.getElementById('usbDevDescription').value,
    vid: document.getElementById('usbDevVid').value,
    pid: document.getElementById('usbDevPid').value,
    local_universe: parseInt(document.getElementById('usbDevUniverse').value) || 1,
    refresh_rate: parseInt(document.getElementById('usbDevRefreshRate').value) || 10,
    auto_connect: document.getElementById('usbDevAutoConnect').checked ? 1 : 0,
  };
  try {
    const url = id ? `/api/usb-devices/${id}` : '/api/usb-devices';
    const method = id ? 'PUT' : 'POST';
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json();
    if (data.error) { alert(data.error); return; }
    closeUsbDeviceModal();
    loadUsbDevices();
  } catch (e) {
    alert('Save failed: ' + e.message);
  }
});

// ═══════════════════════════════════════════════════════════════
//  USB Scan
// ═══════════════════════════════════════════════════════════════
document.getElementById('btnScanUsb').addEventListener('click', async () => {
  const btn = document.getElementById('btnScanUsb');
  btn.innerHTML = '&#8987; Scanning...'; btn.disabled = true;
  try {
    const result = await fetch('/api/serial-ports').then(r => r.json());
    const ftdi = result.ftdi || [];
    const usb  = result.usb  || [];
    const dmxUsb = usb.filter(d => d.isDmxRelated);
    const tbody = document.getElementById('usbScanBody');
    tbody.innerHTML = '';
    const section = document.getElementById('usbScanResults');
    section.style.display = 'block';
    const total = ftdi.length + dmxUsb.length;
    document.getElementById('usbScanSummary').innerHTML = total === 0
      ? '<span style="color:var(--amber)">No DMX-capable USB devices found. Is your adapter plugged in?</span>'
      : `Found ${total} device(s). Click <strong>+ Add</strong> to save a device for use.`;
    for (const d of ftdi) {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><span class="sub-cat transport">FTDI</span></td>
        <td>${esc(d.description || '—')}</td>
        <td style="font-family:monospace;font-size:11px">${esc(d.serial_number || '—')}</td>
        <td>—</td>
        <td><button class="btn btn-primary btn-sm" onclick='addScannedDevice(${JSON.stringify({ source:"ftdi", label:d.description||"FTDI Device", serial_number:d.serial_number||"", description:d.description||"" })})'>+ Add</button></td>`;
      tbody.appendChild(tr);
    }
    for (const d of dmxUsb) {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><span class="sub-cat soundswitch">USB</span></td>
        <td>${esc(d.product || d.manufacturer || '—')}</td>
        <td style="font-family:monospace;font-size:11px">${esc(d.serial_number || '—')}</td>
        <td style="font-family:monospace;font-size:11px">${esc(d.vid)}:${esc(d.pid)}</td>
        <td><button class="btn btn-primary btn-sm" onclick='addScannedDevice(${JSON.stringify({ source:"usb", label:d.product||"USB DMX Device", serial_number:d.serial_number||"", vid:d.vid, pid:d.pid })})'>+ Add</button></td>`;
      tbody.appendChild(tr);
    }
  } catch (e) {
    document.getElementById('usbScanResults').style.display = 'block';
    document.getElementById('usbScanSummary').innerHTML = `<span style="color:var(--danger)">Scan failed: ${e.message}</span>`;
  }
  setTimeout(() => { btn.innerHTML = '&#128269; Scan Hardware'; btn.disabled = false; }, 1000);
});

window.addScannedDevice = function(preset) {
  openUsbDeviceModal({ id: null, label: preset.label, source: preset.source,
    serial_number: preset.serial_number || '', description: preset.description || '',
    vid: preset.vid || '', pid: preset.pid || '',
    local_universe: 1, refresh_rate: 10, auto_connect: 1 });
};

// ═══════════════════════════════════════════════════════════════
//  Sequencer Config
// ═══════════════════════════════════════════════════════════════
async function refreshStaleSequenceSummary() {
  const summaryEl = document.getElementById('cfgStaleSeqSummary');
  const btn = document.getElementById('btnRegenerateStaleSeqs');
  if (!summaryEl || !btn) return;
  try {
    const data = await fetch('/api/sequences/stale-summary').then(r => r.json());
    const n = data.count || 0;
    summaryEl.textContent = n === 0
      ? 'All linked sequences include the current fixture rig.'
      : `${n} linked sequence(s) are missing fixtures added since they were generated.`;
    btn.disabled = n === 0;
  } catch {
    summaryEl.textContent = 'Could not load outdated sequence count.';
    btn.disabled = true;
  }
}

async function loadSequencerConfig() {
  const config = await fetch('/api/config').then(r => r.json());
  document.getElementById('cfgSeqAutoLoad').checked = config.seq_auto_load === '1';
  document.getElementById('cfgSeqAutoPlay').checked = config.seq_auto_play === '1';
  document.getElementById('cfgSeqAutoUnload').checked = config.seq_auto_unload === '1';
  document.getElementById('cfgSeqAutoGenerate').checked = config.seq_auto_generate === '1';
  const staleChk = document.getElementById('cfgSeqAutoRegenerateStale');
  if (staleChk) staleChk.checked = config.seq_auto_regenerate_stale === '1';
  document.getElementById('cfgSeqNoStrobes').checked = config.seq_no_strobes === '1';
  const cfgSeqNoMirrorSpin = document.getElementById('cfgSeqNoMirrorSpin');
  if (cfgSeqNoMirrorSpin) cfgSeqNoMirrorSpin.checked = config.seq_no_mirror_spin === '1';
  document.getElementById('cfgSeqNoStems').checked = config.seq_no_stems === '1';
  document.getElementById('cfgSeqCrossfaderGating').checked = config.seq_crossfader_gating === '1';
  document.getElementById('cfgSeqCrossfaderMode').value = config.seq_crossfader_mode || 'gate';
  const dualEx = document.getElementById('cfgSeqDualDeckExclusive');
  if (dualEx) dualEx.checked = config.seq_dual_deck_exclusive !== '0';
  document.getElementById('cfgSeqDeckFaderDimmer').checked = config.seq_deck_fader_dimmer === '1';
  document.getElementById('cfgSeqEndAction').value = config.seq_end_action || 'none';
  const cfgSeqPauseAction = document.getElementById('cfgSeqPauseAction');
  if (cfgSeqPauseAction) cfgSeqPauseAction.value = config.seq_pause_action || 'hold';
  const seqs = await fetch('/api/sequences').then(r => r.json());
  const linked = seqs.filter(s => s.track_id);
  const tbody = document.getElementById('linkedSeqBody');
  tbody.innerHTML = '';
  for (const s of linked) {
    const dur = s.duration_ms > 0 ? (s.duration_ms / 1000).toFixed(1) + 's' : '—';
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${esc(s.name)}</td>
      <td>${esc(s.track_title || '—')}</td>
      <td>${esc(s.track_author || '—')}</td>
      <td style="font-size:11px;color:var(--text-dim);max-width:400px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(s.track_filepath || '')}">${esc(s.track_filepath || '—')}</td>
      <td>${dur}</td>
      <td>${s.cue_count || 0}</td>`;
    tbody.appendChild(tr);
  }
  document.getElementById('linkedSeqCount').textContent = `${linked.length} sequence(s) linked to tracks`;
  await refreshStaleSequenceSummary();
}

const btnRegenerateStaleSeqs = document.getElementById('btnRegenerateStaleSeqs');
if (btnRegenerateStaleSeqs) {
  btnRegenerateStaleSeqs.addEventListener('click', async () => {
    const statusEl = document.getElementById('cfgStaleSeqRegenStatus');
    btnRegenerateStaleSeqs.disabled = true;
    if (statusEl) statusEl.textContent = 'Starting…';
    try {
      const res = await fetch('/api/sequences/regenerate-stale', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ all: true }),
      });
      const data = await res.json();
      if (statusEl) {
        statusEl.textContent = data.message || (data.status === 'started'
          ? `Regenerating ${data.count} track(s) in the background…`
          : 'Done.');
      }
    } catch (e) {
      if (statusEl) statusEl.textContent = 'Failed to start regeneration.';
      btnRegenerateStaleSeqs.disabled = false;
    }
  });
}

document.getElementById('btnSaveSeqConfig').addEventListener('click', () => {
  saveConfigBatch([
    ['seq_auto_load', document.getElementById('cfgSeqAutoLoad').checked ? '1' : '0'],
    ['seq_auto_play', document.getElementById('cfgSeqAutoPlay').checked ? '1' : '0'],
    ['seq_auto_unload', document.getElementById('cfgSeqAutoUnload').checked ? '1' : '0'],
    ['seq_auto_generate', document.getElementById('cfgSeqAutoGenerate').checked ? '1' : '0'],
    ['seq_auto_regenerate_stale', document.getElementById('cfgSeqAutoRegenerateStale')?.checked ? '1' : '0'],
    ['seq_no_strobes', document.getElementById('cfgSeqNoStrobes').checked ? '1' : '0'],
    ['seq_no_mirror_spin', document.getElementById('cfgSeqNoMirrorSpin')?.checked ? '1' : '0'],
    ['seq_no_stems', document.getElementById('cfgSeqNoStems').checked ? '1' : '0'],
    ['seq_crossfader_gating', document.getElementById('cfgSeqCrossfaderGating').checked ? '1' : '0'],
    ['seq_crossfader_mode', document.getElementById('cfgSeqCrossfaderMode').value],
    ['seq_dual_deck_exclusive', document.getElementById('cfgSeqDualDeckExclusive')?.checked !== false ? '1' : '0'],
    ['seq_deck_fader_dimmer', document.getElementById('cfgSeqDeckFaderDimmer').checked ? '1' : '0'],
    ['seq_end_action', document.getElementById('cfgSeqEndAction').value],
    ['seq_pause_action', document.getElementById('cfgSeqPauseAction')?.value || 'hold'],
  ], 'btnSaveSeqConfig');
});

// ═══════════════════════════════════════════════════════════════
//  Generator Config
// ═══════════════════════════════════════════════════════════════
let genConfig = {};
const GEN_SECS = ['intro','verse','chorus','bridge','breakdown','buildup','drop','outro'];
const GEN_REG_FX = ['pulse','rainbow','strobe','color_fade','chase','comet','scanner','buildup','sparkle','color_wave','fire'];
const GEN_CELL_FX = ['chase','comet','scanner','buildup','segments','ripple','cell_strobe','gradient','sparkle','color_wave','fire','checker','matrix_alternate','diagonal','plasma','rain','fill_rows'];
const GEN_CELL_PATS = ['fill_sweep','color_wave','breathe','chase_slow','alternate','chase','scatter','all_flash','build_reveal','chase_accel','chase_fast','scatter_strobe','alternate_fast'];
const GEN_RAW = {};
let genActivePal = null;

function _r2h(c){return '#'+[c.r||0,c.g||0,c.b||0].map(v=>Math.max(0,Math.min(255,v)).toString(16).padStart(2,'0')).join('');}
function _h2r(h){const m=h.match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);return m?{r:parseInt(m[1],16),g:parseInt(m[2],16),b:parseInt(m[3],16)}:{r:0,g:0,b:0};}

async function loadGeneratorConfig() {
  try { genConfig = await fetch('/api/generator-config').then(r => r.json()); } catch(e) { console.warn('gen config load failed',e); genConfig = {}; }
  renderGeneratorConfig();
  loadTemplates();
}

function renderGeneratorConfig() {
  const sd = genConfig.gen_speed_dmx || {slow:200,medium:140,fast:40};
  document.getElementById('genSpeedSlow').value = sd.slow||200;
  document.getElementById('genSpeedMedium').value = sd.medium||140;
  document.getElementById('genSpeedFast').value = sd.fast||40;
  if(!GEN_RAW['genColorPalettesEditor']) renderPaletteEditor();
  if(!GEN_RAW['genSectionStylesEditor']) renderSectionStylesEditor();
  if(!GEN_RAW['genGenrePresetsEditor']) renderGenrePresetsEditor();
  if(!GEN_RAW['genMovementStylesEditor']) renderMovementStylesEditor();
  if(!GEN_RAW['genGenreAliasesEditor']) renderGenreAliasesEditor();
  if(!GEN_RAW['genSectionEffectsEditor']) renderSectionEffectsEditor();
  if(!GEN_RAW['genCellPatternsEditor']) renderCellPatternsEditor();
  if(!GEN_RAW['genFixtureIntensityEditor']) renderFixtureIntensityEditor();
}

// ─── Raw JSON Toggle ───
document.querySelectorAll('.gen-json-toggle').forEach(btn => {
  btn.addEventListener('click', () => {
    const eid = btn.dataset.editor, key = btn.dataset.key;
    const editor = document.getElementById(eid);
    const raw = document.getElementById(eid.replace('Editor','Raw'));
    if (GEN_RAW[eid]) {
      try { genConfig[key] = JSON.parse(raw.value); } catch(e) { alert('Invalid JSON — fix before switching back.'); return; }
      editor.style.display = ''; raw.style.display = 'none';
      btn.classList.remove('active'); GEN_RAW[eid] = false;
      renderGeneratorConfig();
    } else {
      raw.value = JSON.stringify(genConfig[key], null, 2);
      editor.style.display = 'none'; raw.style.display = '';
      btn.classList.add('active'); GEN_RAW[eid] = true;
    }
  });
});

// ─── Color Palettes Editor ───
function renderPaletteEditor() {
  const c = document.getElementById('genColorPalettesEditor');
  const pals = genConfig.gen_color_palettes || {};
  const keys = Object.keys(pals);
  if (!genActivePal || !pals[genActivePal]) genActivePal = keys[0] || null;
  let h = '<div class="gen-tabs">';
  for (const k of keys) h += `<button class="gen-tab${k===genActivePal?' active':''}" data-gp="${k}">${esc(pals[k].label||k)}</button>`;
  h += '<button class="gen-tab" id="genAddPalBtn" style="color:var(--green)" title="Add new palette">+</button></div>';
  if (genActivePal && pals[genActivePal]) {
    const pal = pals[genActivePal];
    h += '<div class="gen-pal-actions"><label style="font-size:10px;color:var(--text-dim)">Label:</label><input type="text" id="genPalLabel" value="'+esc(pal.label||genActivePal)+'">';
    h += '<button class="btn btn-sm" id="genDelPalBtn" style="font-size:10px;color:var(--danger);border:1px solid var(--danger);padding:2px 8px" title="Delete palette">Delete</button>';
    h += '<button class="btn btn-sm" id="genDupPalBtn" style="font-size:10px;padding:2px 8px" title="Duplicate palette">Duplicate</button></div>';
    h += '<div class="gen-section-rows">';
    for (const sec of GEN_SECS) {
      const pairs = pal[sec] || [];
      h += '<div class="gen-section-row"><span class="gen-section-label">'+sec+'</span><div class="gen-swatch-pairs">';
      for (let i = 0; i < pairs.length; i++) {
        const [c1,c2] = pairs[i];
        h += '<div class="gen-swatch-pair">';
        h += '<div class="gen-swatch" style="background:'+_r2h(c1)+'"><input type="color" value="'+_r2h(c1)+'" data-s="'+sec+'" data-i="'+i+'" data-c="0"></div>';
        h += '<div class="gen-swatch" style="background:'+_r2h(c2)+'"><input type="color" value="'+_r2h(c2)+'" data-s="'+sec+'" data-i="'+i+'" data-c="1"></div>';
        h += '<button class="gen-pair-rm" data-s="'+sec+'" data-i="'+i+'" title="Remove">&times;</button></div>';
      }
      h += '<button class="gen-pair-add" data-s="'+sec+'" title="Add pair">+</button></div></div>';
    }
    h += '</div>';
  }
  c.innerHTML = h;
  c.querySelectorAll('.gen-tab[data-gp]').forEach(b => b.onclick = () => { genActivePal = b.dataset.gp; renderPaletteEditor(); });
  c.querySelectorAll('input[type=color]').forEach(inp => inp.addEventListener('input', e => {
    const {s,i,c:ci} = e.target.dataset;
    pals[genActivePal][s][+i][+ci] = _h2r(e.target.value);
    e.target.parentElement.style.background = e.target.value;
  }));
  c.querySelectorAll('.gen-pair-rm').forEach(b => b.onclick = () => {
    pals[genActivePal][b.dataset.s].splice(+b.dataset.i, 1); renderPaletteEditor();
  });
  c.querySelectorAll('.gen-pair-add').forEach(b => b.onclick = () => {
    if (!pals[genActivePal][b.dataset.s]) pals[genActivePal][b.dataset.s] = [];
    pals[genActivePal][b.dataset.s].push([{r:255,g:0,b:100},{r:0,g:100,b:255}]); renderPaletteEditor();
  });
  const lblInp = document.getElementById('genPalLabel');
  if (lblInp) lblInp.onchange = () => { pals[genActivePal].label = lblInp.value; renderPaletteEditor(); };
  document.getElementById('genAddPalBtn')?.addEventListener('click', () => {
    const nm = prompt('Palette key name (e.g. "mytheme"):');
    if (!nm||!nm.trim()) return;
    const k = nm.trim().toLowerCase().replace(/[^a-z0-9]+/g,'_');
    if (pals[k]) { alert('Already exists'); return; }
    pals[k] = {label:nm.trim()};
    for (const s of GEN_SECS) pals[k][s] = [[{r:255,g:0,b:100},{r:0,g:100,b:255}]];
    genActivePal = k; renderPaletteEditor();
  });
  document.getElementById('genDelPalBtn')?.addEventListener('click', () => {
    if (keys.length <= 1) { alert('Cannot delete the last palette.'); return; }
    if (!confirm('Delete palette "'+genActivePal+'"?')) return;
    delete pals[genActivePal]; genActivePal = null; renderPaletteEditor();
  });
  document.getElementById('genDupPalBtn')?.addEventListener('click', () => {
    const nm = prompt('Name for copy:', genActivePal+'_copy');
    if (!nm||!nm.trim()) return;
    const k = nm.trim().toLowerCase().replace(/[^a-z0-9]+/g,'_');
    if (pals[k]) { alert('Already exists'); return; }
    pals[k] = JSON.parse(JSON.stringify(pals[genActivePal]));
    pals[k].label = nm.trim();
    genActivePal = k; renderPaletteEditor();
  });
}

// ─── Section Styles Editor ───
function renderSectionStylesEditor() {
  const c = document.getElementById('genSectionStylesEditor');
  const styles = genConfig.gen_section_styles || {};
  let h = '<div style="overflow-x:auto"><table class="gen-table"><thead><tr>';
  h += '<th>Section</th><th>Intensity Min</th><th>Intensity Max</th><th>Beat Color</th><th>Beat Bars</th><th>Strobe %</th><th>Strobe Dur</th><th>Cues/Bars</th><th>Flags</th>';
  h += '</tr></thead><tbody>';
  for (const sec of GEN_SECS) {
    const s = styles[sec] || {};
    const intMin = (s.intensity||[0.5,0.8])[0], intMax = (s.intensity||[0.5,0.8])[1];
    h += '<tr><td class="gen-row-label">'+sec+'</td>';
    h += '<td><input type="number" step="0.05" min="0" max="1" value="'+intMin+'" data-s="'+sec+'" data-f="intMin"></td>';
    h += '<td><input type="number" step="0.05" min="0" max="1" value="'+intMax+'" data-s="'+sec+'" data-f="intMax"></td>';
    h += '<td><input type="checkbox" data-s="'+sec+'" data-f="beatColorChange"'+(s.beatColorChange?' checked':'')+'></td>';
    h += '<td><input type="number" step="0.5" min="0.25" max="8" value="'+(s.beatColorBars||'')+'" data-s="'+sec+'" data-f="beatColorBars" style="width:48px" placeholder="—"></td>';
    h += '<td><input type="range" min="0" max="1" step="0.05" value="'+(s.strobeChance||0)+'" data-s="'+sec+'" data-f="strobeChance"><span class="gen-range-val">'+Math.round((s.strobeChance||0)*100)+'%</span></td>';
    h += '<td><input type="number" step="0.25" min="0" max="4" value="'+(s.strobeDurationBeats||'')+'" data-s="'+sec+'" data-f="strobeDurationBeats" style="width:48px" placeholder="—"></td>';
    h += '<td><input type="number" step="0.5" min="0.25" max="16" value="'+(s.cuePerBars||2)+'" data-s="'+sec+'" data-f="cuePerBars" style="width:48px"></td>';
    h += '<td style="font-size:10px">';
    const flags = [['rampIntensity','Ramp'],['buildEnergy','Build'],['dropEnergy','Drop'],['fadeOut','Fade']];
    for (const [fk,fl] of flags) {
      h += '<label style="display:inline-flex;align-items:center;gap:2px;margin-right:6px;cursor:pointer"><input type="checkbox" data-s="'+sec+'" data-f="'+fk+'"'+(s[fk]?' checked':'')+' style="width:12px;height:12px">'+fl+'</label>';
    }
    h += '</td></tr>';
  }
  h += '</tbody></table></div>';
  c.innerHTML = h;
  c.querySelectorAll('input').forEach(inp => inp.addEventListener('change', () => {
    const sec = inp.dataset.s, f = inp.dataset.f;
    if (!styles[sec]) styles[sec] = {};
    if (f === 'intMin') { if(!styles[sec].intensity) styles[sec].intensity=[0.5,0.8]; styles[sec].intensity[0] = parseFloat(inp.value)||0; }
    else if (f === 'intMax') { if(!styles[sec].intensity) styles[sec].intensity=[0.5,0.8]; styles[sec].intensity[1] = parseFloat(inp.value)||0; }
    else if (inp.type === 'checkbox') styles[sec][f] = inp.checked;
    else if (inp.type === 'range') { styles[sec][f] = parseFloat(inp.value)||0; inp.nextElementSibling.textContent = Math.round(inp.value*100)+'%'; }
    else { const v = parseFloat(inp.value); if (!isNaN(v) && v > 0) styles[sec][f] = v; else delete styles[sec][f]; }
  }));
  c.querySelectorAll('input[type=range]').forEach(inp => inp.addEventListener('input', () => {
    inp.nextElementSibling.textContent = Math.round(inp.value*100)+'%';
  }));
}

// ─── Genre Presets Editor ───
function renderGenrePresetsEditor() {
  const c = document.getElementById('genGenrePresetsEditor');
  const presets = genConfig.gen_genre_presets || {};
  const palKeys = Object.keys(genConfig.gen_color_palettes || {});
  let h = '<div style="overflow-x:auto"><table class="gen-table"><thead><tr>';
  h += '<th>Genre</th><th>Intensity</th><th>Strobes</th><th>Cue Dens.</th><th>Beat Color</th><th>Rig Wide</th><th>Flash</th><th>Accent</th><th>Palette</th>';
  h += '</tr></thead><tbody>';
  for (const [key, p] of Object.entries(presets)) {
    h += '<tr><td class="gen-row-label" title="'+key+'">'+(p.label||key)+'</td>';
    const sliders = [['intensityMult',0,2],['strobeMult',0,3],['cueDensityMult',0,2],['beatColorMult',0,4],['rigWideMult',0,2]];
    for (const [fk,mn,mx] of sliders) {
      const v = p[fk]!=null?p[fk]:1;
      h += '<td><input type="range" min="'+mn+'" max="'+mx+'" step="0.05" value="'+v+'" data-g="'+key+'" data-f="'+fk+'"><span class="gen-range-val">'+v.toFixed(1)+'</span></td>';
    }
    h += '<td><input type="checkbox" data-g="'+key+'" data-f="flashOnSection"'+(p.flashOnSection?' checked':'')+'></td>';
    h += '<td><input type="checkbox" data-g="'+key+'" data-f="accentPulses"'+(p.accentPulses?' checked':'')+'></td>';
    h += '<td><select data-g="'+key+'" data-f="preferredPalette"><option value="">(auto)</option>';
    for (const pk of palKeys) h += '<option value="'+pk+'"'+(p.preferredPalette===pk?' selected':'')+'>'+pk+'</option>';
    h += '</select></td></tr>';
  }
  h += '</tbody></table></div>';
  c.innerHTML = h;
  c.querySelectorAll('input[type=range]').forEach(inp => {
    const upd = () => { inp.nextElementSibling.textContent = parseFloat(inp.value).toFixed(1); };
    inp.addEventListener('input', upd);
    inp.addEventListener('change', () => { presets[inp.dataset.g][inp.dataset.f] = parseFloat(inp.value); });
  });
  c.querySelectorAll('input[type=checkbox]').forEach(inp => inp.addEventListener('change', () => { presets[inp.dataset.g][inp.dataset.f] = inp.checked; }));
  c.querySelectorAll('select').forEach(sel => sel.addEventListener('change', () => { presets[sel.dataset.g][sel.dataset.f] = sel.value||null; }));
}

// ─── Movement Styles Editor ───
function renderMovementStylesEditor() {
  const c = document.getElementById('genMovementStylesEditor');
  const mv = genConfig.gen_movement_styles || {};
  let h = '<table class="gen-table"><thead><tr><th>Section</th><th>Bars/Move</th><th>Range</th><th>Speed</th></tr></thead><tbody>';
  for (const sec of GEN_SECS) {
    const s = mv[sec] || {};
    h += '<tr><td class="gen-row-label">'+sec+'</td>';
    h += '<td><input type="number" step="0.5" min="0.25" max="16" value="'+(s.barsPerMove||2)+'" data-s="'+sec+'" data-f="barsPerMove"></td>';
    h += '<td><input type="range" min="0" max="1" step="0.05" value="'+(s.range||0.5)+'" data-s="'+sec+'" data-f="range"><span class="gen-range-val">'+(s.range||0.5).toFixed(1)+'</span></td>';
    h += '<td><select data-s="'+sec+'" data-f="speed"><option value="slow"'+(s.speed==='slow'?' selected':'')+'>Slow</option><option value="medium"'+(s.speed==='medium'?' selected':'')+'>Medium</option><option value="fast"'+(s.speed==='fast'?' selected':'')+'>Fast</option></select></td>';
    h += '</tr>';
  }
  h += '</tbody></table>';
  c.innerHTML = h;
  c.querySelectorAll('input[type=number]').forEach(inp => inp.addEventListener('change', () => {
    if(!mv[inp.dataset.s]) mv[inp.dataset.s]={};
    mv[inp.dataset.s][inp.dataset.f] = parseFloat(inp.value)||1;
  }));
  c.querySelectorAll('input[type=range]').forEach(inp => {
    inp.addEventListener('input', () => { inp.nextElementSibling.textContent = parseFloat(inp.value).toFixed(1); });
    inp.addEventListener('change', () => { if(!mv[inp.dataset.s]) mv[inp.dataset.s]={}; mv[inp.dataset.s][inp.dataset.f] = parseFloat(inp.value); });
  });
  c.querySelectorAll('select').forEach(sel => sel.addEventListener('change', () => { if(!mv[sel.dataset.s]) mv[sel.dataset.s]={}; mv[sel.dataset.s][sel.dataset.f] = sel.value; }));
}

// ─── Genre Aliases Editor ───
function renderGenreAliasesEditor() {
  const c = document.getElementById('genGenreAliasesEditor');
  const aliases = genConfig.gen_genre_aliases || {};
  const presetKeys = Object.keys(genConfig.gen_genre_presets || {});
  const entries = Object.entries(aliases).sort((a,b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
  let h = '<div class="gen-alias-grid">';
  h += '<span style="font-size:9px;color:var(--text-dim);text-transform:uppercase;letter-spacing:.5px">Genre String</span><span></span><span style="font-size:9px;color:var(--text-dim);text-transform:uppercase;letter-spacing:.5px">Maps To</span><span></span>';
  for (const [alias, preset] of entries) {
    h += '<input type="text" value="'+esc(alias)+'" data-orig="'+esc(alias)+'" class="ga-key">';
    h += '<span style="color:var(--text-dim)">→</span>';
    h += '<select class="ga-val" data-alias="'+esc(alias)+'">';
    for (const pk of presetKeys) h += '<option value="'+pk+'"'+(preset===pk?' selected':'')+'>'+pk+'</option>';
    h += '</select>';
    h += '<button class="gen-pair-rm ga-del" data-alias="'+esc(alias)+'" title="Remove">&times;</button>';
  }
  h += '</div>';
  h += '<button class="btn btn-sm" id="genAddAliasBtn" style="margin-top:6px;font-size:10px;padding:2px 10px">+ Add Alias</button>';
  c.innerHTML = h;
  c.querySelectorAll('.ga-key').forEach(inp => inp.addEventListener('change', () => {
    const orig = inp.dataset.orig, nk = inp.value.trim().toLowerCase();
    if (!nk || (nk !== orig && aliases[nk])) { inp.value = orig; return; }
    const val = aliases[orig]; delete aliases[orig]; aliases[nk] = val;
    inp.dataset.orig = nk;
  }));
  c.querySelectorAll('.ga-val').forEach(sel => sel.addEventListener('change', () => { aliases[sel.dataset.alias] = sel.value; }));
  c.querySelectorAll('.ga-del').forEach(btn => btn.onclick = () => { delete aliases[btn.dataset.alias]; renderGenreAliasesEditor(); });
  document.getElementById('genAddAliasBtn')?.addEventListener('click', () => {
    const nm = prompt('Genre string to map:');
    if (!nm||!nm.trim()) return;
    const k = nm.trim().toLowerCase();
    if (aliases[k]) { alert('Already exists'); return; }
    aliases[k] = Object.keys(genConfig.gen_genre_presets||{})[0] || 'default';
    renderGenreAliasesEditor();
  });
}

// ─── Section Effects Editor ───
function renderSectionEffectsEditor() {
  const c = document.getElementById('genSectionEffectsEditor');
  const fx = genConfig.gen_section_effects || {};
  let h = '';
  for (const sec of GEN_SECS) {
    const s = fx[sec] || {regular:[],cellAware:[]};
    h += '<div class="gen-effects-sec"><span class="gen-section-label">'+sec+'</span>';
    h += '<div><span class="gen-effects-grp-label">Regular</span><div class="gen-effects-grp">';
    for (const e of GEN_REG_FX) {
      const on = (s.regular||[]).includes(e);
      h += '<span class="gen-chip'+(on?' active':'')+'" data-s="'+sec+'" data-g="regular" data-e="'+e+'">'+e.replace(/_/g,' ')+'</span>';
    }
    h += '</div><span class="gen-effects-grp-label">Cell-Aware</span><div class="gen-effects-grp">';
    for (const e of GEN_CELL_FX) {
      const on = (s.cellAware||[]).includes(e);
      h += '<span class="gen-chip'+(on?' active':'')+'" data-s="'+sec+'" data-g="cellAware" data-e="'+e+'">'+e.replace(/_/g,' ')+'</span>';
    }
    h += '</div></div></div>';
  }
  c.innerHTML = h;
  c.querySelectorAll('.gen-chip').forEach(chip => chip.onclick = () => {
    const {s:sec,g:grp,e:eff} = chip.dataset;
    if(!fx[sec]) fx[sec]={regular:[],cellAware:[]};
    if(!fx[sec][grp]) fx[sec][grp]=[];
    const arr = fx[sec][grp], idx = arr.indexOf(eff);
    if (idx >= 0) { arr.splice(idx,1); chip.classList.remove('active'); }
    else { arr.push(eff); chip.classList.add('active'); }
  });
}

// ─── Cell Patterns Editor ───
function renderCellPatternsEditor() {
  const c = document.getElementById('genCellPatternsEditor');
  const pats = genConfig.gen_cell_patterns || {};
  let h = '';
  for (const sec of GEN_SECS) {
    const arr = pats[sec] || [];
    h += '<div class="gen-effects-sec"><span class="gen-section-label">'+sec+'</span><div class="gen-effects-grp">';
    for (const p of GEN_CELL_PATS) {
      const on = arr.includes(p);
      h += '<span class="gen-chip'+(on?' active':'')+'" data-s="'+sec+'" data-p="'+p+'">'+p.replace(/_/g,' ')+'</span>';
    }
    h += '</div></div>';
  }
  c.innerHTML = h;
  c.querySelectorAll('.gen-chip').forEach(chip => chip.onclick = () => {
    const {s:sec,p:pat} = chip.dataset;
    if(!pats[sec]) pats[sec]=[];
    const idx = pats[sec].indexOf(pat);
    if (idx >= 0) { pats[sec].splice(idx,1); chip.classList.remove('active'); }
    else { pats[sec].push(pat); chip.classList.add('active'); }
  });
}

// ─── Fixture Intensity Editor ───
const _FI_ROLES = ['par','mover','led_bar','pixel_tape','multi_cell','color_wheel','mirror_ball'];
const _FI_ROLE_LABELS = { par: 'Pars', mover: 'Movers', led_bar: 'LED Bars', pixel_tape: 'Pixel Tape', multi_cell: 'Multi-Cell', color_wheel: 'Color Wheel', mirror_ball: 'Mirror / Disco Ball' };
const _FI_SECTIONS = ['intro','verse','chorus','bridge','breakdown','buildup','drop','outro'];
const _FI_SEC_COLORS = { intro:'#78909c', verse:'#42a5f5', chorus:'#ef5350', bridge:'#ab47bc', breakdown:'#26a69a', buildup:'#ffa726', drop:'#e53935', outro:'#78909c' };

function renderFixtureIntensityEditor() {
  const fi = genConfig.gen_fixture_intensity || {};
  const c = document.getElementById('genFixtureIntensityEditor');
  const sc = document.getElementById('fixtureIntensitySliders');
  if (!c || !sc) return;
  let h = '';
  for (const role of _FI_ROLES) {
    const curve = fi[role] || {};
    h += '<div style="margin-bottom:10px"><strong style="color:var(--accent)">'+_FI_ROLE_LABELS[role]+'</strong>';
    h += '<div style="display:flex;flex-wrap:wrap;gap:6px 12px;margin-top:4px">';
    for (const sec of _FI_SECTIONS) {
      const val = (curve[sec] !== undefined ? curve[sec] : 1.0);
      h += '<span style="font-size:11px;color:var(--text-dim)">'+sec+': <b style="color:'+(_FI_SEC_COLORS[sec]||'var(--text)')+'">'+val.toFixed(2)+'</b></span>';
    }
    h += '</div></div>';
  }
  c.innerHTML = h;
  let sh = '<div style="display:grid;grid-template-columns:100px repeat('+_FI_SECTIONS.length+',1fr);gap:4px 8px;font-size:11px;align-items:center">';
  sh += '<div></div>';
  for (const sec of _FI_SECTIONS) {
    sh += '<div style="text-align:center;font-weight:600;color:'+(_FI_SEC_COLORS[sec]||'var(--text)')+'">'+sec.slice(0,5)+'</div>';
  }
  for (const role of _FI_ROLES) {
    if (!fi[role]) fi[role] = {};
    sh += '<div style="font-weight:600;color:var(--accent)">'+_FI_ROLE_LABELS[role]+'</div>';
    for (const sec of _FI_SECTIONS) {
      const val = fi[role][sec] !== undefined ? fi[role][sec] : 1.0;
      const pct = Math.round(val * 100);
      sh += '<div style="display:flex;flex-direction:column;align-items:center">';
      sh += '<input type="range" min="0" max="100" value="'+pct+'" data-fi-role="'+role+'" data-fi-sec="'+sec+'" style="width:100%;accent-color:'+(_FI_SEC_COLORS[sec]||'var(--accent)')+'">';
      sh += '<span class="fi-val" data-fi-role="'+role+'" data-fi-sec="'+sec+'" style="font-size:10px;color:var(--text-dim)">'+pct+'%</span>';
      sh += '</div>';
    }
  }
  sh += '</div>';
  sc.innerHTML = sh;
  sc.querySelectorAll('input[type=range]').forEach(slider => {
    slider.addEventListener('input', () => {
      const role = slider.dataset.fiRole, sec = slider.dataset.fiSec;
      const val = parseInt(slider.value) / 100;
      if (!genConfig.gen_fixture_intensity) genConfig.gen_fixture_intensity = {};
      if (!genConfig.gen_fixture_intensity[role]) genConfig.gen_fixture_intensity[role] = {};
      genConfig.gen_fixture_intensity[role][sec] = parseFloat(val.toFixed(2));
      const lbl = sc.querySelector('span.fi-val[data-fi-role="'+role+'"][data-fi-sec="'+sec+'"]');
      if (lbl) lbl.textContent = slider.value + '%';
    });
  });
}

// ─── Save Generator Config ───
document.getElementById('btnSaveGenConfig').addEventListener('click', async () => {
  const btn = document.getElementById('btnSaveGenConfig'), orig = btn.textContent;
  try {
    const speedDmx = {
      slow: parseInt(document.getElementById('genSpeedSlow').value)||200,
      medium: parseInt(document.getElementById('genSpeedMedium').value)||140,
      fast: parseInt(document.getElementById('genSpeedFast').value)||40,
    };
    const keys = ['gen_speed_dmx','gen_color_palettes','gen_section_styles','gen_genre_presets','gen_movement_styles','gen_genre_aliases','gen_section_effects','gen_cell_patterns','gen_fixture_intensity'];
    const rawFields = {
      genColorPalettesEditor:'gen_color_palettes', genSectionStylesEditor:'gen_section_styles',
      genGenrePresetsEditor:'gen_genre_presets', genMovementStylesEditor:'gen_movement_styles',
      genGenreAliasesEditor:'gen_genre_aliases', genSectionEffectsEditor:'gen_section_effects',
      genCellPatternsEditor:'gen_cell_patterns',
      genFixtureIntensityEditor:'gen_fixture_intensity'
    };
    for (const [eid, cfgKey] of Object.entries(rawFields)) {
      if (GEN_RAW[eid]) {
        const rawEl = document.getElementById(eid.replace('Editor','Raw'));
        try { genConfig[cfgKey] = JSON.parse(rawEl.value); } catch(e) {
          btn.textContent = 'Invalid JSON: '+cfgKey; btn.style.borderColor='var(--danger)'; btn.style.color='var(--danger)';
          setTimeout(()=>{btn.textContent=orig;btn.style.borderColor='';btn.style.color='';},2500); return;
        }
      }
    }
    genConfig.gen_speed_dmx = speedDmx;
    await Promise.all(keys.map(k =>
      fetch('/api/generator-config/'+k, {method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify({value:genConfig[k]})})
    ));
    btn.textContent='Saved!'; btn.style.borderColor='var(--green)'; btn.style.color='var(--green)';
  } catch(e) {
    btn.textContent='Error!'; btn.style.borderColor='var(--danger)'; btn.style.color='var(--danger)';
  }
  setTimeout(()=>{btn.textContent=orig;btn.style.borderColor='';btn.style.color='';},1500);
});

// ─── Reset Generator Config ───
document.getElementById('btnResetGenConfig').addEventListener('click', async () => {
  if (!confirm('Reset all generator settings to factory defaults? This cannot be undone.')) return;
  const btn = document.getElementById('btnResetGenConfig'), orig = btn.textContent;
  try {
    genConfig = await fetch('/api/generator-config/reset',{method:'POST'}).then(r=>r.json());
    for (const k of Object.keys(GEN_RAW)) { GEN_RAW[k]=false; document.getElementById(k)&&(document.getElementById(k).style.display=''); const rawEl=document.getElementById(k.replace('Editor','Raw')); if(rawEl) rawEl.style.display='none'; }
    document.querySelectorAll('.gen-json-toggle').forEach(b=>b.classList.remove('active'));
    renderGeneratorConfig();
    btn.textContent='Reset!'; btn.style.borderColor='var(--green)'; btn.style.color='var(--green)';
  } catch(e) {
    btn.textContent='Error!'; btn.style.borderColor='var(--danger)'; btn.style.color='var(--danger)';
  }
  setTimeout(()=>{btn.textContent=orig;btn.style.borderColor='';btn.style.color='';},1500);
});

// ═══════════════════════════════════════════════════════════════
//  Sequence Templates
// ═══════════════════════════════════════════════════════════════
let seqTemplates = [];
let editingTplId = null;

async function loadTemplates() {
  try { seqTemplates = await fetch('/api/sequence-templates').then(r=>r.json()); } catch(e) { seqTemplates = []; }
  renderTemplatesList();
}

function renderTemplatesList() {
  const list = document.getElementById('tplList');
  document.getElementById('tplCount').textContent = seqTemplates.length + ' template(s)';
  if (seqTemplates.length === 0) {
    list.innerHTML = '<div style="color:var(--text-dim);font-size:12px;padding:8px">No templates yet. Click "+ New Template" to create one.</div>';
    return;
  }
  let h = '<table class="subs-table"><thead><tr><th>Name</th><th>Palette</th><th>Genre</th><th>Strobes</th><th>Config</th><th>Actions</th></tr></thead><tbody>';
  for (const t of seqTemplates) {
    h += '<tr>';
    h += '<td>'+(t.is_default?'<span style="color:var(--accent)">&#9733;</span> ':'')+esc(t.name)+'</td>';
    h += '<td>'+esc(t.palette||'random')+'</td>';
    h += '<td>'+esc(t.genre||'auto')+'</td>';
    h += '<td>'+(t.no_strobes?'Off':'On')+'</td>';
    h += '<td style="font-size:10px;color:var(--text-dim)">'+(t.generator_config?'Snapshot':'Global')+'</td>';
    h += '<td>';
    h += '<button class="btn btn-sm" onclick="editTemplate('+t.id+')" title="Edit">&#9998;</button> ';
    h += '<button class="btn btn-sm" onclick="setDefaultTemplate('+t.id+')" title="Set as default" style="'+(t.is_default?'color:var(--accent)':'')+'">&#9733;</button> ';
    h += '<button class="btn btn-sm" onclick="deleteTemplate('+t.id+')" title="Delete" style="color:var(--danger)">&#10006;</button>';
    h += '</td></tr>';
  }
  h += '</tbody></table>';
  list.innerHTML = h;
}

function openTplModal(tpl) {
  editingTplId = tpl ? tpl.id : null;
  document.getElementById('tplModalTitle').textContent = tpl ? 'Edit Template' : 'New Template';
  document.getElementById('tplName').value = tpl ? tpl.name : '';
  document.getElementById('tplNoStrobes').checked = tpl ? !!tpl.no_strobes : false;
  document.getElementById('tplSnapConfig').checked = !!tpl?.generator_config;
  const palSel = document.getElementById('tplPalette');
  palSel.innerHTML = '<option value="random">Random</option>';
  for (const k of Object.keys(genConfig.gen_color_palettes||{})) {
    const lbl = (genConfig.gen_color_palettes[k]||{}).label || k;
    palSel.innerHTML += '<option value="'+k+'"'+(tpl&&tpl.palette===k?' selected':'')+'>'+esc(lbl)+'</option>';
  }
  if (tpl) palSel.value = tpl.palette || 'random';
  const genSel = document.getElementById('tplGenre');
  genSel.innerHTML = '<option value="auto">Auto-detect</option>';
  for (const [k,v] of Object.entries(genConfig.gen_genre_presets||{})) {
    genSel.innerHTML += '<option value="'+k+'"'+(tpl&&tpl.genre===k?' selected':'')+'>'+esc(v.label||k)+'</option>';
  }
  if (tpl) genSel.value = tpl.genre || 'auto';
  document.getElementById('tplModal').classList.add('open');
}

document.getElementById('btnAddTemplate').addEventListener('click', () => openTplModal(null));

document.getElementById('tplSaveBtn').addEventListener('click', async () => {
  const name = document.getElementById('tplName').value.trim();
  if (!name) { alert('Name is required'); return; }
  const body = {
    name,
    palette: document.getElementById('tplPalette').value,
    genre: document.getElementById('tplGenre').value,
    no_strobes: document.getElementById('tplNoStrobes').checked,
    generator_config: document.getElementById('tplSnapConfig').checked ? genConfig : null,
  };
  const url = editingTplId ? '/api/sequence-templates/'+editingTplId : '/api/sequence-templates';
  const method = editingTplId ? 'PUT' : 'POST';
  await fetch(url, { method, headers:{'Content-Type':'application/json'}, body:JSON.stringify(body) });
  document.getElementById('tplModal').classList.remove('open');
  loadTemplates();
});

window.editTemplate = async (id) => { const t = seqTemplates.find(x=>x.id===id); if(t) openTplModal(t); };
window.deleteTemplate = async (id) => { if(!confirm('Delete this template?')) return; await fetch('/api/sequence-templates/'+id,{method:'DELETE'}); loadTemplates(); };
window.setDefaultTemplate = async (id) => { await fetch('/api/sequence-templates/'+id+'/set-default',{method:'POST',headers:{'Content-Type':'application/json'}}); loadTemplates(); };

// ═══════════════════════════════════════════════════════════════
//  Effects Library
// ═══════════════════════════════════════════════════════════════
let cfgEffects = [];
let cfgEditingEffectId = null;
let cfgEffectsFiltersBound = false;

function cfgEffectFilterLabel(s) {
  return String(s || '').replace(/_/g, ' ');
}

function getFilteredCfgEffects() {
  const q = (document.getElementById('cfgEffectFilterName')?.value || '').trim().toLowerCase();
  const cat = document.getElementById('cfgEffectFilterCategory')?.value || '';
  const type = document.getElementById('cfgEffectFilterType')?.value || '';
  const target = document.getElementById('cfgEffectFilterTarget')?.value || '';
  return cfgEffects.filter((eff) => {
    if (q) {
      const hay = `${eff.name || ''} ${eff.type || ''} ${eff.category || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (cat && (eff.category || 'color') !== cat) return false;
    if (type && eff.type !== type) return false;
    if (target && (eff.fixture_target || 'all') !== target) return false;
    return true;
  });
}

function populateCfgEffectFilterOptions() {
  const catSel = document.getElementById('cfgEffectFilterCategory');
  const typeSel = document.getElementById('cfgEffectFilterType');
  const targetSel = document.getElementById('cfgEffectFilterTarget');
  if (!catSel || !typeSel || !targetSel) return;

  const curCat = catSel.value;
  const curType = typeSel.value;
  const curTarget = targetSel.value;

  const cats = [...new Set(cfgEffects.map((e) => e.category || 'color'))].sort();
  const types = [...new Set(cfgEffects.map((e) => e.type))].sort();
  const targets = [...new Set(cfgEffects.map((e) => e.fixture_target || 'all'))].sort();

  const fillSelect = (sel, allLabel, values, current) => {
    sel.innerHTML = `<option value="">${allLabel}</option>` +
      values.map((v) => {
        const selAttr = v === current ? ' selected' : '';
        return `<option value="${esc(v)}"${selAttr}>${esc(cfgEffectFilterLabel(v))}</option>`;
      }).join('');
  };

  fillSelect(catSel, 'All categories', cats, curCat);
  fillSelect(typeSel, 'All types', types, curType);
  fillSelect(targetSel, 'All targets', targets, curTarget);
}

function bindCfgEffectsFilters() {
  if (cfgEffectsFiltersBound) return;
  cfgEffectsFiltersBound = true;
  const onFilter = () => renderCfgEffectsList();
  for (const id of ['cfgEffectFilterName', 'cfgEffectFilterCategory', 'cfgEffectFilterType', 'cfgEffectFilterTarget']) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.addEventListener('input', onFilter);
    el.addEventListener('change', onFilter);
  }
  document.getElementById('cfgEffectFilterClear')?.addEventListener('click', () => {
    const nameEl = document.getElementById('cfgEffectFilterName');
    if (nameEl) nameEl.value = '';
    for (const id of ['cfgEffectFilterCategory', 'cfgEffectFilterType', 'cfgEffectFilterTarget']) {
      const el = document.getElementById(id);
      if (el) el.value = '';
    }
    renderCfgEffectsList();
  });
}

async function loadEffectsConfig() {
  cfgEffects = await fetch('/api/effects').then(r => r.json());
  bindCfgEffectsFilters();
  populateCfgEffectFilterOptions();
  renderCfgEffectsList();
}

function renderCfgEffectsList() {
  const list = document.getElementById('cfgEffectsList');
  const countEl = document.getElementById('cfgEffectsCount');
  if (cfgEffects.length === 0) {
    if (countEl) countEl.textContent = '0 effect(s)';
    list.innerHTML = '<div style="color:var(--text-dim);font-size:12px;padding:8px">No effects yet. Click "+ New Effect" to create one.</div>';
    return;
  }
  const filtered = getFilteredCfgEffects();
  const total = cfgEffects.length;
  if (countEl) {
    countEl.textContent = filtered.length === total
      ? `${total} effect(s)`
      : `Showing ${filtered.length} of ${total}`;
  }
  if (filtered.length === 0) {
    list.innerHTML = '<div style="color:var(--text-dim);font-size:12px;padding:8px">No effects match the current filters. <button type="button" class="btn btn-sm" id="cfgEffectFilterClearInline">Clear filters</button></div>';
    document.getElementById('cfgEffectFilterClearInline')?.addEventListener('click', () => {
      document.getElementById('cfgEffectFilterClear')?.click();
    });
    return;
  }
  const TARGET_BADGE = { all: '', color: '\u{1F3A8}', moving_head: '\u{1F526}', moving_head_wash: '\u{1F526}', moving_head_spot: '\u{1F526}', multicell: '\u2593', mirror_ball: '\u{1FA9F}' };
  let html = '<table class="subs-table"><thead><tr><th>Type</th><th>Name</th><th>Target</th><th>Duration</th><th>Actions</th></tr></thead><tbody>';
  for (const eff of filtered) {
    const badge = TARGET_BADGE[eff.fixture_target] || '';
    html += `<tr>` +
      `<td><span class="eff-type ${eff.type}" style="font-size:10px;padding:2px 6px;border-radius:4px;background:var(--panel-border)">${eff.type.replace(/_/g, ' ')}</span></td>` +
      `<td>${esc(eff.name)}</td>` +
      `<td>${badge} ${(eff.fixture_target || 'all').replace(/_/g, ' ')}</td>` +
      `<td>${eff.duration_beats} beats</td>` +
      `<td>` +
      `<button class="btn btn-sm" onclick="cfgEditEffect(${eff.id})" title="Edit">&#9998;</button> ` +
      `<button class="btn btn-sm" onclick="cfgDeleteEffect(${eff.id})" title="Delete" style="color:var(--danger)">&#10006;</button>` +
      `</td></tr>`;
  }
  html += '</tbody></table>';
  list.innerHTML = html;
}

const EFFECT_EDITOR_PALETTE_TYPES = new Set([
  'rainbow', 'color_wave', 'fire',
  'rig_color_wave', 'rig_rainbow', 'rig_depth_wave',
  'sound_wave', 'sound_vu', 'sound_vu_tb', 'sound_vu_lr',
  'chase', 'comet', 'scanner', 'sparkle', 'buildup',
  'segments', 'ripple', 'cell_strobe', 'gradient',
  'checker', 'matrix_alternate', 'diagonal', 'plasma', 'rain', 'fill_rows',
]);

function cfgColorSpectrumRow(data) {
  const hasPal = data.color_mode === 'palette' && data.color_palette && data.color_palette.length >= 2;
  const mode = hasPal ? 'palette' : 'hsl';
  const palStr = (data.color_palette && data.color_palette.length)
    ? JSON.stringify(data.color_palette) : '';
  return `<div class="form-group" style="margin-top:10px;border-top:1px solid var(--panel-border);padding-top:10px">
    <label>Color spectrum</label>
    <select id="effColorMode">
      <option value="hsl" ${mode === 'hsl' ? 'selected' : ''}>Full rainbow (HSL)</option>
      <option value="palette" ${mode === 'palette' ? 'selected' : ''}>Custom palette (blend stops)</option>
    </select>
    <p class="config-desc" style="font-size:11px;margin:6px 0 4px">Custom: JSON array of hex colors, e.g. <code>["#ff0080","#7928ca","#0070f3"]</code></p>
    <textarea id="effColorPaletteJson" rows="2" style="width:100%;font-family:ui-monospace,monospace;font-size:11px" placeholder='["#e94560","#f39c12","#27ae60"]'>${palStr.replace(/&/g,'&amp;').replace(/</g,'&lt;')}</textarea>
  </div>`;
}

function cfgReadPaletteFromForm() {
  const modeEl = document.getElementById('effColorMode');
  if (!modeEl) return null;
  const mode = modeEl.value;
  const raw = (document.getElementById('effColorPaletteJson') && document.getElementById('effColorPaletteJson').value || '').trim();
  if (mode === 'hsl' || !raw) return { color_mode: 'hsl' };
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr) || arr.length < 2) return { color_mode: 'hsl' };
    return { color_mode: 'palette', color_palette: arr };
  } catch (e) {
    return { color_mode: 'hsl' };
  }
}

function cfgMergePaletteFields(type, o) {
  o = o && typeof o === 'object' ? { ...o } : {};
  if (!EFFECT_EDITOR_PALETTE_TYPES.has(type)) return o;
  const p = cfgReadPaletteFromForm();
  if (!p) return o;
  if (p.color_mode === 'palette' && p.color_palette && p.color_palette.length >= 2) {
    o.color_mode = 'palette';
    o.color_palette = p.color_palette;
  } else {
    o.color_mode = 'hsl';
    delete o.color_palette;
  }
  return o;
}

function cfgOpenEffectModal(eff) {
  cfgEditingEffectId = eff ? eff.id : null;
  document.getElementById('effectModalTitle').textContent = eff ? 'Edit Effect' : 'New Effect';
  document.getElementById('effName').value = eff ? eff.name : '';
  document.getElementById('effType').value = eff ? eff.type : 'pulse';
  document.getElementById('effCategory').value = eff ? (eff.category || 'color') : 'color';
  document.getElementById('effFixtureTarget').value = eff ? (eff.fixture_target || 'all') : 'all';
  document.getElementById('effDurBeats').value = eff ? eff.duration_beats : 4;
  cfgRenderEffectParams(eff ? eff.type : 'pulse', eff ? eff.effect_data : {});
  document.getElementById('effectModal').classList.add('open');
}

function cfgRenderEffectParams(type, data) {
  const area = document.getElementById('effParamsArea');
  let html = '';
  const cellRow = (d) => `<div class="form-group"><label>Channels per Cell</label>` +
    `<input type="number" id="effParamCpp" value="${d.channels_per_cell || 3}" min="1" max="20" step="1"></div>`;

  if (type === 'pulse') {
    html = `<div class="form-group"><label>Frequency (cycles per duration)</label><input type="number" id="effParamFreq" value="${data.frequency || 1}" min="0.1" step="0.1"></div>`;
  } else if (type === 'rainbow') {
    html = `<div class="form-group"><label>Hue Cycles</label><input type="number" id="effParamCycles" value="${data.cycles || 1}" min="0.25" step="0.25"></div>`;
  } else if (type === 'strobe') {
    html = `<div class="form-group"><label>Strobe Frequency (Hz)</label><input type="number" id="effParamFreq" value="${data.frequency || 10}" min="1" max="50" step="1"></div>`;
  } else if (type === 'color_fade') {
    const sc = data.start_color || { red: 255, green: 0, blue: 0 };
    const ec = data.end_color || { red: 0, green: 0, blue: 255 };
    const startHex = '#' + [sc.red, sc.green, sc.blue].map(v => (v||0).toString(16).padStart(2,'0')).join('');
    const endHex = '#' + [ec.red, ec.green, ec.blue].map(v => (v||0).toString(16).padStart(2,'0')).join('');
    html = `<div class="form-row"><div class="form-group"><label>Start Color</label><input type="color" id="effParamStartColor" value="${startHex}"></div>` +
      `<div class="form-group"><label>End Color</label><input type="color" id="effParamEndColor" value="${endHex}"></div></div>`;
  } else if (type === 'chase') {
    html = `<div class="form-row"><div class="form-group"><label>Direction</label><select id="effParamDir">` +
      `<option value="left" ${data.direction==='left'?'selected':''}>Left \u2192 Right</option><option value="right" ${data.direction==='right'?'selected':''}>Right \u2192 Left</option>` +
      `<option value="bounce" ${data.direction==='bounce'?'selected':''}>Bounce</option><option value="center" ${data.direction==='center'?'selected':''}>Center Out</option>` +
      `<option value="outside" ${data.direction==='outside'?'selected':''}>Outside In</option></select></div>` +
      `<div class="form-group"><label>Speed (cycles)</label><input type="number" id="effParamSpeed" value="${data.speed||1}" min="0.1" max="20" step="0.1"></div></div>` +
      `<div class="form-row"><div class="form-group"><label>Width (cells)</label><input type="number" id="effParamWidth" value="${data.width||3}" min="1" max="50" step="1"></div>` +
      `<div class="form-group"><label>Tail (cells)</label><input type="number" id="effParamTail" value="${data.tail||0}" min="0" max="50" step="1"></div></div>` +
      `<div class="form-row">${cellRow(data)}</div>`;
  } else if (type === 'comet') {
    html = `<div class="form-row"><div class="form-group"><label>Direction</label><select id="effParamDir">` +
      `<option value="left" ${data.direction==='left'?'selected':''}>Left \u2192 Right</option><option value="right" ${data.direction==='right'?'selected':''}>Right \u2192 Left</option>` +
      `</select></div><div class="form-group"><label>Speed (cycles)</label><input type="number" id="effParamSpeed" value="${data.speed||1}" min="0.1" max="20" step="0.1"></div></div>` +
      `<div class="form-row"><div class="form-group"><label>Tail Length (cells)</label><input type="number" id="effParamTail" value="${data.tail||10}" min="1" max="50" step="1"></div>${cellRow(data)}</div>`;
  } else if (type === 'scanner') {
    html = `<div class="form-row"><div class="form-group"><label>Speed (cycles)</label><input type="number" id="effParamSpeed" value="${data.speed||1}" min="0.1" max="20" step="0.1"></div>` +
      `<div class="form-group"><label>Width (cells)</label><input type="number" id="effParamWidth" value="${data.width||1}" min="1" max="50" step="1"></div></div>` +
      `<div class="form-row"><div class="form-group"><label>Tail (cells)</label><input type="number" id="effParamTail" value="${data.tail||5}" min="0" max="50" step="1"></div>${cellRow(data)}</div>`;
  } else if (type === 'sparkle') {
    html = `<div class="form-row"><div class="form-group"><label>Density (0-1)</label><input type="number" id="effParamDensity" value="${data.density||0.1}" min="0.01" max="1" step="0.01"></div>` +
      `<div class="form-group"><label>Fade Speed</label><input type="number" id="effParamFadeSpd" value="${data.fade_speed||6}" min="1" max="20" step="1"></div></div>` +
      `<div class="form-row">${cellRow(data)}</div>`;
  } else if (type === 'color_wave') {
    html = `<div class="form-row"><div class="form-group"><label>Wavelength (cells)</label><input type="number" id="effParamWavelength" value="${data.wavelength||20}" min="2" max="200" step="1"></div>` +
      `<div class="form-group"><label>Speed (cycles)</label><input type="number" id="effParamSpeed" value="${data.speed||1}" min="0.1" max="10" step="0.1"></div></div>` +
      `<div class="form-row">${cellRow(data)}</div>`;
  } else if (type === 'fire') {
    html = `<div class="form-row"><div class="form-group"><label>Intensity (0-1)</label><input type="number" id="effParamIntensity" value="${data.intensity||0.8}" min="0.1" max="1" step="0.05"></div>` +
      `<div class="form-group"><label>Cooling (0-1)</label><input type="number" id="effParamCooling" value="${data.cooling||0.3}" min="0" max="1" step="0.05"></div></div>` +
      `<div class="form-row">${cellRow(data)}</div>`;
  } else if (type === 'buildup') {
    html = `<div class="form-row"><div class="form-group"><label>Direction</label><select id="effParamDir">` +
      `<option value="left" ${data.direction==='left'?'selected':''}>Left \u2192 Right</option><option value="right" ${data.direction==='right'?'selected':''}>Right \u2192 Left</option>` +
      `<option value="center" ${data.direction==='center'?'selected':''}>Center Out</option></select></div>${cellRow(data)}</div>`;
  } else if (type === 'pan_sweep' || type === 'tilt_sweep') {
    html = `<div class="form-row"><div class="form-group"><label>Speed (cycles)</label><input type="number" id="effParamSpeed" value="${data.speed||1}" min="0.1" max="20" step="0.1"></div>` +
      `<div class="form-group"><label>Range (0-1)</label><input type="number" id="effParamRange" value="${data.range||1}" min="0.05" max="1" step="0.05"></div></div>`;
  } else if (type === 'circle' || type === 'figure_eight') {
    html = `<div class="form-row"><div class="form-group"><label>Speed (cycles)</label><input type="number" id="effParamSpeed" value="${data.speed||1}" min="0.1" max="20" step="0.1"></div>` +
      `<div class="form-group"><label>Size (0-1)</label><input type="number" id="effParamSize" value="${data.size||0.5}" min="0.05" max="1" step="0.05"></div></div>`;
  } else if (type === 'random_move') {
    html = `<div class="form-row"><div class="form-group"><label>Speed</label><input type="number" id="effParamSpeed" value="${data.speed||1}" min="0.1" max="10" step="0.1"></div>` +
      `<div class="form-group"><label>Range (0-1)</label><input type="number" id="effParamRange" value="${data.range||0.5}" min="0.05" max="1" step="0.05"></div></div>` +
      `<div class="form-row"><div class="form-group"><label>Smoothing (0-1)</label><input type="number" id="effParamSmoothing" value="${data.smoothing||0.3}" min="0" max="1" step="0.05"></div></div>`;
  } else if (type === 'fan') {
    html = `<div class="form-row"><div class="form-group"><label>Speed</label><input type="number" id="effParamSpeed" value="${data.speed||0.5}" min="0.1" max="10" step="0.1"></div>` +
      `<div class="form-group"><label>Spread (0-1)</label><input type="number" id="effParamSpread" value="${data.spread||1}" min="0.1" max="1" step="0.05"></div></div>`;
  } else if (type === 'nod') {
    html = `<div class="form-row"><div class="form-group"><label>Axis</label><select id="effParamAxis">` +
      `<option value="tilt" ${(data.axis||'tilt')==='tilt'?'selected':''}>Tilt (Nod)</option><option value="pan" ${data.axis==='pan'?'selected':''}>Pan (Shake)</option></select></div>` +
      `<div class="form-group"><label>Speed</label><input type="number" id="effParamSpeed" value="${data.speed||2}" min="0.1" max="20" step="0.1"></div></div>` +
      `<div class="form-row"><div class="form-group"><label>Range (0-1)</label><input type="number" id="effParamRange" value="${data.range||0.3}" min="0.05" max="1" step="0.05"></div></div>`;
  } else if (type === 'segments') {
    html = `<div class="form-row"><div class="form-group"><label>Segment Size (cells)</label><input type="number" id="effParamSegSize" value="${data.segment_size||2}" min="1" max="20" step="1"></div>` +
      `<div class="form-group"><label>Offset Speed</label><input type="number" id="effParamSpeed" value="${data.offset_speed||1}" min="0.1" max="20" step="0.1"></div></div>` +
      `<div class="form-row">${cellRow(data)}</div>`;
  } else if (type === 'ripple') {
    html = `<div class="form-row"><div class="form-group"><label>Speed</label><input type="number" id="effParamSpeed" value="${data.speed||1}" min="0.1" max="10" step="0.1"></div>` +
      `<div class="form-group"><label>Width (cells)</label><input type="number" id="effParamWidth" value="${data.width||3}" min="1" max="20" step="1"></div></div>` +
      `<div class="form-row"><div class="form-group"><label>Decay (0-1)</label><input type="number" id="effParamDecay" value="${data.decay||0.7}" min="0.1" max="1" step="0.05"></div>${cellRow(data)}</div>`;
  } else if (type === 'cell_strobe') {
    html = `<div class="form-row"><div class="form-group"><label>Frequency (Hz)</label><input type="number" id="effParamFreq" value="${data.frequency||8}" min="1" max="30" step="1"></div>` +
      `<div class="form-group"><label>Pattern</label><select id="effParamPattern"><option value="sequential" ${(data.pattern||'sequential')==='sequential'?'selected':''}>Sequential</option>` +
      `<option value="random" ${data.pattern==='random'?'selected':''}>Random</option></select></div></div><div class="form-row">${cellRow(data)}</div>`;
  } else if (type === 'gradient') {
    const colors = data.colors || ['#ff0000', '#0000ff'];
    html = `<div class="form-row"><div class="form-group"><label>Speed</label><input type="number" id="effParamSpeed" value="${data.speed||1}" min="0.1" max="10" step="0.1"></div></div>` +
      `<div class="form-row"><div class="form-group"><label>Color 1</label><input type="color" id="effParamGradC1" value="${colors[0]||'#ff0000'}"></div>` +
      `<div class="form-group"><label>Color 2</label><input type="color" id="effParamGradC2" value="${colors[1]||'#0000ff'}"></div>` +
      `<div class="form-group"><label>Color 3 (opt)</label><input type="color" id="effParamGradC3" value="${colors[2]||'#000000'}"></div></div>` +
      `<div class="form-row"><div class="form-group"><label><input type="checkbox" id="effParamGradC3On" ${colors.length>=3?'checked':''}> Use 3rd color</label></div>${cellRow(data)}</div>`;
  } else if (type === 'sound_wave') {
    html = `<div class="form-row"><div class="form-group"><label>Speed</label><input type="number" id="effParamSpeed" value="${data.speed != null ? data.speed : 0.5}" min="0.1" step="0.1"></div>` +
      `<div class="form-group"><label>Sensitivity</label><input type="number" id="effParamSensitivity" value="${data.sensitivity != null ? data.sensitivity : 1.5}" min="0.1" step="0.1"></div></div>`;
  }
  if (EFFECT_EDITOR_PALETTE_TYPES.has(type)) html += cfgColorSpectrumRow(data);
  area.innerHTML = html;
}

function cfgGetEffectDataFromForm(type) {
  if (type === 'pulse') return { frequency: +(document.getElementById('effParamFreq')?.value || 1) };
  if (type === 'rainbow') return { cycles: +(document.getElementById('effParamCycles')?.value || 1) };
  if (type === 'strobe') return { frequency: +(document.getElementById('effParamFreq')?.value || 10) };
  if (type === 'color_fade') {
    const hexToRgb = (h) => ({ red: parseInt(h.slice(1,3),16), green: parseInt(h.slice(3,5),16), blue: parseInt(h.slice(5,7),16) });
    return { start_color: hexToRgb(document.getElementById('effParamStartColor')?.value || '#ff0000'), end_color: hexToRgb(document.getElementById('effParamEndColor')?.value || '#0000ff') };
  }
  if (type === 'chase') return { direction: document.getElementById('effParamDir')?.value || 'left', speed: +(document.getElementById('effParamSpeed')?.value || 1), width: +(document.getElementById('effParamWidth')?.value || 3), tail: +(document.getElementById('effParamTail')?.value || 0), channels_per_cell: +(document.getElementById('effParamCpp')?.value || 3) };
  if (type === 'comet') return { direction: document.getElementById('effParamDir')?.value || 'left', speed: +(document.getElementById('effParamSpeed')?.value || 1), tail: +(document.getElementById('effParamTail')?.value || 10), channels_per_cell: +(document.getElementById('effParamCpp')?.value || 3) };
  if (type === 'scanner') return { speed: +(document.getElementById('effParamSpeed')?.value || 1), width: +(document.getElementById('effParamWidth')?.value || 1), tail: +(document.getElementById('effParamTail')?.value || 5), channels_per_cell: +(document.getElementById('effParamCpp')?.value || 3) };
  if (type === 'sparkle') return { density: +(document.getElementById('effParamDensity')?.value || 0.1), fade_speed: +(document.getElementById('effParamFadeSpd')?.value || 6), channels_per_cell: +(document.getElementById('effParamCpp')?.value || 3) };
  if (type === 'color_wave') return { wavelength: +(document.getElementById('effParamWavelength')?.value || 20), speed: +(document.getElementById('effParamSpeed')?.value || 1), channels_per_cell: +(document.getElementById('effParamCpp')?.value || 3) };
  if (type === 'fire') return { intensity: +(document.getElementById('effParamIntensity')?.value || 0.8), cooling: +(document.getElementById('effParamCooling')?.value || 0.3), channels_per_cell: +(document.getElementById('effParamCpp')?.value || 3) };
  if (type === 'buildup') return { direction: document.getElementById('effParamDir')?.value || 'left', channels_per_cell: +(document.getElementById('effParamCpp')?.value || 3) };
  if (type === 'pan_sweep' || type === 'tilt_sweep') return { speed: +(document.getElementById('effParamSpeed')?.value || 1), range: +(document.getElementById('effParamRange')?.value || 1) };
  if (type === 'circle' || type === 'figure_eight') return { speed: +(document.getElementById('effParamSpeed')?.value || 1), size: +(document.getElementById('effParamSize')?.value || 0.5) };
  if (type === 'random_move') return { speed: +(document.getElementById('effParamSpeed')?.value || 1), range: +(document.getElementById('effParamRange')?.value || 0.5), smoothing: +(document.getElementById('effParamSmoothing')?.value || 0.3) };
  if (type === 'fan') return { speed: +(document.getElementById('effParamSpeed')?.value || 0.5), spread: +(document.getElementById('effParamSpread')?.value || 1) };
  if (type === 'nod') return { axis: document.getElementById('effParamAxis')?.value || 'tilt', speed: +(document.getElementById('effParamSpeed')?.value || 2), range: +(document.getElementById('effParamRange')?.value || 0.3) };
  if (type === 'segments') return { segment_size: +(document.getElementById('effParamSegSize')?.value || 2), offset_speed: +(document.getElementById('effParamSpeed')?.value || 1), channels_per_cell: +(document.getElementById('effParamCpp')?.value || 3) };
  if (type === 'ripple') return { speed: +(document.getElementById('effParamSpeed')?.value || 1), width: +(document.getElementById('effParamWidth')?.value || 3), decay: +(document.getElementById('effParamDecay')?.value || 0.7), channels_per_cell: +(document.getElementById('effParamCpp')?.value || 3) };
  if (type === 'cell_strobe') return { frequency: +(document.getElementById('effParamFreq')?.value || 8), pattern: document.getElementById('effParamPattern')?.value || 'sequential', channels_per_cell: +(document.getElementById('effParamCpp')?.value || 3) };
  if (type === 'gradient') {
    const colors = [document.getElementById('effParamGradC1')?.value || '#ff0000', document.getElementById('effParamGradC2')?.value || '#0000ff'];
    if (document.getElementById('effParamGradC3On')?.checked) colors.push(document.getElementById('effParamGradC3')?.value || '#00ff00');
    return { speed: +(document.getElementById('effParamSpeed')?.value || 1), colors, channels_per_cell: +(document.getElementById('effParamCpp')?.value || 3) };
  }
  if (type === 'sound_wave') {
    return {
      speed: +(document.getElementById('effParamSpeed')?.value || 0.5),
      sensitivity: +(document.getElementById('effParamSensitivity')?.value || 1.5),
    };
  }
  return {};
}

async function cfgSaveEffect() {
  const name = document.getElementById('effName').value.trim();
  if (!name) { alert('Name is required'); return; }
  const type = document.getElementById('effType').value;
  const category = document.getElementById('effCategory').value;
  const fixture_target = document.getElementById('effFixtureTarget').value;
  const duration_beats = +(document.getElementById('effDurBeats').value || 4);
  const effect_data = cfgMergePaletteFields(type, cfgGetEffectDataFromForm(type));
  const body = { name, type, category, fixture_target, effect_data, duration_beats };
  if (cfgEditingEffectId) {
    const res = await fetch(`/api/effects/${cfgEditingEffectId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const result = await res.json();
    const idx = cfgEffects.findIndex(e => e.id === cfgEditingEffectId);
    if (idx >= 0) cfgEffects[idx] = result;
  } else {
    const res = await fetch('/api/effects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const result = await res.json();
    cfgEffects.push(result);
  }
  document.getElementById('effectModal').classList.remove('open');
  populateCfgEffectFilterOptions();
  renderCfgEffectsList();
}

window.cfgEditEffect = (id) => { const eff = cfgEffects.find(e => e.id === id); if (eff) cfgOpenEffectModal(eff); };
window.cfgDeleteEffect = async (id) => { if (!confirm('Delete this effect?')) return; await fetch(`/api/effects/${id}`, { method: 'DELETE' }); cfgEffects = cfgEffects.filter(e => e.id !== id); populateCfgEffectFilterOptions(); renderCfgEffectsList(); };

document.getElementById('cfgAddEffectBtn').addEventListener('click', () => cfgOpenEffectModal(null));
document.getElementById('effSaveBtn').addEventListener('click', cfgSaveEffect);
document.getElementById('effType').addEventListener('change', (e) => {
  cfgRenderEffectParams(e.target.value, {});
  const movingTypes = ['pan_sweep','tilt_sweep','circle','figure_eight','random_move','fan','nod'];
  const multicellOnlyTypes = ['segments','ripple','cell_strobe','gradient','checker','matrix_alternate','diagonal','plasma','rain','fill_rows'];
  const colorTypes = ['pulse','rainbow','strobe','color_fade','sparkle','color_wave','fire'];
  const sel = document.getElementById('effFixtureTarget');
  if (movingTypes.includes(e.target.value)) sel.value = 'moving_head';
  else if (multicellOnlyTypes.includes(e.target.value)) sel.value = 'multicell';
  else if (colorTypes.includes(e.target.value)) sel.value = 'color';
  else sel.value = 'all';
});

// ═══════════════════════════════════════════════════════════════
//  Database
// ═══════════════════════════════════════════════════════════════
async function loadDatabaseConfig() {
  try {
    const stats = await fetch('/api/db/stats').then(r => r.json());
    document.getElementById('dbStatTracks').textContent = stats.tracks || 0;
    document.getElementById('dbStatAnalyses').textContent = stats.analyses || 0;
    document.getElementById('dbStatSequences').textContent = stats.sequences || 0;
    document.getElementById('dbStatCues').textContent = stats.cues || 0;
    document.getElementById('dbStatFixtures').textContent = stats.fixtures || 0;
    document.getElementById('dbStatEffects').textContent = stats.effects || 0;
    const rl = document.getElementById('dbStatRigLayouts');
    const re = document.getElementById('dbStatRigElements');
    if (rl) rl.textContent = stats.rig_layout_presets ?? 0;
    if (re) re.textContent = stats.rig_elements ?? 0;
    document.getElementById('dbTrackSearch').value = '';
    document.getElementById('dbTrackSelectedId').value = '';
    document.getElementById('dbTrackResults').style.display = 'none';
    document.getElementById('btnDeleteTrackAnalysis').disabled = true;
    document.getElementById('btnDeleteTrackSequence').disabled = true;
  } catch(e) { console.error('Failed to load database config', e); }
}

let _dbTrackSearchTimer = null;
document.getElementById('dbTrackSearch').addEventListener('input', function() {
  clearTimeout(_dbTrackSearchTimer);
  document.getElementById('dbTrackSelectedId').value = '';
  document.getElementById('btnDeleteTrackAnalysis').disabled = true;
  document.getElementById('btnDeleteTrackSequence').disabled = true;
  document.getElementById('btnSeparateTrackStems').disabled = true;
  document.getElementById('dbTrackActionResult').textContent = '';
  const q = this.value.trim();
  if (q.length < 2) { document.getElementById('dbTrackResults').style.display = 'none'; return; }
  _dbTrackSearchTimer = setTimeout(async () => {
    try {
      const res = await fetch(`/api/tracks?search=${encodeURIComponent(q)}&limit=20`);
      const data = await res.json();
      const tracks = Array.isArray(data) ? data : (data.tracks || []);
      const wrap = document.getElementById('dbTrackResults');
      if (tracks.length === 0) {
        wrap.innerHTML = '<div style="padding:8px 12px;font-size:12px;color:var(--text-dim)">No tracks found</div>';
      } else {
        wrap.innerHTML = tracks.map(t =>
          `<div class="db-track-result" data-id="${t.id}" style="padding:6px 12px;font-size:12px;cursor:pointer;border-bottom:1px solid rgba(255,255,255,.04)" onmouseenter="this.style.background='rgba(255,255,255,.06)'" onmouseleave="this.style.background=''">`
          + `<strong>${esc(t.title || t.filename || 'Untitled')}</strong> <span style="color:var(--text-dim)">\u2014 ${esc(t.author || 'Unknown')}</span></div>`
        ).join('');
      }
      wrap.style.display = 'block';
    } catch(e) { console.error(e); }
  }, 250);
});

document.getElementById('dbTrackResults').addEventListener('click', function(e) {
  const item = e.target.closest('.db-track-result');
  if (!item) return;
  document.getElementById('dbTrackSelectedId').value = item.dataset.id;
  document.getElementById('dbTrackSearch').value = item.textContent.trim();
  this.style.display = 'none';
  document.getElementById('btnDeleteTrackAnalysis').disabled = false;
  document.getElementById('btnDeleteTrackSequence').disabled = false;
  document.getElementById('btnSeparateTrackStems').disabled = false;
});

document.addEventListener('click', function(e) {
  if (!e.target.closest('#dbTrackSearch') && !e.target.closest('#dbTrackResults')) {
    document.getElementById('dbTrackResults').style.display = 'none';
  }
});

document.getElementById('btnDeleteTrackAnalysis').addEventListener('click', async () => {
  const trackId = document.getElementById('dbTrackSelectedId').value;
  if (!trackId) return;
  const trackLabel = document.getElementById('dbTrackSearch').value;
  if (!confirm(`Delete analysis data for "${trackLabel}"?`)) return;
  try {
    await fetch(`/api/tracks/${trackId}/analysis`, { method: 'DELETE' });
    document.getElementById('dbTrackActionResult').innerHTML = '<span style="color:var(--green)">Analysis deleted.</span>';
    loadDatabaseConfig();
  } catch(e) {
    document.getElementById('dbTrackActionResult').innerHTML = '<span style="color:var(--danger)">Failed to delete analysis.</span>';
  }
});

document.getElementById('btnSeparateTrackStems').addEventListener('click', async () => {
  const trackId = document.getElementById('dbTrackSelectedId').value;
  if (!trackId) return;
  const btn = document.getElementById('btnSeparateTrackStems');
  btn.disabled = true;
  btn.textContent = '\u23F3 Separating...';
  document.getElementById('stemProgressBar').style.display = 'block';
  document.getElementById('stemProgressFill').style.width = '0%';
  document.getElementById('stemProgressLabel').textContent = 'Starting stem separation...';
  document.getElementById('dbTrackActionResult').textContent = '';
  try {
    const res = await fetch(`/api/tracks/${trackId}/separate-stems`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method: 'auto' }),
    });
    const data = await res.json();
    if (!res.ok) {
      document.getElementById('dbTrackActionResult').innerHTML = `<span style="color:var(--danger)">${esc(data.error || 'Failed')}</span>`;
      btn.textContent = '\u{1F3B5} Separate Stems';
      btn.disabled = false;
      document.getElementById('stemProgressBar').style.display = 'none';
    }
  } catch(e) {
    document.getElementById('dbTrackActionResult').innerHTML = `<span style="color:var(--danger)">Error: ${esc(e.message)}</span>`;
    btn.textContent = '\u{1F3B5} Separate Stems';
    btn.disabled = false;
    document.getElementById('stemProgressBar').style.display = 'none';
  }
});

document.getElementById('btnDeleteTrackSequence').addEventListener('click', async () => {
  const trackId = document.getElementById('dbTrackSelectedId').value;
  if (!trackId) return;
  const trackLabel = document.getElementById('dbTrackSearch').value;
  if (!confirm(`Delete sequence linked to "${trackLabel}"?`)) return;
  try {
    const seqRes = await fetch(`/api/sequences/by-track/${trackId}`);
    if (!seqRes.ok) {
      document.getElementById('dbTrackActionResult').innerHTML = '<span style="color:var(--text-dim)">No sequence linked to this track.</span>';
      return;
    }
    const seq = await seqRes.json();
    await fetch(`/api/sequences/${seq.id}`, { method: 'DELETE' });
    document.getElementById('dbTrackActionResult').innerHTML = '<span style="color:var(--green)">Sequence deleted.</span>';
    loadDatabaseConfig();
  } catch(e) {
    document.getElementById('dbTrackActionResult').innerHTML = '<span style="color:var(--danger)">Failed to delete sequence.</span>';
  }
});

document.getElementById('btnDeleteAllAnalysis').addEventListener('click', async () => {
  if (!confirm('Delete ALL analysis data? This cannot be undone.')) return;
  if (!confirm('Are you sure? All waveform, beat, and section data will be permanently removed.')) return;
  const btn = document.getElementById('btnDeleteAllAnalysis');
  btn.disabled = true; btn.textContent = 'Deleting\u2026';
  try {
    const res = await fetch('/api/db/analysis', { method: 'DELETE' });
    const data = await res.json();
    btn.textContent = `Deleted ${data.deleted}`;
    btn.style.borderColor = 'var(--green)'; btn.style.color = 'var(--green)';
    loadDatabaseConfig();
  } catch(e) { btn.textContent = 'Error!'; }
  setTimeout(() => { btn.disabled = false; btn.textContent = 'Delete All Analyses'; btn.style.borderColor = ''; btn.style.color = ''; }, 2000);
});

document.getElementById('btnDeleteAllSequences').addEventListener('click', async () => {
  if (!confirm('Delete ALL sequences and their cues? This cannot be undone.')) return;
  if (!confirm('Are you sure? Every light sequence will be permanently removed.')) return;
  const btn = document.getElementById('btnDeleteAllSequences');
  btn.disabled = true; btn.textContent = 'Deleting\u2026';
  try {
    const res = await fetch('/api/db/sequences', { method: 'DELETE' });
    const data = await res.json();
    btn.textContent = `Deleted ${data.deleted}`;
    btn.style.borderColor = 'var(--green)'; btn.style.color = 'var(--green)';
    loadDatabaseConfig();
  } catch(e) { btn.textContent = 'Error!'; }
  setTimeout(() => { btn.disabled = false; btn.textContent = 'Delete All Sequences'; btn.style.borderColor = ''; btn.style.color = ''; }, 2000);
});

document.getElementById('btnDeleteAllTracks').addEventListener('click', async () => {
  if (!confirm('Delete ALL tracks from the library? This also removes all linked analyses and sequences. This cannot be undone.')) return;
  if (!confirm('FINAL WARNING: This will wipe your entire track library. Continue?')) return;
  const btn = document.getElementById('btnDeleteAllTracks');
  btn.disabled = true; btn.textContent = 'Deleting\u2026';
  try {
    await fetch('/api/db/analysis', { method: 'DELETE' });
    await fetch('/api/db/sequences', { method: 'DELETE' });
    await fetch('/api/tracks', { method: 'DELETE' });
    btn.textContent = 'Done!';
    btn.style.borderColor = 'var(--green)'; btn.style.color = 'var(--green)';
    loadDatabaseConfig();
  } catch(e) { btn.textContent = 'Error!'; }
  setTimeout(() => { btn.disabled = false; btn.textContent = 'Delete All Tracks'; btn.style.borderColor = ''; btn.style.color = ''; }, 2000);
});

document.getElementById('btnDbBackup').addEventListener('click', async () => {
  const btn = document.getElementById('btnDbBackup');
  const status = document.getElementById('dbBackupStatus');
  btn.disabled = true; btn.textContent = 'Creating backup\u2026';
  status.textContent = '';
  try {
    const res = await fetch('/api/db/backup');
    if (!res.ok) throw new Error('Server error');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const d = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    a.download = `dmx-controller-backup-${d}.db`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    status.innerHTML = '<span style="color:var(--green)">Backup downloaded.</span>';
  } catch(e) {
    status.innerHTML = '<span style="color:var(--danger)">Backup failed: ' + (e.message || 'Unknown error') + '</span>';
  }
  btn.disabled = false; btn.textContent = '\uD83D\uDCBE Download Backup';
});

document.getElementById('dbRestoreFile').addEventListener('change', () => {
  document.getElementById('btnDbRestore').disabled = !document.getElementById('dbRestoreFile').files.length;
});

document.getElementById('btnDbRestore').addEventListener('click', async () => {
  const file = document.getElementById('dbRestoreFile').files[0];
  if (!file) return;
  if (!confirm('This will REPLACE the current database with the uploaded file. The server will restart. Continue?')) return;
  if (!confirm('FINAL WARNING: ALL current data will be overwritten. This cannot be undone.')) return;
  const btn = document.getElementById('btnDbRestore');
  const status = document.getElementById('dbRestoreStatus');
  btn.disabled = true; btn.textContent = 'Restoring\u2026';
  status.textContent = '';
  try {
    const buf = await file.arrayBuffer();
    const res = await fetch('/api/db/restore', { method: 'POST', body: buf, headers: { 'Content-Type': 'application/octet-stream' } });
    if (!res.ok) { const err = await res.json().catch(() => ({})); throw new Error(err.error || 'Restore failed'); }
    status.innerHTML = '<span style="color:var(--green)">Database restored! Reloading\u2026</span>';
    setTimeout(() => location.reload(), 2000);
  } catch(e) {
    status.innerHTML = '<span style="color:var(--danger)">Restore failed: ' + (e.message || 'Unknown error') + '</span>';
    btn.disabled = false; btn.textContent = 'Restore';
  }
});

// ═══════════════════════════════════════════════════════════════
//  Touch Actions Grid
// ═══════════════════════════════════════════════════════════════
let _touchActionsList = [];
let _taScenes = [];
let _taMoverPresets = [];

async function loadTouchActionsConfig() {
  try {
    const [actions, scenes, presets] = await Promise.all([
      fetch('/api/touch-actions').then(r => r.json()),
      fetch('/api/scenes').then(r => r.json()),
      fetch('/api/mover-presets').then(r => r.json()),
    ]);
    _touchActionsList = actions;
    _taScenes = scenes;
    _taMoverPresets = presets;
    renderTouchActionsTable();
  } catch (e) { console.error('Failed to load touch actions', e); }
}

function renderTouchActionsTable() {
  const tbody = document.getElementById('touchActionsBody');
  document.getElementById('touchActionCount').textContent = _touchActionsList.length + ' action(s)';
  if (!_touchActionsList.length) {
    tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;color:var(--text-dim)">No actions configured. Click "+ Add Action" to create one.</td></tr>';
    return;
  }
  const typeLabels = {
    color: 'Color', quick_action: 'Quick Action', scene: 'Scene',
    mover_preset: 'Mover Preset', strobe: 'Strobe', smoke: 'Smoke',
    haze: 'Haze', blackout: 'Blackout', master_dimmer: 'Master Dimmer 🌟',
  };
  tbody.innerHTML = _touchActionsList.map(a => {
    return '<tr>' +
      '<td><span style="display:inline-block;width:16px;height:16px;border-radius:50%;background:' + (a.enabled ? 'var(--green)' : 'var(--text-dim)') + '"></span></td>' +
      '<td>' + esc(a.label) + (a.icon ? ' ' + a.icon : '') + '</td>' +
      '<td>' + (typeLabels[a.action_type] || a.action_type) + '</td>' +
      '<td><span style="display:inline-block;width:24px;height:24px;border-radius:4px;background:' + (a.color || '#333') + ';border:1px solid rgba(255,255,255,.1)"></span></td>' +
      '<td>' + (a.grid_row || 0) + '</td>' +
      '<td>' + (a.grid_col || 0) + '</td>' +
      '<td>' + (a.grid_w || 1) + '</td>' +
      '<td>' + (a.grid_h || 1) + '</td>' +
      '<td>' +
        '<button class="btn btn-secondary btn-xs" onclick="openTouchActionModal(' + a.id + ')">Edit</button> ' +
        '<button class="btn btn-secondary btn-xs" onclick="toggleTouchAction(' + a.id + ',' + (a.enabled ? 0 : 1) + ')">' + (a.enabled ? 'Disable' : 'Enable') + '</button> ' +
        '<button class="btn btn-danger btn-xs" onclick="deleteTouchAction(' + a.id + ')">Delete</button>' +
      '</td></tr>';
  }).join('');
}

document.getElementById('btnAddTouchAction').addEventListener('click', () => openTouchActionModal(null));

document.getElementById('btnAutoPopulate').addEventListener('click', async () => {
  const hasExisting = _touchActionsList.length > 0;
  const msg = hasExisting
    ? 'This will DELETE all existing actions and replace them with auto-generated ones.\n\nContinue?'
    : 'Auto-populate the Actions grid with colors, quick actions, effects, dimmer presets, scenes, and mover presets?';
  if (!confirm(msg)) return;
  try {
    const resp = await fetch('/api/touch-actions/auto-populate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clear: true }),
    });
    const data = await resp.json();
    if (data.error) { alert('Error: ' + data.error); return; }
    _touchActionsList = data.actions || [];
    renderTouchActionsTable();
  } catch (e) { console.error('Auto-populate failed', e); alert('Auto-populate failed.'); }
});

window.openTouchActionModal = function(id) {
  const modal = document.getElementById('touchActionModal');
  const a = id ? _touchActionsList.find(x => x.id === id) : null;
  document.getElementById('touchActionModalTitle').textContent = a ? 'Edit Action' : 'Add Action';
  document.getElementById('taId').value = a ? a.id : '';
  document.getElementById('taLabel').value = a ? a.label : '';
  document.getElementById('taIcon').value = a ? a.icon : '';
  document.getElementById('taActionType').value = a ? a.action_type : 'color';
  document.getElementById('taBtnColor').value = a ? a.color : '#333333';
  document.getElementById('taTxtColor').value = a ? a.text_color : '#ffffff';
  document.getElementById('taRow').value = a ? (a.grid_row || 0) : 0;
  document.getElementById('taCol').value = a ? (a.grid_col || 0) : 0;
  document.getElementById('taW').value = a ? (a.grid_w || 1) : 1;
  document.getElementById('taH').value = a ? (a.grid_h || 1) : 1;
  document.getElementById('taSortOrder').value = a ? (a.sort_order || 0) : 0;
  const data = a ? a.action_data : {};
  document.getElementById('taColorR').value = data.red || 0;
  document.getElementById('taColorG').value = data.green || 0;
  document.getElementById('taColorB').value = data.blue || 0;
  document.getElementById('taColorW').value = data.white || 0;
  document.getElementById('taQuickAction').value = data.action || 'fullWhite';
  document.getElementById('taDimmerValue').value = data.value !== undefined ? data.value : 255;
  const sceneSel = document.getElementById('taScene');
  sceneSel.innerHTML = _taScenes.map(s => '<option value="' + s.id + '"' + (data.scene_id === s.id ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('');
  const moverSel = document.getElementById('taMoverPreset');
  moverSel.replaceChildren(..._taMoverPresets.map((p, i) => new Option(
    (p.source_preset_id ? 'Look: ' : '') + p.name, String(i), false,
    data.preset_id != null ? data.preset_id === p.id : data.preset_index === i,
  )));
  updateTaFieldVisibility();
  modal.classList.add('open');
};

document.getElementById('taActionType').addEventListener('change', updateTaFieldVisibility);

function updateTaFieldVisibility() {
  const type = document.getElementById('taActionType').value;
  document.getElementById('taColorFields').style.display = type === 'color' ? 'block' : 'none';
  document.getElementById('taQuickActionFields').style.display = type === 'quick_action' ? 'block' : 'none';
  document.getElementById('taSceneFields').style.display = type === 'scene' ? 'block' : 'none';
  document.getElementById('taMoverFields').style.display = type === 'mover_preset' ? 'block' : 'none';
  document.getElementById('taDimmerFields').style.display = type === 'master_dimmer' ? 'block' : 'none';
}

document.getElementById('btnSaveTouchAction').addEventListener('click', async () => {
  const id = document.getElementById('taId').value;
  const type = document.getElementById('taActionType').value;
  let action_data = {};
  switch (type) {
    case 'color':
      action_data = { red: +document.getElementById('taColorR').value, green: +document.getElementById('taColorG').value, blue: +document.getElementById('taColorB').value, white: +document.getElementById('taColorW').value }; break;
    case 'quick_action':
      action_data = { action: document.getElementById('taQuickAction').value }; break;
    case 'scene':
      action_data = { scene_id: +document.getElementById('taScene').value }; break;
    case 'mover_preset': {
      const index = +document.getElementById('taMoverPreset').value;
      const preset = _taMoverPresets[index];
      if (!preset) return alert('Select a motion preset or look.');
      action_data = { preset_id: preset.id, preset_index: index };
      break;
    }
    case 'master_dimmer':
      action_data = { value: +document.getElementById('taDimmerValue').value }; break;
  }
  const body = {
    label: document.getElementById('taLabel').value, icon: document.getElementById('taIcon').value,
    action_type: type, action_data,
    color: document.getElementById('taBtnColor').value, text_color: document.getElementById('taTxtColor').value,
    grid_row: +document.getElementById('taRow').value, grid_col: +document.getElementById('taCol').value,
    grid_w: +document.getElementById('taW').value, grid_h: +document.getElementById('taH').value,
    sort_order: +document.getElementById('taSortOrder').value, enabled: true,
  };
  try {
    if (id) { await fetch('/api/touch-actions/' + id, { method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body) }); }
    else { await fetch('/api/touch-actions', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body) }); }
    document.getElementById('touchActionModal').classList.remove('open');
    loadTouchActionsConfig();
  } catch (e) { console.error('Failed to save touch action', e); }
});

window.toggleTouchAction = async (id, enabled) => {
  await fetch('/api/touch-actions/' + id, { method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ enabled: !!enabled }) });
  loadTouchActionsConfig();
};

window.deleteTouchAction = async (id) => {
  if (!confirm('Delete this action button?')) return;
  await fetch('/api/touch-actions/' + id, { method: 'DELETE' });
  loadTouchActionsConfig();
};

// ═══════════════════════════════════════════════════════════════
//  Network / mDNS
// ═══════════════════════════════════════════════════════════════
function _fillNetworkAdapterSelect(sel, ifaces, { includeAuto = false, autoLabel = 'Auto — prefer LAN, skip VPN' } = {}) {
  sel.innerHTML = '';
  if (includeAuto) {
    sel.innerHTML = `<option value="auto">${autoLabel}</option>`;
  }
  for (const iface of ifaces) {
    const opt = document.createElement('option');
    opt.value = iface.key;
    const vpnTag = iface.likelyVpn ? ' (VPN)' : '';
    opt.textContent = `${iface.name} — ${iface.address}${vpnTag}`;
    sel.appendChild(opt);
  }
}

async function loadNetworkConfig() {
  try {
    const [config, status, ifaces] = await Promise.all([
      fetch('/api/config').then(r => r.json()),
      fetch('/api/mdns/status').then(r => r.json()),
      fetch('/api/network/interfaces').then(r => r.json()),
    ]);
    const ifaceList = ifaces.interfaces || [];
    const bindSel = document.getElementById('cfgNetworkBind');
    const advSel = document.getElementById('cfgNetworkAdvertise');
    bindSel.innerHTML = '<option value="0.0.0.0">All interfaces (0.0.0.0)</option>';
    for (const iface of ifaceList) {
      const opt = document.createElement('option');
      opt.value = iface.key;
      const vpnTag = iface.likelyVpn ? ' (VPN)' : '';
      opt.textContent = `${iface.name} — ${iface.address}${vpnTag}`;
      bindSel.appendChild(opt);
    }
    _fillNetworkAdapterSelect(advSel, ifaceList, { includeAuto: true });
    const savedBind = config.network_bind || '0.0.0.0';
    const savedAdv = config.network_interface || 'auto';
    bindSel.value = [...bindSel.options].some(o => o.value === savedBind) ? savedBind : '0.0.0.0';
    advSel.value = [...advSel.options].some(o => o.value === savedAdv) ? savedAdv : 'auto';
    document.getElementById('cfgMdnsEnabled').checked = config.mdns_enabled !== '0';
    document.getElementById('cfgMdnsHostname').value = config.mdns_hostname || 'dmxcontrol';
    updateMdnsStatus(status);
  } catch(e) { console.error('Failed to load network config', e); }
}

function updateMdnsStatus(s) {
  if (s.responder_active && s.enabled) {
    document.getElementById('mdnsStatusBadge').innerHTML = '<span style="color:var(--green)">&#9679; Active</span>';
    document.getElementById('mdnsStatusAddr').innerHTML = `<a href="http://${s.fqdn}:${s.web_port}" style="color:var(--accent)" target="_blank">http://${s.fqdn}:${s.web_port}</a>`;
  } else {
    document.getElementById('mdnsStatusBadge').innerHTML = '<span style="color:var(--text-dim)">&#9679; Inactive</span>';
    document.getElementById('mdnsStatusAddr').textContent = '\u2014';
  }
  document.getElementById('mdnsStatusIP').textContent = s.ip || '\u2014';
  const ifaceEl = document.getElementById('mdnsStatusIface');
  if (ifaceEl) {
    ifaceEl.textContent = s.interface_name && s.interface_address
      ? `${s.interface_name} (${s.interface_address})`
      : '\u2014';
  }
  const bindEl = document.getElementById('mdnsStatusBind');
  if (bindEl) {
    bindEl.textContent = s.bind_host === '0.0.0.0' ? 'All interfaces (0.0.0.0)' : (s.bind_host || '\u2014');
  }
  document.getElementById('mdnsStatusWebPort').textContent = s.web_port || '\u2014';
  document.getElementById('mdnsStatusOs2lPort').textContent = s.os2l_port || '\u2014';
}

// ═══════════════════════════════════════════════════════════════
//  Audio Input Config
// ═══════════════════════════════════════════════════════════════

async function loadAudioInputConfig() {
  try {
    const [cfg, status] = await Promise.all([
      fetch('/api/audio-input/config').then(r => r.json()),
      fetch('/api/audio-input/status').then(r => r.json()),
    ]);
    document.getElementById('cfgAudioEnabled').checked = !!cfg.enabled;
    document.getElementById('cfgAudioFormat').value    = cfg.format || 'dshow';
    document.getElementById('cfgAudioGain').value      = cfg.gain || 1.0;
    document.getElementById('cfgAudioGainVal').textContent = '\u00D7' + parseFloat(cfg.gain || 1).toFixed(1);
    // Populate device dropdown with saved value if no scan done yet
    const sel = document.getElementById('cfgAudioDevice');
    if (cfg.device_name) {
      const existing = Array.from(sel.options).find(o => o.value === cfg.device_name);
      if (!existing) {
        const opt = document.createElement('option');
        opt.value = cfg.device_name;
        opt.textContent = cfg.device_name;
        sel.innerHTML = '';
        sel.appendChild(opt);
      }
      sel.value = cfg.device_name;
    }
    updateAudioStatus(status);
    if (status.running && status.levels) {
      updateAudioMeter(status.levels);
      updateAudioBpmDisplay(status.levels);
    } else {
      updateAudioBpmDisplay(null);
    }
  } catch(e) {
    console.error('Failed to load audio input config', e);
  }
}

async function scanAudioDevices() {
  const btn = document.getElementById('btnScanAudioDevices');
  btn.disabled = true;
  btn.innerHTML = 'Scanning\u2026';
  try {
    const data = await fetch('/api/audio-input/devices').then(r => r.json());
    const sel = document.getElementById('cfgAudioDevice');
    const prev = sel.value;
    sel.innerHTML = '';
    if (!data.devices || data.devices.length === 0) {
      sel.innerHTML = '<option value="">\u2014 no devices found \u2014</option>';
    } else {
      for (const d of data.devices) {
        const opt = document.createElement('option');
        opt.value = d.name;
        opt.textContent = d.name;
        sel.appendChild(opt);
      }
      if (prev && Array.from(sel.options).find(o => o.value === prev)) sel.value = prev;
      if (data.platform_format) document.getElementById('cfgAudioFormat').value = data.platform_format;
    }
  } catch(e) {
    console.error('Audio device scan failed', e);
  } finally {
    btn.disabled = false;
    btn.innerHTML = '&#128269; Scan';
  }
}

function updateAudioStatus(s) {
  const card    = document.getElementById('audioLiveStatusCard');
  const label   = document.getElementById('audioStatusLabel');
  const devRow  = document.getElementById('audioDeviceRow');
  const devDisp = document.getElementById('audioDeviceDisplay');
  const errRow  = document.getElementById('audioErrorRow');
  const errMsg  = document.getElementById('audioErrorMsg');
  if (!label) return;

  const stopIds = ['btnStopAudioCapture', 'btnStopAudioCaptureLive'];

  if (s.running) {
    card?.classList.add('is-live');
    label.textContent = 'Capturing live';
    if (devRow) devRow.hidden = false;
    if (devDisp) devDisp.textContent = s.device_name || '\u2014';
    stopIds.forEach((id) => { const el = document.getElementById(id); if (el) el.hidden = false; });
  } else {
    card?.classList.remove('is-live');
    label.textContent = 'Inactive';
    if (devRow) devRow.hidden = true;
    stopIds.forEach((id) => { const el = document.getElementById(id); if (el) el.hidden = true; });
    updateAudioBpmDisplay(null);
    clearAudioMeterDisplay();
  }

  if (s.error) {
    if (errRow) errRow.hidden = false;
    if (errMsg) errMsg.textContent = s.error;
  } else if (errRow) {
    errRow.hidden = true;
  }
}

// Bands shown in the live level meter (display order)
const AUDIO_METER_BANDS = [
  { key: 'sub_bass',  label: 'Sub',       color: '#d050ff' },
  { key: 'bass',      label: 'Bass',      color: '#ff5400' },
  { key: 'mid',       label: 'Mid',       color: '#00e676' },
  { key: 'upper_mid', label: 'Upper',     color: '#448aff' },
  { key: 'treble',    label: 'Treble',    color: '#fb7185' },
];

function clearAudioMeterDisplay() {
  const meterRoot = document.getElementById('audioMeterCard');
  if (!meterRoot) return;
  for (const bar of meterRoot.querySelectorAll('[data-band]')) {
    bar.style.width = '0%';
    const pctEl = meterRoot.querySelector(`[data-band-pct="${bar.dataset.band}"]`);
    if (pctEl) pctEl.textContent = '0%';
  }
}

function ensureAudioMeterDom() {
  const container = document.getElementById('audioMeter');
  if (!container || container.querySelector('.audio-meter-row')) return;
  container.innerHTML = '';
  for (const band of AUDIO_METER_BANDS) {
    const row = document.createElement('div');
    row.className = 'audio-meter-row';
    row.innerHTML =
      `<span class="audio-meter-label">${band.label}</span>` +
      `<div class="audio-meter-track">` +
        `<div class="audio-meter-fill" data-band="${band.key}" style="background:${band.color}"></div>` +
      `</div>` +
      `<span class="audio-meter-pct" data-band-pct="${band.key}">0%</span>`;
    container.appendChild(row);
  }
  const masterFill = document.querySelector('.audio-meter-master .audio-meter-fill[data-band="energy"]');
  if (masterFill) masterFill.style.background = '#ffd600';
}

// Buffer latest levels and flush on animation frame to keep DOM updates
// in sync with the browser's paint cycle (avoids ~60fps WebSocket jank).
let _audioMeterPending = null;
let _audioMeterRafId   = null;
let _audioBpmHintTier  = -1;
let _audioBpmDisplayConf = 0;
let _audioBpmDisplayVal  = null;

function _flushAudioMeter() {
  _audioMeterRafId = null;
  const levels = _audioMeterPending;
  _audioMeterPending = null;
  if (!levels) return;
  ensureAudioMeterDom();
  const meterRoot = document.getElementById('audioMeterCard');
  if (!meterRoot) return;
  for (const bar of meterRoot.querySelectorAll('[data-band]')) {
    const val = levels[bar.dataset.band] || 0;
    const pct = Math.min(100, Math.round(val * 100));
    bar.style.width = pct + '%';
    const pctEl = meterRoot.querySelector(`[data-band-pct="${bar.dataset.band}"]`);
    if (pctEl) pctEl.textContent = pct + '%';
  }
}

function updateAudioMeter(levels) {
  if (!levels) return;
  _audioMeterPending = levels;
  if (!_audioMeterRafId) {
    _audioMeterRafId = requestAnimationFrame(_flushAudioMeter);
  }
  updateAudioBpmDisplay(levels);
}

function updateAudioBpmDisplay(levels) {
  const valEl = document.getElementById('audioBpmValue');
  if (!valEl) return;

  const beatDot = document.getElementById('audioBpmBeatDot');
  const barEl = document.getElementById('audioBpmConfidenceBar');
  const pctEl = document.getElementById('audioBpmConfidencePct');
  const hintEl = document.getElementById('audioBpmHint');
  const altsEl = document.getElementById('audioBpmAlts');
  const halfEl = document.getElementById('audioBpmHalf');
  const doubleEl = document.getElementById('audioBpmDouble');
  const halfWrap = document.getElementById('audioBpmHalfWrap');
  const doubleWrap = document.getElementById('audioBpmDoubleWrap');
  const altSep = document.getElementById('audioBpmAltSep');

  if (!levels) {
    valEl.textContent = '—';
    if (barEl) barEl.style.width = '0%';
    if (pctEl) pctEl.textContent = '—';
    if (beatDot) beatDot.classList.remove('on');
    if (altsEl) altsEl.hidden = true;
    if (hintEl) hintEl.textContent = 'Play steady music while capturing to lock tempo.';
    _audioBpmHintTier = -1;
    _audioBpmDisplayConf = 0;
    _audioBpmDisplayVal = null;
    return;
  }

  const bpm = levels.bpm;
  const rawConf = typeof levels.bpm_confidence === 'number' ? levels.bpm_confidence : 0;
  _audioBpmDisplayConf = _audioBpmDisplayConf * 0.86 + rawConf * 0.14;
  const conf = _audioBpmDisplayConf;

  const BPM_HINTS = [
    'Detecting beats… try raising gain if the bass meter looks low.',
    'Rough tempo — a few more steady beats will improve lock.',
    'Tempo locked — adjusts when the track changes BPM.',
    'Half-time grid — use the double-time readout when mixing faster sections.',
    'Fast beat grid detected — use half-time for halftime / store-style counting.',
  ];

  function pickHintTier(rounded, c) {
    if (c >= 0.52 && rounded >= 130) return 4;
    if (c >= 0.52 && rounded <= 90) return 3;
    if (c >= 0.52) return 2;
    if (c >= 0.22) return 1;
    return 0;
  }

  function applyHintTier(tier) {
    if (tier === _audioBpmHintTier) return;
    if (_audioBpmHintTier >= 0 && Math.abs(tier - _audioBpmHintTier) === 1) {
      const needUp = tier > _audioBpmHintTier;
      const c = _audioBpmDisplayConf;
      if (needUp && c < 0.58) return;
      if (!needUp && c > 0.48) return;
    }
    _audioBpmHintTier = tier;
    if (hintEl) hintEl.textContent = BPM_HINTS[tier];
  }

  if (bpm != null && Number.isFinite(bpm)) {
    if (_audioBpmDisplayVal == null) _audioBpmDisplayVal = bpm;
    else _audioBpmDisplayVal = _audioBpmDisplayVal * 0.9 + bpm * 0.1;
    const rounded = Math.round(_audioBpmDisplayVal);
    valEl.textContent = conf < 0.4 ? '~' + rounded : String(rounded);
    const half = levels.bpm_halftime;
    const dbl = levels.bpm_doubletime;
    const showHalf = half != null && half !== rounded;
    const showDouble = dbl != null && dbl !== rounded;
    if (altsEl && conf >= 0.4 && (showHalf || showDouble)) {
      altsEl.hidden = false;
      if (halfWrap) halfWrap.hidden = !showHalf;
      if (doubleWrap) doubleWrap.hidden = !showDouble;
      if (altSep) altSep.hidden = !(showHalf && showDouble);
      if (halfEl && showHalf) halfEl.textContent = String(half) + ' BPM';
      if (doubleEl && showDouble) doubleEl.textContent = String(dbl) + ' BPM';
    } else if (altsEl) {
      altsEl.hidden = true;
    }
    applyHintTier(pickHintTier(rounded, conf));
  } else {
    valEl.textContent = '…';
    if (altsEl) altsEl.hidden = true;
    applyHintTier(0);
  }

  const pct = Math.round(conf * 100);
  if (barEl) barEl.style.width = pct + '%';
  if (pctEl) pctEl.textContent = bpm != null ? (conf < 0.4 ? '~' + pct + '%' : pct + '%') : '—';

  if (beatDot) {
    if ((levels.beat || 0) > 0.15) beatDot.classList.add('on');
    else beatDot.classList.remove('on');
  }
}

document.getElementById('cfgAudioGain').addEventListener('input', function() {
  document.getElementById('cfgAudioGainVal').textContent = '\u00D7' + parseFloat(this.value).toFixed(1);
});

document.getElementById('btnScanAudioDevices').addEventListener('click', scanAudioDevices);

document.getElementById('btnSaveAudioConfig').addEventListener('click', async () => {
  const btn = document.getElementById('btnSaveAudioConfig');
  btn.disabled = true;
  btn.textContent = 'Saving\u2026';
  try {
    await authFetch('/api/audio-input/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        enabled:     document.getElementById('cfgAudioEnabled').checked,
        device_name: document.getElementById('cfgAudioDevice').value,
        format:      document.getElementById('cfgAudioFormat').value,
        gain:        parseFloat(document.getElementById('cfgAudioGain').value) || 1.0,
      }),
    });
    btn.textContent       = 'Saved \u2713';
    btn.style.borderColor = 'var(--green)';
    btn.style.color       = 'var(--green)';
    setTimeout(() => {
      btn.textContent       = 'Save & Apply';
      btn.style.borderColor = '';
      btn.style.color       = '';
    }, 2000);
    const status = await fetch('/api/audio-input/status').then(r => r.json());
    updateAudioStatus(status);
    if (status.running) switchAudioSubTab('live');
  } catch(e) {
    btn.textContent   = 'Error';
    btn.style.color   = 'var(--danger)';
    setTimeout(() => { btn.textContent = 'Save & Apply'; btn.style.color = ''; }, 2500);
  } finally {
    btn.disabled = false;
  }
});

async function stopAudioCapture() {
  await authFetch('/api/audio-input/stop', { method: 'POST' });
  const status = await fetch('/api/audio-input/status').then(r => r.json());
  updateAudioStatus(status);
}

document.getElementById('btnStopAudioCapture')?.addEventListener('click', stopAudioCapture);
document.getElementById('btnStopAudioCaptureLive')?.addEventListener('click', stopAudioCapture);

// ═══════════════════════════════════════════════════════════════
//  Experimental plugins
// ═══════════════════════════════════════════════════════════════
let _experimentalPollTimer = null;

async function fetchPluginConfig(pluginId) {
  return fetch(`/api/plugins/${pluginId}/config`).then((r) => r.json()).catch(() => ({}));
}

async function postPluginConfig(pluginId, body) {
  return authFetch(`/api/plugins/${pluginId}/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function setExperimentalCardEnabled(card, enabled) {
  card.classList.toggle('is-on', enabled);
  card.classList.toggle('is-off', !enabled);
}

let _expPluginModalWired = false;

function closeExpPluginSettingsModal() {
  document.getElementById('expPluginSettingsModal')?.classList.remove('open');
}

async function openExpPluginSettingsModal(meta) {
  const pluginId = meta.id;
  const cfg = await fetchPluginConfig(pluginId);
  const modal = document.getElementById('expPluginSettingsModal');
  const titleEl = document.getElementById('expPluginModalTitle');
  const descEl = document.getElementById('expPluginModalDesc');
  const bodyEl = document.getElementById('expPluginModalBody');
  if (!modal || !bodyEl) return;

  if (titleEl) {
    titleEl.textContent = meta.name || pluginId;
  }
  if (descEl) {
    descEl.textContent = meta.description || '';
    descEl.style.display = meta.description ? '' : 'none';
  }

  bodyEl.dataset.pluginId = pluginId;
  bodyEl.innerHTML = renderPluginSettingsHtml(pluginId, cfg);
  wireExperimentalPluginSettings(bodyEl, pluginId);
  modal.classList.add('open');
}

function ensureExpPluginModalWired() {
  if (_expPluginModalWired) return;
  _expPluginModalWired = true;

  const overlay = document.getElementById('expPluginSettingsModal');
  overlay?.addEventListener('click', (e) => {
    if (e.target === overlay) closeExpPluginSettingsModal();
  });

  document.getElementById('expPluginModalCancel')?.addEventListener('click', closeExpPluginSettingsModal);

  document.getElementById('expPluginModalSave')?.addEventListener('click', async () => {
    const bodyEl = document.getElementById('expPluginModalBody');
    const btn = document.getElementById('expPluginModalSave');
    if (!bodyEl || !btn) return;
    const pluginId = bodyEl.dataset.pluginId;
    if (!pluginId) return;

    const card = document.querySelector(`.exp-plugin-card[data-plugin-id="${CSS.escape(pluginId)}"]`);
    const enabled = card?.querySelector('.exp-plugin-enable')?.checked;
    const body = { ...collectPluginSettingsFromContainer(bodyEl, pluginId), enabled };

    btn.disabled = true;
    const prev = btn.textContent;
    btn.textContent = 'Saving…';
    try {
      await postPluginConfig(pluginId, body);
      btn.textContent = 'Saved ✓';
      refreshExperimentalRuntime([pluginId]);
      setTimeout(() => {
        closeExpPluginSettingsModal();
        btn.textContent = prev;
      }, 500);
    } catch (e) {
      btn.textContent = 'Error';
      setTimeout(() => { btn.textContent = prev; }, 2000);
    } finally {
      btn.disabled = false;
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.getElementById('expPluginSettingsModal')?.classList.contains('open')) {
      closeExpPluginSettingsModal();
    }
  });
}

const BPM_LIVE_LOOKS = [
  { id: 'sound_flash', label: 'Beat flash' },
  { id: 'sound_pulse_bass', label: 'Bass pulse' },
  { id: 'sound_pulse_energy', label: 'Energy pulse' },
  { id: 'sound_pulse_treble', label: 'Treble pulse' },
  { id: 'sound_strobe', label: 'Energy strobe' },
  { id: 'sound_strobe_bass', label: 'Bass strobe' },
  { id: 'sound_chase', label: 'Bass chase (BPM)' },
  { id: 'sound_wave', label: 'Energy color wave (BPM)' },
  { id: 'sound_vu', label: 'VU meter (rig + cells)' },
  { id: 'sound_vu_multicell', label: 'VU meter (multicell only)' },
  { id: 'sound_vu_lr', label: 'VU meter (left → right)' },
  { id: 'sound_vu_tb', label: 'VU meter (top → bottom)' },
  { id: 'spectrum', label: 'Spectrum (4-band)' },
  { id: 'kick_chase', label: 'Kick chase (BPM + bass)' },
  { id: 'mid_treble_alternate', label: 'Mid / treble alternate' },
  { id: 'sub_flash', label: 'Sub flash' },
  { id: 'auto_rotate', label: 'Auto rotate sound looks' },
];

const BPM_VU_LOOK_IDS = new Set([
  'sound_vu',
  'sound_vu_multicell',
  'sound_vu_lr',
  'sound_vu_tb',
]);

function isBpmVuLookId(lookId) {
  return BPM_VU_LOOK_IDS.has(lookId);
}

function renderBpmLiveSequenceSettings(cfg, pluginId) {
  const pid = esc(pluginId);
  const look = cfg.look || 'sound_flash';
  const lookOptions = BPM_LIVE_LOOKS.map((o) =>
    `<option value="${esc(o.id)}"${o.id === look ? ' selected' : ''}>${esc(o.label)}</option>`,
  ).join('');
  return `
    <div class="exp-plugin-settings-grid" data-settings-for="${pid}">
      <div class="exp-plugin-field">
        <span class="exp-plugin-field-label">Look</span>
        <select class="audio-config-select" data-field="look" style="max-width:100%">${lookOptions}</select>
        <p class="exp-plugin-field-hint">All looks react to live audio (smoothed for DMX). Chase and wave also follow BPM. Auto rotate cycles sound looks every 8 beats.</p>
      </div>
      <div class="exp-plugin-field">
        <span class="exp-plugin-field-label">Motion cycle (beats)</span>
        <div class="audio-gain-row">
          <input type="range" data-field="cycle_beats" min="1" max="16" step="1" value="${cfg.cycle_beats ?? 4}">
          <span data-cycle-beats-label>${cfg.cycle_beats ?? 4} beat${(cfg.cycle_beats ?? 4) === 1 ? '' : 's'}</span>
        </div>
        <p class="exp-plugin-field-hint">Affects BPM-driven chase and wave only. At speed 1, one cycle ≈ this many beats (4 = one bar).</p>
      </div>
      <div class="exp-plugin-field">
        <span class="exp-plugin-field-label">Effect speed</span>
        <div class="audio-gain-row">
          <input type="range" data-field="effect_speed" min="0.25" max="4" step="0.25" value="${cfg.effect_speed ?? 1}">
          <span data-effect-speed-label>${cfg.effect_speed ?? 1}×</span>
        </div>
      </div>
      <div class="exp-plugin-vu-settings${isBpmVuLookId(look) ? '' : ' is-hidden'}" data-vu-settings>
        <div class="exp-plugin-settings-head" style="padding-top:4px">VU meter</div>
        <div class="exp-plugin-field">
          <span class="exp-plugin-field-label">React gain</span>
          <div class="audio-gain-row">
            <input type="range" data-field="react_gain" min="0.25" max="3" step="0.05" value="${cfg.react_gain ?? 1}">
            <span data-react-gain-label>${parseFloat(cfg.react_gain ?? 1).toFixed(2)}×</span>
          </div>
          <p class="exp-plugin-field-hint">Scales audio before the meter — higher fills more cells on quieter tracks.</p>
        </div>
        <div class="exp-plugin-field">
          <span class="exp-plugin-field-label">Fall delay</span>
          <div class="audio-gain-row">
            <input type="range" data-field="react_delay_ms" min="0" max="1200" step="20" value="${cfg.react_delay_ms ?? 180}">
            <span data-react-delay-label>${cfg.react_delay_ms ?? 180} ms</span>
          </div>
          <p class="exp-plugin-field-hint">How long the bar takes to drop after peaks (0 = instant). Attack stays fast like a classic VU.</p>
        </div>
        <div class="exp-plugin-field">
          <span class="exp-plugin-field-label">Multicell scale</span>
          <div class="audio-gain-row">
            <input type="range" data-field="multicell_scale" min="0.05" max="1" step="0.05" value="${cfg.multicell_scale ?? 1}">
            <span data-multicell-scale-label>${Math.round((cfg.multicell_scale ?? 1) * 100)}%</span>
          </div>
          <p class="exp-plugin-field-hint">Uses only the bottom portion of each multicell strip for the meter. At full level, red stays on the top active cell (not the physical top of the fixture).</p>
        </div>
      </div>
      <label class="exp-plugin-check">
        <input type="checkbox" data-field="yield_sequence" ${cfg.yield_sequence !== false ? 'checked' : ''}>
        <span><strong>Yield to deck sequences</strong><br><span class="exp-plugin-field-hint">Pause this effect while a sequencer deck is playing.</span></span>
      </label>
      <label class="exp-plugin-check">
        <input type="checkbox" data-field="use_halftime" ${cfg.use_halftime ? 'checked' : ''}>
        <span><strong>Use half-time BPM</strong><br><span class="exp-plugin-field-hint">Match Beatport-style or halftime counting instead of the fast grid.</span></span>
      </label>
      <label class="exp-plugin-check">
        <input type="checkbox" data-field="blackout_no_bpm" ${cfg.blackout_no_bpm !== false ? 'checked' : ''}>
        <span><strong>Blackout when BPM is lost</strong><br><span class="exp-plugin-field-hint">Set affected fixtures to off when tempo lock is gone (breakdowns, silence).</span></span>
      </label>
      <div class="exp-plugin-field">
        <span class="exp-plugin-field-label">Output intensity</span>
        <div class="audio-gain-row">
          <input type="range" data-field="intensity" min="10" max="100" step="5" value="${cfg.intensity ?? 85}">
          <span data-intensity-label>${cfg.intensity ?? 85}%</span>
        </div>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" data-action="open-audio">Open audio input setup</button>
    </div>`;
}

function renderGenericPluginSettings(_cfg, pluginId) {
  return `<p class="exp-plugin-field-hint">No settings UI for <code>${esc(pluginId)}</code> yet.</p>`;
}

const AUDIO_VIZ_MODES = [
  { id: 'studio', label: 'Studio (EQ + waveform)' },
  { id: 'waveform', label: 'Waveform (full screen)' },
  { id: 'eq_full', label: 'EQ bars (large)' },
  { id: 'mirror', label: 'Mirror bars (center)' },
  { id: 'radial', label: 'Radial spectrum' },
  { id: 'scope', label: 'Oscilloscope trace' },
];

function renderAudioVisualizerSettings(cfg, pluginId) {
  const pid = esc(pluginId);
  const viewerPath = `/api/plugins/${pid}/`;
  const mode = cfg.visual_mode || 'studio';
  const modeOptions = AUDIO_VIZ_MODES.map((o) =>
    `<option value="${esc(o.id)}"${o.id === mode ? ' selected' : ''}>${esc(o.label)}</option>`,
  ).join('');
  return `
    <div class="exp-plugin-settings-grid" data-settings-for="${pid}">
      <p class="exp-plugin-field-hint">
        Pick a visual layout below. The open tab picks up changes within ~2 seconds after Save (no reload needed).
      </p>
      <div class="exp-plugin-field">
        <span class="exp-plugin-field-label">Visual style</span>
        <select class="audio-config-select" data-field="visual_mode" style="max-width:100%">${modeOptions}</select>
      </div>
      <div class="exp-plugin-field">
        <span class="exp-plugin-field-label">Sensitivity</span>
        <div class="audio-gain-row">
          <input type="range" data-field="sensitivity" min="0.5" max="2" step="0.05" value="${cfg.sensitivity ?? 1}">
          <span data-viz-sensitivity-label>${parseFloat(cfg.sensitivity ?? 1).toFixed(2)}×</span>
        </div>
      </div>
      <label class="exp-plugin-check">
        <input type="checkbox" data-field="show_bpm_alts" ${cfg.show_bpm_alts !== false ? 'checked' : ''}>
        <span><strong>Show half / double BPM</strong><br><span class="exp-plugin-field-hint">Extra tempo readouts under the BPM number.</span></span>
      </label>
      <button type="button" class="btn btn-primary btn-sm" data-action="open-viewer-inline" data-viewer-path="${esc(viewerPath)}">
        Open visualizer in new tab
      </button>
    </div>`;
}

function renderPluginSettingsHtml(pluginId, cfg) {
  if (pluginId === 'bpm-live-sequence') return renderBpmLiveSequenceSettings(cfg, pluginId);
  if (pluginId === 'audio-visualizer') return renderAudioVisualizerSettings(cfg, pluginId);
  return renderGenericPluginSettings(cfg, pluginId);
}

function openExperimentalViewer(viewerPath) {
  const url = viewerPath || '';
  if (!url) return;
  window.open(url, '_blank', 'noopener,noreferrer');
}

function collectPluginSettingsFromContainer(root, pluginId) {
  const body = {};
  const grid = root.querySelector('[data-settings-for]') || root.querySelector('.exp-plugin-settings-grid');
  if (!grid) return body;

  if (pluginId === 'bpm-live-sequence') {
    body.yield_sequence = !!grid.querySelector('[data-field="yield_sequence"]')?.checked;
    body.use_halftime = !!grid.querySelector('[data-field="use_halftime"]')?.checked;
    body.blackout_no_bpm = !!grid.querySelector('[data-field="blackout_no_bpm"]')?.checked;
    body.look = grid.querySelector('[data-field="look"]')?.value || 'sound_flash';
    body.intensity = parseInt(grid.querySelector('[data-field="intensity"]')?.value || '85', 10);
    body.cycle_beats = parseInt(grid.querySelector('[data-field="cycle_beats"]')?.value || '4', 10);
    body.effect_speed = parseFloat(grid.querySelector('[data-field="effect_speed"]')?.value || '1');
    body.react_gain = parseFloat(grid.querySelector('[data-field="react_gain"]')?.value || '1');
    body.react_delay_ms = parseInt(grid.querySelector('[data-field="react_delay_ms"]')?.value || '180', 10);
    body.multicell_scale = parseFloat(grid.querySelector('[data-field="multicell_scale"]')?.value || '1');
  }
  if (pluginId === 'audio-visualizer') {
    body.visual_mode = grid.querySelector('[data-field="visual_mode"]')?.value || 'studio';
    body.sensitivity = parseFloat(grid.querySelector('[data-field="sensitivity"]')?.value || '1');
    body.show_bpm_alts = !!grid.querySelector('[data-field="show_bpm_alts"]')?.checked;
  }
  return body;
}

function syncBpmLiveVuSettingsPanel(root) {
  const look = root.querySelector('[data-field="look"]')?.value || '';
  const panel = root.querySelector('[data-vu-settings]');
  if (!panel) return;
  panel.classList.toggle('is-hidden', !isBpmVuLookId(look));
}

function wireExperimentalPluginSettings(root, pluginId) {
  const intensity = root.querySelector('[data-field="intensity"]');
  const intensityLabel = root.querySelector('[data-intensity-label]');
  intensity?.addEventListener('input', () => {
    if (intensityLabel) intensityLabel.textContent = intensity.value + '%';
  });

  const cycleBeats = root.querySelector('[data-field="cycle_beats"]');
  const cycleBeatsLabel = root.querySelector('[data-cycle-beats-label]');
  cycleBeats?.addEventListener('input', () => {
    if (cycleBeatsLabel) {
      const n = parseInt(cycleBeats.value, 10);
      cycleBeatsLabel.textContent = `${n} beat${n === 1 ? '' : 's'}`;
    }
  });

  const effectSpeed = root.querySelector('[data-field="effect_speed"]');
  const effectSpeedLabel = root.querySelector('[data-effect-speed-label]');
  effectSpeed?.addEventListener('input', () => {
    if (effectSpeedLabel) effectSpeedLabel.textContent = `${effectSpeed.value}×`;
  });

  const reactGain = root.querySelector('[data-field="react_gain"]');
  const reactGainLabel = root.querySelector('[data-react-gain-label]');
  reactGain?.addEventListener('input', () => {
    if (reactGainLabel) reactGainLabel.textContent = `${parseFloat(reactGain.value).toFixed(2)}×`;
  });

  const reactDelay = root.querySelector('[data-field="react_delay_ms"]');
  const reactDelayLabel = root.querySelector('[data-react-delay-label]');
  reactDelay?.addEventListener('input', () => {
    if (reactDelayLabel) reactDelayLabel.textContent = `${reactDelay.value} ms`;
  });

  const multicellScale = root.querySelector('[data-field="multicell_scale"]');
  const multicellScaleLabel = root.querySelector('[data-multicell-scale-label]');
  multicellScale?.addEventListener('input', () => {
    if (multicellScaleLabel) {
      multicellScaleLabel.textContent = `${Math.round(parseFloat(multicellScale.value) * 100)}%`;
    }
  });

  const lookSelect = root.querySelector('[data-field="look"]');
  lookSelect?.addEventListener('change', () => syncBpmLiveVuSettingsPanel(root));
  if (pluginId === 'bpm-live-sequence') syncBpmLiveVuSettingsPanel(root);

  root.querySelector('[data-action="open-audio"]')?.addEventListener('click', () => {
    closeExpPluginSettingsModal();
    document.querySelector('.config-sidebar-btn[data-cfgtab="devices"]')?.click();
    setTimeout(() => {
      document.querySelector('.device-tab-btn[data-devtab="audio"]')?.click();
      switchAudioSubTab('config');
    }, 50);
  });

  root.querySelector('[data-action="open-viewer-inline"]')?.addEventListener('click', (e) => {
    openExperimentalViewer(e.currentTarget.dataset.viewerPath);
  });

  const vizSens = root.querySelector('[data-field="sensitivity"]');
  const vizSensLabel = root.querySelector('[data-viz-sensitivity-label]');
  vizSens?.addEventListener('input', () => {
    if (vizSensLabel) vizSensLabel.textContent = `${parseFloat(vizSens.value).toFixed(2)}×`;
  });
}

function wireExperimentalPluginCard(card, pluginId, meta) {
  ensureExpPluginModalWired();

  const enableInput = card.querySelector('.exp-plugin-enable');
  enableInput?.addEventListener('change', async () => {
    const on = enableInput.checked;
    setExperimentalCardEnabled(card, on);
    try {
      await postPluginConfig(pluginId, { enabled: on });
      refreshExperimentalRuntime([pluginId]);
    } catch (e) {
      enableInput.checked = !on;
      setExperimentalCardEnabled(card, !on);
      console.error('Plugin enable failed', e);
    }
  });

  card.querySelector('[data-action="configure-plugin"]')?.addEventListener('click', () => {
    openExpPluginSettingsModal(meta);
  });

  card.querySelector('[data-action="open-viewer"]')?.addEventListener('click', () => {
    openExperimentalViewer(meta.viewerPath || `/api/plugins/${pluginId}/`);
  });
}

async function renderExperimentalPluginCard(meta) {
  const pluginId = meta.id;
  const cfg = await fetchPluginConfig(pluginId);
  const enabled = cfg.enabled === true || cfg.enabled === '1' || meta.enabled === true;

  const card = document.createElement('article');
  card.className = 'exp-plugin-card' + (enabled ? ' is-on' : ' is-off');
  card.dataset.pluginId = pluginId;
  if (meta.viewerPath) card.dataset.viewerPath = meta.viewerPath;

  const viewerBtn = meta.viewerPath
    ? `<button type="button" class="btn btn-primary btn-sm" data-action="open-viewer">Open visualizer</button>`
    : '';

  card.innerHTML =
    `<header class="exp-plugin-header">` +
      `<div class="exp-plugin-title">` +
        `<h4>${esc(meta.name || pluginId)} <span class="experimental-badge">Experimental</span></h4>` +
        `<span class="exp-plugin-version">v${esc(meta.version || '0.0.0')}</span>` +
      `</div>` +
      `<label class="exp-toggle" title="${enabled ? 'Disable' : 'Enable'} ${esc(meta.name || pluginId)}">` +
        `<input type="checkbox" class="exp-plugin-enable" ${enabled ? 'checked' : ''}>` +
        `<span class="exp-toggle-track" aria-hidden="true"></span>` +
      `</label>` +
    `</header>` +
    `<p class="exp-plugin-desc">${esc(meta.description || '')}</p>` +
    `<div class="exp-plugin-status" data-runtime-for="${esc(pluginId)}"></div>` +
    `<div class="exp-plugin-card-footer">` +
      viewerBtn +
      `<button type="button" class="btn btn-secondary btn-sm" data-action="configure-plugin">Configure…</button>` +
    `</div>`;

  wireExperimentalPluginCard(card, pluginId, meta);
  refreshExperimentalRuntime([pluginId]);
  return card;
}

async function loadExperimentalConfig(quiet) {
  const list = document.getElementById('experimentalPluginsList');
  const pathHint = document.getElementById('expPluginsPathHint');
  if (!list) return;

  ensureExpPluginModalWired();

  if (_experimentalPollTimer) {
    clearInterval(_experimentalPollTimer);
    _experimentalPollTimer = null;
  }

  try {
    const plugins = await fetch('/api/plugins').then((r) => r.json());
    if (pathHint) pathHint.textContent = 'Changes to plugin folders require a hub restart.';
    if (!plugins.length) {
      list.innerHTML =
        '<div class="exp-plugin-card" style="padding:18px"><p class="config-desc">No plugins loaded. See <code>plugins/README.md</code>.</p></div>';
      return;
    }

    list.innerHTML = '';
    for (const p of plugins) {
      list.appendChild(await renderExperimentalPluginCard(p));
    }

    const ids = plugins.map((x) => x.id);
    _experimentalPollTimer = setInterval(() => {
      if (!document.getElementById('cfgpage-experimental')?.classList.contains('active')) {
        clearInterval(_experimentalPollTimer);
        _experimentalPollTimer = null;
        return;
      }
      refreshExperimentalRuntime(ids);
    }, 2000);
  } catch (e) {
    if (!quiet) console.error('Experimental plugins load failed', e);
    list.innerHTML = '<p class="config-desc" style="color:var(--danger)">Could not load plugins.</p>';
  }
}

function formatExperimentalRuntimeReason(rt) {
  if (rt.reason === 'sequence_playing') return 'Paused — deck sequence playing';
  if (rt.reason === 'audio_inactive') return 'Waiting for audio capture';
  if (rt.reason === 'no_bpm') {
    return rt.blackout ? 'No BPM — blackout' : 'Waiting for BPM lock';
  }
  if (rt.reason === 'disabled') return 'Feature off';
  return 'Standby';
}

async function refreshExperimentalRuntime(ids) {
  for (const id of ids) {
    const el = document.querySelector(`[data-runtime-for="${id}"]`);
    if (!el) continue;
    try {
      const st = await fetch(`/api/plugins/${id}/status`).then((r) => r.json());
      const rt = st.runtime || {};
      if (rt.active) {
        if (id === 'bpm-live-sequence') {
          const lookLabel = BPM_LIVE_LOOKS.find((o) => o.id === (rt.effective_look || rt.look))?.label
            || rt.effective_look || rt.look || '—';
          el.innerHTML =
            `<span class="experimental-runtime-pill active">Live</span>` +
            `${rt.bpm || '—'} BPM · ${esc(lookLabel)} · ${rt.fixtures ?? 0} fixtures`;
        } else {
          el.innerHTML = `<span class="experimental-runtime-pill active">Running</span>`;
        }
      } else {
        el.innerHTML =
          `<span class="experimental-runtime-pill">${esc(formatExperimentalRuntimeReason(rt))}</span>` +
          (id === 'bpm-live-sequence' && rt.reason === 'audio_inactive'
            ? ' — configure under Devices → Audio Input'
            : '');
      }
    } catch {
      el.textContent = '';
    }
  }
}

// ═══════════════════════════════════════════════════════════════
//  About
// ═══════════════════════════════════════════════════════════════
let _updatePollTimer = null;

function renderUpdateStatus(status, versionInfo) {
  const statusEl = document.getElementById('aboutUpdateStatus');
  const progressWrap = document.getElementById('aboutUpdateProgress');
  const progressBar = document.getElementById('aboutUpdateProgressBar');
  const progressLabel = document.getElementById('aboutUpdateProgressLabel');
  const btnCheck = document.getElementById('btnUpdateCheck');
  const btnDownload = document.getElementById('btnUpdateDownload');
  const btnApply = document.getElementById('btnUpdateApply');
  const btnRelease = document.getElementById('btnUpdateReleaseLink');
  const notesEl = document.getElementById('aboutUpdateNotes');
  if (!statusEl) return;

  btnCheck.disabled = status.status === 'checking' || status.status === 'downloading' || status.status === 'applying';
  btnDownload.style.display = 'none';
  btnApply.style.display = 'none';
  progressWrap.style.display = 'none';
  notesEl.style.display = 'none';
  btnRelease.style.display = 'none';

  const current = status.currentVersion || versionInfo?.version || '\u2014';
  if (status.status === 'checking') {
    statusEl.textContent = 'Checking for updates…';
  } else if (status.status === 'downloading') {
    statusEl.textContent = `Downloading v${status.latestVersion}…`;
    progressWrap.style.display = '';
    progressBar.style.width = `${status.progress || 0}%`;
    progressLabel.textContent = `${status.progress || 0}%`;
  } else if (status.status === 'applying') {
    statusEl.textContent = 'Installing update — hub will restart…';
  } else if (status.status === 'ready') {
    statusEl.innerHTML = `<span style="color:var(--green)">v${status.latestVersion} downloaded — ready to install.</span>`;
    if (versionInfo?.canAutoUpdate) btnApply.style.display = '';
    else statusEl.innerHTML += ' Extract the zip manually over your install folder (keep <code>data/</code>).';
  } else if (status.status === 'available') {
    statusEl.innerHTML = `<span style="color:var(--yellow)">Update available: v${current} \u2192 v${status.latestVersion}</span>`;
    if (versionInfo?.canAutoUpdate) btnDownload.style.display = '';
    else statusEl.innerHTML += '<br><span style="font-size:12px">Download the release zip from GitHub and extract over your install folder.</span>';
  } else if (status.status === 'error') {
    statusEl.innerHTML = `<span style="color:var(--danger)">Update check failed: ${esc(status.error || 'Unknown error')}</span>`;
  } else {
    statusEl.textContent = `You are on the latest release (v${current}).`;
  }

  if (status.releaseUrl) {
    btnRelease.href = status.releaseUrl;
    btnRelease.style.display = '';
  }
  if (status.releaseNotes) {
    notesEl.textContent = status.releaseNotes;
    notesEl.style.display = '';
  }
}

async function refreshUpdateStatus(versionInfo) {
  try {
    const status = await fetch('/api/update/status').then(r => r.json());
    renderUpdateStatus(status, versionInfo);
    if (status.status === 'downloading') {
      clearTimeout(_updatePollTimer);
      _updatePollTimer = setTimeout(() => refreshUpdateStatus(versionInfo), 800);
    }
    return status;
  } catch (e) {
    document.getElementById('aboutUpdateStatus').textContent = 'Could not load update status.';
    return null;
  }
}

async function loadAboutInfo() {
  try {
    const info = await fetch('/api/version').then(r => r.json());
    document.getElementById('aboutVersion').textContent     = 'Version ' + info.version;
    document.getElementById('aboutVersionValue').textContent = info.version;
    const installEl = document.getElementById('aboutInstallDir');
    if (installEl) installEl.textContent = info.installDir || '\u2014';
    document.getElementById('aboutNodeVersion').textContent  = info.node + ' (' + info.platform + '/' + info.arch + ')';
    document.getElementById('aboutFfmpegVersion').textContent  = info.ffmpeg || '\u2014';
    document.getElementById('aboutFfprobeVersion').textContent = info.ffprobe || '\u2014';
    const tbody = document.getElementById('aboutLicensesBody');
    tbody.innerHTML = '';
    if (info.licenses && info.licenses.length) {
      for (const dep of info.licenses) {
        const tr = document.createElement('tr');
        const nameHtml = dep.homepage
          ? `<a href="${dep.homepage}" target="_blank" rel="noopener" style="color:var(--cyan);text-decoration:none">${dep.name}</a>`
          : dep.name;
        tr.innerHTML = `<td>${nameHtml}</td><td>${dep.version}</td><td>${dep.license}</td><td style="color:var(--text-dim)">${dep.author || '\u2014'}</td>`;
        tbody.appendChild(tr);
      }
    }
    await refreshUpdateStatus(info);
  } catch (e) { console.error('Failed to load version info', e); }
}

document.getElementById('btnUpdateCheck')?.addEventListener('click', async () => {
  renderUpdateStatus({ status: 'checking' });
  try {
    const status = await fetch('/api/update/check', { method: 'POST', headers: authHeaders() }).then(r => r.json());
    const info = await fetch('/api/version').then(r => r.json());
    renderUpdateStatus(status, info);
  } catch (e) {
    renderUpdateStatus({ status: 'error', error: e.message });
  }
});

document.getElementById('btnUpdateDownload')?.addEventListener('click', async () => {
  renderUpdateStatus({ status: 'downloading', progress: 0 });
  try {
    const status = await fetch('/api/update/download', { method: 'POST', headers: authHeaders() }).then(r => r.json());
    const info = await fetch('/api/version').then(r => r.json());
    renderUpdateStatus(status, info);
    if (status.status === 'downloading') refreshUpdateStatus(info);
  } catch (e) {
    renderUpdateStatus({ status: 'error', error: e.message });
  }
});

document.getElementById('btnUpdateApply')?.addEventListener('click', async () => {
  if (!confirm('Install the downloaded update and restart the hub? Playback will stop briefly.')) return;
  try {
    await fetch('/api/update/apply', { method: 'POST', headers: authHeaders() });
    renderUpdateStatus({ status: 'applying' });
  } catch (e) {
    alert(e.message || 'Apply failed');
  }
});

// ═══════════════════════════════════════════════════════════════
//  App Settings
// ═══════════════════════════════════════════════════════════════
async function loadAppSettings() {
  try {
    const config = await fetch('/api/config').then(r => r.json());
    const chk = document.getElementById('settingDmxOnStartup');
    const lbl = document.getElementById('settingDmxOnStartupLabel');
    const isOn = config.dmx_output_on_startup === '1' || config.dmx_output_on_startup === 'true';
    chk.checked = isOn;
    lbl.textContent = isOn ? 'On' : 'Off';
    const dbgChk = document.getElementById('settingDebugLogging');
    const dbgLbl = document.getElementById('settingDebugLoggingLabel');
    const dbgOn = config.debug_logging === '1';
    dbgChk.checked = dbgOn;
    dbgLbl.textContent = dbgOn ? 'On' : 'Off';
    const logLevelEl = document.getElementById('settingLogLevel');
    if (logLevelEl) logLevelEl.value = config.log_level || 'info';
    const logColorChk = document.getElementById('settingLogColor');
    const logColorLbl = document.getElementById('settingLogColorLabel');
    if (logColorChk) {
      const colorOn = config.log_color !== '0';
      logColorChk.checked = colorOn;
      if (logColorLbl) logColorLbl.textContent = colorOn ? 'On' : 'Off';
    }
    if (config.analysis_target_peaks)       document.getElementById('settingAnalysisPeaks').value       = config.analysis_target_peaks;
    const wfSource = document.getElementById('settingAnalysisWaveformSource');
    if (wfSource) {
      const mode = config.analysis_waveform_source
        || (config.analysis_use_vdj_waveform === '0' ? 'ffmpeg' : 'vdj');
      wfSource.value = mode === 'ffmpeg' ? 'ffmpeg' : 'vdj';
    }
    const vdjCache = document.getElementById('settingVdjCacheDbPath');
    const cfgVdjCache = document.getElementById('cfgVdjCacheDbPath');
    const cacheVal = config.vdj_cache_db_path || '';
    if (vdjCache) vdjCache.value = cacheVal;
    if (cfgVdjCache) cfgVdjCache.value = cacheVal;
    if (config.analysis_sample_rate)        document.getElementById('settingAnalysisSampleRate').value   = config.analysis_sample_rate;
    if (config.analysis_section_sensitivity) document.getElementById('settingAnalysisSensitivity').value = config.analysis_section_sensitivity;
    if (config.analysis_normalize_pct)      document.getElementById('settingAnalysisNormalize').value    = config.analysis_normalize_pct;
    (async () => {
      try {
        const stemRes = await fetch('/api/stems/status');
        const stemInfo = await stemRes.json();
        const icon = document.getElementById('stemStatusIcon');
        const label = document.getElementById('stemStatusLabel');
        const detail = document.getElementById('stemStatusDetail');
        if (stemInfo.demucs && stemInfo.demucs.available) {
          icon.textContent = '\u2705'; label.textContent = 'Demucs Available';
          detail.textContent = `Mode: ${stemInfo.demucs.mode}${stemInfo.demucs.version ? ' v' + stemInfo.demucs.version : ''} \u2014 high-quality ML-based stem separation`;
        } else if (stemInfo.spectral_fallback) {
          icon.textContent = '\u26A1'; label.textContent = 'Spectral Fallback (FFmpeg)';
          detail.textContent = 'FFmpeg spectral filters available \u2014 frequency-band isolation (no Demucs detected)';
        } else {
          icon.textContent = '\u274C'; label.textContent = 'Not Available';
          detail.textContent = 'Neither Demucs nor FFmpeg detected. Install Demucs or ensure FFmpeg is in PATH.';
        }
      } catch (e) {
        document.getElementById('stemStatusIcon').textContent = '\u26A0\uFE0F';
        document.getElementById('stemStatusLabel').textContent = 'Status Check Failed';
        document.getElementById('stemStatusDetail').textContent = e.message;
      }
    })();
    const authChk = document.getElementById('settingAuthEnabled');
    const authLbl = document.getElementById('settingAuthEnabledLabel');
    const authOn = config.auth_enabled === '1';
    authChk.checked = authOn;
    authLbl.textContent = authOn ? 'On' : 'Off';
    document.getElementById('authCredentialsRow').style.display = authOn ? '' : 'none';
    if (config.auth_username) document.getElementById('settingAuthUsername').value = config.auth_username;
    document.getElementById('settingAuthPassword').value = '';
    document.getElementById('authSaveStatus').textContent = '';
    const touchPinOn = config.touch_pin_enabled === '1';
    const touchPinChk = document.getElementById('settingTouchPinEnabled');
    const touchPinLbl = document.getElementById('settingTouchPinEnabledLabel');
    touchPinChk.checked = touchPinOn;
    touchPinLbl.textContent = touchPinOn ? 'On' : 'Off';
    document.getElementById('touchPinConfigRow').style.display = touchPinOn ? '' : 'none';
    document.getElementById('touchPinTimeoutRow').style.display = touchPinOn ? '' : 'none';
    if (config.touch_pin) document.getElementById('settingTouchPin').value = config.touch_pin;
    document.getElementById('settingTouchPinTimeout').value = config.touch_pin_idle_timeout || '0';
    document.getElementById('touchPinSaveStatus').textContent = '';
  } catch(e) { console.error('Failed to load app settings', e); }
}

document.getElementById('settingDmxOnStartup').addEventListener('change', async function() {
  const val = this.checked ? '1' : '0';
  document.getElementById('settingDmxOnStartupLabel').textContent = this.checked ? 'On' : 'Off';
  try { await fetch('/api/config/dmx_output_on_startup', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: val }) }); } catch(e) { console.error('Failed to save setting', e); }
});

document.getElementById('settingDebugLogging').addEventListener('change', async function() {
  const val = this.checked ? '1' : '0';
  document.getElementById('settingDebugLoggingLabel').textContent = this.checked ? 'On' : 'Off';
  try { await fetch('/api/config/debug_logging', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: val }) }); } catch(e) { console.error('Failed to save debug logging setting', e); }
});

const settingLogLevelEl = document.getElementById('settingLogLevel');
if (settingLogLevelEl) {
  settingLogLevelEl.addEventListener('change', async function() {
    try {
      await fetch('/api/config/log_level', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: this.value }) });
    } catch (e) {
      console.error('Failed to save log level', e);
    }
  });
}

const settingLogColorEl = document.getElementById('settingLogColor');
if (settingLogColorEl) {
  settingLogColorEl.addEventListener('change', async function() {
    const val = this.checked ? '1' : '0';
    const lbl = document.getElementById('settingLogColorLabel');
    if (lbl) lbl.textContent = this.checked ? 'On' : 'Off';
    try {
      await fetch('/api/config/log_color', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: val }) });
    } catch (e) {
      console.error('Failed to save log color setting', e);
    }
  });
}

['settingAnalysisPeaks', 'settingAnalysisSampleRate', 'settingAnalysisSensitivity', 'settingAnalysisNormalize'].forEach(id => {
  const keyMap = { settingAnalysisPeaks: 'analysis_target_peaks', settingAnalysisSampleRate: 'analysis_sample_rate', settingAnalysisSensitivity: 'analysis_section_sensitivity', settingAnalysisNormalize: 'analysis_normalize_pct' };
  document.getElementById(id).addEventListener('change', async function() {
    try { await fetch(`/api/config/${keyMap[id]}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: this.value }) }); } catch(e) { console.error('Failed to save analysis setting', e); }
  });
});
const settingAnalysisWaveformSource = document.getElementById('settingAnalysisWaveformSource');
if (settingAnalysisWaveformSource) {
  settingAnalysisWaveformSource.addEventListener('change', async function() {
    const v = this.value === 'ffmpeg' ? 'ffmpeg' : 'vdj';
    try {
      await fetch('/api/config/analysis_waveform_source', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: v }) });
      await fetch('/api/config/analysis_use_vdj_waveform', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: v === 'vdj' ? '1' : '0' }) });
    } catch (e) { console.error('Failed to save waveform source', e); }
  });
}
async function saveVdjCacheDbPath(value) {
  const v = (value || '').trim();
  await fetch('/api/config/vdj_cache_db_path', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: v }) });
  const other = document.getElementById('settingVdjCacheDbPath');
  const cfg = document.getElementById('cfgVdjCacheDbPath');
  if (other && other !== document.activeElement) other.value = v;
  if (cfg && cfg !== document.activeElement) cfg.value = v;
}
const settingVdjCacheDbPath = document.getElementById('settingVdjCacheDbPath');
if (settingVdjCacheDbPath) {
  settingVdjCacheDbPath.addEventListener('change', function() { saveVdjCacheDbPath(this.value).catch((e) => console.error(e)); });
}
const cfgVdjCacheDbPathEl = document.getElementById('cfgVdjCacheDbPath');
if (cfgVdjCacheDbPathEl) {
  cfgVdjCacheDbPathEl.addEventListener('change', function() { saveVdjCacheDbPath(this.value).catch((e) => console.error(e)); });
}

document.getElementById('settingAuthEnabled').addEventListener('change', async function() {
  const enabled = this.checked;
  const lbl = document.getElementById('settingAuthEnabledLabel');
  const credRow = document.getElementById('authCredentialsRow');
  lbl.textContent = enabled ? 'On' : 'Off';
  credRow.style.display = enabled ? '' : 'none';
  if (!enabled) {
    try {
      await authFetch('/api/auth/setup', { method: 'POST', body: JSON.stringify({ enabled: false }) });
      _authEnabled = false; _authToken = null; sessionStorage.removeItem('authToken');
      document.getElementById('authSaveStatus').innerHTML = '<span style="color:var(--green)">Auth disabled</span>';
    } catch (e) { console.error('Failed to disable auth', e); }
  } else {
    document.getElementById('settingAuthUsername').focus();
    document.getElementById('authSaveStatus').textContent = 'Set username and password, then click Save.';
  }
});

document.getElementById('btnSaveAuthCredentials').addEventListener('click', async function() {
  const username = document.getElementById('settingAuthUsername').value.trim();
  const password = document.getElementById('settingAuthPassword').value;
  const statusEl = document.getElementById('authSaveStatus');
  statusEl.textContent = '';
  if (!username) { statusEl.innerHTML = '<span style="color:var(--accent)">Username is required</span>'; return; }
  if (!password || password.length < 4) { statusEl.innerHTML = '<span style="color:var(--accent)">Password must be at least 4 characters</span>'; return; }
  this.disabled = true; this.textContent = 'Saving...';
  try {
    const res = await fetch('/api/auth/setup', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ enabled: true, username, password }) });
    const data = await res.json();
    if (!res.ok) { statusEl.innerHTML = `<span style="color:var(--accent)">${data.error || 'Save failed'}</span>`; return; }
    if (data.token) { _authToken = data.token; sessionStorage.setItem('authToken', data.token); }
    _authEnabled = true;
    statusEl.innerHTML = '<span style="color:var(--green)">Credentials saved &#10003;</span>';
    document.getElementById('settingAuthPassword').value = '';
  } catch (e) { statusEl.innerHTML = '<span style="color:var(--accent)">Failed to save</span>'; }
  finally { this.disabled = false; this.textContent = 'Save Credentials'; }
});

document.getElementById('settingTouchPinEnabled').addEventListener('change', async function() {
  const enabled = this.checked;
  document.getElementById('settingTouchPinEnabledLabel').textContent = enabled ? 'On' : 'Off';
  document.getElementById('touchPinConfigRow').style.display = enabled ? '' : 'none';
  document.getElementById('touchPinTimeoutRow').style.display = enabled ? '' : 'none';
  try { await authFetch('/api/config/touch_pin_enabled', { method: 'PUT', body: JSON.stringify({ value: enabled ? '1' : '0' }) }); } catch (e) { console.error('Failed to save touch PIN enabled', e); }
});

document.getElementById('btnSaveTouchPin').addEventListener('click', async function() {
  const pin = document.getElementById('settingTouchPin').value.trim();
  const statusEl = document.getElementById('touchPinSaveStatus');
  if (!/^\d{4,6}$/.test(pin)) { statusEl.innerHTML = '<span style="color:var(--accent)">PIN must be 4\u20136 digits</span>'; return; }
  try { await authFetch('/api/config/touch_pin', { method: 'PUT', body: JSON.stringify({ value: pin }) }); statusEl.innerHTML = '<span style="color:var(--green)">Saved &#10003;</span>'; setTimeout(() => { statusEl.textContent = ''; }, 2000); } catch (e) { statusEl.innerHTML = '<span style="color:var(--accent)">Failed to save</span>'; }
});

document.getElementById('btnSaveTouchPinTimeout').addEventListener('click', async function() {
  const timeout = document.getElementById('settingTouchPinTimeout').value;
  try { await authFetch('/api/config/touch_pin_idle_timeout', { method: 'PUT', body: JSON.stringify({ value: String(timeout) }) }); } catch (e) { console.error('Failed to save touch PIN timeout', e); }
});

// ── App Settings Tab Switching ──
document.querySelectorAll('.settings-tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.settings-tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.settings-tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('settab-' + btn.dataset.settab).classList.add('active');
  });
});

// ── OS2L Tab Switching ──
document.querySelectorAll('.settings-tab-btn[data-os2ltab]').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.settings-tab-btn[data-os2ltab]').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.os2l-tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('os2ltab-' + btn.dataset.os2ltab).classList.add('active');
  });
});

document.getElementById('btnSaveMdnsConfig').addEventListener('click', async () => {
  const btn = document.getElementById('btnSaveMdnsConfig');
  const origText = btn.textContent;
  btn.disabled = true; btn.textContent = 'Saving...';
  try {
    const enabled = document.getElementById('cfgMdnsEnabled').checked ? '1' : '0';
    const hostname = document.getElementById('cfgMdnsHostname').value.trim().replace(/\.local$/i, '') || 'dmxcontrol';
    const networkBind = document.getElementById('cfgNetworkBind').value || '0.0.0.0';
    const networkAdvertise = document.getElementById('cfgNetworkAdvertise').value || 'auto';
    document.getElementById('cfgMdnsHostname').value = hostname;
    await Promise.all([
      fetch('/api/config/mdns_enabled', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: enabled }) }),
      fetch('/api/config/mdns_hostname', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: hostname }) }),
      fetch('/api/config/network_bind', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: networkBind }) }),
      fetch('/api/config/network_interface', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: networkAdvertise }) }),
    ]);
    await fetch('/api/mdns/restart', { method: 'POST' });
    const status = await fetch('/api/mdns/status').then(r => r.json());
    updateMdnsStatus(status);
    btn.textContent = 'Saved!'; btn.style.background = 'var(--green)'; btn.style.color = '#000';
    setTimeout(() => { btn.textContent = origText; btn.style.background = ''; btn.style.color = ''; btn.disabled = false; }, 1500);
  } catch(e) {
    btn.textContent = 'Error!'; btn.style.background = 'var(--danger)';
    setTimeout(() => { btn.textContent = origText; btn.style.background = ''; btn.disabled = false; }, 2000);
  }
});

// ═══════════════════════════════════════════════════════════════
//  Save Helpers
// ═══════════════════════════════════════════════════════════════
async function saveConfigBatch(pairs, btnId) {
  const btn = document.getElementById(btnId);
  const origText = btn.textContent;
  try {
    await Promise.all(pairs.map(([key, value]) =>
      fetch(`/api/config/${key}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: String(value) }) })
    ));
    btn.textContent = 'Saved!'; btn.style.borderColor = 'var(--green)'; btn.style.color = 'var(--green)';
  } catch (e) {
    btn.textContent = 'Error!'; btn.style.borderColor = 'var(--danger)'; btn.style.color = 'var(--danger)';
  }
  setTimeout(() => { btn.textContent = origText; btn.style.borderColor = ''; btn.style.color = ''; }, 1500);
}

// ═══════════════════════════════════════════════════════════════
//  Art-Net Node Management
// ═══════════════════════════════════════════════════════════════
async function loadArtnetNodes() {
  const tbody = document.getElementById('artnetNodesBody');
  showLoading(tbody);
  try {
    const nodes = await fetch('/api/artnet-universes').then(r => r.json());
    document.getElementById('artnetNodeCount').textContent = `${nodes.length} node(s)`;
    tbody.innerHTML = '';
    if (nodes.length === 0) { showEmpty(tbody, 'No Art-Net nodes configured. Click "+ Add Art-Net Node" to create one.'); return; }
    for (const n of nodes) {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input type="checkbox" class="artnet-toggle" data-id="${n.id}" ${n.enabled ? 'checked' : ''}></td>
      <td>${n.local_universe}</td>
      <td>${esc(n.label || '\u2014')}</td>
      <td>${esc(n.ip)}</td>
      <td>${n.port}</td>
      <td>${n.subnet}</td>
      <td>${n.artnet_universe}</td>
      <td>
        <button class="btn btn-secondary btn-sm" onclick="editArtnetNode(${n.id})">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteArtnetNode(${n.id})">Del</button>
      </td>`;
    tbody.appendChild(tr);
  }
  tbody.querySelectorAll('.artnet-toggle').forEach(cb => {
    cb.addEventListener('change', async () => { await fetch(`/api/artnet-universes/${cb.dataset.id}/toggle`, { method: 'POST' }); });
  });
  } catch (e) {
    console.error('Failed to load Art-Net nodes:', e);
    showEmpty(tbody, 'Failed to load Art-Net nodes.');
  }
}

function openArtnetNodeModal(node) {
  document.getElementById('artnetNodeEditId').value = node ? node.id : '';
  document.getElementById('artnetNodeModalTitle').textContent = node ? 'Edit Art-Net Node' : 'Add Art-Net Node';
  document.getElementById('anLocalUniverse').value = node ? node.local_universe : 1;
  document.getElementById('anLabel').value = node ? (node.label || '') : '';
  document.getElementById('anIp').value = node ? node.ip : '255.255.255.255';
  document.getElementById('anPort').value = node ? node.port : 6454;
  document.getElementById('anSubnet').value = node ? node.subnet : 0;
  document.getElementById('anArtnetUniverse').value = node ? node.artnet_universe : 0;
  document.getElementById('artnetNodeError').textContent = '';
  document.getElementById('artnetNodeModal').classList.add('open');
}

document.getElementById('btnAddArtnetNode').addEventListener('click', () => openArtnetNodeModal(null));

document.getElementById('btnSaveArtnetNode').addEventListener('click', async () => {
  const editId = document.getElementById('artnetNodeEditId').value;
  const body = {
    local_universe: +document.getElementById('anLocalUniverse').value,
    label: document.getElementById('anLabel').value.trim(),
    ip: document.getElementById('anIp').value.trim(),
    port: +document.getElementById('anPort').value,
    subnet: +document.getElementById('anSubnet').value,
    artnet_universe: +document.getElementById('anArtnetUniverse').value,
  };
  if (!body.ip) return showError('artnetNodeError', 'IP address is required');
  const url = editId ? `/api/artnet-universes/${editId}` : '/api/artnet-universes';
  const method = editId ? 'PUT' : 'POST';
  const res = await fetch(url, { method, headers: {'Content-Type':'application/json'}, body: JSON.stringify(body) });
  const data = await res.json();
  if (data.error) return showError('artnetNodeError', data.error);
  closeModal('artnetNodeModal');
  loadArtnetNodes();
});

window.editArtnetNode = async (id) => {
  const node = await fetch(`/api/artnet-universes/${id}`).then(r => r.json());
  if (node) openArtnetNodeModal(node);
};
window.deleteArtnetNode = async (id) => {
  if (!confirm('Delete this Art-Net node?')) return;
  await fetch(`/api/artnet-universes/${id}`, { method: 'DELETE' });
  loadArtnetNodes();
};

document.getElementById('btnArtnetBlackout').addEventListener('click', async () => { await fetch('/api/artnet/blackout', { method: 'POST' }); });

document.getElementById('btnSaveArtnetRate').addEventListener('click', () => {
  saveConfigBatch([['artnet_refresh_rate', document.getElementById('cfgArtnetRefreshRate').value]], 'btnSaveArtnetRate');
});

const cfgDjProviderEl = document.getElementById('cfgDjProvider');
if (cfgDjProviderEl) {
  cfgDjProviderEl.addEventListener('change', () => {
    const id = cfgDjProviderEl.value;
    if (id === 'serato') {
      const seratoOn = document.getElementById('cfgSeratoIntegrationEnabled');
      if (seratoOn) seratoOn.checked = true;
    } else if (id === 'denon_engine') {
      const denonOn = document.getElementById('cfgDenonStagelinqEnabled');
      if (denonOn) denonOn.checked = true;
    }
    fetch('/api/dj/providers')
      .then((r) => r.json())
      .then((snap) => {
        snap.active = id;
        applyDjProviderUi(snap);
      })
      .catch(() => {});
  });
}

function buildDjProviderSettingsPayload() {
  const id = document.getElementById('cfgDjProvider')?.value || 'virtualdj';
  const payload = { provider: id };
  if (id === 'virtualdj') {
    const os2lOn = readOs2lEnabledCheckbox();
    const importModeEl = document.getElementById('cfgVdjImportMode');
    payload.vdj = {
      hub_os2l_local: os2lOn,
      os2l_port: document.getElementById('cfgOs2lPort')?.value,
      os2l_service_name: document.getElementById('cfgOs2lServiceName')?.value,
      web_port: document.getElementById('cfgWebPort')?.value,
      subscription_frequency: document.getElementById('cfgFrequency')?.value,
      vdj_db_path: document.getElementById('cfgVdjDbPath')?.value,
      vdj_folder: document.getElementById('cfgVdjFolder')?.value,
      vdj_auto_meta: document.getElementById('cfgVdjAutoMeta')?.checked,
      vdj_deck_count: document.getElementById('cfgVdjDecks')?.value,
      vdj_import_mode: importModeEl ? importModeEl.value : 'smart',
      vdj_cache_db_path: document.getElementById('cfgVdjCacheDbPath')?.value.trim() || '',
      vdj_import_waveform_cache: document.getElementById('cfgVdjImportWaveformCache')?.checked !== false,
      now_playing_enabled: document.getElementById('cfgNowPlayingEnabled')?.checked,
      now_playing_base_url: document.getElementById('cfgNowPlayingBaseUrl')?.value.replace(/\/+$/, ''),
      now_playing_event_id: document.getElementById('cfgNowPlayingEventId')?.value.trim(),
      now_playing_artwork: document.getElementById('cfgNowPlayingArtwork')?.checked,
    };
  } else if (id === 'serato') {
    payload.serato = {
      enabled: document.getElementById('cfgSeratoIntegrationEnabled')?.checked !== false,
      remote_enabled: document.getElementById('cfgSeratoRemoteEnabled')?.checked,
      history_poll: document.getElementById('cfgSeratoHistoryPoll')?.checked,
      library_path: document.getElementById('cfgSeratoLibraryPath')?.value.trim() || '',
      remote_port: document.getElementById('cfgSeratoRemotePort')?.value || '0',
      peer_name: document.getElementById('cfgSeratoPeerName')?.value.trim() || 'Thaluxis-Hub',
    };
  } else if (id === 'denon_engine') {
    payload.denon = {
      enabled: document.getElementById('cfgDenonStagelinqEnabled')?.checked !== false,
      player_mode: document.getElementById('cfgDenonPlayerMode')?.value || '4',
      download_library: document.getElementById('cfgDenonDownloadLibrary')?.checked,
    };
  }
  return payload;
}

const btnSaveDjProvider = document.getElementById('btnSaveDjProvider');
if (btnSaveDjProvider) {
  btnSaveDjProvider.addEventListener('click', async () => {
    const btn = btnSaveDjProvider;
    const origText = btn.textContent;
    try {
      const res = await authFetch('/api/dj/provider-settings', {
        method: 'POST',
        body: JSON.stringify(buildDjProviderSettingsPayload()),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Save failed (${res.status})`);
      btn.textContent = 'Saved!'; btn.style.borderColor = 'var(--green)'; btn.style.color = 'var(--green)';
      await loadDjSoftwareConfig();
    } catch (e) {
      console.error('DJ provider save failed:', e);
      btn.textContent = 'Error!'; btn.style.borderColor = 'var(--danger)'; btn.style.color = 'var(--danger)';
    }
    setTimeout(() => { btn.textContent = origText; btn.style.borderColor = ''; btn.style.color = ''; }, 1500);
  });
}

const btnSeratoReadvertiseRemote = document.getElementById('btnSeratoReadvertiseRemote');
if (btnSeratoReadvertiseRemote) {
  btnSeratoReadvertiseRemote.addEventListener('click', async () => {
    const hint = document.getElementById('cfgSeratoRemoteHint');
    const orig = btnSeratoReadvertiseRemote.textContent;
    btnSeratoReadvertiseRemote.disabled = true;
    btnSeratoReadvertiseRemote.textContent = 'Advertising…';
    try {
      const res = await authFetch('/api/dj/serato/readvertise-remote', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (hint) hint.textContent = data.error || 'Re-advertise failed';
        return;
      }
      if (data.ok) {
        if (hint) {
          hint.innerHTML = `Re-advertised on port <strong>${data.port}</strong> (${esc(data.instanceName || '')}). Enable Remote in Serato or restart DJ Pro if it still does not connect.`;
        }
      } else if (hint) {
        hint.textContent = data.reason === 'already_connected'
          ? 'Remote peer is already connected.'
          : `Could not re-advertise (${data.reason || 'unknown'}).`;
      }
    } catch (e) {
      if (hint) hint.textContent = e.message;
    } finally {
      btnSeratoReadvertiseRemote.disabled = false;
      btnSeratoReadvertiseRemote.textContent = orig;
    }
  });
}

const btnVdjImportLibrary = document.getElementById('btnVdjImportLibrary');
if (btnVdjImportLibrary) {
  btnVdjImportLibrary.addEventListener('click', async () => {
    btnVdjImportLibrary.disabled = true;
    updateVdjImportProgress('Starting…');
    try {
      const res = await fetch('/api/vdj/import', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        updateVdjImportProgress(data.error || 'Import failed to start');
        btnVdjImportLibrary.disabled = false;
        return;
      }
      updateVdjImportProgress('Import started…');
    } catch (e) {
      updateVdjImportProgress(e.message);
      btnVdjImportLibrary.disabled = false;
    }
  });
}

const btnVdjImportWaveformCache = document.getElementById('btnVdjImportWaveformCache');
if (btnVdjImportWaveformCache) {
  btnVdjImportWaveformCache.addEventListener('click', async () => {
    btnVdjImportWaveformCache.disabled = true;
    updateVdjWaveformImportProgress('Starting…');
    try {
      const res = await fetch('/api/vdj/import-waveform-cache', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        updateVdjWaveformImportProgress(data.error || 'Import failed to start');
        btnVdjImportWaveformCache.disabled = false;
        return;
      }
      updateVdjWaveformImportProgress('Import started…');
    } catch (e) {
      updateVdjWaveformImportProgress(e.message);
      btnVdjImportWaveformCache.disabled = false;
    }
  });
}

// ═══════════════════════════════════════════════════════════════
//  Subscriptions CRUD
// ═══════════════════════════════════════════════════════════════
const SUB_CATEGORIES = { track: 'Track', transport: 'Transport', mixer: 'Mixer', loop: 'Loop', soundswitch: 'SoundSwitch', custom: 'Custom' };

async function loadSubscriptions() {
  const tbody = document.getElementById('subsTableBody');
  showLoading(tbody);
  try {
    const subs = await fetch('/api/subscriptions').then(r => r.json());
    const enabled = subs.filter(s => s.enabled);
    document.getElementById('subsEnabledCount').textContent = enabled.length;
    document.getElementById('subsTotalCount').textContent = subs.length;
    tbody.innerHTML = '';
    if (subs.length === 0) { showEmpty(tbody, 'No subscriptions configured.'); return; }
  for (const s of subs) {
    const tr = document.createElement('tr');
    if (!s.enabled) tr.className = 'sub-disabled';
    tr.innerHTML = `
      <td><input type="checkbox" class="sub-toggle" data-id="${s.id}" ${s.enabled ? 'checked' : ''}></td>
      <td><span class="sub-cat ${s.category}">${SUB_CATEGORIES[s.category] || s.category}</span></td>
      <td style="font-size:12px">${esc(s.label || '\u2014')}</td>
      <td class="sub-trigger">${esc(s.trigger)}</td>
      <td>
        <button class="btn btn-secondary btn-sm" onclick="editSubscription(${s.id})">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteSubscription(${s.id})">Del</button>
      </td>`;
    tbody.appendChild(tr);
  }
  } catch (e) {
    console.error('Failed to load subscriptions:', e);
    showEmpty(tbody, 'Failed to load subscriptions.');
  }
  tbody.querySelectorAll('.sub-toggle').forEach(cb => {
    cb.addEventListener('change', async () => { await fetch(`/api/subscriptions/${cb.dataset.id}/toggle`, { method: 'POST' }); loadSubscriptions(); });
  });
}

document.getElementById('btnAddSub').addEventListener('click', () => openSubModal());

async function openSubModal(subId) {
  document.getElementById('subError').textContent = '';
  if (subId) {
    const subs = await fetch('/api/subscriptions').then(r => r.json());
    const s = subs.find(x => x.id === subId);
    if (!s) return;
    document.getElementById('subModalTitle').textContent = 'Edit Subscription';
    document.getElementById('subEditId').value = s.id;
    document.getElementById('subTrigger').value = s.trigger;
    document.getElementById('subLabel').value = s.label || '';
    document.getElementById('subCategory').value = s.category || 'custom';
  } else {
    document.getElementById('subModalTitle').textContent = 'Add Subscription';
    document.getElementById('subEditId').value = '';
    document.getElementById('subTrigger').value = '';
    document.getElementById('subLabel').value = '';
    document.getElementById('subCategory').value = 'custom';
  }
  document.getElementById('subModal').classList.add('open');
}

window.editSubscription = (id) => openSubModal(id);
window.deleteSubscription = async (id) => { if (!confirm('Delete this subscription?')) return; await fetch(`/api/subscriptions/${id}`, { method: 'DELETE' }); loadSubscriptions(); };

document.getElementById('btnSaveSub').addEventListener('click', async () => {
  const editId = document.getElementById('subEditId').value;
  const body = { trigger: document.getElementById('subTrigger').value.trim(), label: document.getElementById('subLabel').value.trim(), category: document.getElementById('subCategory').value };
  if (!body.trigger) return showError('subError', 'Trigger expression is required');
  const url = editId ? `/api/subscriptions/${editId}` : '/api/subscriptions';
  const method = editId ? 'PUT' : 'POST';
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (data.error) return showError('subError', data.error);
  closeModal('subModal');
  loadSubscriptions();
});

document.getElementById('btnResendSubs').addEventListener('click', async () => {
  const res = await fetch('/api/subscriptions/resend', { method: 'POST' });
  const data = await res.json();
  const btn = document.getElementById('btnResendSubs');
  if (data.connected) { btn.textContent = `Sent ${data.count} triggers!`; }
  else { btn.textContent = 'VDJ not connected'; }
  setTimeout(() => { btn.textContent = 'Re-send to VDJ'; }, 2000);
});

// ═══════════════════════════════════════════════════════════════
//  Lighting Config
// ═══════════════════════════════════════════════════════════════
function escapeHtml(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

function renderStrobeGroupOverrides(groups, globalSpeed) {
  const host = document.getElementById('cfgStrobeGroupOverrides');
  if (!host) return;
  if (!groups.length) {
    host.innerHTML = '<p class="config-desc">No groups defined yet.</p>';
    return;
  }
  host.innerHTML = groups.map((g) => {
    const cur = strobeOverrideState.groups[g.id];
    const val = cur == null ? '' : cur;
    return `<div class="config-row" data-strobe-group-id="${g.id}">
      <label style="min-width:140px">${escapeHtml(g.name)}</label>
      <input type="number" class="cfg-strobe-group-input" min="0" max="255" placeholder="${globalSpeed}" value="${val}" style="width:80px">
      <span class="config-desc" style="font-size:11px">blank = global</span>
    </div>`;
  }).join('');
}

function renderStrobeFixtureOverrides(filterText) {
  const host = document.getElementById('cfgStrobeFixtureOverrides');
  if (!host) return;
  const q = (filterText || '').trim().toLowerCase();
  const list = strobeFixtureRows.filter((f) => !q || String(f.name || '').toLowerCase().includes(q) || String(f.id).includes(q));
  if (!list.length) {
    host.innerHTML = '<p class="config-desc">No matching fixtures.</p>';
    return;
  }
  host.innerHTML = list.map((f) => {
    const cur = strobeOverrideState.fixtures[f.id];
    const val = cur == null ? '' : cur;
    return `<div class="config-row" data-strobe-fixture-id="${f.id}">
      <label style="min-width:180px" title="ID ${f.id}">${escapeHtml(f.name || `Fixture ${f.id}`)}</label>
      <input type="number" class="cfg-strobe-fixture-input" min="0" max="255" placeholder="inherit" value="${val}" style="width:80px">
    </div>`;
  }).join('');
}

async function loadLightingConfig() {
  const config = await fetch('/api/config').then(r => r.json());
  const speed = parseInt(config.strobe_speed || '200', 10);
  document.getElementById('cfgStrobeSpeed').value = speed;
  document.getElementById('cfgStrobeSpeedVal').textContent = speed;
  try {
    const [map, groups, overrides] = await Promise.all([
      fetch('/api/fixture-channel-map').then(r => r.json()),
      fetch('/api/groups').then(r => r.json()),
      fetch('/api/strobe-overrides').then(r => r.json()),
    ]);
    qaChannelMap = map;
    strobeOverrideState = {
      groups: { ...(overrides.groups || {}) },
      fixtures: { ...(overrides.fixtures || {}) },
    };
    strobeFixtureRows = map.map((f) => ({ id: f.id, name: f.name })).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    let dedicated = 0, rangeMapped = 0;
    for (const fix of map) {
      for (const ch of fix.channels) {
        if (ch.type === 'strobe') dedicated++;
        else if (ch.ranges && ch.ranges.find(r => r.type === 'strobe')) rangeMapped++;
      }
    }
    const parts = [];
    if (dedicated) parts.push(`${dedicated} dedicated`);
    if (rangeMapped) parts.push(`${rangeMapped} range-mapped`);
    document.getElementById('cfgStrobeChannelCount').textContent = parts.length
      ? parts.join(', ') + ' strobe channel(s)'
      : 'No strobe channels found \u2014 add fixtures with strobe channels or strobe ranges';
    renderStrobeGroupOverrides(groups, overrides.global ?? speed);
    const filt = document.getElementById('cfgStrobeFixtureFilter');
    renderStrobeFixtureOverrides(filt ? filt.value : '');
  } catch {
    document.getElementById('cfgStrobeChannelCount').textContent = '\u2014';
  }
}

document.getElementById('cfgStrobeSpeed').addEventListener('input', () => {
  document.getElementById('cfgStrobeSpeedVal').textContent = document.getElementById('cfgStrobeSpeed').value;
});

document.getElementById('cfgStrobeSave').addEventListener('click', () => {
  const val = document.getElementById('cfgStrobeSpeed').value;
  strobeDefaultSpeed = +val;
  saveConfigBatch([['strobe_speed', val]], 'cfgStrobeSave');
});

document.getElementById('cfgStrobeTest').addEventListener('click', () => {
  const val = +document.getElementById('cfgStrobeSpeed').value;
  sendStrobeValue(val);
});

document.getElementById('cfgStrobeOff').addEventListener('click', () => {
  sendStrobeValue(0);
});

document.getElementById('cfgStrobeGroupSave')?.addEventListener('click', async () => {
  const groups = {};
  document.querySelectorAll('[data-strobe-group-id]').forEach((row) => {
    const gid = row.getAttribute('data-strobe-group-id');
    const inp = row.querySelector('.cfg-strobe-group-input');
    if (!gid || !inp) return;
    const raw = String(inp.value).trim();
    groups[gid] = raw === '' ? null : Math.max(0, Math.min(255, +raw));
  });
  const res = await fetch('/api/strobe-overrides', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ groups }),
  });
  const data = await res.json();
  if (data.groups) strobeOverrideState.groups = { ...data.groups };
});

function syncVisibleStrobeFixtureInputs() {
  document.querySelectorAll('[data-strobe-fixture-id]').forEach((row) => {
    const fid = row.getAttribute('data-strobe-fixture-id');
    const inp = row.querySelector('.cfg-strobe-fixture-input');
    if (!fid || !inp) return;
    const raw = String(inp.value).trim();
    if (raw === '') delete strobeOverrideState.fixtures[fid];
    else strobeOverrideState.fixtures[fid] = Math.max(0, Math.min(255, +raw));
  });
}

document.getElementById('cfgStrobeFixtureSave')?.addEventListener('click', async () => {
  syncVisibleStrobeFixtureInputs();
  const fixtures = {};
  for (const f of strobeFixtureRows) {
    const v = strobeOverrideState.fixtures[f.id];
    fixtures[f.id] = v == null ? null : v;
  }
  const res = await fetch('/api/strobe-overrides', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fixtures }),
  });
  const data = await res.json();
  if (data.fixtures) strobeOverrideState.fixtures = { ...data.fixtures };
});

document.getElementById('cfgStrobeFixtureFilter')?.addEventListener('input', (e) => {
  renderStrobeFixtureOverrides(e.target.value);
});

// ═══════════════════════════════════════════════════════════════
//  Mover Presets Config
// ═══════════════════════════════════════════════════════════════
let moverPresets = [];
let moverFixtures = [];
let moverPositions = {};
let moverSelectedFixture = null;
/** @type {Set<number>} fixtures highlighted for bulk copy / multi setup */
let moverMultiSelected = new Set();
let moverEditingPresetId = null;
/** @type {{ pan: number, tilt: number, fixtureId: number, fixtureName: string } | null} */
let moverPanTiltClipboard = null;
let _moverCtxTargetFixtureId = null;
let moverLockPan = false;
let moverLockTilt = false;

function ensureMoverMultiSelection() {
  if (moverMultiSelected.size === 0 && moverFixtures.length > 0) {
    for (const f of moverFixtures) moverMultiSelected.add(f.id);
  }
}

function copyMoverPanTiltFrom(fixtureId) {
  const pos = moverPositions[fixtureId] || { pan: 128, tilt: 128 };
  const fix = moverFixtures.find((f) => f.id === fixtureId);
  moverPanTiltClipboard = {
    pan: pos.pan,
    tilt: pos.tilt,
    fixtureId,
    fixtureName: fix ? fix.name : 'Fixture',
  };
  renderMoverFixtureTabs();
}

function pasteMoverPanTiltTo(fixtureId) {
  if (!moverPanTiltClipboard) return;
  const { pan, tilt } = moverPanTiltClipboard;
  moverPositions[fixtureId] = { pan, tilt };
  moverSelectedFixture = fixtureId;
  if (!moverMultiSelected.has(fixtureId)) moverMultiSelected.add(fixtureId);
  syncXYPadToFixture();
  sendLiveMoverPosition(fixtureId, pan, tilt);
  renderMoverFixtureTabs();
}

function hideMoverFixtureContextMenu() {
  const menu = document.getElementById('moverFixtureCtxMenu');
  if (menu) menu.hidden = true;
  _moverCtxTargetFixtureId = null;
}

function updateMoverFixtureContextMenuPasteState() {
  const pasteBtn = document.querySelector('#moverFixtureCtxMenu [data-action="paste"]');
  if (pasteBtn) pasteBtn.disabled = !moverPanTiltClipboard;
}

function showMoverFixtureContextMenu(clientX, clientY, fixtureId) {
  const menu = document.getElementById('moverFixtureCtxMenu');
  if (!menu) return;
  _moverCtxTargetFixtureId = fixtureId;
  updateMoverFixtureContextMenuPasteState();
  menu.hidden = false;
  const pad = 6;
  const rect = menu.getBoundingClientRect();
  let left = clientX;
  let top = clientY;
  if (left + rect.width > window.innerWidth - pad) left = window.innerWidth - rect.width - pad;
  if (top + rect.height > window.innerHeight - pad) top = window.innerHeight - rect.height - pad;
  menu.style.left = `${Math.max(pad, left)}px`;
  menu.style.top = `${Math.max(pad, top)}px`;
}

(function initMoverFixtureContextMenu() {
  const menu = document.getElementById('moverFixtureCtxMenu');
  if (!menu) return;
  menu.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn || btn.disabled || _moverCtxTargetFixtureId == null) return;
    const action = btn.dataset.action;
    const fid = _moverCtxTargetFixtureId;
    hideMoverFixtureContextMenu();
    if (action === 'copy') copyMoverPanTiltFrom(fid);
    else if (action === 'paste') pasteMoverPanTiltTo(fid);
  });
  document.addEventListener('click', (e) => {
    if (!menu.hidden && !e.target.closest('#moverFixtureCtxMenu')) hideMoverFixtureContextMenu();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideMoverFixtureContextMenu();
  });
  window.addEventListener('scroll', hideMoverFixtureContextMenu, true);
  window.addEventListener('resize', hideMoverFixtureContextMenu);
})();

async function setMoverPresetExcludeFromSequence(presetId, exclude) {
  const res = await fetch(`/api/mover-presets/${presetId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ exclude_from_sequence: !!exclude }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || res.statusText);
  }
  const updated = await res.json();
  const idx = moverPresets.findIndex((p) => p.id === presetId);
  if (idx >= 0) moverPresets[idx] = updated;
  renderSeqMotionPresetList();
}

function renderSeqMotionPresetList() {
  const host = document.getElementById('seqMotionPresetList');
  if (!host) return;
  if (!moverPresets.length) {
    host.innerHTML = '<span style="font-size:12px;color:var(--text-dim)">No motion presets — create them under Config → Motion.</span>';
    return;
  }
  host.innerHTML = '';
  const sorted = moverPresets.slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
  for (const p of sorted) {
    const row = document.createElement('div');
    row.className = 'config-row';
    row.style.alignItems = 'center';
    const fixCount = (p.positions || []).length;
    row.innerHTML = `<label style="display:flex;align-items:center;gap:8px;flex:1;cursor:pointer;margin:0">
      <input type="checkbox" class="seq-mp-exclude" data-pid="${p.id}" style="accent-color:var(--accent)" ${p.exclude_from_sequence ? 'checked' : ''}>
      <span><strong>${esc(p.name)}</strong> <span style="font-size:11px;color:var(--text-dim)">(${fixCount} fixture${fixCount === 1 ? '' : 's'})</span></span>
    </label>
    <span style="font-size:10px;color:var(--text-dim)">exclude from auto-seq</span>`;
    const cb = row.querySelector('.seq-mp-exclude');
    cb.addEventListener('change', async () => {
      cb.disabled = true;
      try {
        await setMoverPresetExcludeFromSequence(p.id, cb.checked);
        if (moverEditingPresetId === p.id) {
          document.getElementById('moverExcludeFromSequence').checked = cb.checked;
        }
        renderMoverPresetList();
      } catch (e) {
        cb.checked = !cb.checked;
        alert(e.message || 'Could not update preset');
      } finally {
        cb.disabled = false;
      }
    });
    host.appendChild(row);
  }
}

async function loadMoverConfig() {
  let allPresets = [];
  try { allPresets = await fetch('/api/mover-presets').then(r => r.json()); } catch { /* offline */ }
  moverPresets = allPresets.filter(p => p.source_preset_id == null);
  try {
    const map = await fetch('/api/fixture-channel-map').then(r => r.json());
    if (!qaChannelMap.length) qaChannelMap = map;
    moverFixtures = map.filter(f =>
      f.channels.some(ch => ch.type === 'pan' || ch.type === 'tilt' || ch.type === 'pan_fine' || ch.type === 'tilt_fine')
    );
  } catch { moverFixtures = []; }
  MoverLooks.load(allPresets, moverFixtures);
  for (const f of moverFixtures) {
    if (!moverPositions[f.id]) moverPositions[f.id] = { pan: 128, tilt: 128 };
  }
  if (!moverSelectedFixture && moverFixtures.length > 0) moverSelectedFixture = moverFixtures[0].id;
  ensureMoverMultiSelection();
  renderMoverFixtureTabs();
  renderMoverPresetList();
  renderSeqMotionPresetList();
  syncXYPadToFixture();
}

function syncMoverAxisLockUi() {
  const pad = document.getElementById('moverXYPad');
  const panBtn = document.getElementById('btnMoverLockPan');
  const tiltBtn = document.getElementById('btnMoverLockTilt');
  const panInp = document.getElementById('moverPanInput');
  const tiltInp = document.getElementById('moverTiltInput');
  if (panBtn) {
    panBtn.setAttribute('aria-pressed', moverLockPan ? 'true' : 'false');
    panBtn.textContent = moverLockPan ? 'Pan locked' : 'Lock pan';
  }
  if (tiltBtn) {
    tiltBtn.setAttribute('aria-pressed', moverLockTilt ? 'true' : 'false');
    tiltBtn.textContent = moverLockTilt ? 'Tilt locked' : 'Lock tilt';
  }
  if (pad) {
    pad.classList.toggle('pad-lock-pan', moverLockPan);
    pad.classList.toggle('pad-lock-tilt', moverLockTilt);
  }
  if (panInp) panInp.disabled = moverLockPan;
  if (tiltInp) tiltInp.disabled = moverLockTilt;
}

function applyMoverAxisLocks(pan, tilt) {
  const pos = moverSelectedFixture != null
    ? (moverPositions[moverSelectedFixture] || { pan: 128, tilt: 128 })
    : null;
  if (pos) {
    if (moverLockPan) pan = pos.pan;
    if (moverLockTilt) tilt = pos.tilt;
  }
  return { pan, tilt };
}

function updateXYPad(pan, tilt) {
  ({ pan, tilt } = applyMoverAxisLocks(pan, tilt));
  pan = Math.max(0, Math.min(255, Math.round(pan)));
  tilt = Math.max(0, Math.min(255, Math.round(tilt)));
  const pctX = (pan / 255) * 100;
  const pctY = (tilt / 255) * 100;
  document.getElementById('xyDot').style.left = pctX + '%';
  document.getElementById('xyDot').style.top = pctY + '%';
  document.getElementById('xyCrossH').style.top = pctY + '%';
  document.getElementById('xyCrossV').style.left = pctX + '%';
  document.getElementById('xyPanVal').textContent = pan;
  document.getElementById('xyTiltVal').textContent = tilt;
  document.getElementById('moverPanInput').value = pan;
  document.getElementById('moverTiltInput').value = tilt;
  if (moverSelectedFixture) {
    moverPositions[moverSelectedFixture] = { pan, tilt };
    sendLiveMoverPosition(moverSelectedFixture, pan, tilt);
    renderMoverFixtureTabs();
  }
}

let _liveMoverTimer = null;
function sendLiveMoverPosition(fixtureId, pan, tilt) {
  if (_liveMoverTimer) return;
  _liveMoverTimer = setTimeout(() => { _liveMoverTimer = null; }, 30);
  if (!qaChannelMap.length) return;
  const fix = qaChannelMap.find(f => f.id === fixtureId);
  if (!fix) return;
  const channels = [];
  for (const ch of fix.channels) {
    if (ch.type === 'pan' || ch.type === 'pan_fine') channels.push({ ch: ch.dmx_address, val: pan });
    if (ch.type === 'tilt' || ch.type === 'tilt_fine') channels.push({ ch: ch.dmx_address, val: tilt });
  }
  if (channels.length) {
    fetch('/api/dmx/channels', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ universe: fix.universe, channels }) });
  }
}

function syncXYPadToFixture() {
  if (moverSelectedFixture && moverPositions[moverSelectedFixture]) {
    const pos = moverPositions[moverSelectedFixture];
    updateXYPadVisual(pos.pan, pos.tilt);
  } else {
    updateXYPadVisual(128, 128);
  }
}

function updateXYPadVisual(pan, tilt) {
  pan = Math.max(0, Math.min(255, Math.round(pan)));
  tilt = Math.max(0, Math.min(255, Math.round(tilt)));
  const pctX = (pan / 255) * 100;
  const pctY = (tilt / 255) * 100;
  document.getElementById('xyDot').style.left = pctX + '%';
  document.getElementById('xyDot').style.top = pctY + '%';
  document.getElementById('xyCrossH').style.top = pctY + '%';
  document.getElementById('xyCrossV').style.left = pctX + '%';
  document.getElementById('xyPanVal').textContent = pan;
  document.getElementById('xyTiltVal').textContent = tilt;
  document.getElementById('moverPanInput').value = pan;
  document.getElementById('moverTiltInput').value = tilt;
}

function xyPadHandler(e) {
  const pad = document.getElementById('moverXYPad');
  const rect = pad.getBoundingClientRect();
  let clientX, clientY;
  if (e.touches) { clientX = e.touches[0].clientX; clientY = e.touches[0].clientY; }
  else { clientX = e.clientX; clientY = e.clientY; }
  const x = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
  const y = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
  const pos = moverPositions[moverSelectedFixture] || { pan: 128, tilt: 128 };
  let pan = moverLockPan ? pos.pan : x * 255;
  let tilt = moverLockTilt ? pos.tilt : y * 255;
  updateXYPad(pan, tilt);
}

(function initXYPad() {
  const pad = document.getElementById('moverXYPad');
  if (!pad) return;
  let dragging = false;
  pad.addEventListener('mousedown', (e) => { dragging = true; xyPadHandler(e); });
  window.addEventListener('mousemove', (e) => { if (dragging) xyPadHandler(e); });
  window.addEventListener('mouseup', () => { dragging = false; });
  pad.addEventListener('touchstart', (e) => { e.preventDefault(); dragging = true; xyPadHandler(e); }, { passive: false });
  window.addEventListener('touchmove', (e) => { if (dragging) { e.preventDefault(); xyPadHandler(e); } }, { passive: false });
  window.addEventListener('touchend', () => { dragging = false; });
  pad.addEventListener('mousedown', () => pad.focus({ preventScroll: true }));
  pad.addEventListener('touchstart', () => pad.focus({ preventScroll: true }), { passive: true });
})();

function isMoverConfigPageActive() {
  return document.getElementById('cfgpage-movers')?.classList.contains('active') && !document.getElementById('motionPositions').hidden;
}

document.addEventListener('keydown', (e) => {
  if (!isMoverConfigPageActive()) return;
  if (e.target.matches('input, textarea, select')) return;
  if (!moverSelectedFixture) return;
  const step = e.shiftKey ? 1 : 5;
  const pos = moverPositions[moverSelectedFixture] || { pan: 128, tilt: 128 };
  let pan = pos.pan;
  let tilt = pos.tilt;
  let handled = false;
  switch (e.key) {
    case 'ArrowLeft':
    case 'ArrowRight':
      if (!moverLockPan) { pan += e.key === 'ArrowRight' ? step : -step; handled = true; }
      break;
    case 'ArrowUp':
    case 'ArrowDown':
      if (!moverLockTilt) { tilt += e.key === 'ArrowDown' ? step : -step; handled = true; }
      break;
    default: break;
  }
  if (!handled) return;
  e.preventDefault();
  updateXYPad(pan, tilt);
});

document.getElementById('moverPanInput').addEventListener('change', () => {
  if (moverLockPan) return;
  const pos = moverPositions[moverSelectedFixture] || { pan: 128, tilt: 128 };
  updateXYPad(+document.getElementById('moverPanInput').value, pos.tilt);
});
document.getElementById('moverTiltInput').addEventListener('change', () => {
  if (moverLockTilt) return;
  const pos = moverPositions[moverSelectedFixture] || { pan: 128, tilt: 128 };
  updateXYPad(pos.pan, +document.getElementById('moverTiltInput').value);
});

document.getElementById('btnMoverLockPan')?.addEventListener('click', () => {
  moverLockPan = !moverLockPan;
  syncMoverAxisLockUi();
});
document.getElementById('btnMoverLockTilt')?.addEventListener('click', () => {
  moverLockTilt = !moverLockTilt;
  syncMoverAxisLockUi();
});

syncMoverAxisLockUi();

function updateMoverActiveFixtureHint() {
  const nameEl = document.getElementById('moverActiveFixtureName');
  if (!nameEl) return;
  const fix = moverFixtures.find((f) => f.id === moverSelectedFixture);
  nameEl.textContent = fix ? fix.name : '—';
}

function moverPresetPositionsSummary(p) {
  const positions = p.positions || [];
  if (!positions.length) return '';
  const same = positions.every((pos) => pos.pan === positions[0].pan && pos.tilt === positions[0].tilt);
  if (same && positions.length > 1) {
    return positions.length + ' fixtures @ ' + positions[0].pan + '/' + positions[0].tilt;
  }
  const fix = moverFixtures.find((f) => f.id === positions[0].fixture_id);
  const name = fix ? fix.name : '#' + positions[0].fixture_id;
  const extra = positions.length > 1 ? ' · +' + (positions.length - 1) + ' more' : '';
  return name + ' ' + positions[0].pan + '/' + positions[0].tilt + extra;
}

function renderMoverFixtureTabs() {
  const container = document.getElementById('moverFixtureTabs');
  container.innerHTML = '';
  if (moverFixtures.length === 0) {
    container.innerHTML = '<span style="font-size:11px;color:var(--text-dim)">No fixtures with pan/tilt channels found.</span>';
    return;
  }
  for (const fix of moverFixtures) {
    const tab = document.createElement('div');
    const pos = moverPositions[fix.id];
    const hasPos = pos && (pos.pan !== 128 || pos.tilt !== 128);
    const isSelected = moverMultiSelected.has(fix.id);
    tab.className = 'mover-fix-tab'
      + (moverSelectedFixture === fix.id ? ' active' : '')
      + (isSelected ? ' selected' : '')
      + (hasPos ? ' has-pos' : '')
      + (moverPanTiltClipboard && moverPanTiltClipboard.fixtureId === fix.id ? ' has-clipboard-src' : '');
    tab.innerHTML = `
      <span class="fix-tab-check">\u2713</span>
      <span class="fix-tab-name">${esc(fix.name)}</span>
      <span class="fix-tab-pos">${pos ? pos.pan + '/' + pos.tilt : '\u2014'}</span>`;
    tab.addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey) {
        if (moverMultiSelected.has(fix.id)) {
          if (moverMultiSelected.size > 1) moverMultiSelected.delete(fix.id);
        } else {
          moverMultiSelected.add(fix.id);
        }
      } else {
        moverSelectedFixture = fix.id;
        if (!moverMultiSelected.has(fix.id)) moverMultiSelected.add(fix.id);
        syncXYPadToFixture();
      }
      renderMoverFixtureTabs();
    });
    tab.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showMoverFixtureContextMenu(e.clientX, e.clientY, fix.id);
    });
    container.appendChild(tab);
  }
  updateMoverActiveFixtureHint();
}

function sendMoverTestPositions(positions) {
  if (!qaChannelMap.length) return;
  const byUniverse = {};
  for (const pos of positions) {
    const fix = qaChannelMap.find(f => f.id === pos.fixture_id);
    if (!fix) continue;
    const u = fix.universe;
    if (!byUniverse[u]) byUniverse[u] = [];
    for (const ch of fix.channels) {
      if (ch.type === 'pan' || ch.type === 'pan_fine') byUniverse[u].push({ ch: ch.dmx_address, val: pos.pan });
      if (ch.type === 'tilt' || ch.type === 'tilt_fine') byUniverse[u].push({ ch: ch.dmx_address, val: pos.tilt });
    }
  }
  for (const [u, channels] of Object.entries(byUniverse)) {
    fetch('/api/dmx/channels', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ universe: +u, channels }) });
  }
}

function getPositionsArray() {
  const ids = moverMultiSelected.size > 0
    ? [...moverMultiSelected]
    : moverFixtures.map((f) => f.id);
  return ids.map((fid) => {
    const pos = moverPositions[fid] || { pan: 128, tilt: 128 };
    return { fixture_id: +fid, pan: pos.pan, tilt: pos.tilt };
  });
}

document.getElementById('btnMoverSelectAll')?.addEventListener('click', () => {
  moverMultiSelected = new Set(moverFixtures.map((f) => f.id));
  renderMoverFixtureTabs();
});
document.getElementById('btnMoverSelectNone')?.addEventListener('click', () => {
  if (moverSelectedFixture != null) moverMultiSelected = new Set([moverSelectedFixture]);
  else moverMultiSelected = new Set();
  renderMoverFixtureTabs();
});
document.getElementById('btnMoverApplySystemPos')?.addEventListener('click', () => {
  const sel = document.getElementById('moverQuickAim');
  if (!sel || !moverSelectedFixture) return;
  const [aimPan, aimTilt] = sel.value.split(',').map((n) => +n);
  const pos = moverPositions[moverSelectedFixture] || { pan: 128, tilt: 128 };
  updateXYPad(moverLockPan ? pos.pan : aimPan, moverLockTilt ? pos.tilt : aimTilt);
});

document.getElementById('btnTestMoverPos').addEventListener('click', () => {
  sendMoverTestPositions(getPositionsArray());
});

document.getElementById('btnSaveMoverPreset').addEventListener('click', async () => {
  const name = document.getElementById('moverPresetName').value.trim();
  if (!name) { alert('Enter a preset name.'); return; }
  const positions = getPositionsArray();
  if (positions.length === 0) { alert('No fixture positions set.'); return; }
  const editId = document.getElementById('moverPresetEditId').value;
  const body = {
    name,
    positions,
    exclude_from_sequence: document.getElementById('moverExcludeFromSequence').checked,
  };
  const res = await authFetch(editId ? `/api/mover-presets/${editId}` : '/api/mover-presets', {
    method: editId ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    alert(data.error || 'Could not save position');
    return;
  }
  resetMoverForm();
  await loadMoverConfig();
});

document.getElementById('btnCancelMoverEdit').addEventListener('click', () => { resetMoverForm(); });

function resetMoverForm() {
  document.getElementById('moverPresetEditId').value = '';
  document.getElementById('moverPresetName').value = '';
  document.getElementById('moverExcludeFromSequence').checked = false;
  document.getElementById('btnCancelMoverEdit').style.display = 'none';
  document.getElementById('btnSaveMoverPreset').textContent = 'Save Preset';
  moverEditingPresetId = null;
  for (const f of moverFixtures) moverPositions[f.id] = { pan: 128, tilt: 128 };
  if (moverFixtures.length > 0) {
    moverSelectedFixture = moverFixtures[0].id;
    moverMultiSelected = new Set(moverFixtures.map((f) => f.id));
  }
  syncXYPadToFixture();
  renderMoverFixtureTabs();
  renderMoverPresetList();
}

function editMoverPreset(id) {
  const preset = moverPresets.find(p => p.id === id);
  if (!preset) return;
  moverEditingPresetId = preset.id;
  document.getElementById('moverPresetEditId').value = preset.id;
  document.getElementById('moverPresetName').value = preset.name;
  document.getElementById('moverExcludeFromSequence').checked = !!preset.exclude_from_sequence;
  document.getElementById('btnSaveMoverPreset').textContent = 'Update Preset';
  document.getElementById('btnCancelMoverEdit').style.display = '';
  for (const f of moverFixtures) moverPositions[f.id] = { pan: 128, tilt: 128 };
  for (const pos of preset.positions) moverPositions[pos.fixture_id] = { pan: pos.pan, tilt: pos.tilt };
  if (moverFixtures.length > 0) {
    moverSelectedFixture = moverFixtures[0].id;
    const withPos = new Set((preset.positions || []).map((p) => p.fixture_id));
    moverMultiSelected = withPos.size ? withPos : new Set(moverFixtures.map((f) => f.id));
  }
  syncXYPadToFixture();
  renderMoverFixtureTabs();
  sendMoverTestPositions(preset.positions || []);
  renderMoverPresetList();
}
window.editMoverPreset = editMoverPreset;

window.deleteMoverPreset = async function(id) {
  const preset = moverPresets.find(p => p.id === id);
  if (preset && preset.is_system) { alert('System presets cannot be deleted.'); return; }
  if (!confirm('Delete this mover preset?')) return;
  const res = await fetch(`/api/mover-presets/${id}`, { method: 'DELETE' });
  const data = await res.json();
  if (data.error) { alert(data.error); return; }
  await loadMoverConfig();
};

function renderMoverPresetList() {
  const list = document.getElementById('moverPresetList');
  list.innerHTML = '';
  if (moverPresets.length === 0) {
    list.innerHTML = '<span style="font-size:11px;color:var(--text-dim)">No presets saved yet.</span>';
    return;
  }
  for (const p of moverPresets) {
    const card = document.createElement('div');
    card.className = 'mover-preset-card' + (moverEditingPresetId === p.id ? ' active' : '');
    const posRows = (p.positions || []).map((pos) => {
      const fix = moverFixtures.find((f) => f.id === pos.fixture_id);
      const label = fix ? esc(fix.name) : '#' + pos.fixture_id;
      return '<div class="mp-fix-row"><span class="mp-fix-name">' + label + '</span>'
        + '<span class="mp-fix-val">' + pos.pan + '/' + pos.tilt + '</span></div>';
    }).join('');
    const systemBadge = p.is_system ? '<span style="font-size:9px;background:var(--cyan);color:#000;padding:1px 5px;border-radius:3px;margin-left:6px">SYSTEM</span>' : '';
    const seqBadge = p.exclude_from_sequence ? '<span class="mp-no-seq-badge" title="Excluded from auto-generated sequences">EXCL SEQ</span>' : '';
    const deleteBtn = p.is_system ? '' : `<button type="button" class="mp-delete" title="Delete">&times;</button>`;
    const summary = esc(moverPresetPositionsSummary(p));
    card.innerHTML = `
      <div class="mover-preset-card-header">
        <span class="mover-preset-card-name">${p.icon ? p.icon + ' ' : ''}${esc(p.name)}${systemBadge}${seqBadge}</span>
        <span class="mover-preset-card-actions">${deleteBtn}</span>
      </div>
      ${summary ? '<div class="mover-preset-summary" title="' + summary + '">' + summary + '</div>' : ''}
      ${posRows ? '<div class="mover-preset-positions">' + posRows + '</div>' : ''}
      <label class="mp-exclude-seq-row" title="Auto-generated sequences will not use this preset">
        <input type="checkbox" class="mp-exclude-seq-cb" ${p.exclude_from_sequence ? 'checked' : ''}> Exclude from sequences
      </label>`;
    const excludeCb = card.querySelector('.mp-exclude-seq-cb');
    if (excludeCb) {
      excludeCb.addEventListener('change', async (e) => {
        e.stopPropagation();
        excludeCb.disabled = true;
        try {
          await setMoverPresetExcludeFromSequence(p.id, excludeCb.checked);
          if (moverEditingPresetId === p.id) {
            document.getElementById('moverExcludeFromSequence').checked = excludeCb.checked;
          }
        } catch (err) {
          excludeCb.checked = !excludeCb.checked;
          alert(err.message || 'Could not update preset');
        } finally {
          excludeCb.disabled = false;
        }
      });
    }
    card.addEventListener('click', (e) => {
      if (e.target.closest('.mp-delete') || e.target.closest('label') || e.target.closest('input')) return;
      editMoverPreset(p.id);
      document.getElementById('moverXYPad')?.focus({ preventScroll: true });
    });
    const del = card.querySelector('.mp-delete');
    if (del) {
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteMoverPreset(p.id);
      });
    }
    list.appendChild(card);
  }
}

// ═══════════════════════════════════════════════════════════════
//  OS2L Button Mappings CRUD
// ═══════════════════════════════════════════════════════════════
const ACTION_TYPE_LABELS = {
  blackout: 'Blackout', full_on: 'Full On', set_channels: 'Set Channels', scene: 'Scene (JSON)',
  strobe: 'Strobe', color: 'Color', color_preset: 'Color Preset', effect: 'Effect',
  scene_activate: 'Scene', master_dimmer: 'Master Dimmer',
};

const TOGGLE_MODE_LABELS = { fire: 'Fire', toggle: 'Toggle' };

const ACTION_HINTS = {
  blackout: 'No additional data needed \u2014 all channels will be set to 0.',
  full_on: 'No additional data needed \u2014 all channels will be set to 255. Optionally set universe: <code>{"universe":1}</code>',
  set_channels: 'Specify universe and channels:<br><code>{"universe":1,"channels":[{"ch":1,"val":255},{"ch":2,"val":128}]}</code>',
  scene: 'Multi-fixture preset:<br><code>{"fixtures":[{"universe":1,"channels":[{"ch":1,"val":255}]}]}</code>',
  strobe: 'Strobe will be sent to all fixtures with strobe-capable channels using the configured strobe speed.',
  color: 'Set RGBW values to send to all colour fixtures.',
  color_preset: 'Choose a colour preset from the dropdown.',
  effect: 'Select an effect to run on your fixtures.',
  scene_activate: 'Select a static scene to activate.',
  master_dimmer: 'Set the master dimmer level (0-255).',
};

async function loadButtonMaps() {
  const maps = await (await fetch('/api/os2l-button-maps')).json();
  const tbody = document.getElementById('btnMapsTableBody');
  const enabled = maps.filter(m => m.enabled).length;
  document.getElementById('btnMapsEnabledCount').textContent = enabled;
  document.getElementById('btnMapsTotalCount').textContent = maps.length;
  tbody.innerHTML = maps.map(m => {
    const disClass = m.enabled ? '' : ' sub-disabled';
    const actionLabel = ACTION_TYPE_LABELS[m.action_type] || m.action_type;
    const modeLabel = TOGGLE_MODE_LABELS[m.toggle_mode] || m.toggle_mode || 'Fire';
    const modeClass = m.toggle_mode === 'toggle' ? 'soundswitch' : 'custom';
    return `<tr class="${disClass}">
      <td><input type="checkbox" class="sub-toggle" ${m.enabled ? 'checked' : ''} onchange="toggleBtnMap(${m.id})"></td>
      <td>${esc(m.name)}</td>
      <td><span class="sub-cat">${esc(m.os2l_event)}</span></td>
      <td><span class="sub-trigger">${esc(m.os2l_value)}</span></td>
      <td><span class="sub-cat custom">${esc(actionLabel)}</span></td>
      <td><span class="sub-cat ${modeClass}">${esc(modeLabel)}</span></td>
      <td>
        <button class="btn btn-secondary btn-sm" onclick="testBtnMap(${m.id})" title="Test this action">&#9654;</button>
        <button class="btn btn-secondary btn-sm" onclick="editBtnMap(${m.id})">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteBtnMap(${m.id}, '${esc(m.name)}')">Del</button>
      </td>
    </tr>`;
  }).join('');
}

function updateActionHint() {
  const type = document.getElementById('bmActionType').value;
  const jsonGroup = document.getElementById('bmChannelsGroup');
  const hint = document.getElementById('bmActionHint');
  document.getElementById('bmColorFields').style.display = 'none';
  document.getElementById('bmColorPresetFields').style.display = 'none';
  document.getElementById('bmEffectFields').style.display = 'none';
  document.getElementById('bmSceneFields').style.display = 'none';
  document.getElementById('bmDimmerFields').style.display = 'none';
  jsonGroup.style.display = 'none';
  if (type === 'color') { document.getElementById('bmColorFields').style.display = ''; updateBmColorPreview(); }
  else if (type === 'color_preset') { document.getElementById('bmColorPresetFields').style.display = ''; }
  else if (type === 'effect') { document.getElementById('bmEffectFields').style.display = ''; }
  else if (type === 'scene_activate') { document.getElementById('bmSceneFields').style.display = ''; }
  else if (type === 'master_dimmer') { document.getElementById('bmDimmerFields').style.display = ''; }
  else if (type === 'set_channels' || type === 'scene') { jsonGroup.style.display = ''; }
  hint.innerHTML = ACTION_HINTS[type] || '';
}

function updateBmColorPreview() {
  const r = document.getElementById('bmColorR').value || 0;
  const g = document.getElementById('bmColorG').value || 0;
  const b = document.getElementById('bmColorB').value || 0;
  document.getElementById('bmColorPreview').style.background = `rgb(${r},${g},${b})`;
}

['bmColorR','bmColorG','bmColorB','bmColorW'].forEach(id => {
  document.getElementById(id).addEventListener('input', updateBmColorPreview);
});

document.getElementById('bmActionType').addEventListener('change', updateActionHint);
document.getElementById('btnAddBtnMap').addEventListener('click', () => openBtnMapModal());

async function openBtnMapModal(mapId) {
  document.getElementById('btnMapEditId').value = mapId || '';
  document.getElementById('btnMapModalTitle').textContent = mapId ? 'Edit Button Mapping' : 'Add Button Mapping';
  document.getElementById('btnMapError').textContent = '';
  try {
    const effects = await (await fetch('/api/effects')).json();
    document.getElementById('bmEffectSelect').innerHTML = effects.map(e => `<option value="${e.id}">${esc(e.name)} (${e.type})</option>`).join('');
  } catch(e) {}
  try {
    const scenes = await (await fetch('/api/scenes')).json();
    document.getElementById('bmSceneSelect').innerHTML = scenes.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  } catch(e) {}
  try {
    const groups = await (await fetch('/api/groups')).json();
    const groupOpts = '<option value="">All Fixtures</option>' + groups.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join('');
    document.getElementById('bmColorGroup').innerHTML = groupOpts;
    document.getElementById('bmColorPresetGroup').innerHTML = groupOpts;
    document.getElementById('bmEffectGroup').innerHTML = groupOpts;
  } catch(e) {}
  if (mapId) {
    const m = await (await fetch(`/api/os2l-button-maps/${mapId}`)).json();
    document.getElementById('bmName').value = m.name;
    document.getElementById('bmOs2lEvent').value = m.os2l_event;
    document.getElementById('bmOs2lValue').value = m.os2l_value;
    document.getElementById('bmActionType').value = m.action_type;
    document.getElementById('bmToggleMode').value = m.toggle_mode || 'fire';
    let ad = {};
    try { ad = JSON.parse(m.action_data || '{}'); } catch(e) {}
    if (m.action_type === 'color' && ad.preset) {
      document.getElementById('bmActionType').value = 'color_preset';
      document.getElementById('bmColorPreset').value = ad.preset;
      if (ad.group_id) document.getElementById('bmColorPresetGroup').value = ad.group_id;
    } else if (m.action_type === 'color') {
      document.getElementById('bmColorR').value = ad.red || 0;
      document.getElementById('bmColorG').value = ad.green || 0;
      document.getElementById('bmColorB').value = ad.blue || 0;
      document.getElementById('bmColorW').value = ad.white || 0;
      if (ad.group_id) document.getElementById('bmColorGroup').value = ad.group_id;
    } else if (m.action_type === 'effect') {
      if (ad.effect_id) document.getElementById('bmEffectSelect').value = ad.effect_id;
      if (ad.group_id) document.getElementById('bmEffectGroup').value = ad.group_id;
    } else if (m.action_type === 'scene_activate') {
      if (ad.scene_id) document.getElementById('bmSceneSelect').value = ad.scene_id;
    } else if (m.action_type === 'master_dimmer') {
      document.getElementById('bmDimmerValue').value = ad.value !== undefined ? ad.value : 255;
    } else {
      document.getElementById('bmActionData').value = m.action_data || '{}';
    }
  } else {
    document.getElementById('bmName').value = '';
    document.getElementById('bmOs2lEvent').value = 'btn';
    document.getElementById('bmOs2lValue').value = '';
    document.getElementById('bmActionType').value = 'color';
    document.getElementById('bmToggleMode').value = 'fire';
    document.getElementById('bmActionData').value = '{}';
    document.getElementById('bmColorR').value = 255;
    document.getElementById('bmColorG').value = 0;
    document.getElementById('bmColorB').value = 0;
    document.getElementById('bmColorW').value = 0;
    document.getElementById('bmDimmerValue').value = 255;
  }
  updateActionHint();
  document.getElementById('btnMapModal').classList.add('open');
}

window.editBtnMap = (id) => openBtnMapModal(id);
window.deleteBtnMap = async (id, name) => { if (!confirm(`Delete button map "${name}"?`)) return; await fetch(`/api/os2l-button-maps/${id}`, { method: 'DELETE' }); loadButtonMaps(); };
window.toggleBtnMap = async (id) => { await fetch(`/api/os2l-button-maps/${id}/toggle`, { method: 'POST' }); loadButtonMaps(); };
window.testBtnMap = async (id) => { const res = await fetch(`/api/os2l-button-maps/test/${id}`, { method: 'POST' }); const data = await res.json(); if (data.ok) console.log(`[OS2L] Tested button map: ${data.tested}`); };

document.getElementById('btnSaveBtnMap').addEventListener('click', async () => {
  const editId = document.getElementById('btnMapEditId').value;
  const name = document.getElementById('bmName').value.trim();
  const os2l_event = document.getElementById('bmOs2lEvent').value;
  const os2l_value = document.getElementById('bmOs2lValue').value.trim();
  const action_type = document.getElementById('bmActionType').value;
  const toggle_mode = document.getElementById('bmToggleMode').value;
  let action_data = '{}';
  if (!name) return showError('btnMapError', 'Name is required');
  if (!os2l_value) return showError('btnMapError', 'OS2L value is required');
  if (action_type === 'color') {
    const r = +document.getElementById('bmColorR').value || 0;
    const g = +document.getElementById('bmColorG').value || 0;
    const b = +document.getElementById('bmColorB').value || 0;
    const w = +document.getElementById('bmColorW').value || 0;
    const gid = document.getElementById('bmColorGroup').value;
    const data = { red: r, green: g, blue: b, white: w };
    if (gid) data.group_id = +gid;
    action_data = JSON.stringify(data);
  } else if (action_type === 'color_preset') {
    const sel = document.getElementById('bmColorPreset');
    const opt = sel.options[sel.selectedIndex];
    const r = +opt.dataset.r, g = +opt.dataset.g, b = +opt.dataset.b, w = +opt.dataset.w;
    const gid = document.getElementById('bmColorPresetGroup').value;
    const data = { preset: sel.value, red: r, green: g, blue: b, white: w };
    if (gid) data.group_id = +gid;
    action_data = JSON.stringify(data);
  } else if (action_type === 'effect') {
    const eid = +document.getElementById('bmEffectSelect').value;
    const gid = document.getElementById('bmEffectGroup').value;
    if (!eid) return showError('btnMapError', 'Please select an effect');
    const data = { effect_id: eid };
    if (gid) data.group_id = +gid;
    action_data = JSON.stringify(data);
  } else if (action_type === 'scene_activate') {
    const sid = +document.getElementById('bmSceneSelect').value;
    if (!sid) return showError('btnMapError', 'Please select a scene');
    action_data = JSON.stringify({ scene_id: sid });
  } else if (action_type === 'master_dimmer') {
    const val = +document.getElementById('bmDimmerValue').value;
    action_data = JSON.stringify({ value: Math.max(0, Math.min(255, val)) });
  } else if (action_type === 'set_channels' || action_type === 'scene') {
    action_data = document.getElementById('bmActionData').value.trim() || '{}';
    try { JSON.parse(action_data); } catch (e) { return showError('btnMapError', 'Action data must be valid JSON'); }
  }
  const save_action_type = action_type === 'color_preset' ? 'color' : action_type;
  const body = { name, os2l_event, os2l_value, action_type: save_action_type, action_data, toggle_mode };
  const url = editId ? `/api/os2l-button-maps/${editId}` : '/api/os2l-button-maps';
  const method = editId ? 'PUT' : 'POST';
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (data.error) return showError('btnMapError', data.error);
  closeModal('btnMapModal');
  loadButtonMaps();
});

// ═══════════════════════════════════════════════════════════════
//  Export / Import
// ═══════════════════════════════════════════════════════════════
function formatExportRigLayoutsSummary(rigLayouts) {
  if (!rigLayouts) return null;
  const n = (rigLayouts.presets || []).length;
  const liveN = (rigLayouts.live?.fixtures || []).length;
  if (n === 0 && liveN === 0) return null;
  let s = `${n} Rig Layout preset${n === 1 ? '' : 's'}`;
  if (liveN) s += ` + live canvas (${liveN} fixtures)`;
  return s;
}

document.getElementById('btnExport').addEventListener('click', async () => {
  try {
    const resp = await fetch('/api/export');
    if (!resp.ok) throw new Error('Export failed');
    const data = await resp.json();
    const selected = [...document.querySelectorAll('.export-cb:checked')].map(cb => cb.value);
    const filtered = { _format: data._format, _version: data._version, _exported: data._exported };
    for (const key of selected) { if (data[key]) filtered[key] = data[key]; }
    const blob = new Blob([JSON.stringify(filtered, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dmx-export-${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (e) { alert('Export failed: ' + e.message); }
});

let importFileData = null;

document.getElementById('importFile').addEventListener('change', (e) => {
  const file = e.target.files[0];
  const preview = document.getElementById('importPreview');
  const previewList = document.getElementById('importPreviewList');
  const btnImport = document.getElementById('btnImport');
  const resultDiv = document.getElementById('importResult');
  resultDiv.style.display = 'none';
  if (!file) { preview.style.display = 'none'; btnImport.disabled = true; importFileData = null; return; }
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const data = JSON.parse(ev.target.result);
      if (data._format !== 'dmx-controller-export') { alert('Not a valid DMX Controller export file.'); importFileData = null; preview.style.display = 'none'; btnImport.disabled = true; return; }
      importFileData = data;
      const counts = [];
      const sections = ['fixture_types', 'fixtures', 'groups', 'effects', 'mover_presets', 'scenes'];
      const labels = { fixture_types: 'Fixture Library', fixtures: 'Fixtures', groups: 'Groups', effects: 'Effects', mover_presets: 'Mover Presets', scenes: 'Scenes' };
      for (const s of sections) {
        const cb = preview.querySelector(`.import-cb[value="${s}"]`);
        if (data[s] && data[s].length > 0) {
          counts.push(`${data[s].length} ${labels[s]}`);
          if (cb) { cb.closest('label').style.display = ''; cb.checked = true; }
        } else {
          if (cb) { cb.closest('label').style.display = 'none'; cb.checked = false; }
        }
      }
      const rigCb = preview.querySelector('.import-cb[value="rig_layouts"]');
      const rigSummary = formatExportRigLayoutsSummary(data.rig_layouts);
      if (rigSummary) {
        counts.push(rigSummary);
        if (rigCb) { rigCb.closest('label').style.display = ''; rigCb.checked = true; }
      } else if (rigCb) {
        rigCb.closest('label').style.display = 'none';
        rigCb.checked = false;
      }
      previewList.textContent = counts.join(', ') || 'No data found';
      if (data._exported) previewList.textContent += ` (exported ${new Date(data._exported).toLocaleString()})`;
      preview.style.display = '';
      btnImport.disabled = false;
    } catch (err) { alert('Failed to parse file: ' + err.message); importFileData = null; preview.style.display = 'none'; btnImport.disabled = true; }
  };
  reader.readAsText(file);
});

document.getElementById('btnImport').addEventListener('click', async () => {
  if (!importFileData) return;
  const selected = [...document.querySelectorAll('.import-cb:checked')].map(cb => cb.value);
  if (selected.length === 0) { alert('Select at least one section to import.'); return; }
  if (!confirm(`Import ${selected.length} section(s)? Existing items with matching names will be updated.`)) return;
  const resultDiv = document.getElementById('importResult');
  try {
    const payload = { ...importFileData, _import_sections: selected };
    const resp = await fetch('/api/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const result = await resp.json();
    if (!resp.ok) throw new Error(result.error || 'Import failed');
    const lines = [];
    if (result.fixture_types) lines.push(`${result.fixture_types} fixture library entries`);
    if (result.fixtures) lines.push(`${result.fixtures} fixtures`);
    if (result.groups) lines.push(`${result.groups} groups`);
    if (result.effects) lines.push(`${result.effects} effects`);
    if (result.mover_presets) lines.push(`${result.mover_presets} mover presets`);
    if (result.scenes) lines.push(`${result.scenes} scenes`);
    if (result.rig_layout_presets) lines.push(`${result.rig_layout_presets} rig layout presets`);
    if (result.rig_live) lines.push('live rig canvas applied');
    resultDiv.style.display = '';
    resultDiv.style.background = 'rgba(0,180,80,.12)';
    resultDiv.style.border = '1px solid rgba(0,180,80,.3)';
    resultDiv.innerHTML = `<strong>&#10003; Import complete:</strong> ${lines.join(', ') || 'No items imported'}`;
    if (result.errors && result.errors.length > 0) {
      resultDiv.innerHTML += `<br><br><strong>Warnings:</strong><br>` + result.errors.map(e => `\u2022 ${e}`).join('<br>');
      resultDiv.style.background = 'rgba(255,180,0,.12)';
      resultDiv.style.border = '1px solid rgba(255,180,0,.3)';
    }
  } catch (e) {
    resultDiv.style.display = '';
    resultDiv.style.background = 'rgba(255,60,60,.12)';
    resultDiv.style.border = '1px solid rgba(255,60,60,.3)';
    resultDiv.innerHTML = `<strong>&#10007; Import failed:</strong> ${e.message}`;
  }
});

// ═══════════════════════════════════════════════════════════════
//  MIDI Controller Management
// ═══════════════════════════════════════════════════════════════
const MIDI_ACTION_LABELS = {
  none: 'None', blackout: 'Blackout', strobe: 'Strobe', full_on: 'Full On',
  color: 'Color', effect: 'Effect', scene_activate: 'Scene',
  master_dimmer: 'Master Dimmer', effect_speed: 'Effect Speed',
  group_dimmer: 'Group Dimmer', channel: 'Channel', set_channels: 'Set Channels',
};

const MIDI_LED_COLORS = {
  0:'Off', 1:'Dim Gray', 2:'Gray', 3:'White', 4:'Light Red', 5:'Red', 6:'Dark Red',
  8:'Orange', 9:'Bright Orange', 12:'Light Yellow', 13:'Yellow', 14:'Dark Yellow',
  16:'Lime', 17:'Bright Green', 18:'Dark Green', 21:'Green', 25:'Spring Green',
  33:'Cyan', 36:'Light Blue', 37:'Sky Blue', 45:'Blue', 43:'Dark Blue',
  48:'Purple', 49:'Bright Purple', 53:'Magenta', 56:'Pink', 57:'Hot Pink',
};

const VELOCITY_COLORS = [
  '#000000','#1E1E1E','#7F7F7F','#FFFFFF','#FF4C4C','#FF0000','#590000','#190000',
  '#FFBD6C','#FF5400','#591D00','#271B00','#FFFF4C','#FFFF00','#595900','#191900',
  '#88FF4C','#54FF00','#1D5900','#142B00','#4CFF4C','#00FF00','#005900','#001900',
  '#4CFF5E','#00FF19','#00590D','#001902','#4CFF88','#00FF55','#00591D','#001912',
  '#4CFFB7','#00FF99','#005935','#001912','#4CC3FF','#00A9FF','#004152','#001019',
  '#4C88FF','#0055FF','#001D59','#000819','#4C4CFF','#0000FF','#000059','#000019',
  '#874CFF','#5400FF','#190059','#0F0030','#FF4CFF','#FF00FF','#590059','#190019',
  '#FF4C87','#FF0054','#59001D','#190013','#FF1500','#993500','#795100','#436400',
  '#033900','#005735','#001D52','#000F60','#0F0030','#3A0018','#7A0000','#3E4100',
  '#003A00','#005432','#001C3E','#180046','#3A001C','#290000','#0F2B00','#003100',
  '#00310F','#001931','#0D0031','#310017','#4CFF4C','#00FF00','#004C00','#001200',
  '#4CFFCC','#00FF66','#004C19','#001204','#006459','#002819','#3F0064','#280046',
  '#643F00','#4C2800','#191900','#640000','#4C0000','#003200','#001900','#001932',
  '#000064','#004C4C','#4C004C','#190064','#4C0032','#640019','#321900','#193200',
  '#003219','#001964','#320064','#640032','#640000','#640032','#640064','#320064',
  '#006464','#003232','#326400','#643200','#644C00','#644C32','#644C64','#4C4C64',
];
function midiLedCssColor(vel) { return VELOCITY_COLORS[vel] || '#333'; }

function midiTextColor(hexBg) {
  if (!hexBg || hexBg.length < 7) return '#fff';
  const r = parseInt(hexBg.slice(1,3), 16);
  const g = parseInt(hexBg.slice(3,5), 16);
  const b = parseInt(hexBg.slice(5,7), 16);
  return (r * 0.299 + g * 0.587 + b * 0.114) > 140 ? '#000' : '#fff';
}

function applyMidiHardwareUi(enabled) {
  const on = enabled !== false;
  const cb = document.getElementById('cfgMidiEnabled');
  if (cb && cb.checked !== on) cb.checked = on;
  document.querySelectorAll('#midiHardwareSection, .midi-hardware-panel').forEach(el => {
    el.classList.toggle('midi-hardware-disabled', !on);
  });
  const learn = document.getElementById('btnMidiLearn');
  if (learn) learn.disabled = !on;
}

function updateMidiStatus(data) {
  const dot = document.getElementById('midiStatusDot');
  const label = document.getElementById('midiStatusLabel');
  if (!dot) return;
  const midiEnabled = data.enabled !== false;
  applyMidiHardwareUi(midiEnabled);
  if (!midiEnabled) {
    dot.style.background = '#666';
    label.textContent = 'MIDI disabled';
    label.style.color = 'var(--text-dim)';
    const connectBtn = document.getElementById('btnMidiConnect');
    const discBtn = document.getElementById('btnMidiDisconnect');
    if (connectBtn) connectBtn.style.display = 'none';
    if (discBtn) discBtn.style.display = 'none';
    const sel = document.getElementById('midiDeviceSelect');
    if (sel) sel.innerHTML = '<option value="">— MIDI disabled —</option>';
    return;
  }
  if (data.connected) {
    dot.style.background = '#0c0';
    label.textContent = `Connected: ${data.device}`;
    label.style.color = 'var(--text)';
    document.getElementById('btnMidiConnect').style.display = 'none';
    document.getElementById('btnMidiDisconnect').style.display = '';
  } else {
    dot.style.background = '#f44';
    label.textContent = data.error ? `Error: ${data.error}` : 'Disconnected';
    label.style.color = 'var(--text-dim)';
    document.getElementById('btnMidiConnect').style.display = '';
    document.getElementById('btnMidiDisconnect').style.display = 'none';
  }
}

async function refreshMidiPorts() {
  const cb = document.getElementById('cfgMidiEnabled');
  if (cb && !cb.checked) return;
  try {
    const ports = await (await fetch('/api/midi/ports')).json();
    const sel = document.getElementById('midiDeviceSelect');
    const allPorts = [...new Set([...ports.inputs, ...ports.outputs])];
    sel.innerHTML = allPorts.length
      ? allPorts.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('')
      : '<option value="">\u2014 no MIDI devices found \u2014</option>';
  } catch (e) { console.error('[MIDI] Error refreshing ports:', e); }
}

async function loadMidiStatus() {
  try {
    const data = await (await fetch('/api/midi/status')).json();
    updateMidiStatus(data);
    const sel = document.getElementById('midiDeviceSelect');
    const allPorts = [...new Set([...(data.availablePorts?.inputs || []), ...(data.availablePorts?.outputs || [])])];
    sel.innerHTML = allPorts.length
      ? allPorts.map(p => `<option value="${esc(p)}" ${p === data.device ? 'selected' : ''}>${esc(p)}</option>`).join('')
      : '<option value="">\u2014 no MIDI devices found \u2014</option>';
  } catch (e) {}
}

async function loadMidiMappings() {
  try {
    const mappings = await (await fetch('/api/midi/mappings')).json();
    const tbody = document.getElementById('midiMappingsTableBody');
    const enabled = mappings.filter(m => m.enabled).length;
    document.getElementById('midiMappingsEnabledCount').textContent = enabled;
    document.getElementById('midiMappingsTotalCount').textContent = mappings.length;
    tbody.innerHTML = mappings.map(m => {
      const disClass = m.enabled ? '' : ' sub-disabled';
      const actionLabel = MIDI_ACTION_LABELS[m.action_type] || m.action_type;
      const modeLabel = m.toggle_mode === 'toggle' ? 'Toggle' : 'Momentary';
      const modeClass = m.toggle_mode === 'toggle' ? 'soundswitch' : 'custom';
      const ledBehavior = m.led_behavior || 0;
      const ledAnim = ledBehavior >= 5 ? 'animation:blink-led .5s step-end infinite;' : ledBehavior >= 1 ? 'animation:pulse-led 1s ease-in-out infinite;' : '';
      const ledDot = `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${midiLedCssColor(m.led_color||0)};border:1px solid #555;${ledAnim}"></span>`;
      return `<tr class="${disClass}">
        <td><input type="checkbox" class="sub-toggle" ${m.enabled ? 'checked' : ''} onchange="toggleMidiMap(${m.id})"></td>
        <td>${esc(m.name)}</td>
        <td><span class="sub-cat">${esc(m.midi_type)}</span></td>
        <td>${m.midi_number}</td>
        <td><span class="sub-cat custom">${esc(actionLabel)}</span></td>
        <td><span class="sub-cat ${modeClass}">${esc(modeLabel)}</span></td>
        <td>${ledDot}</td>
        <td>
          <button class="btn btn-secondary btn-sm" onclick="testMidiMap(${m.id})" title="Test">&#9654;</button>
          <button class="btn btn-secondary btn-sm" onclick="editMidiMap(${m.id})">Edit</button>
          <button class="btn btn-danger btn-sm" onclick="deleteMidiMap(${m.id}, '${esc(m.name)}')">Del</button>
        </td>
      </tr>`;
    }).join('');
    renderApcMiniGrid(mappings);
  } catch (e) { console.error('[MIDI] Error loading mappings:', e); }
}

function renderApcMiniGrid(mappings) {
  const grid = document.getElementById('apcMiniGrid');
  if (!grid) return;
  const noteMap = {};
  for (const m of mappings) { if (m.midi_type === 'note') noteMap[m.midi_number] = m; }
  let html = '';
  for (let row = 7; row >= 0; row--) {
    for (let col = 0; col < 8; col++) {
      const note = row * 8 + col;
      const m = noteMap[note];
      const bg = m ? (m.enabled ? midiLedCssColor(m.led_color || 13) : '#444') : '#222';
      const title = m ? `${m.name} (note ${note})` : `Note ${note}`;
      const label = m ? m.name.substring(0, 5) : '';
      const fg = midiTextColor(bg);
      html += `<div style="background:${bg};border-radius:3px;display:flex;align-items:center;justify-content:center;color:${fg};font-size:8px;cursor:pointer;border:1px solid #444;overflow:hidden;text-overflow:ellipsis" title="${esc(title)}" onclick="editMidiMapByNote(${note})">${esc(label)}</div>`;
    }
    const rightNote = 0x77 - row;
    const rm = noteMap[rightNote];
    const rbg = rm ? (rm.enabled ? midiLedCssColor(rm.led_color || 13) : '#444') : '#333';
    const rtitle = rm ? `${rm.name} (note ${rightNote})` : `Note ${rightNote}`;
    const rlabel = rm ? rm.name.substring(0, 4) : `S${8-row}`;
    const rfg = midiTextColor(rbg);
    html += `<div style="background:${rbg};border-radius:3px;display:flex;align-items:center;justify-content:center;color:${rfg};font-size:8px;cursor:pointer;border:1px solid #555" title="${esc(rtitle)}" onclick="editMidiMapByNote(${rightNote})">${esc(rlabel)}</div>`;
  }
  for (let col = 0; col < 8; col++) {
    const note = 0x64 + col;
    const m = noteMap[note];
    const bg = m ? (m.enabled ? midiLedCssColor(m.led_color || 13) : '#444') : '#333';
    const title = m ? `${m.name} (note ${note})` : `Note ${note}`;
    const label = m ? m.name.substring(0, 5) : `T${col+1}`;
    const tfg = midiTextColor(bg);
    html += `<div style="background:${bg};border-radius:3px;display:flex;align-items:center;justify-content:center;color:${tfg};font-size:8px;cursor:pointer;border:1px solid #555" title="${esc(title)}" onclick="editMidiMapByNote(${note})">${esc(label)}</div>`;
  }
  html += `<div style="background:#555;border-radius:3px;display:flex;align-items:center;justify-content:center;color:#fff;font-size:7px;border:1px solid #666">SHIFT</div>`;
  const ccMap = {};
  for (const m of mappings) { if (m.midi_type === 'cc') ccMap[m.midi_number] = m; }
  for (let i = 0; i < 9; i++) {
    const cc = 48 + i;
    const m = ccMap[cc];
    const faderLabel = i < 8 ? `F${i+1}` : 'MST';
    const bg = m ? (m.enabled ? '#1a6b1a' : '#444') : '#2a2a2a';
    const title = m ? `${m.name} (CC ${cc})` : `Fader ${i+1} (CC ${cc})`;
    const label = m ? m.name.substring(0, 5) : faderLabel;
    html += `<div style="background:${bg};border-radius:3px;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;font-size:8px;cursor:pointer;border:1px solid #555;gap:2px" title="${esc(title)}" onclick="editMidiMapByCC(${cc})">`;
    html += `<div style="width:4px;height:28px;background:#666;border-radius:2px;position:relative"><div style="width:10px;height:4px;background:#aaa;border-radius:1px;position:absolute;left:-3px;top:${m ? '4' : '12'}px"></div></div>`;
    html += `<div style="font-size:7px;color:#aaa">${esc(label)}</div></div>`;
  }
  grid.innerHTML = html;
}

function updateMmActionFields() {
  const type = document.getElementById('mmActionType').value;
  const midiType = document.getElementById('mmMidiType').value;
  document.getElementById('mmColorFields').style.display = type === 'color' ? '' : 'none';
  document.getElementById('mmEffectFields').style.display = type === 'effect' ? '' : 'none';
  document.getElementById('mmSceneFields').style.display = type === 'scene_activate' ? '' : 'none';
  document.getElementById('mmDimmerFields').style.display = (type === 'master_dimmer' && midiType === 'note') ? '' : 'none';
  document.getElementById('mmGroupDimmerFields').style.display = type === 'group_dimmer' ? '' : 'none';
  document.getElementById('mmChannelFields').style.display = type === 'channel' ? '' : 'none';
  document.getElementById('mmJsonGroup').style.display = type === 'set_channels' ? '' : 'none';
}
document.getElementById('mmActionType').addEventListener('change', updateMmActionFields);
document.getElementById('mmMidiType').addEventListener('change', updateMmMidiTypeActions);

const MM_ACTION_TYPES_NOTE = [
  { value: 'none', label: 'None (placeholder)' },
  { value: 'color', label: 'Color (RGBW)' },
  { value: 'effect', label: 'Run Effect' },
  { value: 'scene_activate', label: 'Activate Scene' },
  { value: 'blackout', label: 'Blackout' },
  { value: 'full_on', label: 'Full On (all channels to 255)' },
  { value: 'strobe', label: 'Strobe' },
  { value: 'master_dimmer', label: 'Master Dimmer (toggle on/off)' },
  { value: 'set_channels', label: 'Set Specific Channels (JSON)' },
];
const MM_ACTION_TYPES_CC = [
  { value: 'none', label: 'None (placeholder)' },
  { value: 'master_dimmer', label: 'Master Dimmer' },
  { value: 'effect_speed', label: 'Effect Speed' },
  { value: 'group_dimmer', label: 'Group Dimmer' },
  { value: 'channel', label: 'Direct Channel' },
];

function updateMmMidiTypeActions() {
  const midiType = document.getElementById('mmMidiType').value;
  const sel = document.getElementById('mmActionType');
  const prevVal = sel.value;
  const opts = midiType === 'cc' ? MM_ACTION_TYPES_CC : MM_ACTION_TYPES_NOTE;
  sel.innerHTML = opts.map(o => `<option value="${o.value}">${o.label}</option>`).join('');
  if (opts.some(o => o.value === prevVal)) sel.value = prevVal;
  const isCC = midiType === 'cc';
  document.getElementById('mmToggleModeGroup').style.display = isCC ? 'none' : '';
  document.getElementById('mmLedGroup').style.display = isCC ? 'none' : '';
  document.getElementById('mmLedBehaviorGroup').style.display = isCC ? 'none' : '';
  updateMmActionFields();
}
updateMmMidiTypeActions();

async function openMidiMapModal(mapId) {
  document.getElementById('midiMapEditId').value = mapId || '';
  document.getElementById('midiMapModalTitle').textContent = mapId ? 'Edit MIDI Mapping' : 'Add MIDI Mapping';
  document.getElementById('midiMapError').textContent = '';
  try {
    const effects = await (await fetch('/api/effects')).json();
    document.getElementById('mmEffectSelect').innerHTML = effects.map(e => `<option value="${e.id}">${esc(e.name)} (${e.type})</option>`).join('');
  } catch(e) {}
  try {
    const scenes = await (await fetch('/api/scenes')).json();
    document.getElementById('mmSceneSelect').innerHTML = scenes.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  } catch(e) {}
  try {
    const groups = await (await fetch('/api/groups')).json();
    const opts = '<option value="">All Fixtures</option>' + groups.map(g => `<option value="${g.id}">${esc(g.name)}</option>`).join('');
    document.getElementById('mmColorGroup').innerHTML = opts;
    document.getElementById('mmEffectGroup').innerHTML = opts;
    document.getElementById('mmGroupDimmerGroup').innerHTML = opts;
  } catch(e) {}
  if (mapId) {
    const m = await (await fetch(`/api/midi/mappings/${mapId}`)).json();
    document.getElementById('mmName').value = m.name;
    document.getElementById('mmMidiType').value = m.midi_type;
    updateMmMidiTypeActions();
    document.getElementById('mmMidiNumber').value = m.midi_number;
    document.getElementById('mmMidiChannel').value = m.midi_channel;
    document.getElementById('mmActionType').value = m.action_type;
    document.getElementById('mmToggleMode').value = m.toggle_mode;
    document.getElementById('mmLedColor').value = m.led_color;
    document.getElementById('mmLedActiveColor').value = m.led_active_color;
    document.getElementById('mmLedBehavior').value = m.led_behavior || 0;
    document.getElementById('mmLedActiveBehavior').value = m.led_active_behavior || 0;
    let ad = {};
    try { ad = JSON.parse(m.action_data || '{}'); } catch(e) {}
    if (m.action_type === 'color') {
      document.getElementById('mmColorR').value = ad.red || 0;
      document.getElementById('mmColorG').value = ad.green || 0;
      document.getElementById('mmColorB').value = ad.blue || 0;
      document.getElementById('mmColorW').value = ad.white || 0;
      if (ad.group_id) document.getElementById('mmColorGroup').value = ad.group_id;
    } else if (m.action_type === 'effect') {
      if (ad.effect_id) document.getElementById('mmEffectSelect').value = ad.effect_id;
      if (ad.group_id) document.getElementById('mmEffectGroup').value = ad.group_id;
    } else if (m.action_type === 'scene_activate') {
      if (ad.scene_id) document.getElementById('mmSceneSelect').value = ad.scene_id;
    } else if (m.action_type === 'master_dimmer') {
      document.getElementById('mmDimmerValue').value = ad.value !== undefined ? ad.value : 255;
    } else if (m.action_type === 'group_dimmer') {
      if (ad.group_id) document.getElementById('mmGroupDimmerGroup').value = ad.group_id;
    } else if (m.action_type === 'channel') {
      document.getElementById('mmChannelUniverse').value = ad.universe || 1;
      document.getElementById('mmChannelNumber').value = ad.channel || 1;
    } else {
      document.getElementById('mmActionData').value = m.action_data || '{}';
    }
  } else {
    document.getElementById('mmName').value = '';
    document.getElementById('mmMidiType').value = 'note';
    updateMmMidiTypeActions();
    document.getElementById('mmMidiNumber').value = '0';
    document.getElementById('mmMidiChannel').value = '0';
    document.getElementById('mmActionType').value = 'color';
    document.getElementById('mmToggleMode').value = 'momentary';
    document.getElementById('mmLedColor').value = '13';
    document.getElementById('mmLedActiveColor').value = '21';
    document.getElementById('mmLedBehavior').value = '0';
    document.getElementById('mmLedActiveBehavior').value = '0';
    document.getElementById('mmColorR').value = 255;
    document.getElementById('mmColorG').value = 0;
    document.getElementById('mmColorB').value = 0;
    document.getElementById('mmColorW').value = 0;
    document.getElementById('mmActionData').value = '{}';
  }
  updateMmActionFields();
  document.getElementById('midiMapModal').classList.add('open');
}

document.getElementById('btnSaveMidiMap').addEventListener('click', async () => {
  const editId = document.getElementById('midiMapEditId').value;
  const name = document.getElementById('mmName').value.trim();
  const midi_type = document.getElementById('mmMidiType').value;
  const midi_number = +document.getElementById('mmMidiNumber').value;
  const midi_channel = +document.getElementById('mmMidiChannel').value;
  const action_type = document.getElementById('mmActionType').value;
  const toggle_mode = document.getElementById('mmToggleMode').value;
  const led_color = +document.getElementById('mmLedColor').value;
  const led_active_color = +document.getElementById('mmLedActiveColor').value;
  const led_behavior = +document.getElementById('mmLedBehavior').value;
  const led_active_behavior = +document.getElementById('mmLedActiveBehavior').value;
  if (!name) return showError('midiMapError', 'Name is required');
  let action_data = '{}';
  if (action_type === 'color') {
    const data = { red: +document.getElementById('mmColorR').value || 0, green: +document.getElementById('mmColorG').value || 0, blue: +document.getElementById('mmColorB').value || 0, white: +document.getElementById('mmColorW').value || 0 };
    const gid = document.getElementById('mmColorGroup').value;
    if (gid) data.group_id = +gid;
    action_data = JSON.stringify(data);
  } else if (action_type === 'effect') {
    const eid = +document.getElementById('mmEffectSelect').value;
    if (!eid) return showError('midiMapError', 'Please select an effect');
    const data = { effect_id: eid };
    const gid = document.getElementById('mmEffectGroup').value;
    if (gid) data.group_id = +gid;
    action_data = JSON.stringify(data);
  } else if (action_type === 'scene_activate') {
    const sid = +document.getElementById('mmSceneSelect').value;
    if (!sid) return showError('midiMapError', 'Please select a scene');
    action_data = JSON.stringify({ scene_id: sid });
  } else if (action_type === 'master_dimmer') {
    action_data = JSON.stringify({ value: Math.max(0, Math.min(255, +document.getElementById('mmDimmerValue').value || 255)) });
  } else if (action_type === 'group_dimmer') {
    const gid = document.getElementById('mmGroupDimmerGroup').value;
    action_data = JSON.stringify(gid ? { group_id: +gid } : {});
  } else if (action_type === 'channel') {
    action_data = JSON.stringify({ universe: +document.getElementById('mmChannelUniverse').value || 1, channel: +document.getElementById('mmChannelNumber').value || 1 });
  } else if (action_type === 'set_channels') {
    action_data = document.getElementById('mmActionData').value.trim() || '{}';
    try { JSON.parse(action_data); } catch (e) { return showError('midiMapError', 'Action data must be valid JSON'); }
  }
  const body = { name, midi_type, midi_number, midi_channel, action_type, action_data, toggle_mode, led_color, led_active_color, led_behavior, led_active_behavior };
  const url = editId ? `/api/midi/mappings/${editId}` : '/api/midi/mappings';
  const method = editId ? 'PUT' : 'POST';
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (data.error) return showError('midiMapError', data.error);
  closeModal('midiMapModal');
  loadMidiMappings();
});

window.editMidiMap = (id) => openMidiMapModal(id);
window.editMidiMapByNote = (note) => {
  fetch('/api/midi/mappings').then(r => r.json()).then(mappings => {
    const existing = mappings.find(m => m.midi_type === 'note' && m.midi_number === note);
    if (existing) { openMidiMapModal(existing.id); }
    else {
      openMidiMapModal();
      setTimeout(() => {
        document.getElementById('mmMidiType').value = 'note';
        document.getElementById('mmMidiNumber').value = note;
        updateMmMidiTypeActions();
        let autoName = `Note ${note}`;
        if (note >= 0 && note <= 63) autoName = `Grid ${Math.floor(note/8)+1}:${note%8+1}`;
        else if (note >= 64 && note <= 71) autoName = `Bottom ${note-63}`;
        else if (note >= 82 && note <= 89) autoName = `Scene ${note-81}`;
        document.getElementById('mmName').value = autoName;
      }, 50);
    }
  });
};

window.editMidiMapByCC = (cc) => {
  fetch('/api/midi/mappings').then(r => r.json()).then(mappings => {
    const existing = mappings.find(m => m.midi_type === 'cc' && m.midi_number === cc);
    if (existing) { openMidiMapModal(existing.id); }
    else {
      openMidiMapModal();
      setTimeout(() => {
        document.getElementById('mmMidiType').value = 'cc';
        document.getElementById('mmMidiNumber').value = cc;
        updateMmMidiTypeActions();
        const faderIdx = cc - 48;
        document.getElementById('mmName').value = faderIdx === 8 ? 'Master Fader' : `Fader ${faderIdx + 1}`;
        document.getElementById('mmActionType').value = faderIdx === 8 ? 'master_dimmer' : 'group_dimmer';
        updateMmActionFields();
      }, 50);
    }
  });
};

window.deleteMidiMap = async (id, name) => { if (!confirm(`Delete MIDI mapping "${name}"?`)) return; await fetch(`/api/midi/mappings/${id}`, { method: 'DELETE' }); loadMidiMappings(); };
window.toggleMidiMap = async (id) => { await fetch(`/api/midi/mappings/${id}/toggle`, { method: 'POST' }); loadMidiMappings(); };
window.testMidiMap = async (id) => { await fetch(`/api/midi/mappings/test/${id}`, { method: 'POST' }); };

document.getElementById('btnAddMidiMapping').addEventListener('click', () => openMidiMapModal());

document.getElementById('btnMidiConnect').addEventListener('click', async () => {
  const device = document.getElementById('midiDeviceSelect').value;
  const res = await fetch('/api/midi/connect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ device }) });
  const data = await res.json();
  updateMidiStatus(data);
});

document.getElementById('btnMidiDisconnect').addEventListener('click', async () => {
  await fetch('/api/midi/disconnect', { method: 'POST' });
  updateMidiStatus({ connected: false });
});

document.getElementById('btnMidiRefreshPorts').addEventListener('click', refreshMidiPorts);

document.getElementById('cfgMidiEnabled')?.addEventListener('change', async (e) => {
  const enabled = e.target.checked;
  try {
    const res = await fetch('/api/midi/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    const data = await res.json();
    updateMidiStatus(data);
    if (enabled) await loadMidiStatus();
  } catch (err) {
    alert('Failed to update MIDI setting: ' + err.message);
    e.target.checked = !enabled;
    applyMidiHardwareUi(e.target.checked);
  }
});

document.getElementById('btnMidiDefaults').addEventListener('click', async () => {
  if (!confirm('This will replace all existing MIDI mappings with the default APC Mini layout. Continue?')) return;
  await fetch('/api/midi/presets/default', { method: 'POST' });
  loadMidiMappings();
});

async function loadCompanionExportDefaults() {
  const hostEl = document.getElementById('companionExportHost');
  const portEl = document.getElementById('companionExportPort');
  if (!hostEl) return;
  try {
    const [status, config] = await Promise.all([
      fetch('/api/mdns/status').then(r => r.json()),
      fetch('/api/config').then(r => r.json()),
    ]);
    if (hostEl.dataset.userEdited !== '1') {
      hostEl.value = status.ip || (status.fqdn || '').replace(/\.local$/i, '') || window.location.hostname || '127.0.0.1';
    }
    if (portEl && portEl.dataset.userEdited !== '1') {
      const wp = config.web_port ?? status.web_port;
      const n = wp != null && wp !== '' ? parseInt(wp, 10) : NaN;
      // Production default is 80 — do not use the browser dev port (e.g. 3000).
      if (Number.isFinite(n) && n > 0 && n !== 3000) portEl.value = String(n);
      else portEl.value = '80';
    }
  } catch (e) {
    console.warn('Companion export defaults:', e);
  }
}

document.getElementById('companionExportHost')?.addEventListener('input', (e) => {
  e.target.dataset.userEdited = '1';
});

document.getElementById('companionExportPort')?.addEventListener('input', (e) => {
  e.target.dataset.userEdited = '1';
});

async function downloadCompanionConfig(layout) {
  const statusEl = document.getElementById('companionExportStatus');
  const host = document.getElementById('companionExportHost')?.value.trim() || '127.0.0.1';
  const port = document.getElementById('companionExportPort')?.value || '80';
  const label = layout === 'streamdeck-xl' ? 'Stream Deck XL' : 'Stream Deck (5×3)';
  if (statusEl) statusEl.textContent = `Generating ${label} layout…`;
  try {
    const url = `/api/companion/config?layout=${encodeURIComponent(layout)}&host=${encodeURIComponent(host)}&port=${encodeURIComponent(port)}`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(await resp.text() || 'Export failed');
    const blob = await resp.blob();
    const filename = `dmx-controller-${layout}.companionconfig`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
    if (statusEl) statusEl.textContent = `Downloaded ${filename} (host ${host}:${port})`;
  } catch (e) {
    if (statusEl) statusEl.textContent = '';
    alert(`Companion export failed: ${e.message}`);
  }
}

document.getElementById('btnExportCompanion15')?.addEventListener('click', () => downloadCompanionConfig('streamdeck15'));
document.getElementById('btnExportCompanionXL')?.addEventListener('click', () => downloadCompanionConfig('streamdeck-xl'));

document.getElementById('btnMidiLearn').addEventListener('click', async () => {
  const btn = document.getElementById('btnMidiLearn');
  btn.textContent = 'Listening...';
  btn.disabled = true;
  try {
    const res = await fetch('/api/midi/learn', { method: 'POST' });
    const data = await res.json();
    if (data.error) { alert(`MIDI Learn: ${data.error}`); }
    else {
      openMidiMapModal();
      setTimeout(() => {
        document.getElementById('mmMidiType').value = data.type;
        document.getElementById('mmMidiNumber').value = data.number;
        document.getElementById('mmMidiChannel').value = data.channel;
        const note = data.number;
        let autoName = `${data.type === 'cc' ? 'Fader' : 'Pad'} ${note}`;
        if (data.type === 'note') {
          if (note >= 0 && note <= 63) autoName = `Grid ${Math.floor(note/8)+1}:${note%8+1}`;
          else if (note >= 64 && note <= 71) autoName = `Bottom ${note-63}`;
          else if (note >= 82 && note <= 89) autoName = `Scene ${note-81}`;
        } else { if (note >= 48 && note <= 56) autoName = `Fader ${note-47}`; }
        document.getElementById('mmName').value = autoName;
      }, 50);
    }
  } catch (e) { alert('MIDI Learn failed'); }
  finally { btn.textContent = 'MIDI Learn'; btn.disabled = false; }
});

document.querySelectorAll('.config-sidebar-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (btn.dataset.cfgtab === 'midi') { loadMidiStatus(); loadMidiMappings(); }
  });
});

// ═══════════════════════════════════════════════════════════════
//  Fixtures & Sets (config)
// ═══════════════════════════════════════════════════════════════
let _cfgFixtureGroups = [];

function _cfgGroupMapForFixtures(groups, fixtures) {
  const map = {};
  for (const g of groups) {
    for (const fid of g.fixture_ids || []) {
      if (!map[fid]) map[fid] = [];
      map[fid].push(g);
    }
  }
  return map;
}

async function loadFixturesRigConfig() {
  const body = document.getElementById('cfgFixturesRigBody');
  const setList = document.getElementById('cfgFixtureSetsList');
  if (!body) return;
  try {
    const [fixtures, groups] = await Promise.all([
      fetch('/api/fixtures').then((r) => r.json()),
      fetch('/api/groups').then((r) => r.json()),
    ]);
    _cfgFixtureGroups = groups || [];
    const gmap = _cfgGroupMapForFixtures(_cfgFixtureGroups, fixtures);

    if (setList) {
      if (!_cfgFixtureGroups.length) {
        setList.innerHTML = '<span style="font-size:11px;color:var(--text-dim)">No sets yet.</span>';
      } else {
        setList.innerHTML = _cfgFixtureGroups.map((g) => `
          <div class="group-chip" style="display:inline-flex;align-items:center;gap:6px;margin:4px 6px 4px 0;padding:4px 10px;border-radius:16px;border:1px solid ${esc(g.color)};font-size:12px">
            <span style="width:8px;height:8px;border-radius:50%;background:${esc(g.color)}"></span>
            <span>${esc(g.name)}</span>
            <span style="color:var(--text-dim)">(${(g.fixture_ids || []).length})</span>
            <button type="button" class="btn btn-sm" style="padding:0 6px;font-size:11px" data-cfg-set-assign="${g.id}">Assign</button>
            <button type="button" class="btn btn-sm" style="padding:0 6px;font-size:11px;color:var(--danger)" data-cfg-set-delete="${g.id}">×</button>
          </div>
        `).join('');
        setList.querySelectorAll('[data-cfg-set-delete]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const gid = +btn.dataset.cfgSetDelete;
            const g = _cfgFixtureGroups.find((x) => x.id === gid);
            if (!confirm(`Delete set "${g?.name || gid}"?`)) return;
            await fetch(`/api/groups/${gid}`, { method: 'DELETE' });
            loadFixturesRigConfig();
          });
        });
        setList.querySelectorAll('[data-cfg-set-assign]').forEach((btn) => {
          btn.addEventListener('click', () => openCfgFixtureSetAssign(+btn.dataset.cfgSetAssign));
        });
      }
    }

    body.innerHTML = '';
    if (!fixtures.length) {
      body.innerHTML = '<tr><td colspan="6" style="color:var(--text-dim)">No fixtures patched.</td></tr>';
      return;
    }
    for (const f of fixtures) {
      const on = f.enabled !== 0 && f.enabled !== false;
      const sets = (gmap[f.id] || []).map((g) => esc(g.name)).join(', ') || '—';
      const tr = document.createElement('tr');
      if (!on) tr.style.opacity = '0.55';
      tr.innerHTML = `
        <td><input type="checkbox" ${on ? 'checked' : ''} data-cfg-fixture-enable="${f.id}" style="accent-color:var(--accent);width:16px;height:16px;cursor:pointer"></td>
        <td style="font-family:monospace;font-size:12px;color:var(--text-dim)">${f.id}</td>
        <td>${esc(f.name)}</td>
        <td style="font-size:12px;color:var(--text-dim)">${esc(f.type_name || '')}</td>
        <td style="font-family:monospace;font-size:12px">U${f.universe} @ ${f.address}</td>
        <td style="font-size:12px">${sets}</td>`;
      body.appendChild(tr);
    }
    body.querySelectorAll('[data-cfg-fixture-enable]').forEach((cb) => {
      cb.addEventListener('change', async () => {
        const id = +cb.dataset.cfgFixtureEnable;
        const res = await fetch(`/api/fixtures/${id}/toggle-enabled`, { method: 'POST' });
        if (!res.ok) cb.checked = !cb.checked;
        else loadFixturesRigConfig();
      });
    });
  } catch (e) {
    body.innerHTML = `<tr><td colspan="6" style="color:var(--danger)">${esc(e.message)}</td></tr>`;
  }
}

async function openCfgFixtureSetAssign(groupId) {
  const g = _cfgFixtureGroups.find((x) => x.id === groupId);
  const hint = (g?.fixture_ids?.length ? `Current: ${g.fixture_ids.join(', ')}\n` : '')
    + 'Enter fixture IDs (comma-separated). Use the table below for IDs from the main Fixtures tab.';
  const raw = prompt(`Assign fixtures to "${g?.name || ''}".\n\n${hint}`, (g?.fixture_ids || []).join(', '));
  if (raw === null) return;
  const ids = raw.split(/[\s,]+/).map((s) => parseInt(s, 10)).filter((n) => n > 0);
  const unique = [...new Set(ids)];
  const res = await fetch(`/api/groups/${groupId}/fixtures`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fixture_ids: unique }),
  });
  const data = await res.json();
  if (data.error) alert(data.error);
  loadFixturesRigConfig();
}

document.getElementById('cfgBtnAddFixtureSet')?.addEventListener('click', async () => {
  const name = prompt('Fixture set name:');
  if (!name?.trim()) return;
  const colors = ['#e53935', '#43a047', '#1e88e5', '#ff8f00', '#7b1fa2', '#00acc1'];
  const color = colors[_cfgFixtureGroups.length % colors.length];
  await fetch('/api/groups', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: name.trim(), color }),
  });
  loadFixturesRigConfig();
});

// ═══════════════════════════════════════════════════════════════
//  Fixture Library (paginated search + modal editor)
// ═══════════════════════════════════════════════════════════════
let _libraryPage = { types: [], total: 0, page: 1, pageSize: 50, loading: false };

function _libGotoPage(page) { _libraryPage.page = page; loadTypes(); }
window._libGotoPage = _libGotoPage;

async function loadTypes(resetPage) {
  if (_libraryPage.loading) return;
  _libraryPage.loading = true;
  if (resetPage) _libraryPage.page = 1;
  showLoading('typesList');
  const q = (document.getElementById('filterLibraryName').value || '').trim();
  const cat = document.getElementById('filterLibraryCategory').value;
  const mfr = document.getElementById('filterLibraryManufacturer').value;
  const chn = document.getElementById('filterLibraryChannels').value;
  const offset = (_libraryPage.page - 1) * _libraryPage.pageSize;
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (cat) params.set('category', cat);
  if (mfr) params.set('manufacturer', mfr);
  if (chn) params.set('channels', chn);
  params.set('limit', _libraryPage.pageSize);
  params.set('offset', offset);
  try {
    const data = await fetch('/api/fixture-types/search?' + params).then(r => r.json());
    _libraryPage.types = data.types;
    _libraryPage.total = data.total;
    if (data.categories) {
      const catSel = document.getElementById('filterLibraryCategory');
      const prevCat = catSel.value;
      catSel.innerHTML = '<option value="">All Categories</option>' + data.categories.map(c => `<option value="${c}">${CATEGORY_LABELS[c]||c}</option>`).join('');
      catSel.value = prevCat;
    }
    if (data.manufacturers) {
      const mfrSel = document.getElementById('filterLibraryManufacturer');
      const prevMfr = mfrSel.value;
      mfrSel.innerHTML = '<option value="">All Manufacturers</option>' + data.manufacturers.map(m => `<option value="${m}">${esc(m)}</option>`).join('');
      mfrSel.value = prevMfr;
    }
    if (data.channelCounts) {
      const chnSel = document.getElementById('filterLibraryChannels');
      const prevChn = chnSel.value;
      chnSel.innerHTML = '<option value="">All Channels</option>' + data.channelCounts.map(c => `<option value="${c}">${c}ch</option>`).join('');
      chnSel.value = prevChn;
    }
    renderLibraryList();
  } catch (e) { console.error('Library search error:', e); }
  finally { _libraryPage.loading = false; }
}

function renderLibraryList() {
  const { types, total, page, pageSize } = _libraryPage;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const from = total > 0 ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(page * pageSize, total);
  document.getElementById('libraryCount').textContent = total > 0
    ? `${from}\u2013${to} of ${total}` : '0 fixture types';
  const tbody = document.getElementById('typesList');
  tbody.innerHTML = '';
  for (const t of types) {
    const modes = t.modes || [];
    const modeBadges = modes.length > 0
      ? modes.map(m => `<span class="mode-badge">${esc(m.short_name || m.name)} <span class="mode-ch">${m.channel_count}ch</span></span>`).join('')
      : `<span class="mode-badge">Default <span class="mode-ch">${t.channel_count}ch</span></span>`;
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td class="lib-name" title="${esc(t.name)}">${esc(t.name)}</td>
      <td class="lib-mfr">${esc(t.manufacturer || '\u2014')}</td>
      <td><span class="lib-cat">${CATEGORY_LABELS[t.category] || t.category}</span></td>
      <td><div class="lib-modes">${modeBadges}</div></td>
      <td class="lib-actions">
        <button class="btn btn-secondary btn-sm" onclick="exportTypeOfl(${t.id})" title="Export AGLight / OFL file">Export</button>
        <button class="btn btn-secondary btn-sm" onclick="editType(${t.id})">Edit</button>
        <button class="btn btn-danger btn-sm" onclick="deleteType(${t.id},'${esc(t.name).replace(/'/g, "\\'")}')">Delete</button>
      </td>`;
    tbody.appendChild(tr);
  }
  const pagBar = document.getElementById('libraryPagination');
  if (totalPages <= 1) { pagBar.innerHTML = ''; return; }
  let html = '<div class="pag-pages">';
  html += `<button class="pag-btn" ${page <= 1 ? 'disabled' : ''} onclick="_libGotoPage(${page - 1})">&lsaquo;</button>`;
  const pages = _buildPageNumbers(page, totalPages);
  for (const p of pages) {
    if (p === '...') html += '<span class="pag-ellipsis">\u2026</span>';
    else html += `<button class="pag-btn${p === page ? ' active' : ''}" onclick="_libGotoPage(${p})">${p}</button>`;
  }
  html += `<button class="pag-btn" ${page >= totalPages ? 'disabled' : ''} onclick="_libGotoPage(${page + 1})">&rsaquo;</button></div>`;
  html += '<div style="display:flex;align-items:center;gap:6px"><span>Show</span><select onchange="_libraryPage.pageSize=+this.value;_libGotoPage(1)">';
  for (const s of [25, 50, 100, 200]) html += `<option value="${s}"${s === pageSize ? ' selected' : ''}>${s}</option>`;
  html += '</select><span>per page</span></div>';
  pagBar.innerHTML = html;
}

function _buildPageNumbers(current, total) {
  const delta = 1, pages = [];
  const rangeStart = Math.max(2, current - delta);
  const rangeEnd = Math.min(total - 1, current + delta);
  pages.push(1);
  if (rangeStart > 2) pages.push('...');
  for (let i = rangeStart; i <= rangeEnd; i++) pages.push(i);
  if (rangeEnd < total - 1) pages.push('...');
  if (total > 1) pages.push(total);
  return pages;
}

let _libSearchTimer = null;
function triggerLibrarySearch() { clearTimeout(_libSearchTimer); _libSearchTimer = setTimeout(() => loadTypes(true), 250); }
document.getElementById('filterLibraryName').addEventListener('input', triggerLibrarySearch);
document.getElementById('filterLibraryCategory').addEventListener('change', () => loadTypes(true));
document.getElementById('filterLibraryManufacturer').addEventListener('change', () => loadTypes(true));
document.getElementById('filterLibraryChannels').addEventListener('change', () => loadTypes(true));

// ─── OFL Import ─────────────────────────────────────────────────────────────
let _oflParsedData = null;
let _oflPreview = null;
let _oflZipFixtures = null; // array of raw fixture JSONs from ZIP import

document.getElementById('btnImportOFL').addEventListener('click', () => { document.getElementById('oflFileInput').click(); });

document.getElementById('oflFileInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = '';
  _oflZipFixtures = null; // Clear ZIP state when doing single-file import
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    _oflParsedData = data;
    const res = await fetch('/api/fixture-library/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: text });
    _oflPreview = await res.json();
    renderOflPanel();
  } catch (err) { alert('Failed to parse OFL file: ' + err.message); }
});

function renderOflPanel() {
  const panel = document.getElementById('oflImportPanel');
  panel.style.display = '';
  document.getElementById('oflImportResults').style.display = 'none';
  const totalModes = _oflPreview.fixtures.reduce((s,f) => s + f.modes.length, 0);
  document.getElementById('oflSummary').textContent = `Found ${_oflPreview.count} fixture(s) with ${totalModes} total mode(s).`;
  const list = document.getElementById('oflFixtureList');
  list.innerHTML = '';
  for (let idx = 0; idx < _oflPreview.fixtures.length; idx++) {
    const fix = _oflPreview.fixtures[idx];
    const modesSummary = fix.modes.map(m => `${m.name} (${m.channelCount}ch)`).join(', ');
    const row = document.createElement('label');
    row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:6px 8px;border-bottom:1px solid var(--panel-border);font-size:12px;cursor:pointer';
    row.innerHTML = `
      <input type="checkbox" class="ofl-fixture-check" data-idx="${idx}" checked style="accent-color:var(--accent)">
      <span style="flex:1;color:var(--text);font-weight:500">${esc(fix.name)}</span>
      <span style="color:var(--text-dim)">${esc(fix.manufacturer)}</span>
      <span style="color:var(--text-dim)">${fix.categories.join(', ')}</span>
      <span style="color:var(--cyan);font-size:11px">${esc(modesSummary)}</span>`;
    list.appendChild(row);
  }
  updateOflSelectedCount();
}

function updateOflSelectedCount() {
  const checks = document.querySelectorAll('.ofl-fixture-check');
  const checked = [...checks].filter(c => c.checked).length;
  document.getElementById('oflSelectedCount').textContent = `${checked} of ${checks.length} selected`;
}

document.getElementById('oflImportPanel').addEventListener('change', (e) => { if (e.target.classList.contains('ofl-fixture-check')) updateOflSelectedCount(); });
document.getElementById('btnOflSelectAll').addEventListener('click', () => { document.querySelectorAll('.ofl-fixture-check').forEach(c => c.checked = true); updateOflSelectedCount(); });
document.getElementById('btnOflSelectNone').addEventListener('click', () => { document.querySelectorAll('.ofl-fixture-check').forEach(c => c.checked = false); updateOflSelectedCount(); });
document.getElementById('btnCloseOflPanel').addEventListener('click', () => { document.getElementById('oflImportPanel').style.display = 'none'; _oflParsedData = null; _oflPreview = null; _oflZipFixtures = null; });

document.getElementById('btnOflImportSelected').addEventListener('click', async () => {
  if (!_oflParsedData) return;
  const checks = document.querySelectorAll('.ofl-fixture-check');
  const selected = [...checks].filter(c => c.checked).map(c => +c.dataset.idx);
  if (selected.length === 0) return alert('No fixtures selected');
  const btn = document.getElementById('btnOflImportSelected');
  btn.disabled = true; btn.textContent = 'Importing\u2026';

  // Show progress bar
  const progressWrap = document.getElementById('oflProgressWrap');
  const progressBar = document.getElementById('oflProgressBar');
  const progressLabel = document.getElementById('oflProgressLabel');
  const progressCount = document.getElementById('oflProgressCount');
  const resultsEl = document.getElementById('oflImportResults');
  progressWrap.style.display = '';
  resultsEl.style.display = 'none';
  progressBar.style.width = '0%';
  progressLabel.textContent = 'Importing\u2026';
  progressCount.textContent = '0 / ' + selected.length;

  const totalCount = selected.length;
  let imported = 0, updated = 0;
  const errors = [];
  const BATCH_SIZE = 10;

  // Import in small batches for speed while still showing progress
  for (let batchStart = 0; batchStart < totalCount; batchStart += BATCH_SIZE) {
    const batchIndices = selected.slice(batchStart, batchStart + BATCH_SIZE);
    let payload;
    if (_oflZipFixtures) {
      const batchFixtures = batchIndices.map(i => _oflZipFixtures[i]).filter(Boolean);
      payload = JSON.stringify({ data: batchFixtures });
    } else {
      payload = JSON.stringify({ data: _oflParsedData, selectedFixtures: batchIndices });
    }
    try {
      const res = await fetch('/api/fixture-library/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: payload });
      const result = await res.json();
      if (result.error) {
        errors.push(result.error);
      } else {
        imported += result.imported || 0;
        updated += result.updated || 0;
        if (result.errors) errors.push(...result.errors);
      }
    } catch (err) {
      errors.push('Batch error: ' + err.message);
    }
    const done = Math.min(batchStart + BATCH_SIZE, totalCount);
    const pct = Math.round((done / totalCount) * 100);
    progressBar.style.width = pct + '%';
    progressCount.textContent = done + ' / ' + totalCount;
    const lastName = (_oflPreview.fixtures[batchIndices[batchIndices.length - 1]] || {}).name || '';
    progressLabel.textContent = 'Importing: ' + lastName;
    // Yield to UI
    await new Promise(function(r) { setTimeout(r, 0); });
  }

  // Done
  progressBar.style.width = '100%';
  progressLabel.textContent = 'Import complete';
  progressCount.textContent = totalCount + ' / ' + totalCount;

  resultsEl.style.display = '';
  let html = '<div style="color:var(--green)">Imported: ' + imported + ' | Updated: ' + updated + '</div>';
  if (errors.length > 0) {
    html += '<div style="color:var(--warning);margin-top:4px">' + errors.length + ' error(s):</div>';
    html += errors.slice(0, 20).map(function(e) { return '<div style="color:var(--text-dim);padding-left:12px;font-size:11px">' + esc(e) + '</div>'; }).join('');
    if (errors.length > 20) html += '<div style="color:var(--text-dim);padding-left:12px">\u2026and ' + (errors.length - 20) + ' more</div>';
  }
  resultsEl.innerHTML = html;
  loadTypes();
  btn.disabled = false; btn.textContent = 'Import Selected';
});

// ─── OFL ZIP Import ─────────────────────────────────────────────────────────

document.getElementById('btnImportOFLZip').addEventListener('click', () => { document.getElementById('oflZipFileInput').click(); });

document.getElementById('oflZipFileInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = '';
  try {
    const zip = await JSZip.loadAsync(file);

    // Find manufacturers.json (may be at root or inside a subfolder like ofl_export_ofl/)
    let manufacturers = {};
    for (const path of Object.keys(zip.files)) {
      if (path.endsWith('manufacturers.json') && !zip.files[path].dir) {
        try {
          const mfText = await zip.files[path].async('string');
          manufacturers = JSON.parse(mfText);
        } catch (e) { console.warn('Failed to parse manufacturers.json:', e); }
        break;
      }
    }

    // Collect all fixture JSON files (inside manufacturer subfolders, not manufacturers.json itself)
    const fixtureFiles = [];
    for (const [path, entry] of Object.entries(zip.files)) {
      if (entry.dir) continue;
      if (!path.endsWith('.json')) continue;
      // Skip manufacturers.json
      const filename = path.split('/').pop();
      if (filename === 'manufacturers.json') continue;
      fixtureFiles.push({ path, entry });
    }

    // Parse each fixture JSON and inject manufacturer name
    const fixtures = [];
    const parseErrors = [];
    let processed = 0;
    const total = fixtureFiles.length;
    const panel = document.getElementById('oflImportPanel');
    panel.style.display = '';
    document.getElementById('oflImportResults').style.display = 'none';
    document.getElementById('oflSummary').textContent = `Extracting ZIP: 0 / ${total} files…`;
    document.getElementById('oflFixtureList').innerHTML = '';

    for (const { path, entry } of fixtureFiles) {
      try {
        const text = await entry.async('string');
        const data = JSON.parse(text);

        // Only process files that look like OFL fixture definitions
        if (!data.availableChannels && !data.templateChannels) continue;
        if (!data.modes || !data.modes.length) {
          parseErrors.push(`${path}: no modes defined, skipping.`);
          continue;
        }

        // Determine manufacturer name from manufacturers.json or folder name
        const parts = path.replace(/\\/g, '/').split('/');
        // The manufacturer folder is typically the second-to-last part
        // e.g. "ofl_export_ofl/adj/mega-par.json" → manufacturer folder = "adj"
        // or "adj/mega-par.json" → manufacturer folder = "adj"
        let mfKey = data.manufacturerKey || '';
        if (!mfKey && parts.length >= 2) {
          mfKey = parts[parts.length - 2];
        }

        let mfName = '';
        if (manufacturers[mfKey]) {
          mfName = manufacturers[mfKey].name || mfKey;
        } else if (mfKey) {
          // Capitalize the key as a fallback name
          mfName = mfKey.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        }

        // Inject manufacturer into fixture data for server-side processing
        data.manufacturer = mfName;
        fixtures.push(data);
      } catch (err) {
        parseErrors.push(`${path}: ${err.message}`);
      }
      processed++;
      if (processed % 100 === 0 || processed === total) {
        document.getElementById('oflSummary').textContent = `Extracting ZIP: ${processed} / ${total} files…`;
        // Yield to UI
        await new Promise(r => setTimeout(r, 0));
      }
    }

    if (fixtures.length === 0) {
      alert('No valid OFL fixtures found in the ZIP file.' + (parseErrors.length ? '\n\nErrors:\n' + parseErrors.slice(0, 5).join('\n') : ''));
      panel.style.display = 'none';
      return;
    }

    // Store as an array for the existing import flow
    _oflParsedData = fixtures;
    _oflZipFixtures = fixtures;

    // Build preview data client-side (avoid sending huge payload to server for preview)
    _oflPreview = {
      count: fixtures.length,
      fixtures: fixtures.map(f => ({
        name: f.name || 'Unknown',
        manufacturer: f.manufacturer || '',
        categories: f.categories || [],
        modes: (f.modes || []).map(m => ({
          name: m.name,
          channelCount: (m.channels || []).filter(c => c !== null).length,
        })),
      })),
    };

    if (parseErrors.length > 0) {
      console.warn('OFL ZIP parse errors:', parseErrors);
    }

    renderOflPanel();
  } catch (err) {
    alert('Failed to read OFL ZIP file: ' + err.message);
  }
});

// ─── Type Modal (create/edit fixture type) ──────────────────────────────────
document.getElementById('btnAddType').addEventListener('click', () => openTypeModal());

let typeChannels = [];
let typeModes = [];
let activeMode = 0;

function saveModeChannels() {
  if (typeModes[activeMode]) typeModes[activeMode].channels = typeChannels.map(ch => ({...ch}));
}

function switchToMode(idx) {
  saveModeChannels();
  activeMode = idx;
  const m = typeModes[activeMode];
  typeChannels = (m.channels || []).map(ch => ({...ch}));
  document.getElementById('tModeName').value = m.name || '';
  document.getElementById('tModeShortName').value = m.short_name || '';
  renderModeTabs();
  renderChannelsEditor();
  updateMultiCellVisibility();
  updateDuplicateHint();
}

function renderModeTabs() {
  const tabs = document.getElementById('modeTabs');
  tabs.innerHTML = '';
  typeModes.forEach((m, i) => {
    const tab = document.createElement('span');
    tab.className = 'mode-tab' + (i === activeMode ? ' active' : '');
    const chCount = m.channels ? m.channels.length : 0;
    tab.innerHTML = `${esc(m.name || 'Mode ' + (i+1))} <span style="color:var(--cyan);font-size:10px">${chCount}ch</span>` +
      (typeModes.length > 1 ? `<span class="mode-tab-remove" data-midx="${i}">&times;</span>` : '');
    tab.addEventListener('click', (e) => { if (e.target.classList.contains('mode-tab-remove')) return; switchToMode(i); });
    tabs.appendChild(tab);
  });
  tabs.querySelectorAll('.mode-tab-remove').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const mi = +btn.dataset.midx;
      if (typeModes.length <= 1) return;
      if (!confirm(`Remove mode "${typeModes[mi].name || 'Mode ' + (mi+1)}"?`)) return;
      typeModes.splice(mi, 1);
      if (activeMode >= typeModes.length) activeMode = typeModes.length - 1;
      switchToMode(activeMode);
    });
  });
  const addBtn = document.createElement('button');
  addBtn.className = 'mode-tab-add'; addBtn.type = 'button'; addBtn.textContent = '+'; addBtn.title = 'Add mode';
  addBtn.addEventListener('click', () => { saveModeChannels(); typeModes.push({ name: '', short_name: '', channels: [] }); switchToMode(typeModes.length - 1); });
  tabs.appendChild(addBtn);
  document.getElementById('chCountLabel').textContent = `(${typeChannels.length} in this mode)`;
}

if (document.getElementById('tModeName')) document.getElementById('tModeName').addEventListener('input', (e) => { if (typeModes[activeMode]) { typeModes[activeMode].name = e.target.value; renderModeTabs(); } });
if (document.getElementById('tModeShortName')) document.getElementById('tModeShortName').addEventListener('input', (e) => { if (typeModes[activeMode]) typeModes[activeMode].short_name = e.target.value; });

function renderChannelsEditor() {
  const ed = document.getElementById('channelsEditor');
  ed.innerHTML = '';
  typeChannels.forEach((ch, i) => {
    const hasRanges = ch.ranges && ch.ranges.length > 0;
    const wrapper = document.createElement('div');
    wrapper.className = 'ch-item';
    const row = document.createElement('div');
    row.className = 'ch-row';
    const cellVal = ch.cell || '';
    row.innerHTML = `
      <span style="font-size:11px;color:var(--text-dim);width:20px;padding-top:4px">${i+1}</span>
      <div class="ch-main">
        <input class="ch-name" type="text" value="${esc(ch.name)}" placeholder="Channel name" data-idx="${i}" data-field="name">
        <select data-idx="${i}" data-field="type">
          ${CHANNEL_TYPES.map(t => `<option value="${t}" ${t===ch.type?'selected':''}>${t}</option>`).join('')}
        </select>
        <input type="number" value="${ch.default_value||0}" min="0" max="255" data-idx="${i}" data-field="default_value" title="Default value" style="width:55px">
        <input type="number" value="${cellVal}" min="0" max="64" data-idx="${i}" data-field="cell" placeholder="Cell" title="Cell number (0 or empty = master)" style="width:55px">
        <button type="button" class="ch-ranges-toggle ${hasRanges ? 'has-ranges' : ''}" data-idx="${i}" title="Define value ranges for multi-function channels">
          ${hasRanges ? `Ranges (${ch.ranges.length})` : '+ Ranges'}
        </button>
      </div>
      <button class="ch-remove" onclick="removeChannel(${i})">&times;</button>`;
    wrapper.appendChild(row);
    if (hasRanges || ch._rangesOpen) {
      const rangesWrap = document.createElement('div');
      rangesWrap.className = 'ch-ranges-wrap';
      rangesWrap.id = `ch-ranges-${i}`;
      const ranges = ch.ranges || [];
      rangesWrap.innerHTML = `
        <table>
          <thead><tr><th>Min</th><th>Max</th><th>Label</th><th>Type</th><th></th></tr></thead>
          <tbody>
          ${ranges.map((r, ri) => `
            <tr>
              <td><input type="number" class="range-min" value="${r.min}" min="0" max="255" data-chidx="${i}" data-ridx="${ri}" data-rfield="min"></td>
              <td><input type="number" class="range-max" value="${r.max}" min="0" max="255" data-chidx="${i}" data-ridx="${ri}" data-rfield="max"></td>
              <td><input type="text" class="range-label" value="${esc(r.label || '')}" data-chidx="${i}" data-ridx="${ri}" data-rfield="label" placeholder="e.g. Strobe"></td>
              <td><select data-chidx="${i}" data-ridx="${ri}" data-rfield="type">
                ${CHANNEL_TYPES.map(t => `<option value="${t}" ${t===(r.type||ch.type)?'selected':''}>${t}</option>`).join('')}
              </select></td>
              <td><button type="button" class="range-remove" data-chidx="${i}" data-ridx="${ri}">&times;</button></td>
            </tr>
          `).join('')}
          </tbody>
        </table>
        <div class="range-actions">
          <button type="button" class="btn btn-secondary btn-sm range-add" data-chidx="${i}">+ Add</button>
          ${ranges.length > 0 ? `<button type="button" class="btn btn-secondary btn-sm range-add" data-chidx="${i}" data-action="clear" style="color:var(--danger)">Clear</button>` : ''}
        </div>
        ${(ch.type === 'speed' || ch.type === 'fixture_speed') ? '<p class="form-hint" style="margin:6px 0 0;font-size:11px">Only the main fast→slow band (e.g. 3–245) should use type <code>speed</code>. Use <code>other</code> for tracking, menu, and blackout slots.</p>' : ''}`;
      wrapper.appendChild(rangesWrap);
    }
    ed.appendChild(wrapper);
  });
  ed.querySelectorAll('.ch-main input, .ch-main select').forEach(el => {
    el.addEventListener('change', () => {
      const idx = +el.dataset.idx, field = el.dataset.field;
      if (field === 'default_value') typeChannels[idx][field] = +el.value;
      else if (field === 'cell') typeChannels[idx][field] = el.value ? +el.value : null;
      else typeChannels[idx][field] = el.value;
      if (field === 'type') renderChannelsEditor();
    });
  });
  ed.querySelectorAll('.ch-ranges-toggle').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = +btn.dataset.idx;
      if (!typeChannels[idx].ranges) typeChannels[idx].ranges = [];
      typeChannels[idx]._rangesOpen = !typeChannels[idx]._rangesOpen;
      if (typeChannels[idx]._rangesOpen && typeChannels[idx].ranges.length === 0) {
        typeChannels[idx].ranges.push({ min: 0, max: 255, label: '', type: typeChannels[idx].type });
      }
      renderChannelsEditor();
    });
  });
  ed.querySelectorAll('.ch-ranges-wrap input, .ch-ranges-wrap select').forEach(el => {
    if (!el.dataset.rfield) return;
    el.addEventListener('change', () => {
      const ci = +el.dataset.chidx, ri = +el.dataset.ridx, field = el.dataset.rfield;
      if (field === 'min' || field === 'max') typeChannels[ci].ranges[ri][field] = +el.value;
      else typeChannels[ci].ranges[ri][field] = el.value;
    });
  });
  ed.querySelectorAll('.range-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      const ci = +btn.dataset.chidx, ri = +btn.dataset.ridx;
      typeChannels[ci].ranges.splice(ri, 1);
      if (typeChannels[ci].ranges.length === 0) { typeChannels[ci].ranges = null; typeChannels[ci]._rangesOpen = false; }
      renderChannelsEditor();
    });
  });
  ed.querySelectorAll('.range-add').forEach(btn => {
    btn.addEventListener('click', () => {
      const ci = +btn.dataset.chidx;
      if (btn.dataset.action === 'clear') { typeChannels[ci].ranges = null; typeChannels[ci]._rangesOpen = false; }
      else {
        if (!typeChannels[ci].ranges) typeChannels[ci].ranges = [];
        const lastMax = typeChannels[ci].ranges.length > 0 ? typeChannels[ci].ranges[typeChannels[ci].ranges.length - 1].max + 1 : 0;
        typeChannels[ci].ranges.push({ min: Math.min(lastMax, 255), max: 255, label: '', type: typeChannels[ci].type });
      }
      renderChannelsEditor();
    });
  });
  updateTabVisibility();
}

window.removeChannel = (i) => { typeChannels.splice(i, 1); renderChannelsEditor(); updateDuplicateHint(); saveModeChannels(); renderModeTabs(); };

if (document.getElementById('btnAddChannel')) document.getElementById('btnAddChannel').addEventListener('click', () => {
  const num = typeChannels.length + 1;
  typeChannels.push({ channel_number: num, name: `Channel ${num}`, type: 'dimmer', default_value: 0, min_value: 0, max_value: 255, ranges: null, cell: null });
  renderChannelsEditor(); updateDuplicateHint(); saveModeChannels(); renderModeTabs();
});

function updateMultiCellVisibility() {
  const cat = document.getElementById('tCategory').value;
  const show = (cat === 'multi_cell' || cat === 'led_bar' || cat === 'pixel_tape');
  document.getElementById('tMultiCellGroup').style.display = show ? '' : 'none';
  const matrixRow = document.getElementById('tMatrixRowsRow');
  if (matrixRow) matrixRow.style.display = (cat === 'multi_cell') ? 'flex' : 'none';
  const label = document.getElementById('tMultiCellBuilderLabel');
  const desc = document.getElementById('tMultiCellBuilderDesc');
  const countLabel = document.getElementById('tMultiCellCountLabel');
  if (cat === 'pixel_tape' || cat === 'led_bar') {
    if (label) label.textContent = 'Pixel Tape Builder';
    if (desc) desc.textContent = 'Long 1D pixel strip — set pixel count and RGB pattern. Multiple tapes of the same type run as one continuous strip in sequences.';
    if (countLabel) countLabel.textContent = 'Pixels:';
  } else if (cat === 'multi_cell') {
    if (label) label.textContent = 'Multi-Cell Matrix Builder';
    if (desc) desc.textContent = 'Matrix / panel fixture — set rows × cols (or cell count). Master channels above stay global.';
    if (countLabel) countLabel.textContent = 'Cells (if not using rows×cols):';
  }
}
if (document.getElementById('tCategory')) document.getElementById('tCategory').addEventListener('change', updateMultiCellVisibility);

function getCellLayoutFromForm() {
  const cat = document.getElementById('tCategory').value;
  if (cat === 'multi_cell') {
    const rows = Math.max(1, +document.getElementById('tCellRows').value || 1);
    const cols = Math.max(1, +document.getElementById('tCellCols').value || 1);
    return { cell_rows: rows, cell_cols: cols };
  }
  if (cat === 'pixel_tape' || cat === 'led_bar') {
    const pixels = Math.max(1, +document.getElementById('tMultiCellCount').value || 1);
    return { cell_rows: 1, cell_cols: pixels };
  }
  return null;
}

const MULTI_CELL_PATTERNS = {
  rgb: ['red', 'green', 'blue'], rgbw: ['red', 'green', 'blue', 'white'],
  rgbwa: ['red', 'green', 'blue', 'white', 'amber'], rgbd: ['red', 'green', 'blue', 'dimmer'],
  rgbwd: ['red', 'green', 'blue', 'white', 'dimmer'],
};

/** Global fixture controls — not part of the cell grid (matches effects-engine.js). */
const MULTI_CELL_GLOBAL_MASTER_TYPES = new Set([
  'dimmer', 'strobe', 'speed', 'macro', 'other', 'reset',
  'pan', 'pan_fine', 'tilt', 'tilt_fine',
  'gobo', 'gobo_rotation', 'color_wheel', 'focus', 'zoom', 'prism',
  'smoke', 'atmosphere', 'motor',
]);

function partitionMultiCellPreservedChannels(channels) {
  const globalMasters = [];
  const auxiliary = [];
  for (const ch of channels) {
    if (ch.cell) continue;
    if (MULTI_CELL_GLOBAL_MASTER_TYPES.has(ch.type)) globalMasters.push(ch);
    else auxiliary.push(ch);
  }
  return { globalMasters, auxiliary };
}

if (document.getElementById('btnBuildMultiCell')) document.getElementById('btnBuildMultiCell').addEventListener('click', () => {
  const cat = document.getElementById('tCategory').value;
  let cellCount = Math.max(1, +document.getElementById('tMultiCellCount').value || 4);
  if (cat === 'multi_cell') {
    const rows = Math.max(1, +document.getElementById('tCellRows').value || 1);
    const cols = Math.max(1, +document.getElementById('tCellCols').value || 1);
    if (rows > 1 || cols > 1) cellCount = rows * cols;
  }
  const patternKey = document.getElementById('tMultiCellPattern').value;
  const pattern = MULTI_CELL_PATTERNS[patternKey] || MULTI_CELL_PATTERNS.rgb;
  const { globalMasters, auxiliary } = partitionMultiCellPreservedChannels(typeChannels);
  const cellChannels = [];
  for (let cell = 1; cell <= cellCount; cell++) {
    for (const type of pattern) {
      cellChannels.push({ channel_number: 0, name: `Cell ${cell} ${type.charAt(0).toUpperCase() + type.slice(1)}`, type, default_value: 0, min_value: 0, max_value: 255, ranges: null, cell });
    }
  }
  typeChannels = [...globalMasters, ...cellChannels, ...auxiliary];
  typeChannels.forEach((ch, i) => { ch.channel_number = i + 1; });
  renderChannelsEditor(); updateDuplicateHint(); saveModeChannels(); renderModeTabs();
  const hint = document.getElementById('tMultiCellHint');
  const auxNote = auxiliary.length ? ` + ${auxiliary.length} auxiliary (after cells)` : '';
  hint.textContent = `Built ${globalMasters.length} master + ${cellChannels.length} cell${auxNote} channels (${cellCount} cells \u00D7 ${pattern.length}ch)`;
  hint.style.color = 'var(--accent)';
});

// ─── Color Wheel Map Editor ─────────────────────────────────────
let cwColors = [];

// ─── Type Modal Tab Switching ─────────────────────────────────────
(function initTypeModalTabs() {
  const tabBar = document.getElementById('typeModalTabs');
  if (!tabBar) return;
  tabBar.addEventListener('click', (e) => {
    const btn = e.target.closest('.type-modal-tab');
    if (!btn) return;
    const tabName = btn.dataset.tab;
    tabBar.querySelectorAll('.type-modal-tab').forEach(t => t.classList.toggle('active', t === btn));
    document.querySelectorAll('#typeModal .type-tab-pane').forEach(p => p.classList.toggle('active', p.dataset.tab === tabName));
  });
})();

function updateColorWheelVisibility() {
  const currentHas = typeChannels.some(ch => ch.type === 'color_wheel');
  const othersHave = typeModes.some((m, i) => i !== activeMode && (m.channels || []).some(ch => ch.type === 'color_wheel'));
  const hasCW = currentHas || othersHave;
  document.getElementById('colorWheelGroup').style.display = hasCW ? '' : 'none';
  document.getElementById('colorWheelEmpty').style.display = hasCW ? 'none' : '';
}

function renderCwEditor() {
  const container = document.getElementById('cwEditorRows');
  container.innerHTML = '';
  cwColors.forEach((c, i) => {
    const row = document.createElement('div');
    row.className = 'cw-row';
    row.innerHTML = `
      <span style="font-size:11px;color:var(--text-dim);width:16px;padding-top:2px">${i+1}</span>
      <input type="number" value="${c.dmx_start}" min="0" max="255" title="DMX start value" data-idx="${i}" data-field="dmx_start">
      <input type="number" value="${c.dmx_end}" min="0" max="255" title="DMX end value" data-idx="${i}" data-field="dmx_end">
      <input type="color" value="${c.color_hex}" data-idx="${i}" data-field="color_hex_picker">
      <input type="text" class="cw-hex" value="${esc(c.color_hex)}" data-idx="${i}" data-field="color_hex" placeholder="#RRGGBB">
      <input type="text" value="${esc(c.label || '')}" data-idx="${i}" data-field="label" placeholder="Color name">
      <button type="button" class="cw-remove" data-idx="${i}">&times;</button>`;
    container.appendChild(row);
  });
  container.querySelectorAll('input').forEach(el => {
    el.addEventListener('change', () => {
      const idx = +el.dataset.idx, field = el.dataset.field;
      if (field === 'dmx_start') cwColors[idx].dmx_start = Math.max(0, Math.min(255, +el.value));
      else if (field === 'dmx_end') cwColors[idx].dmx_end = Math.max(0, Math.min(255, +el.value));
      else if (field === 'color_hex_picker') { cwColors[idx].color_hex = el.value; renderCwEditor(); }
      else if (field === 'color_hex') { const v = el.value.trim(); if (/^#[0-9a-fA-F]{6}$/.test(v)) { cwColors[idx].color_hex = v; renderCwEditor(); } }
      else if (field === 'label') cwColors[idx].label = el.value;
    });
  });
  container.querySelectorAll('.cw-remove').forEach(btn => { btn.addEventListener('click', () => { cwColors.splice(+btn.dataset.idx, 1); renderCwEditor(); }); });
}

if (document.getElementById('btnAddCwColor')) document.getElementById('btnAddCwColor').addEventListener('click', () => {
  const lastEnd = cwColors.length > 0 ? cwColors[cwColors.length - 1].dmx_end + 1 : 0;
  cwColors.push({ dmx_start: Math.min(lastEnd, 255), dmx_end: Math.min(lastEnd + 9, 255), color_hex: '#ffffff', label: '' });
  renderCwEditor();
});

// ─── Gobo Wheel Map Editor ──────────────────────────────────────
let goboSlots = [];

const GOBO_SLOT_DMX_FIELDS = [
  { field: 'gobo_rotation', label: 'Gobo rot' },
  { field: 'prism', label: 'Prism' },
  { field: 'focus', label: 'Focus' },
];

function goboSlotExtrasHtml(i, s) {
  const parts = GOBO_SLOT_DMX_FIELDS.map(({ field, label }) => {
    const set = s[field] != null && s[field] !== '';
    const v = set ? Math.max(0, Math.min(255, +s[field])) : 128;
    return '<div class="gobo-dmx-slider">'
      + '<span class="gobo-dmx-slider-label">' + label + '</span>'
      + '<input type="range" class="gobo-dmx-range" min="0" max="255" value="' + v + '" data-idx="' + i + '" data-field="' + field + '"'
      + (set ? '' : ' data-unset="1"') + '>'
      + '<span class="gobo-dmx-slider-num">' + (set ? v : '—') + '</span>'
      + '<button type="button" class="btn btn-secondary btn-xs gobo-extra-clear" data-idx="' + i + '" data-field="' + field + '" title="' + (field === 'prism' ? 'Clear prism (off)' : 'Leave channel unchanged') + '">×</button>'
      + '</div>';
  }).join('');
  return '<div class="gobo-slot-extras">' + parts + '</div>';
}

let _goboLivePreviewTimer = null;
let _goboLiveActiveSlot = 0;
let _goboLivePreviewOn = true;

function isGoboLivePreviewEnabled() {
  const typeOpen = document.getElementById('typeModal')?.classList.contains('open');
  const chk = typeOpen
    ? document.getElementById('goboTypeLivePreviewChk')
    : document.getElementById('goboLivePreviewChk');
  if (chk) _goboLivePreviewOn = chk.checked;
  return _goboLivePreviewOn;
}

function scheduleGoboLivePreview(slotIndex) {
  if (!isGoboLivePreviewEnabled() || !getGoboPreviewTarget()) return;
  const idx = slotIndex != null && slotIndex >= 0 ? slotIndex : _goboLiveActiveSlot;
  if (idx == null || idx < 0) return;
  _goboLiveActiveSlot = idx;
  clearTimeout(_goboLivePreviewTimer);
  _goboLivePreviewTimer = setTimeout(() => {
    runGoboConfigPreview(idx, false, { quiet: true });
  }, 320);
}

function bindGoboSlotFocus(container) {
  container.querySelectorAll('.gobo-slot-block').forEach((block) => {
    block.addEventListener('focusin', () => {
      const el = block.querySelector('[data-idx]');
      if (el) {
        _goboLiveActiveSlot = +el.dataset.idx;
        scheduleGoboLivePreview(_goboLiveActiveSlot);
      }
    });
  });
}

function getGoboPreviewTarget() {
  const typeModalOpen = document.getElementById('typeModal')?.classList.contains('open');
  const typeId = document.getElementById('typeEditId')?.value;
  if (typeModalOpen && typeId && goboSlots.length) return { fixture_type_id: +typeId };
  if (_goboSetEditId) return { gobo_set_id: _goboSetEditId };
  if (typeId && goboSlots.length) return { fixture_type_id: +typeId };
  return null;
}

async function runGoboConfigPreview(slotIndex, aimOnly, opts = {}) {
  const quiet = !!opts.quiet;
  const target = getGoboPreviewTarget();
  const errSet = document.getElementById('goboSetError');
  const errType = document.getElementById('typeError');
  const fail = (msg) => {
    if (quiet) return;
    if (_goboSetEditId && errSet) showError('goboSetError', msg);
    else if (errType) showError('typeError', msg);
    else alert(msg);
  };
  if (!target) return fail('Save or select a gobo set, or open a saved fixture type with gobo slots.');
  const slots = _goboSetEditSlots.length ? _goboSetEditSlots : goboSlots;
  const body = { ...target, aim_only: !!aimOnly };
  if (!aimOnly) {
    if (slotIndex == null || slotIndex < 0 || !slots[slotIndex]) return;
    const slot = slots[slotIndex];
    body.slot_index = slotIndex;
    body.slot = {
      dmx_start: slot.dmx_start,
      dmx_end: slot.dmx_end,
      color_hex: slot.color_hex || '',
      gobo_rotation: slot.gobo_rotation,
      prism: slot.prism,
      focus: slot.focus,
    };
  }
  try {
    const res = await fetch('/api/gobo-sets/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) return fail(data.error || 'Preview failed');
    if (quiet) return;
    const okMsg = aimOnly
      ? `Aimed ${data.fixture_count} fixture(s) — center pan/tilt, dimmer open.`
      : `Preview on ${data.fixture_count} fixture(s).`;
    if (errSet && _goboSetEditId) {
      errSet.textContent = okMsg;
      errSet.style.color = 'var(--green)';
      setTimeout(() => { errSet.textContent = ''; errSet.style.color = ''; }, 2800);
    } else if (errType) {
      errType.textContent = okMsg;
      errType.style.color = 'var(--green)';
      setTimeout(() => { errType.textContent = ''; errType.style.color = ''; }, 2800);
    }
  } catch (e) {
    fail(e.message);
  }
}

function bindGoboSlotExtras(container, slotsArray) {
  container.querySelectorAll('.gobo-dmx-range').forEach((el) => {
    el.addEventListener('input', () => {
      const idx = +el.dataset.idx;
      const field = el.dataset.field;
      const v = Math.max(0, Math.min(255, +el.value));
      slotsArray[idx][field] = v;
      el.removeAttribute('data-unset');
      const num = el.parentElement.querySelector('.gobo-dmx-slider-num');
      if (num) num.textContent = String(v);
      scheduleGoboLivePreview(idx);
    });
  });
  container.querySelectorAll('.gobo-extra-clear').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = +btn.dataset.idx;
      const field = btn.dataset.field;
      slotsArray[idx][field] = null;
      const wrap = btn.closest('.gobo-dmx-slider');
      const num = wrap?.querySelector('.gobo-dmx-slider-num');
      if (num) num.textContent = '—';
      const range = wrap?.querySelector('.gobo-dmx-range');
      if (range) range.setAttribute('data-unset', '1');
      scheduleGoboLivePreview(idx);
    });
  });
}

function updateGoboVisibility() {
  const currentHas = typeChannels.some(ch => ch.type === 'gobo');
  const othersHave = typeModes.some((m, i) => i !== activeMode && (m.channels || []).some(ch => ch.type === 'gobo'));
  const hasGobo = currentHas || othersHave;
  document.getElementById('goboWheelGroup').style.display = hasGobo ? '' : 'none';
  document.getElementById('goboWheelEmpty').style.display = hasGobo ? 'none' : '';
}

function renderGoboEditor() {
  const container = document.getElementById('goboEditorRows');
  container.innerHTML = '';
  goboSlots.forEach((s, i) => {
    const block = document.createElement('div');
    block.className = 'gobo-slot-block';
    const thumb = s.image_url
      ? `<img src="${esc(s.image_url)}" alt="" style="width:36px;height:36px;object-fit:cover;border-radius:4px;border:1px solid var(--input-border)">`
      : '<span style="width:36px;height:36px;display:inline-flex;align-items:center;justify-content:center;font-size:10px;color:var(--text-dim);border:1px dashed var(--input-border);border-radius:4px">IMG</span>';
    block.innerHTML = '<div class="gobo-row">'
      + `<span style="font-size:11px;color:var(--text-dim);width:16px;padding-top:2px">${i + 1}</span>`
      + thumb
      + `<input type="number" value="${s.dmx_start}" min="0" max="255" title="DMX start value" data-idx="${i}" data-field="dmx_start">`
      + `<input type="number" value="${s.dmx_end}" min="0" max="255" title="DMX end value" data-idx="${i}" data-field="dmx_end">`
      + `<input type="text" value="${esc(s.label || '')}" data-idx="${i}" data-field="label" placeholder="Gobo name">`
      + `<input type="text" value="${esc(s.image_url || '')}" data-idx="${i}" data-field="image_url" placeholder="Image URL" style="flex:1;min-width:90px">`
      + `<button type="button" class="btn btn-secondary btn-xs gobo-pick-img" data-idx="${i}" title="Upload image">…</button>`
      + `<input type="file" accept="image/*" class="gobo-file-input" data-idx="${i}" style="display:none">`
      + `<button type="button" class="gobo-remove" data-idx="${i}">&times;</button>`
      + '</div>'
      + goboSlotExtrasHtml(i, s);
    container.appendChild(block);
  });
  const syncGoboRowInput = (el) => {
    const idx = +el.dataset.idx; const field = el.dataset.field;
    if (field === 'dmx_start') goboSlots[idx].dmx_start = Math.max(0, Math.min(255, +el.value));
    else if (field === 'dmx_end') goboSlots[idx].dmx_end = Math.max(0, Math.min(255, +el.value));
    else if (field === 'label') goboSlots[idx].label = el.value;
    else if (field === 'image_url') goboSlots[idx].image_url = el.value;
    if (field === 'dmx_start' || field === 'dmx_end') scheduleGoboLivePreview(idx);
  };
  container.querySelectorAll('.gobo-row input').forEach(el => {
    el.addEventListener('input', () => syncGoboRowInput(el));
    el.addEventListener('change', () => syncGoboRowInput(el));
  });
  bindGoboSlotExtras(container, goboSlots);
  bindGoboSlotFocus(container);
  if (goboSlots.length && isGoboLivePreviewEnabled()) scheduleGoboLivePreview(_goboLiveActiveSlot);
  container.querySelectorAll('.gobo-pick-img').forEach(btn => {
    btn.addEventListener('click', () => {
      const file = container.querySelector('.gobo-file-input[data-idx="' + btn.dataset.idx + '"]');
      if (file) file.click();
    });
  });
  container.querySelectorAll('.gobo-file-input').forEach(file => {
    file.addEventListener('change', () => {
      const f = file.files?.[0];
      if (!f) return;
      const idx = +file.dataset.idx;
      const reader = new FileReader();
      reader.onload = () => {
        goboSlots[idx].image_url = String(reader.result || '');
        renderGoboEditor();
      };
      reader.readAsDataURL(f);
    });
  });
  container.querySelectorAll('.gobo-remove').forEach(btn => { btn.addEventListener('click', () => { goboSlots.splice(+btn.dataset.idx, 1); renderGoboEditor(); }); });
}

if (document.getElementById('btnAddGoboSlot')) document.getElementById('btnAddGoboSlot').addEventListener('click', () => {
  const lastEnd = goboSlots.length > 0 ? goboSlots[goboSlots.length - 1].dmx_end + 1 : 0;
  goboSlots.push({ dmx_start: Math.min(lastEnd, 255), dmx_end: Math.min(lastEnd + 9, 255), label: '', gobo_rotation: null, prism: null, focus: null });
  renderGoboEditor();
});

// ─── Gobo Sets (Config → Gobo Sets) ─────────────────────────────
let _goboSetEditSlots = [];
let _goboSetEditId = null;
let _cfgGoboSetsList = [];

function renderGoboSetEditor() {
  const container = document.getElementById('goboSetEditorRows');
  if (!container) return;
  container.innerHTML = '';
  _goboSetEditSlots.forEach((s, i) => {
    const block = document.createElement('div');
    block.className = 'gobo-slot-block';
    const thumb = s.image_url
      ? `<img src="${esc(s.image_url)}" alt="" style="width:36px;height:36px;object-fit:cover;border-radius:4px;border:1px solid var(--input-border)">`
      : '<span style="width:36px;height:36px;display:inline-flex;align-items:center;justify-content:center;font-size:10px;color:var(--text-dim);border:1px dashed var(--input-border);border-radius:4px">IMG</span>';
    block.innerHTML = '<div class="gobo-row">'
      + `<span style="font-size:11px;color:var(--text-dim);width:16px;padding-top:2px">${i + 1}</span>`
      + `<input type="number" min="0" max="255" value="${s.dmx_start ?? 0}" data-idx="${i}" data-field="dmx_start" title="DMX start">`
      + '<span style="color:var(--text-dim)">–</span>'
      + `<input type="number" min="0" max="255" value="${s.dmx_end ?? s.dmx_start ?? 0}" data-idx="${i}" data-field="dmx_end" title="DMX end">`
      + `<input type="text" value="${esc(s.label || '')}" data-idx="${i}" data-field="label" placeholder="Label">`
      + thumb
      + `<input type="text" value="${esc(s.image_url || '')}" data-idx="${i}" data-field="image_url" placeholder="Image URL" style="min-width:100px">`
      + `<button type="button" class="btn btn-secondary btn-xs cfg-gobo-pick-img" data-idx="${i}" title="Upload image">…</button>`
      + `<input type="file" accept="image/*" class="cfg-gobo-file-input" data-idx="${i}" style="display:none">`
      + `<input type="color" value="${/^#[0-9A-Fa-f]{6}$/.test(s.color_hex || '') ? s.color_hex : '#ffffff'}" data-idx="${i}" data-field="color_hex" title="Linked color" style="width:40px;height:30px;padding:0;border:1px solid var(--input-border);border-radius:4px;flex-shrink:0">`
      + `<button type="button" class="btn btn-secondary btn-xs cfg-gobo-clear-color" data-idx="${i}" title="Clear slot color">&#10005;&#127912;</button>`
      + `<button type="button" class="gobo-remove" data-idx="${i}">&times;</button>`
      + '</div>'
      + goboSlotExtrasHtml(i, s);
    container.appendChild(block);
  });
  container.querySelectorAll('input[data-field]').forEach(el => {
    el.addEventListener('input', () => {
      const idx = +el.dataset.idx;
      const field = el.dataset.field;
      if (field === 'dmx_start') _goboSetEditSlots[idx].dmx_start = Math.max(0, Math.min(255, +el.value));
      else if (field === 'dmx_end') _goboSetEditSlots[idx].dmx_end = Math.max(0, Math.min(255, +el.value));
      else if (field === 'label') _goboSetEditSlots[idx].label = el.value;
      else if (field === 'image_url') _goboSetEditSlots[idx].image_url = el.value;
      else if (field === 'color_hex') _goboSetEditSlots[idx].color_hex = el.value;
      if (field === 'dmx_start' || field === 'dmx_end' || field === 'color_hex') scheduleGoboLivePreview(idx);
    });
  });
  bindGoboSlotExtras(container, _goboSetEditSlots);
  bindGoboSlotFocus(container);
  if (_goboSetEditSlots.length && isGoboLivePreviewEnabled()) {
    scheduleGoboLivePreview(_goboLiveActiveSlot);
  }
  container.querySelectorAll('input[type="color"][data-field="color_hex"]').forEach(el => {
    el.addEventListener('input', () => {
      const idx = +el.dataset.idx;
      _goboSetEditSlots[idx].color_hex = el.value;
      scheduleGoboLivePreview(idx);
    });
  });
  container.querySelectorAll('.cfg-gobo-clear-color').forEach(btn => {
    btn.addEventListener('click', () => {
      _goboSetEditSlots[+btn.dataset.idx].color_hex = '';
      renderGoboSetEditor();
    });
  });
  container.querySelectorAll('.cfg-gobo-pick-img').forEach(btn => {
    btn.addEventListener('click', () => {
      container.querySelector('.cfg-gobo-file-input[data-idx="' + btn.dataset.idx + '"]')?.click();
    });
  });
  container.querySelectorAll('.cfg-gobo-file-input').forEach(file => {
    file.addEventListener('change', () => {
      const f = file.files && file.files[0];
      if (!f) return;
      const idx = +file.dataset.idx;
      const reader = new FileReader();
      reader.onload = () => {
        _goboSetEditSlots[idx].image_url = String(reader.result || '');
        renderGoboSetEditor();
      };
      reader.readAsDataURL(f);
    });
  });
  container.querySelectorAll('.gobo-remove').forEach(btn => {
    btn.addEventListener('click', () => { _goboSetEditSlots.splice(+btn.dataset.idx, 1); renderGoboSetEditor(); });
  });
}

function goboSetSearchBlob(set) {
  const parts = [
    set.name,
    set.notes,
    set.manufacturer,
    set.model,
    ...(set.linked_fixture_types || []).flatMap((t) => [t.manufacturer, t.name]),
    ...(set.slots || []).map((sl) => sl.label),
  ];
  return parts.filter(Boolean).join(' ').toLowerCase();
}

function filteredCfgGoboSets() {
  const q = (document.getElementById('goboSetFilter')?.value || '').trim().toLowerCase();
  if (!q) return _cfgGoboSetsList;
  return _cfgGoboSetsList.filter((s) => goboSetSearchBlob(s).includes(q));
}

function renderGoboSetPicker(preferredId) {
  const picker = document.getElementById('goboSetPicker');
  if (!picker) return;
  const list = filteredCfgGoboSets();
  const hint = document.getElementById('goboSetFilterHint');
  if (hint) {
    hint.textContent = list.length !== _cfgGoboSetsList.length && _cfgGoboSetsList.length
      ? `Showing ${list.length} of ${_cfgGoboSetsList.length} sets`
      : '';
  }
  picker.innerHTML = list.length
    ? list.map((s) => {
      const mm = [s.manufacturer, s.model].filter(Boolean).join(' ');
      const label = mm ? `${s.name} — ${mm}` : s.name;
      return '<option value="' + s.id + '">' + esc(label) + '</option>';
    }).join('')
    : '<option value="">(no matches)</option>';
  let id = preferredId;
  if (id == null && _goboSetEditId != null && list.some((s) => s.id === _goboSetEditId)) id = _goboSetEditId;
  if (id == null && list.length) id = list[0].id;
  if (id != null && list.some((s) => s.id === id)) picker.value = String(id);
}

async function loadGoboSetIntoEditor(id) {
  _goboSetEditId = id;
  const set = await fetch('/api/gobo-sets/' + id).then(r => r.json());
  document.getElementById('goboSetName').value = set.name || '';
  const mfg = document.getElementById('goboSetManufacturer');
  const mdl = document.getElementById('goboSetModel');
  const notes = document.getElementById('goboSetNotes');
  if (mfg) mfg.value = set.manufacturer || '';
  if (mdl) mdl.value = set.model || '';
  if (notes) notes.value = set.notes || '';
  _goboSetEditSlots = (set.slots || []).map(s => ({
    dmx_start: s.dmx_start,
    dmx_end: s.dmx_end,
    label: s.label || '',
    image_url: s.image_url || '',
    color_hex: s.color_hex || '',
    gobo_rotation: s.gobo_rotation != null ? s.gobo_rotation : null,
    prism: s.prism != null ? s.prism : null,
    focus: s.focus != null ? s.focus : null,
  }));
  renderGoboSetEditor();
}

async function loadGoboSetsConfig() {
  const errEl = document.getElementById('goboSetError');
  _cfgGoboSetsList = [];
  try {
    const res = await fetch('/api/gobo-sets');
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !Array.isArray(data)) {
      _cfgGoboSetsList = [];
      if (errEl) errEl.textContent = data?.error || `Failed to load gobo sets (${res.status})`;
      return;
    }
    _cfgGoboSetsList = data;
  } catch {
    _cfgGoboSetsList = [];
    if (errEl) errEl.textContent = 'Failed to load gobo sets (is the hub running?)';
    return;
  }
  const prevId = _goboSetEditId;
  renderGoboSetPicker(prevId);
  const picker = document.getElementById('goboSetPicker');
  if (!picker) return;
  const pickId = picker.value ? +picker.value : null;
  if (pickId) await loadGoboSetIntoEditor(pickId);
  else {
    _goboSetEditId = null;
    _goboSetEditSlots = [];
    document.getElementById('goboSetName').value = '';
    const mfg = document.getElementById('goboSetManufacturer');
    const mdl = document.getElementById('goboSetModel');
    const notes = document.getElementById('goboSetNotes');
    if (mfg) mfg.value = '';
    if (mdl) mdl.value = '';
    if (notes) notes.value = '';
    renderGoboSetEditor();
  }
  const err = document.getElementById('goboSetError');
  if (err) err.textContent = '';
}

document.getElementById('goboSetFilter')?.addEventListener('input', () => {
  renderGoboSetPicker(_goboSetEditId);
  const picker = document.getElementById('goboSetPicker');
  const pickId = picker?.value ? +picker.value : null;
  if (pickId) loadGoboSetIntoEditor(pickId);
});

document.getElementById('goboSetPicker')?.addEventListener('change', (e) => loadGoboSetIntoEditor(+e.target.value));
document.getElementById('btnGoboSetAim')?.addEventListener('click', () => runGoboConfigPreview(null, true));
document.getElementById('btnGoboTypeAim')?.addEventListener('click', () => runGoboConfigPreview(null, true));
document.getElementById('goboLivePreviewChk')?.addEventListener('change', () => {
  _goboLivePreviewOn = document.getElementById('goboLivePreviewChk').checked;
  if (_goboLivePreviewOn) scheduleGoboLivePreview(_goboLiveActiveSlot);
});
document.getElementById('goboTypeLivePreviewChk')?.addEventListener('change', () => {
  _goboLivePreviewOn = document.getElementById('goboTypeLivePreviewChk').checked;
  if (_goboLivePreviewOn) scheduleGoboLivePreview(_goboLiveActiveSlot);
});

document.getElementById('btnGoboSetAddSlot')?.addEventListener('click', () => {
  const lastEnd = _goboSetEditSlots.length ? (_goboSetEditSlots[_goboSetEditSlots.length - 1].dmx_end + 1) : 0;
  _goboSetEditSlots.push({ dmx_start: Math.min(lastEnd, 255), dmx_end: Math.min(lastEnd + 9, 255), label: '', image_url: '', color_hex: '', gobo_rotation: null, prism: null, focus: null });
  renderGoboSetEditor();
});
document.getElementById('btnNewGoboSet')?.addEventListener('click', async () => {
  const name = prompt('Gobo set name:');
  if (!name || !name.trim()) return;
  const res = await fetch('/api/gobo-sets', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: name.trim(), slots: [] }),
  });
  const data = await res.json();
  if (data.error) return alert(data.error);
  await loadGoboSetsConfig();
  document.getElementById('goboSetPicker').value = String(data.id);
  await loadGoboSetIntoEditor(data.id);
});
document.getElementById('btnDuplicateGoboSet')?.addEventListener('click', async () => {
  if (!_goboSetEditId) return showError('goboSetError', 'Select a set to duplicate');
  const base = document.getElementById('goboSetName').value.trim() || 'Gobo set';
  const name = prompt('Name for duplicate:', base + ' (copy)');
  if (!name || !name.trim()) return;
  const res = await fetch('/api/gobo-sets/' + _goboSetEditId + '/duplicate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: name.trim() }),
  });
  const data = await res.json();
  if (data.error) return showError('goboSetError', data.error);
  await loadGoboSetsConfig();
  document.getElementById('goboSetPicker').value = String(data.id);
  await loadGoboSetIntoEditor(data.id);
  const err = document.getElementById('goboSetError');
  if (err) { err.textContent = 'Duplicated.'; err.style.color = 'var(--green)'; setTimeout(() => { err.textContent = ''; err.style.color = ''; }, 2000); }
});

function downloadGoboSetExportBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

document.getElementById('btnExportGoboSet')?.addEventListener('click', async () => {
  if (!_goboSetEditId) return showError('goboSetError', 'Select a gobo set to export');
  try {
    const res = await fetch('/api/gobo-sets/export?id=' + encodeURIComponent(_goboSetEditId));
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      return showError('goboSetError', err.error || 'Export failed');
    }
    const dispo = res.headers.get('Content-Disposition') || '';
    const m = /filename="([^"]+)"/.exec(dispo);
    const filename = m ? m[1] : 'gobo-set.json';
    const blob = await res.blob();
    downloadGoboSetExportBlob(blob, filename);
  } catch (e) {
    showError('goboSetError', e.message || 'Export failed');
  }
});

document.getElementById('btnExportAllGoboSets')?.addEventListener('click', async () => {
  try {
    const res = await fetch('/api/gobo-sets/export');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      return showError('goboSetError', err.error || 'Export failed');
    }
    const blob = await res.blob();
    downloadGoboSetExportBlob(blob, 'gobo-sets-export.json');
  } catch (e) {
    showError('goboSetError', e.message || 'Export failed');
  }
});

document.getElementById('btnImportGoboSet')?.addEventListener('click', () => {
  document.getElementById('goboSetImportFile')?.click();
});

document.getElementById('goboSetImportFile')?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return showError('goboSetError', 'Invalid JSON file');
  }
  const setCount = data.gobo_set ? 1 : (Array.isArray(data.gobo_sets) ? data.gobo_sets.length : 0);
  if (!setCount) return showError('goboSetError', 'No gobo_set or gobo_sets in file');
  const mode = confirm(
    `Import ${setCount} gobo set(s) from "${file.name}"?\n\n`
    + 'OK = replace existing sets with the same name.\n'
    + 'Cancel = create new sets (rename if name already exists).',
  ) ? 'replace' : 'create';
  const res = await fetch('/api/gobo-sets/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data, on_name_conflict: mode }),
  });
  const result = await res.json();
  if (result.error) return showError('goboSetError', result.error);
  const summary = (result.results || [])
    .map((r) => `${r.name}: ${r.action}${r.error ? ` (${r.error})` : ''}`)
  .join('\n');
  await loadGoboSetsConfig();
  const firstId = result.results?.find((r) => r.id)?.id;
  if (firstId) {
    renderGoboSetPicker(firstId);
    const picker = document.getElementById('goboSetPicker');
    if (picker) picker.value = String(firstId);
    await loadGoboSetIntoEditor(firstId);
  }
  const err = document.getElementById('goboSetError');
  if (err) {
    err.style.color = 'var(--green)';
    err.textContent = `Imported ${result.imported || 0}. ${summary.replace(/\n/g, ' · ')}`;
    setTimeout(() => { err.textContent = ''; err.style.color = ''; }, 5000);
  }
});

document.getElementById('btnDeleteGoboSet')?.addEventListener('click', async () => {
  if (!_goboSetEditId) return;
  if (!confirm('Delete this gobo set? Remove assignments from fixtures, groups, and types first.')) return;
  const res = await fetch('/api/gobo-sets/' + _goboSetEditId, { method: 'DELETE' });
  const data = await res.json();
  if (data.error) return showError('goboSetError', data.error);
  await loadGoboSetsConfig();
});
document.getElementById('btnSaveGoboSet')?.addEventListener('click', async () => {
  const name = document.getElementById('goboSetName').value.trim();
  if (!name) return showError('goboSetError', 'Name is required');
  const manufacturer = document.getElementById('goboSetManufacturer')?.value.trim() || '';
  const model = document.getElementById('goboSetModel')?.value.trim() || '';
  const notes = document.getElementById('goboSetNotes')?.value.trim() || '';
  const slots = _goboSetEditSlots.map((s, i) => ({
    dmx_start: s.dmx_start,
    dmx_end: s.dmx_end,
    label: s.label,
    image_url: s.image_url || '',
    color_hex: s.color_hex || '',
    gobo_rotation: s.gobo_rotation != null && s.gobo_rotation !== '' ? s.gobo_rotation : null,
    prism: s.prism != null && s.prism !== '' ? s.prism : null,
    focus: s.focus != null && s.focus !== '' ? s.focus : null,
    sort_order: i,
  }));
  let id = _goboSetEditId;
  if (!id) {
    const created = await fetch('/api/gobo-sets', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, manufacturer, model, notes, slots }),
    }).then(r => r.json());
    if (created.error) return showError('goboSetError', created.error);
    id = created.id;
    _goboSetEditId = id;
  } else {
    const res = await fetch('/api/gobo-sets/' + id, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, manufacturer, model, notes, slots }),
    });
    const data = await res.json();
    if (data.error) return showError('goboSetError', data.error);
  }
  await loadGoboSetsConfig();
  renderGoboSetPicker(id);
  const picker = document.getElementById('goboSetPicker');
  if (picker) {
    picker.value = String(id);
    await loadGoboSetIntoEditor(id);
  }
  const err = document.getElementById('goboSetError');
  if (err) { err.textContent = 'Saved.'; err.style.color = 'var(--green)'; setTimeout(() => { err.textContent = ''; err.style.color = ''; }, 2000); }
});

function updateTabVisibility() {
  updateColorWheelVisibility();
  updateGoboVisibility();
}

async function openTypeModal(typeId) {
  cwColors = [];
  goboSlots = [];
  if (typeId) {
    const t = await fetch(`/api/fixture-types/${typeId}`).then(r=>r.json());
    document.getElementById('typeModalTitle').textContent = 'Edit Fixture Type';
    document.getElementById('typeEditId').value = t.id;
    document.getElementById('tName').value = t.name;
    document.getElementById('tManufacturer').value = t.manufacturer || '';
    document.getElementById('tCategory').value = t.category;
    if (document.getElementById('tCellRows')) document.getElementById('tCellRows').value = t.cell_rows || 1;
    if (document.getElementById('tCellCols')) document.getElementById('tCellCols').value = t.cell_cols || 1;
    if (t.modes && t.modes.length > 0) {
      typeModes = t.modes.map(m => ({ name: m.name, short_name: m.short_name || '', channels: (m.channels || []).map(c => ({...c})) }));
    } else {
      typeModes = [{ name: 'Default', short_name: '', channels: t.channels ? t.channels.map(c => ({...c})) : [] }];
    }
    try {
      const cwData = await fetch(`/api/fixture-types/${typeId}/color-wheel`).then(r=>r.json());
      if (Array.isArray(cwData)) cwColors = cwData.map(c => ({ dmx_start: c.dmx_start, dmx_end: c.dmx_end, color_hex: c.color_hex, label: c.label || '' }));
    } catch(e) {}
    try {
      const goboData = await fetch(`/api/fixture-types/${typeId}/gobos`).then(r=>r.json());
      if (Array.isArray(goboData)) goboSlots = goboData.map(s => ({
        dmx_start: s.dmx_start,
        dmx_end: s.dmx_end,
        label: s.label || '',
        image_url: s.image_url || '',
        gobo_rotation: s.gobo_rotation != null ? s.gobo_rotation : null,
        prism: s.prism != null ? s.prism : null,
        focus: s.focus != null ? s.focus : null,
      }));
    } catch(e) {}
  } else {
    document.getElementById('typeModalTitle').textContent = 'Add Fixture Type';
    document.getElementById('typeEditId').value = '';
    document.getElementById('tName').value = '';
    document.getElementById('tManufacturer').value = '';
    document.getElementById('tCategory').value = 'par';
    typeModes = [{ name: 'Default', short_name: '', channels: [] }];
  }
  activeMode = 0;
  typeChannels = (typeModes[0].channels || []).map(ch => ({...ch}));
  document.getElementById('tModeName').value = typeModes[0].name || '';
  document.getElementById('tModeShortName').value = typeModes[0].short_name || '';
  renderModeTabs(); renderChannelsEditor(); updateMultiCellVisibility(); updateTabVisibility(); renderCwEditor(); renderGoboEditor();
  // Reset to Channels tab
  const tabBar = document.getElementById('typeModalTabs');
  if (tabBar) {
    tabBar.querySelectorAll('.type-modal-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === 'channels'));
    document.querySelectorAll('#typeModal .type-tab-pane').forEach(p => p.classList.toggle('active', p.dataset.tab === 'channels'));
  }
  document.getElementById('tDuplicateCount').value = '1';
  document.getElementById('tDuplicateHint').textContent = '';
  updateDuplicateHint();
  document.getElementById('typeError').textContent = '';
  document.getElementById('typeModal').classList.add('open');
}

window.editType = (id) => openTypeModal(id);
window.exportTypeOfl = async (id) => {
  try {
    const res = await fetch(`/api/fixture-library/export/${id}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(err.error || 'Export failed');
      return;
    }
    let filename = 'fixture.json';
    const disposition = res.headers.get('Content-Disposition');
    const match = disposition && disposition.match(/filename="([^"]+)"/);
    if (match) filename = match[1];
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  } catch (e) {
    alert('Export failed: ' + e.message);
  }
};
window.deleteType = async (id, name) => {
  if (!confirm(`Delete fixture type "${name}"?`)) return;
  const res = await fetch(`/api/fixture-types/${id}`, { method: 'DELETE' });
  const data = await res.json();
  if (data.error) return alert(data.error);
  loadTypes();
};

if (document.getElementById('btnSaveType')) document.getElementById('btnSaveType').addEventListener('click', async () => {
  const editId = document.getElementById('typeEditId').value;
  saveModeChannels();
  const modes = typeModes.map(m => {
    const channels = (m.channels || []).map((ch, i) => {
      const clean = { ...ch, channel_number: i + 1 };
      delete clean._rangesOpen; delete clean.id; delete clean.fixture_type_id; delete clean.mode_id;
      if (clean.ranges && clean.ranges.length === 0) clean.ranges = null;
      return clean;
    });
    return { name: m.name || 'Default', short_name: m.short_name || '', channels };
  });
  const body = { name: document.getElementById('tName').value.trim(), manufacturer: document.getElementById('tManufacturer').value.trim(), category: document.getElementById('tCategory').value, modes };
  const cellLayout = getCellLayoutFromForm();
  if (cellLayout) Object.assign(body, cellLayout);
  if (!body.name) return showError('typeError', 'Name is required');
  if (modes.every(m => m.channels.length === 0)) return showError('typeError', 'Add at least one channel to at least one mode');
  const url = editId ? `/api/fixture-types/${editId}` : '/api/fixture-types';
  const method = editId ? 'PUT' : 'POST';
  const res = await fetch(url, { method, headers: {'Content-Type':'application/json'}, body: JSON.stringify(body) });
  const data = await res.json();
  if (data.error) return showError('typeError', data.error);
  const savedId = editId || data.id;
  const hasColorWheel = modes.some(m => m.channels.some(ch => ch.type === 'color_wheel'));
  if (savedId && hasColorWheel && cwColors.length > 0) {
    const sorted = cwColors.map((c, i) => ({ dmx_start: c.dmx_start, dmx_end: c.dmx_end, color_hex: c.color_hex, label: c.label, sort_order: i + 1 }));
    await fetch(`/api/fixture-types/${savedId}/color-wheel`, { method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ colors: sorted }) });
  } else if (savedId && !hasColorWheel) {
    await fetch(`/api/fixture-types/${savedId}/color-wheel`, { method: 'DELETE' });
  }
  const hasGobo = modes.some(m => m.channels.some(ch => ch.type === 'gobo'));
  if (savedId && hasGobo && goboSlots.length > 0) {
    const sorted = goboSlots.map((s, i) => ({
      dmx_start: s.dmx_start,
      dmx_end: s.dmx_end,
      label: s.label,
      image_url: s.image_url || '',
      gobo_rotation: s.gobo_rotation != null && s.gobo_rotation !== '' ? s.gobo_rotation : null,
      prism: s.prism != null && s.prism !== '' ? s.prism : null,
      focus: s.focus != null && s.focus !== '' ? s.focus : null,
      sort_order: i + 1,
    }));
    await fetch(`/api/fixture-types/${savedId}/gobos`, { method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ slots: sorted }) });
  } else if (savedId && !hasGobo) {
    await fetch(`/api/fixture-types/${savedId}/gobos`, { method: 'DELETE' });
  }
  closeModal('typeModal');
  loadTypes();
});

function updateDuplicateHint() {
  const count = Math.max(1, +document.getElementById('tDuplicateCount').value || 1);
  const base = typeChannels.length;
  const hint = document.getElementById('tDuplicateHint');
  if (base === 0) { hint.textContent = 'Add channels first, then duplicate the pattern.'; hint.style.color = 'var(--text-dim)'; }
  else if (count <= 1) { hint.textContent = `${base} channels \u2014 set repeat > 1 to duplicate.`; hint.style.color = 'var(--text-dim)'; }
  else {
    const total = base * count;
    hint.textContent = `${base} channels \u00D7 ${count} = ${total} total channels`;
    if (total > 512) { hint.style.color = 'var(--danger)'; hint.textContent += ' \u26A0 exceeds 512'; }
    else hint.style.color = 'var(--text-dim)';
  }
}
if (document.getElementById('tDuplicateCount')) document.getElementById('tDuplicateCount').addEventListener('input', updateDuplicateHint);

if (document.getElementById('btnDuplicateChannels')) document.getElementById('btnDuplicateChannels').addEventListener('click', () => {
  const count = Math.max(1, +document.getElementById('tDuplicateCount').value || 1);
  if (typeChannels.length === 0) return showError('typeError', 'Add at least one channel first');
  if (count <= 1) return showError('typeError', 'Set repeat to more than 1');
  const cat = document.getElementById('tCategory').value;
  const assignCells = (cat === 'multi_cell' || cat === 'led_bar' || cat === 'pixel_tape');
  const pattern = typeChannels.map(ch => ({ name: ch.name, type: ch.type, default_value: ch.default_value, min_value: ch.min_value, max_value: ch.max_value, ranges: ch.ranges || null }));
  typeChannels.forEach((ch, i) => { ch.name = `${pattern[i].name} 1`; if (assignCells) ch.cell = 1; });
  for (let g = 2; g <= count; g++) {
    for (const tpl of pattern) {
      typeChannels.push({ channel_number: 0, name: `${tpl.name} ${g}`, type: tpl.type, default_value: 0, min_value: tpl.min_value || 0, max_value: tpl.max_value || 255, ranges: tpl.ranges ? JSON.parse(JSON.stringify(tpl.ranges)) : null, cell: assignCells ? g : null });
    }
  }
  typeChannels.forEach((ch, i) => { ch.channel_number = i + 1; ch.default_value = i + 1; });
  renderChannelsEditor(); updateDuplicateHint(); saveModeChannels(); renderModeTabs();
  document.getElementById('tDuplicateCount').value = '1';
  document.getElementById('typeError').textContent = '';
});

// ═══════════════════════════════════════════════════════════════
//  Satellites — discovery, pairing, device approval
// ═══════════════════════════════════════════════════════════════

function _satStatusPill(status) {
  const colors = { pending: '#f59e0b', approved: '#22c55e', rejected: '#ef4444', revoked: '#6b7280' };
  const c = colors[status] || '#6b7280';
  return `<span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;background:${c}22;color:${c}">${esc(status)}</span>`;
}

function _renderSatDeviceList(elId, items, emptyMsg) {
  const el = document.getElementById(elId);
  if (!el) return;
  if (!items?.length) {
    showEmpty(el, emptyMsg);
    return;
  }
  el.innerHTML = items.map(d => {
    const ip = d.ip || d.host || '—';
    const ports = [d.web_port && `web ${d.web_port}`, d.os2l_port && `os2l ${d.os2l_port}`].filter(Boolean).join(' · ');
    let actionsHtml = '';
    if (d.id) {
      const btns = [
        d.status === 'pending' ? `<button class="btn btn-primary btn-sm" data-sat-action="approve" data-sat-id="${d.id}">Accept</button><button class="btn btn-secondary btn-sm" data-sat-action="reject" data-sat-id="${d.id}">Reject</button>` : '',
        d.status === 'approved' ? `<button class="btn btn-secondary btn-sm" data-sat-action="revoke" data-sat-id="${d.id}">Revoke</button>` : '',
      ].filter(Boolean).join('');
      if (btns) actionsHtml = `<div class="sat-device-actions">${btns}</div>`;
    } else {
      actionsHtml = '<div class="sat-device-note">Waiting for pairing request</div>';
    }
    return `<div class="sat-device-item">
      <div class="sat-device-main">
        <div class="sat-device-title">
          <strong>${esc(d.name || 'Thaluxis Satellite')}</strong>
          ${d.status ? _satStatusPill(d.status) : ''}
        </div>
        <div class="sat-device-meta">${esc(ip)}${ports ? ' · ' + esc(ports) : ''}${d.device_id ? ` · <span class="sat-device-id">${esc(d.device_id.slice(0, 12))}…</span>` : ''}</div>
      </div>
      ${actionsHtml}
    </div>`;
  }).join('');
}

async function loadSatelliteConfig() {
  try {
    const [settings, discover, mdns] = await Promise.all([
      authFetch('/api/hub/settings').then(r => r.json()),
      authFetch('/api/hub/discover').then(r => r.json()),
      fetch('/api/mdns/status').then(r => r.json()),
    ]);

    const hubNameEl = document.getElementById('cfgHubName');
    const mdnsEl = document.getElementById('cfgHubMdnsHostname');
    if (hubNameEl) hubNameEl.value = settings.hub_name || 'Thaluxis Hub';
    if (mdnsEl) mdnsEl.value = settings.mdns_hostname || 'thaluxis';

    const fqdn = (mdnsEl?.value || 'thaluxis').replace(/\.local$/i, '') + '.local';
    const fqdnPreview = document.getElementById('cfgHubFqdnPreview');
    if (fqdnPreview) fqdnPreview.textContent = fqdn;

    const hubUrlEl = document.getElementById('cfgHubUrl');
    if (hubUrlEl && mdns.ip) {
      const port = mdns.web_port && mdns.web_port !== 80 ? `:${mdns.web_port}` : '';
      hubUrlEl.textContent = `http://${mdns.ip}${port}`;
    }

    const bonjourEl = document.getElementById('cfgHubBonjourName');
    if (bonjourEl) bonjourEl.textContent = settings.bonjour_name || 'Thaluxis-Hub';

    const tokenEl = document.getElementById('cfgHubLegacyToken');
    if (tokenEl) tokenEl.value = settings.legacy_token || '';

    document.getElementById('cfgSatelliteEnabled').checked = settings.satellite_enabled !== false;
    syncOs2lEnabledCheckboxes(settings.hub_os2l_local !== false);

    const pending = discover.pending || [];
    const approved = discover.approved || [];
    const discovered = (discover.discovered || []).filter(d =>
      !pending.some(p => p.device_id && p.device_id === d.device_id)
      && !approved.some(a => a.device_id && a.device_id === d.device_id)
    );

    const pendingEl = document.getElementById('satPendingCount');
    if (pendingEl) pendingEl.textContent = pending.length ? String(pending.length) : '';

    const banner = document.getElementById('satPendingBanner');
    const bannerTitle = document.getElementById('satPendingBannerTitle');
    const bannerDesc = document.getElementById('satPendingBannerDesc');
    const pendingCard = document.getElementById('satPendingPanel');
    const discoveredPanel = document.getElementById('satDiscoveredPanel');
    if (banner) {
      const hasPending = pending.length > 0;
      banner.hidden = !hasPending;
      if (hasPending && bannerTitle) {
        bannerTitle.textContent = pending.length === 1
          ? '1 satellite waiting for approval'
          : `${pending.length} satellites waiting for approval`;
      }
      if (hasPending && bannerDesc) {
        const names = pending.slice(0, 2).map(d => d.name || 'Satellite').join(', ');
        bannerDesc.textContent = pending.length === 1
          ? `${names} — Accept in the list below.`
          : `${names}${pending.length > 2 ? ` +${pending.length - 2} more` : ''}`;
      }
    }
    if (pendingCard) pendingCard.classList.toggle('has-pending', pending.length > 0);
    if (discoveredPanel) discoveredPanel.hidden = discovered.length === 0;

    _renderSatDeviceList('satPendingList', pending, 'No pending requests');
    _renderSatDeviceList('satDiscoveredList', discovered, 'None discovered');
    _renderSatDeviceList('satApprovedList', approved, 'No approved satellites yet');
  } catch (e) {
    console.error('Satellite config load failed:', e);
  }
}

document.getElementById('cfgHubMdnsHostname')?.addEventListener('input', (e) => {
  const host = e.target.value.trim().replace(/\.local$/i, '') || 'thaluxis';
  const fqdnPreview = document.getElementById('cfgHubFqdnPreview');
  if (fqdnPreview) fqdnPreview.textContent = host + '.local';
});

['cfgVdjOs2lEnabled', 'cfgHubOs2lLocal'].forEach((id) => {
  document.getElementById(id)?.addEventListener('change', (e) => {
    syncOs2lEnabledCheckboxes(e.target.checked);
  });
});

document.getElementById('btnSaveSatelliteSettings')?.addEventListener('click', async () => {
  const statusEl = document.getElementById('cfgHubSaveStatus');
  try {
    const res = await authFetch('/api/hub/settings', {
      method: 'PUT',
      body: JSON.stringify({
        hub_name: document.getElementById('cfgHubName')?.value.trim() || 'Thaluxis Hub',
        mdns_hostname: document.getElementById('cfgHubMdnsHostname')?.value.trim() || 'thaluxis',
        satellite_enabled: document.getElementById('cfgSatelliteEnabled').checked,
        hub_os2l_local: readOs2lEnabledCheckbox(),
      }),
    });
    const data = await res.json();
    await fetch('/api/mdns/restart', { method: 'POST' });
    if (statusEl) {
      statusEl.textContent = data.restart_required || 'Saved';
      statusEl.style.color = data.restart_required ? 'var(--amber, #f59e0b)' : 'var(--green)';
    }
    loadSatelliteConfig();
    setTimeout(() => { if (statusEl) statusEl.textContent = ''; }, 5000);
  } catch (e) {
    if (statusEl) statusEl.textContent = 'Save failed';
    alert('Failed to save hub settings');
  }
});

document.getElementById('btnRegenerateHubToken')?.addEventListener('click', async () => {
  if (!confirm('Regenerate the legacy fallback token? Existing manual satellite configs using the old token will stop working.')) return;
  try {
    const data = await authFetch('/api/hub/settings', {
      method: 'PUT',
      body: JSON.stringify({ regenerate_token: true }),
    }).then(r => r.json());
    const tokenEl = document.getElementById('cfgHubLegacyToken');
    if (tokenEl) tokenEl.value = data.legacy_token || '';
  } catch (e) {
    alert('Failed to regenerate token');
  }
});

document.getElementById('btnRefreshSatellites')?.addEventListener('click', () => loadSatelliteConfig());

document.getElementById('cfgpage-satellites')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-sat-action]');
  if (!btn) return;
  const id = btn.dataset.satId;
  const action = btn.dataset.satAction;
  try {
    if (action === 'approve') await authFetch(`/api/hub/devices/${id}/approve`, { method: 'POST' });
    else if (action === 'reject') await authFetch(`/api/hub/devices/${id}/reject`, { method: 'POST' });
    else if (action === 'revoke') await authFetch(`/api/hub/devices/${id}`, { method: 'DELETE' });
    loadSatelliteConfig();
  } catch (err) {
    alert('Action failed: ' + err.message);
  }
});

// ═══════════════════════════════════════════════════════════════
//  Boot
// ═══════════════════════════════════════════════════════════════
checkAuthStatus().then(() => {
  loadConfigPage();
  connect();
}).catch(e => {
  console.error('Boot error:', e);
  // Still try to load the visible tab even if auth check failed
  loadActiveTabData();
  connect();
});
