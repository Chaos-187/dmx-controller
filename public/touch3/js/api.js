/* Thaluxis Touch 3 — server API + WebSocket */
'use strict';

function post(url, body) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  }).catch(() => {});
}

async function fetchAllData() {
  const results = await Promise.allSettled([
    fetch('/api/fixture-channel-map').then((r) => r.json()),
    fetch('/api/groups').then((r) => r.json()),
    fetch('/api/scenes').then((r) => r.json()),
    fetch('/api/scenes/active').then((r) => r.json()),
    fetch('/api/effects').then((r) => r.json()),
    fetch('/api/touch-actions').then((r) => r.json()),
    fetch('/api/mover-presets').then((r) => r.json()),
    fetch('/api/dmx/output').then((r) => r.json()),
    fetch('/api/touch/state').then((r) => r.json()),
    fetch('/api/gobo-catalog').then((r) => r.json()),
  ]);
  const [fixtures, groups, scenes, activeScene, effects, touchActions, moverPresets, output, touchState, goboCatalog] =
    results.map((r) => (r.status === 'fulfilled' ? r.value : null));

  if (fixtures) {
    S.fixtures = fixtures;
    fixtures.forEach((f) => {
      if (S.fixtureEnabled[f.id] === undefined) S.fixtureEnabled[f.id] = true;
    });
  }
  if (groups) {
    S.groups = groups;
    groups.forEach((g) => { if (S.groupDimmer[g.id] === undefined) S.groupDimmer[g.id] = 255; });
  }
  if (scenes) S.scenes = scenes;
  if (activeScene) S.activeSceneId = activeScene.activeSceneId;
  if (effects) S.effects = effects;
  if (touchActions) S.touchActions = touchActions;
  if (moverPresets) S.moverPresets = moverPresets;
  if (Array.isArray(goboCatalog)) {
    S.goboCatalog = goboCatalog;
    if (S.selectedGoboSetId == null && goboCatalog.length) {
      const first = goboCatalog[0];
      S.selectedGoboSetId = first.gobo_set_id ?? first.fixture_type_id ?? null;
    }
    S.selectedGoboTypeId = S.selectedGoboSetId;
  } else {
    S.goboCatalog = [];
  }
  await Favorites.load();
  if (output) S.outputEnabled = output.enabled;
  if (touchState) {
    S.moverLooks = touchState.moverLooks || {};
    (touchState.disabledFixtures || []).forEach((id) => { S.fixtureEnabled[id] = false; });
    S.blackoutActive = !!touchState.blackoutHold;
    if (touchState.masterDimmer !== undefined) S.masterDim = touchState.masterDimmer;
    if (touchState.effectSpeed !== undefined) S.effectSpeed = touchState.effectSpeed;
    if (touchState.groupDimmers && typeof touchState.groupDimmers === 'object') {
      for (const [gid, val] of Object.entries(touchState.groupDimmers)) {
        S.groupDimmer[+gid] = val;
      }
    }
    if (touchState.goboOverrideByFixture && typeof touchState.goboOverrideByFixture === 'object') {
      S.goboOverrideByFixture = touchState.goboOverrideByFixture;
    }
    if (touchState.focusOverrideByFixture && typeof touchState.focusOverrideByFixture === 'object') {
      S.focusOverrideByFixture = touchState.focusOverrideByFixture;
    }
    syncGoboButtonLabelFromOverrides();
  }
}

function syncGoboButtonLabelFromOverrides() {
  const ovs = Object.values(S.goboOverrideByFixture || {});
  const labels = [...new Set(ovs.map((o) => o.label || o.slot_label).filter(Boolean))];
  if (labels.length === 1) S.activeGoboLabel = labels[0];
  else if (labels.length > 1) S.activeGoboLabel = 'Mixed (' + labels.length + ')';
  else S.activeGoboLabel = null;
}

/* ── WebSocket ── */
let _wsBackoff = 1000;
const WS_BACKOFF_MAX = 15000;

function connectWebSocket() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  S.ws = new WebSocket(proto + '//' + location.host);
  S.ws.onopen = () => { _wsBackoff = 1000; UI.setConnected(true); };
  S.ws.onclose = () => {
    UI.setConnected(false);
    setTimeout(connectWebSocket, _wsBackoff);
    _wsBackoff = Math.min(_wsBackoff * 2, WS_BACKOFF_MAX);
  };
  S.ws.onerror = () => S.ws.close();
  S.ws.onmessage = (e) => {
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }

    switch (msg.type) {
      case 'moverPresetsChanged':
        fetch('/api/mover-presets').then(r => r.json()).then(presets => {
          if (Array.isArray(presets)) {
            S.moverPresets = presets;
            UI.renderMovers();
          }
        }).catch(() => UI.showToast('Could not refresh mover presets'));
        break;
      case 'moverLooks':
        S.moverLooks = msg.moverLooks || {};
        UI.syncMoverLooks();
        break;
      case 'dmxOutput':
        S.outputEnabled = msg.enabled;
        UI.renderTopButtons();
        break;
      case 'touchBlackoutHold':
        S.blackoutActive = msg.active;
        if (msg.active) {
          S.activeEffectSlots = {};
          S.activeSceneId = null;
          S.selectedColor = null;
          UI.renderEffects();
          UI.renderScenes();
          UI.renderColors();
          UI.renderActionsGrid();
          UI.renderPanelNav();
        }
        UI.renderTopButtons();
        break;
      case 'qa_effects_stopped':
        S.activeEffectSlots = {};
        UI.renderEffects();
        UI.renderPanelNav();
        break;
      case 'touchFixtureDisable':
        S.fixtureEnabled[msg.fixtureId] = !msg.disabled;
        UI.renderFixtureGrid();
        UI.renderGroupToggles();
        break;
      case 'masterDimmer':
        if (msg.value !== undefined) { S.masterDim = msg.value; UI.syncMasterDim(); }
        break;
      case 'effectSpeed':
        if (msg.value !== undefined) { S.effectSpeed = msg.value; UI.syncEffectSpeed(); }
        break;
      case 'groupDimmer':
        if (msg.group_id !== undefined) { S.groupDimmer[msg.group_id] = msg.value; UI.syncGroupDimmers(); }
        break;
      case 'goboOverride':
        if (msg.goboByFixture && typeof msg.goboByFixture === 'object') {
          S.goboOverrideByFixture = msg.goboByFixture;
        } else if (!msg.active) {
          S.goboOverrideByFixture = {};
        }
        syncGoboButtonLabelFromOverrides();
        UI.renderGobos();
        break;
      case 'focusOverride':
        if (msg.focusByFixture && typeof msg.focusByFixture === 'object') {
          S.focusOverrideByFixture = msg.focusByFixture;
        } else if (!msg.active) {
          S.focusOverrideByFixture = {};
        }
        UI.renderMovers();
        UI.renderGobos();
        break;
      case 'scene_activated':
        S.activeSceneId = msg.sceneId != null ? msg.sceneId : null;
        UI.renderScenes();
        UI.renderActionsGrid();
        break;
      case 'scene_deactivated':
        S.activeSceneId = null;
        UI.renderScenes();
        UI.renderActionsGrid();
        break;
      case 'state':
        if (msg.state && msg.state.decks) UI.updateDecks(msg.state.decks);
        break;
    }
  };
}
