/* Thaluxis Touch 3 — rendering */
'use strict';

const UI = {};

/* ── Topbar ── */
UI.setConnected = function (ok) {
  const pip = document.getElementById('statusPip');
  pip.className = 'status-pip ' + (ok ? 'ok' : 'err');
};

UI.renderTopButtons = function () {
  const out = document.getElementById('btnOutput');
  out.textContent = S.outputEnabled ? 'OUTPUT ON' : 'OUTPUT OFF';
  out.classList.toggle('off', !S.outputEnabled);
  const bk = document.getElementById('btnBlackout');
  if (bk) {
    bk.classList.toggle('active', S.blackoutActive);
    bk.setAttribute('aria-pressed', S.blackoutActive ? 'true' : 'false');
    bk.textContent = S.blackoutActive ? 'BLACKOUT ON' : 'BLACKOUT';
  }
  document.body.classList.toggle('blackout-mode', S.blackoutActive);
};

UI.updateDecks = function (decks) {
  for (const n of [1, 2]) {
    const d = decks && decks[n];
    const chip = document.getElementById('deckChip' + n);
    const dot = document.getElementById('deckDot' + n);
    const track = document.getElementById('deckTrack' + n);
    const bpm = document.getElementById('deckBpm' + n);
    if (!chip) continue;
    const playing = d && d.play > 0;
    const hasTrack = d && !!d.filename;
    chip.classList.toggle('playing', !!playing);
    dot.className = 'dc-dot' + (playing ? ' playing' : (hasTrack ? ' paused' : ''));
    if (hasTrack) {
      track.textContent = d.filename;
      track.classList.remove('empty');
    } else {
      track.textContent = 'No track';
      track.classList.add('empty');
    }
    bpm.textContent = d && d.bpm > 0 ? Math.round(d.bpm) + ' BPM' : '';
  }
};

/* ── Quick actions board ── */
UI.renderActionsGrid = function () {
  const grid = document.getElementById('actionsGrid');
  const enabled = S.touchActions.filter((a) => a.enabled);
  if (!enabled.length) {
    grid.innerHTML = '<div class="empty-note">No action buttons configured.<br>Use Config &rarr; Touch Actions in the main UI.</div>';
    return;
  }

  let maxCol = 4;
  for (const a of enabled) {
    const endCol = (a.grid_col || 0) + (a.grid_w || 1);
    if (endCol > maxCol) maxCol = endCol;
  }
  grid.style.setProperty('--ag-cols', maxCol);

  grid.innerHTML = enabled.map((a) => {
    const isBlackout = a.action_type === 'blackout';
    const style = isBlackout
      ? 'grid-column:' + ((a.grid_col || 0) + 1) + ' / span ' + (a.grid_w || 1) +
        ';grid-row:' + ((a.grid_row || 0) + 1) + ' / span ' + (a.grid_h || 1)
      : 'background:' + (a.color || '#333') + ';color:' + (a.text_color || '#fff') +
        ';grid-column:' + ((a.grid_col || 0) + 1) + ' / span ' + (a.grid_w || 1) +
        ';grid-row:' + ((a.grid_row || 0) + 1) + ' / span ' + (a.grid_h || 1);
    const isActive = a.action_type === 'scene'
      ? S.activeSceneId != null && (a.action_data || {}).scene_id === S.activeSceneId
      : (isBlackout ? S.blackoutActive : S.actionActiveStates[a.id]);
    const activeClass = (isActive ? ' action-active' : '') + (isBlackout ? ' action-blackout' : '');
    return '<button class="action-btn' + activeClass + '" data-aid="' + a.id + '" style="' + style + '">' +
      (a.icon ? '<span class="ab-icon">' + a.icon + '</span>' : '') +
      '<span class="ab-label">' + esc(a.label) + '</span></button>';
  }).join('');

  grid.querySelectorAll('.action-btn').forEach((btn) => {
    const aid = +btn.dataset.aid;
    const action = S.touchActions.find((a) => a.id === aid);
    if (!action) return;

    if (action.action_type === 'scene') {
      btn.addEventListener('click', () => {
        const sid = (action.action_data || {}).scene_id;
        if (!sid) return;
        if (S.activeSceneId === sid) Actions.deactivateScene();
        else Actions.activateScene(sid);
        UI.renderActionsGrid();
        UI.renderScenes();
      });
    } else if (action.action_type === 'blackout') {
      bindHoldToggle(
        btn,
        () => { btn.classList.add('held'); Actions.setBlackout(true); UI.renderTopButtons(); },
        () => { btn.classList.remove('held'); Actions.setBlackout(false); UI.renderTopButtons(); },
        () => true,
      );
    } else {
      bindHoldToggle(
        btn,
        () => { Actions.executeTouchAction(action, true); btn.classList.add('held'); },
        () => { Actions.executeTouchAction(action, false); btn.classList.remove('held'); },
        () => S.colorHoldMode,
      );
    }
    bindFavoriteDblTap(btn, () => Favorites.buildAction(action));
  });
};

/* ── Colors ── */
UI.renderColorTargets = function () {
  const row = document.getElementById('colorTargetGroups');
  if (!S.groups.length) { row.innerHTML = ''; return; }
  const chips = [{ id: null, name: 'All' }].concat(S.groups);
  row.innerHTML = chips.map((g) => {
    const active = S.selectedGroup === g.id ? ' active' : '';
    return '<button class="chip' + active + '" data-gid="' + (g.id == null ? '' : g.id) + '">' + esc(g.name) + '</button>';
  }).join('');
  row.querySelectorAll('.chip').forEach((el) => {
    el.addEventListener('click', () => {
      S.selectedGroup = el.dataset.gid === '' ? null : +el.dataset.gid;
      UI.renderColorTargets();
    });
  });
};

UI.renderColors = function () {
  const grid = document.getElementById('colorGrid');
  grid.innerHTML = COLORS.map((c, i) => {
    const light = c.name === 'White' || c.name === 'Yellow' || c.name === 'Lime' || c.name === 'Cyan';
    const active = !S.colorHoldMode && S.selectedColor === i ? ' active' : '';
    return '<div class="color-tile' + active + '" data-idx="' + i + '" style="background:' + c.hex + '">' +
      '<span class="color-label' + (light ? ' on-light' : '') + '">' + c.name + '</span></div>';
  }).join('');

  grid.querySelectorAll('.color-tile').forEach((el) => {
    const idx = +el.dataset.idx;
    bindHoldToggle(
      el,
      () => {
        S.selectedColor = idx;
        Actions.colorOn(COLORS[idx]);
        if (!S.colorHoldMode) UI.renderColors();
        else { el.classList.add('active'); UI.renderPanelNav(); }
      },
      () => {
        S.selectedColor = null;
        Actions.colorOff();
        if (!S.colorHoldMode) UI.renderColors();
        else { el.classList.remove('active'); UI.renderPanelNav(); }
      },
      () => S.colorHoldMode,
    );
    bindFavoriteDblTap(el, () => Favorites.buildColor(idx));
  });
  UI.renderPanelNav();
  UI.renderGobos();
};

/* ── Effects (tabbed by category) ── */
UI.renderFxPalette = function () {
  const presets = document.getElementById('fxPalPresets');
  if (!presets || presets.dataset.wired !== '1') return;

  presets.querySelectorAll('.fx-pal-btn').forEach((btn) => {
    const key = btn.dataset.pal;
    const active = (key === 'custom' && S.fxPaletteMode === 'palette' && S.fxPalettePreset === 'custom')
      || (key === 'hsl' && S.fxPaletteMode === 'hsl')
      || (key !== 'custom' && key !== 'hsl' && S.fxPalettePreset === key);
    btn.classList.toggle('active', !!active);
  });

  const customRow = document.getElementById('fxPalCustomRow');
  if (customRow) customRow.style.display = S.fxPaletteMode === 'palette' ? 'flex' : 'none';

  for (let i = 0; i < 4; i++) {
    const el = document.getElementById('fxPalC' + i);
    if (el && S.fxPaletteColors[i]) el.value = S.fxPaletteColors[i];
  }
};

UI.wireFxPalette = function () {
  const presets = document.getElementById('fxPalPresets');
  if (!presets || presets.dataset.wired === '1') return;
  presets.dataset.wired = '1';

  presets.innerHTML = Object.entries(FX_PALETTE_PRESETS).map(([key, p]) =>
    '<button type="button" class="fx-pal-btn" data-pal="' + key + '">' + esc(p.label) + '</button>',
  ).join('');

  presets.querySelectorAll('.fx-pal-btn').forEach((btn) => {
    btn.addEventListener('click', () => Actions.applyFxPalettePreset(btn.dataset.pal));
    bindFavoriteDblTap(btn, () => Favorites.buildFxPalette(btn.dataset.pal));
  });

  for (let i = 0; i < 4; i++) {
    const el = document.getElementById('fxPalC' + i);
    if (!el) continue;
    el.addEventListener('input', () => {
      S.fxPaletteColors[i] = el.value;
      S.fxPaletteMode = 'palette';
      S.fxPalettePreset = 'custom';
      Actions.pushFxPaletteParams();
      UI.renderFxPalette();
    });
  }
};

UI.renderEffects = function () {
  const tabs = document.getElementById('fxTabs');
  const grid = document.getElementById('fxGrid');
  const byCat = {};
  for (const e of S.effects) {
    const cat = effectSlot(e.type);
    (byCat[cat] = byCat[cat] || []).push(e);
  }
  const cats = EFFECT_CATEGORIES.filter((c) => (byCat[c.key] || []).length);
  if (!cats.length) {
    tabs.innerHTML = '';
    grid.innerHTML = '<div class="scene-empty">No effects saved. Create effects in the main UI.</div>';
    UI.renderFxPalette();
    return;
  }
  if (!cats.some((c) => c.key === S.fxTab)) {
    S.fxTab = cats.find((c) => c.key === 'multicell') ? 'multicell' : cats[0].key;
  }

  tabs.innerHTML = cats.map((c) => {
    const active = S.fxTab === c.key ? ' active' : '';
    const running = S.activeEffectSlots[c.key] ? '<span class="fx-tab-dot"></span>' : '';
    return '<button class="fx-tab' + active + '" data-cat="' + c.key + '">' + c.label + running + '</button>';
  }).join('');
  tabs.querySelectorAll('.fx-tab').forEach((el) => {
    el.addEventListener('click', () => { S.fxTab = el.dataset.cat; UI.renderEffects(); UI.renderFxPalette(); });
  });

  const cat = cats.find((c) => c.key === S.fxTab);
  const list = sortEffectsForTouch(byCat[cat.key] || []);
  const legend = document.getElementById('fxMotionLegend');
  if (legend) {
    const hasMotionOnly = list.some((e) => isMotionOnlyEffect(e.type));
    legend.hidden = !hasMotionOnly;
  }
  if (!list.length) {
    grid.innerHTML = '<div class="scene-empty">No effects in this category.</div>';
  } else {
    grid.innerHTML = list.map((e) => {
      const active = S.activeEffectSlots[cat.key] === e.id ? ' active' : '';
      const motionOnly = isMotionOnlyEffect(e.type);
      const bg = motionOnly ? MOTION_ONLY_TILE.bg : cat.bg;
      const border = motionOnly ? MOTION_ONLY_TILE.border : cat.border;
      const motionCls = motionOnly ? ' fx-motion-only' : '';
      return '<button class="fx-tile' + active + motionCls + '" data-eid="' + e.id + '" ' +
        'style="background:' + bg + ';border-color:' + border + ';color:var(--text)">' + esc(e.name) + '</button>';
    }).join('');
    grid.querySelectorAll('.fx-tile').forEach((el) => {
      el.addEventListener('click', () => {
        const eff = S.effects.find((e) => e.id === +el.dataset.eid);
        if (eff) { Actions.toggleEffect(eff.id, eff.type); UI.renderEffects(); UI.renderFxPalette(); }
      });
      bindFavoriteDblTap(el, () => {
        const eff = S.effects.find((e) => e.id === +el.dataset.eid);
        return Favorites.buildEffect(eff);
      });
    });
  }
  UI.renderFxPalette();
  UI.renderPanelNav();
};

UI.syncEffectSpeed = function () {
  document.getElementById('effectSpeed').value = Math.round(S.effectSpeed * 100);
  document.getElementById('effectSpeedVal').textContent = S.effectSpeed.toFixed(1) + 'x';
};

/* ── Scenes ── */
UI.renderScenes = function () {
  const list = document.getElementById('scenesList');
  const status = document.getElementById('sceneActiveStatus');
  if (!S.scenes.length) {
    list.innerHTML = '<div class="scene-empty">No scenes saved. Create scenes in the main UI.</div>';
    status.innerHTML = '';
    return;
  }
  list.innerHTML = S.scenes.map((sc) => {
    const active = S.activeSceneId === sc.id ? ' active-scene' : '';
    const dots = (sc.entries || []).slice(0, 8).map((en) => {
      let cv = {};
      try { cv = typeof en.channel_values === 'string' ? JSON.parse(en.channel_values) : (en.channel_values || {}); } catch { /* ignore bad JSON */ }
      return '<span class="sc-dot" style="background:rgb(' + (cv.red || 0) + ',' + (cv.green || 0) + ',' + (cv.blue || 0) + ')"></span>';
    }).join('');
    return '<div class="scene-card' + active + '" data-sid="' + sc.id + '">' +
      '<div class="sc-name">' + esc(sc.name) + '</div><div class="sc-dots">' + dots + '</div></div>';
  }).join('');

  const activeScene = S.scenes.find((sc) => sc.id === S.activeSceneId);
  status.innerHTML = activeScene
    ? '<span class="scene-active-badge" id="btnDeactivateScene"><span class="dot"></span>' + esc(activeScene.name) + ' &#10005;</span>'
    : '';
  const badge = document.getElementById('btnDeactivateScene');
  if (badge) badge.addEventListener('click', () => { Actions.deactivateScene(); UI.renderScenes(); });

  list.querySelectorAll('.scene-card').forEach((el) => {
    el.addEventListener('click', () => {
      const sid = +el.dataset.sid;
      if (S.activeSceneId === sid) Actions.deactivateScene();
      else Actions.activateScene(sid);
      UI.renderScenes();
    });
    bindFavoriteDblTap(el, () => {
      const sc = S.scenes.find((s) => s.id === +el.dataset.sid);
      return Favorites.buildScene(sc);
    });
  });
  UI.renderPanelNav();
};

/* ── Gobos ── */
function goboCatalogEntryId(entry) {
  if (!entry) return null;
  return entry.gobo_set_id != null ? entry.gobo_set_id : entry.fixture_type_id;
}

function goboGroupsForEntry(entry) {
  if (!entry?.fixture_ids?.length) return [];
  const wheel = new Set(entry.fixture_ids.map((id) => Number(id)));
  const groupIds = new Set();
  for (const f of S.fixtures || []) {
    if (!wheel.has(Number(f.id))) continue;
    for (const gid of f.group_ids || []) groupIds.add(gid);
  }
  return (S.groups || []).filter((g) => groupIds.has(g.id));
}

function goboFixturesForEntry(entry) {
  if (!entry?.fixture_ids?.length) return [];
  const wheel = new Set(entry.fixture_ids.map((id) => Number(id)));
  return getEnabledFixtures(S.fixtures || []).filter((f) => wheel.has(Number(f.id)));
}

function goboFixtureOverrideLabel(fixtureId) {
  const ov = S.goboOverrideByFixture[fixtureId] || S.goboOverrideByFixture[String(fixtureId)];
  if (!ov) return '';
  return String(ov.label || ov.slot_label || '').trim();
}

function goboTargetsOpen() {
  return (S.goboTargetGroupIds && S.goboTargetGroupIds.size > 0) || S.goboFocusFixtureId != null;
}

function goboFixturesInApplyScope(entry) {
  const fixtures = goboFixturesForEntry(entry);
  if (S.goboFocusFixtureId != null) {
    const fid = Number(S.goboFocusFixtureId);
    const hit = fixtures.filter((f) => Number(f.id) === fid);
    if (hit.length) return hit;
  }
  if (S.goboTargetGroupIds && S.goboTargetGroupIds.size > 0) {
    return fixtures.filter((f) => (f.group_ids || []).some((gid) => S.goboTargetGroupIds.has(gid)));
  }
  return [];
}

function goboSlotActiveForScope(entry, slot) {
  const scope = goboFixturesInApplyScope(entry);
  return scope.some((f) => {
    const ov = S.goboOverrideByFixture[f.id] || S.goboOverrideByFixture[String(f.id)];
    if (!ov) return false;
    if (ov.slot_index != null && ov.slot_index === slot.index) return true;
    const a = String(ov.label || ov.slot_label || '').trim().toLowerCase();
    const b = String(slot.label || '').trim().toLowerCase();
    return a && b && a === b;
  });
}

function renderGoboTargetChips(entry) {
  const groupRow = document.getElementById('goboTargetGroups');
  const fixRow = document.getElementById('goboTargetFixtures');
  const hint = document.getElementById('goboTargetHint');
  if (!groupRow || !fixRow) return;
  if (!entry) {
    groupRow.innerHTML = '';
    fixRow.innerHTML = '';
    if (hint) hint.textContent = 'Select a gobo wheel below, then choose groups and/or fixtures.';
    return;
  }
  const groups = goboGroupsForEntry(entry);
  const fixtures = goboFixturesForEntry(entry);
  const open = goboTargetsOpen();
  if (hint) {
    if (S.goboFocusFixtureId != null) {
      const f = fixtures.find((x) => Number(x.id) === Number(S.goboFocusFixtureId));
      hint.textContent = f
        ? 'Assigning to “' + f.name + '”. Pick a slot below.'
        : 'Tap a fixture, then pick a gobo slot.';
    } else if (open) {
      hint.textContent = 'Applying to selected group(s). Tap All to reset, or tap a fixture for one light.';
    } else {
      hint.textContent = 'Tap one fixture (or a group), then pick a gobo slot. Double-tap a slot to save to ♥ Favorites (that wheel\'s lights only).';
    }
  }

  const allActive = !open ? ' active' : '';
  groupRow.innerHTML = '<button type="button" class="chip' + allActive + '" data-gid="">All</button>'
    + groups.map((g) => {
      const active = S.goboTargetGroupIds.has(g.id) ? ' active' : '';
      return '<button type="button" class="chip' + active + '" data-gid="' + g.id + '">' + esc(g.name) + '</button>';
    }).join('');
  groupRow.querySelectorAll('.chip').forEach((el) => {
    el.addEventListener('click', () => {
      if (el.dataset.gid === '') {
        S.goboTargetGroupIds = new Set();
        S.goboFocusFixtureId = null;
      } else {
        const gid = +el.dataset.gid;
        S.goboFocusFixtureId = null;
        if (S.goboTargetGroupIds.has(gid)) S.goboTargetGroupIds.delete(gid);
        else S.goboTargetGroupIds.add(gid);
      }
      UI.renderGobos();
    });
  });

  fixRow.innerHTML = fixtures.map((f) => {
    const selected = Number(S.goboFocusFixtureId) === Number(f.id);
    const assigned = goboFixtureOverrideLabel(f.id);
    let cls = 'chip gobo-fixture-chip';
    if (selected) cls += ' active';
    if (assigned) cls += ' gobo-fixture-assigned';
    const sub = assigned
      ? '<span class="gobo-fixture-assigned-label">' + esc(assigned) + '</span>'
      : '<span class="gobo-fixture-assigned-label gobo-fixture-none">No gobo</span>';
    return '<button type="button" class="' + cls + '" data-fid="' + f.id + '">' +
      '<span class="gobo-fixture-name">' + esc(f.name) + '</span>' + sub + '</button>';
  }).join('');
  fixRow.querySelectorAll('.chip').forEach((el) => {
    el.addEventListener('click', () => {
      const fid = +el.dataset.fid;
      S.goboTargetGroupIds = new Set();
      if (Number(S.goboFocusFixtureId) === fid) S.goboFocusFixtureId = null;
      else S.goboFocusFixtureId = fid;
      UI.renderGobos();
    });
  });
}

UI.syncMoversPanelNav = function () {
  const show = touchShowMoversPanel();
  const nav = document.getElementById('panelNavMovers');
  const navRoot = document.getElementById('panelNav');
  if (nav) nav.hidden = !show;
  if (navRoot) navRoot.classList.toggle('has-movers-tab', show);
  if (!show && S.activePanel === 'movers') UI.setPanel('actions');
  if (nav && show && S.activeGoboLabel) {
    const col = S.goboApplyColor && S.selectedColor != null ? COLORS[S.selectedColor]?.name : '';
    nav.title = col ? `${S.activeGoboLabel} + ${col}` : S.activeGoboLabel;
  } else if (nav) nav.title = '';
  UI.updateMoversSubPanels();
  UI.renderPanelNav();
};

UI.setMoversSubPanel = function (key) {
  if (key !== 'position' && key !== 'gobos') return;
  S.moversSubPanel = key;
  UI.updateMoversSubPanels();
  if (key === 'gobos') UI.renderGobos();
  else UI.renderMovers();
};

UI.updateMoversSubPanels = function () {
  const hasM = touchHasMoverPositionSection();
  const hasG = touchHasGobosSection();
  const seg = document.getElementById('moversSubSeg');
  if (seg) {
    const posBtn = seg.querySelector('[data-movers-sub="position"]');
    const goboBtn = seg.querySelector('[data-movers-sub="gobos"]');
    if (posBtn) posBtn.hidden = !hasM;
    if (goboBtn) goboBtn.hidden = !hasG;
    seg.hidden = !(hasM && hasG);
  }
  if (!hasM && S.moversSubPanel === 'position') S.moversSubPanel = 'gobos';
  if (!hasG && S.moversSubPanel === 'gobos') S.moversSubPanel = 'position';
  if (hasM && !hasG) S.moversSubPanel = 'position';
  if (hasG && !hasM) S.moversSubPanel = 'gobos';

  document.querySelectorAll('[data-movers-sub-panel]').forEach((el) => {
    el.hidden = el.dataset.moversSubPanel !== S.moversSubPanel;
  });
  seg?.querySelectorAll('[data-movers-sub]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.moversSub === S.moversSubPanel);
  });
};

UI.renderGobos = function () {
  if (!touchHasGobosSection()) {
    UI.syncMoversPanelNav();
    return;
  }

  const hasCatalog = Array.isArray(S.goboCatalog) && S.goboCatalog.length > 0;

  const colorHint = document.getElementById('goboColorHint');
  const colorChk = document.getElementById('goboApplyColorCheck');
  if (colorChk) colorChk.checked = !!S.goboApplyColor;
  if (colorHint) {
    colorHint.textContent = S.selectedColor != null && COLORS[S.selectedColor]
      ? ` · ${COLORS[S.selectedColor].name}`
      : '';
  }

  const chips = document.getElementById('goboTypeChips');
  if (!chips) {
    UI.syncMoversPanelNav();
    return;
  }
  if (!hasCatalog) {
    chips.innerHTML = '';
    renderGoboTargetChips(null);
    const grid = document.getElementById('goboSlotGrid');
    if (grid) {
      grid.innerHTML = '<div class="scene-empty">Gobo spots on the rig have no wheel map yet. Add slots in Config → Gobo Sets or Fixture Library → Gobos.</div>';
    }
    UI.syncMoversPanelNav();
    return;
  }
  chips.innerHTML = S.goboCatalog.map((entry) => {
    const id = goboCatalogEntryId(entry);
    const sel = id === (S.selectedGoboSetId ?? S.selectedGoboTypeId) ? ' active' : '';
    return '<button type="button" class="chip' + sel + '" data-set="' + id + '">' + esc(entry.name || entry.type_name) + '</button>';
  }).join('');
  chips.querySelectorAll('.chip').forEach((el) => {
    el.addEventListener('click', () => {
      S.selectedGoboSetId = +el.dataset.set;
      S.selectedGoboTypeId = S.selectedGoboSetId;
      const nextEntry = S.goboCatalog.find((e) => goboCatalogEntryId(e) === S.selectedGoboSetId);
      const wheel = new Set((nextEntry?.fixture_ids || []).map((id) => Number(id)));
      if (S.goboFocusFixtureId != null && !wheel.has(Number(S.goboFocusFixtureId))) {
        S.goboFocusFixtureId = null;
      }
      UI.renderGobos();
    });
  });

  const activeSetId = S.selectedGoboSetId ?? S.selectedGoboTypeId;
  const entry = S.goboCatalog.find((e) => goboCatalogEntryId(e) === activeSetId) || S.goboCatalog[0];
  renderGoboTargetChips(entry);
  const grid = document.getElementById('goboSlotGrid');
  if (!grid || !entry) {
    if (grid) grid.innerHTML = '<div class="scene-empty">No gobo sets on the rig. Assign wheels under Config → Gobo Sets or Fixture Types → Gobos.</div>';
    UI.syncMoversPanelNav();
    return;
  }
  const slotCount = entry.slots.length;
  const cols = Math.max(4, Math.ceil(slotCount / 2));
  grid.style.setProperty('--gobo-slot-cols', String(cols));

  grid.innerHTML = entry.slots.map((slot) => {
    const active = goboSlotActiveForScope(entry, slot);
    const img = slot.image_url
      ? '<img class="gobo-thumb" src="' + esc(slot.image_url) + '" alt="">'
      : '<span class="gobo-thumb gobo-thumb-empty">' + (slot.label ? esc(slot.label.charAt(0)) : '?') + '</span>';
    const slotColor = slot.color_hex || (slot.color ? ('#' + [slot.color.red, slot.color.green, slot.color.blue].map((n) => (+(n || 0)).toString(16).padStart(2, '0')).join('')) : '');
    const colorDot = slotColor
      ? '<span class="gobo-slot-color" style="background:' + esc(slotColor) + '" title="Configured slot color"></span>'
      : '';
    return '<button type="button" class="gobo-slot-btn' + (active ? ' active' : '') + '" data-idx="' + slot.index + '">' +
      img + colorDot + '<span class="gobo-slot-label">' + esc(slot.label || ('DMX ' + slot.dmx_value)) + '</span></button>';
  }).join('');
  const scopeFixtures = goboFixturesInApplyScope(entry);
  const withGoboFocus = scopeFixtures.filter((f) => (f.channels || []).some((c) => c.type === 'focus'));
  const goboFocusRow = document.getElementById('goboFocusRow');
  const goboFocusHint = document.getElementById('goboFocusHint');
  const showGoboFocus = goboTargetsOpen() && withGoboFocus.length > 0;
  if (goboFocusRow) goboFocusRow.hidden = !showGoboFocus;
  if (goboFocusHint) goboFocusHint.hidden = !showGoboFocus;
  const goboFocusInp = document.getElementById('goboManualFocus');
  const goboFocusVal = document.getElementById('goboFocusVal');
  if (goboFocusInp && showGoboFocus) {
    const fv = focusValueForFixtureList(withGoboFocus);
    if (document.activeElement !== goboFocusInp) {
      goboFocusInp.value = String(fv);
      if (goboFocusVal) goboFocusVal.textContent = String(fv);
    }
  }

  const canApply = goboTargetsOpen();
  grid.querySelectorAll('.gobo-slot-btn').forEach((el) => {
    el.classList.toggle('gobo-slot-disabled', !canApply);
    el.addEventListener('click', () => {
      if (!goboTargetsOpen()) {
        UI.showToast('Pick a fixture or group first');
        return;
      }
      Actions.applyGoboCatalogEntry(entry, +el.dataset.idx);
    });
    bindFavoriteDblTap(el, () => {
      const idx = +el.dataset.idx;
      return Favorites.buildGobo(entry, idx);
    });
  });
  UI.syncMoversPanelNav();
};

/* ── Mirror ball spin ── */
UI.renderMirror = function () {
  const mirrors = getMirrorBallFixtures();
  const btn = document.getElementById('btnMirror');
  if (!mirrors.length) {
    if (btn) btn.style.display = 'none';
    return;
  }
  if (btn) btn.style.display = '';
};

/* ── Movers ── */
UI.syncMoverLooks = function () {
  const selected = getSelectedMovers();
  const active = new Set(selected.map(f => S.moverLooks[f.id]).filter(Boolean));
  document.querySelectorAll('#moverPresetGrid .mover-look').forEach(el => {
    el.setAttribute('aria-pressed', String(active.has(+el.dataset.pid)));
  });
  document.getElementById('btnClearMove').textContent = active.size ? 'Clear move + look' : 'Clear move';
};

UI.renderMovers = function () {
  const movers = getMoverFixtures();
  if (!movers.length) {
    UI.syncMoversPanelNav();
    return;
  }

  const chips = document.getElementById('moverChips');
  if (!chips) return;
  const allActive = S.selectedMovers.size === 0 ? ' active' : '';
  chips.innerHTML = '<button type="button" class="chip' + allActive + '" data-fid="all">All</button>'
    + movers.map((f) => {
      const sel = S.selectedMovers.has(f.id) ? ' active' : '';
      return '<button type="button" class="chip' + sel + '" data-fid="' + f.id + '">' + esc(f.name) + '</button>';
    }).join('');
  chips.querySelectorAll('.chip').forEach((el) => {
    el.addEventListener('click', () => {
      if (el.dataset.fid === 'all') {
        S.selectedMovers = new Set();
        UI.renderMovers();
        return;
      }
      const fid = +el.dataset.fid;
      if (S.selectedMovers.size === 0) {
        S.selectedMovers = new Set([fid]);
      } else if (S.selectedMovers.has(fid)) {
        S.selectedMovers.delete(fid);
        if (S.selectedMovers.size === 0) S.selectedMovers = new Set();
      } else {
        S.selectedMovers.add(fid);
      }
      UI.renderMovers();
    });
  });

  const grid = document.getElementById('moverPresetGrid');
  if (!grid) return;
  const selectedIds = new Set(getSelectedMovers().map(f => f.id));
  const sorted = S.moverPresets.slice().sort((a, b) => Number(!!b.source_preset_id) - Number(!!a.source_preset_id));
  grid.innerHTML = sorted.length
    ? sorted.map((p) => {
        if (p.source_preset_id) {
          const enabled = p.positions.some(pos => selectedIds.has(pos.fixture_id));
          return `<button type="button" class="preset-btn mover-look" data-pid="${p.id}" ${enabled ? '' : 'disabled'}>
            <small>Look</small><span>${esc(p.name)}</span></button>`;
        }
        const noSeq = p.exclude_from_sequence
          ? ' <span class="preset-no-seq" title="Excluded from auto-generated sequences">·no seq</span>' : '';
        return '<button class="preset-btn" data-pid="' + p.id + '">' +
          '<span>' + (p.icon || '&#9673;') + '</span><span>' + esc(p.name) + noSeq + '</span></button>';
      }).join('')
    : '<div class="scene-empty">No mover presets saved.</div>';
  UI.syncMoverLooks();
  const focusRow = document.getElementById('moverFocusRow');
  const focusHint = document.getElementById('moverFocusHint');
  const withFocus = moversWithFocusChannel(movers);
  if (focusRow) focusRow.hidden = !withFocus.length;
  if (focusHint) {
    focusHint.hidden = !withFocus.length;
    if (withFocus.length) {
      focusHint.textContent = S.selectedMovers.size
        ? 'Focus applies to selected fixtures.'
        : 'Focus applies to all movers.';
    }
  }
  const focusInp = document.getElementById('manualFocus');
  const focusVal = document.getElementById('focusVal');
  if (focusInp && withFocus.length) {
    const fv = focusValueForMoverSelection();
    if (document.activeElement !== focusInp) {
      focusInp.value = String(fv);
      if (focusVal) focusVal.textContent = String(fv);
    }
  }

  grid.querySelectorAll('.preset-btn').forEach((el) => {
    el.addEventListener('click', () => {
      Actions.applyMoverPreset(+el.dataset.pid, getSelectedMovers().map((f) => f.id));
    });
    bindFavoriteDblTap(el, () => {
      const p = S.moverPresets.find((mp) => mp.id === +el.dataset.pid);
      return Favorites.buildMoverPreset(p);
    });
  });
  UI.syncMoversPanelNav();
};

/* ── Sliders / Lights modal ── */
UI.syncMasterDim = function () {
  document.getElementById('masterDim').value = S.masterDim;
  document.getElementById('masterDimVal').textContent = S.masterDim;
};

UI.renderGroupDimmers = function () {
  const host = document.getElementById('groupDimmers');
  const label = document.getElementById('groupDimLabel');
  if (!S.groups.length) { host.innerHTML = ''; label.style.display = 'none'; return; }
  label.style.display = '';
  host.innerHTML = S.groups.map((g) => {
    const v = S.groupDimmer[g.id] !== undefined ? S.groupDimmer[g.id] : 255;
    return '<div class="gd-row">' +
      '<span class="gd-name">' + esc(g.name) + '</span>' +
      '<input type="range" min="0" max="255" value="' + v + '" data-gid="' + g.id + '">' +
      '<span class="s-val" id="gdVal' + g.id + '">' + v + '</span></div>';
  }).join('');
  host.querySelectorAll('input[type=range]').forEach((el) => {
    el.addEventListener('input', () => {
      const gid = +el.dataset.gid;
      const v = +el.value;
      document.getElementById('gdVal' + gid).textContent = v;
      Actions.setGroupDimmer(gid, v);
    });
  });
};

UI.syncGroupDimmers = function () {
  document.querySelectorAll('#groupDimmers input[type=range]').forEach((el) => {
    const gid = +el.dataset.gid;
    const v = S.groupDimmer[gid] !== undefined ? S.groupDimmer[gid] : 255;
    el.value = v;
    const valEl = document.getElementById('gdVal' + gid);
    if (valEl) valEl.textContent = v;
  });
};

UI.renderGroupToggles = function () {
  const grid = document.getElementById('groupToggles');
  const label = document.getElementById('groupTogglesLabel');
  const groups = S.groups.filter((g) => groupFixtures(g.id).length);
  if (!groups.length) { grid.innerHTML = ''; label.style.display = 'none'; return; }
  label.style.display = '';

  function groupFixtures(gid) {
    return S.fixtures.filter((f) => (f.group_ids || []).includes(gid));
  }

  grid.innerHTML = groups.map((g) => {
    const members = groupFixtures(g.id);
    const onCount = members.filter((f) => S.fixtureEnabled[f.id] !== false).length;
    const cls = onCount === members.length ? ' on' : (onCount > 0 ? ' partial' : '');
    return '<div class="fixture-tile group-tile' + cls + '" data-gid="' + g.id + '">' +
      '<span class="bulb">&#128161;</span>' +
      '<div class="f-info"><div class="f-name">' + esc(g.name) + '</div>' +
      '<div class="f-sub">' + onCount + ' of ' + members.length + ' on</div></div></div>';
  }).join('');

  grid.querySelectorAll('.group-tile').forEach((el) => {
    el.addEventListener('click', () => {
      const gid = +el.dataset.gid;
      const members = groupFixtures(gid);
      // If every fixture is on, turn the group off; otherwise turn all on
      const allOn = members.every((f) => S.fixtureEnabled[f.id] !== false);
      members.forEach((f) => Actions.setFixtureEnabled(f.id, !allOn));
      UI.renderGroupToggles();
      UI.renderFixtureGrid();
    });
  });
};

UI.renderFixtureGrid = function () {
  const grid = document.getElementById('fixtureGrid');
  grid.innerHTML = S.fixtures.map((f) => {
    const on = S.fixtureEnabled[f.id] !== false;
    return '<div class="fixture-tile' + (on ? ' on' : '') + '" data-fid="' + f.id + '">' +
      '<span class="bulb">&#128161;</span>' +
      '<div class="f-info"><div class="f-name">' + esc(f.name) + '</div>' +
      '<div class="f-sub">U' + (f.universe || 1) + ' &middot; ch ' + (f.start_address || (f.channels[0] && f.channels[0].dmx_address) || '?') + '</div></div></div>';
  }).join('');
  grid.querySelectorAll('.fixture-tile').forEach((el) => {
    el.addEventListener('click', () => {
      const fid = +el.dataset.fid;
      const nowOn = S.fixtureEnabled[fid] === false;
      Actions.setFixtureEnabled(fid, nowOn);
      UI.renderFixtureGrid();
      UI.renderGroupToggles();
    });
  });
};

/* ── Toast ── */
let _toastTimer = null;
UI.showToast = function (msg) {
  const el = document.getElementById('touchToast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
};

const FAV_KIND_LABELS = {
  color: 'Color', effect: 'Effect', scene: 'Scene', action: 'Action',
  mover_preset: 'Mover', fx_palette: 'Palette', gobo: 'Gobo',
};

function isFavoriteActive(fav) {
  const p = fav.payload || {};
  switch (fav.kind) {
    case 'color': return S.selectedColor === p.colorIndex;
    case 'scene': return S.activeSceneId === p.sceneId;
    case 'effect': {
      const eff = S.effects.find((e) => e.id === p.effectId);
      if (!eff) return false;
      return S.activeEffectSlots[effectSlot(eff.type)] === p.effectId;
    }
    case 'fx_palette': return S.fxPalettePreset === p.presetKey;
    case 'gobo': {
      if (p.slot_index == null || !Array.isArray(p.fixture_ids)) return false;
      return p.fixture_ids.some((fid) => {
        const ov = S.goboOverrideByFixture[fid] || S.goboOverrideByFixture[String(fid)];
        return ov && ov.slot_index === p.slot_index;
      });
    }
    default: return false;
  }
}

UI.renderFavorites = function () {
  const grid = document.getElementById('favoritesGrid');
  const editBtn = document.getElementById('btnFavEdit');
  if (!grid) return;
  if (editBtn) {
    editBtn.textContent = S.favEditMode ? 'Done' : 'Edit';
    editBtn.classList.toggle('active', S.favEditMode);
  }
  grid.classList.toggle('edit-mode', S.favEditMode);

  if (!S.favorites.length) {
    grid.innerHTML = '<div class="scene-empty">No favorites yet.<br>Double-tap items on other tabs, or tap + Add.</div>';
    return;
  }

  grid.innerHTML = S.favorites.map((fav) => {
    const active = isFavoriteActive(fav) ? ' active-fav' : '';
    const bg = fav.color ? ' style="background:' + fav.color + '"' : '';
    const cls = fav.color ? ' has-color' : '';
    const light = fav.color && (fav.color.toLowerCase() === '#ffffff' || fav.color.toLowerCase() === '#fff8dc');
    return '<div class="fav-tile' + cls + active + (light ? ' on-light' : '') + '" data-fid="' + fav.id + '"' + bg + '>' +
      '<button type="button" class="fav-del" data-fid="' + fav.id + '" aria-label="Remove">&#10005;</button>' +
      (fav.icon ? '<span class="fav-icon">' + fav.icon + '</span>' : '') +
      '<span class="fav-label">' + esc(fav.label) + '</span>' +
      '<span class="fav-kind">' + (FAV_KIND_LABELS[fav.kind] || fav.kind) + '</span></div>';
  }).join('');

  grid.querySelectorAll('.fav-tile').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('.fav-del')) return;
      const fav = S.favorites.find((f) => f.id === el.dataset.fid);
      Favorites.run(fav);
    });
  });
  grid.querySelectorAll('.fav-del').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      Favorites.remove(el.dataset.fid);
    });
  });
};

UI.renderFavPicker = function () {
  const tabs = document.getElementById('favPickerTabs');
  const body = document.getElementById('favPickerBody');
  if (!tabs || !body) return;

  const tabDefs = [
    { key: 'colors', label: 'Colors' },
    { key: 'effects', label: 'Effects' },
    { key: 'scenes', label: 'Scenes' },
    { key: 'actions', label: 'Actions' },
    { key: 'palettes', label: 'Palettes' },
  ];
  if (S.moverPresets.length) tabDefs.push({ key: 'movers', label: 'Movers' });
  if ((S.goboCatalog || []).length) tabDefs.push({ key: 'gobos', label: 'Gobos' });

  tabs.innerHTML = tabDefs.map((t) =>
    '<button type="button" class="fav-picker-tab' + (S.favPickerTab === t.key ? ' active' : '') +
    '" data-tab="' + t.key + '">' + t.label + '</button>',
  ).join('');
  tabs.querySelectorAll('.fav-picker-tab').forEach((el) => {
    el.addEventListener('click', () => {
      S.favPickerTab = el.dataset.tab;
      UI.renderFavPicker();
    });
  });

  let html = '<div class="fav-picker-grid">';
  const tab = S.favPickerTab;

  if (tab === 'colors') {
    COLORS.forEach((c, i) => {
      const item = Favorites.buildColor(i);
      const cls = Favorites.has(item) ? ' is-fav' : '';
      html += '<button type="button" class="fav-picker-item' + cls + '" data-kind="color" data-idx="' + i + '" style="background:' + c.hex + ';color:#fff">' + esc(c.name) + '</button>';
    });
  } else if (tab === 'effects') {
    sortEffectsForTouch(S.effects).forEach((e) => {
      const item = Favorites.buildEffect(e);
      const cls = (Favorites.has(item) ? ' is-fav' : '') + (isMotionOnlyEffect(e.type) ? ' fx-motion-only' : '');
      const style = isMotionOnlyEffect(e.type)
        ? ' style="border-color:' + MOTION_ONLY_TILE.border + ';background:' + MOTION_ONLY_TILE.bg + '"'
        : '';
      html += '<button type="button" class="fav-picker-item' + cls + '" data-kind="effect" data-eid="' + e.id + '"' + style + '>' + esc(e.name) + '</button>';
    });
  } else if (tab === 'scenes') {
    S.scenes.forEach((sc) => {
      const item = Favorites.buildScene(sc);
      const cls = Favorites.has(item) ? ' is-fav' : '';
      html += '<button type="button" class="fav-picker-item' + cls + '" data-kind="scene" data-sid="' + sc.id + '">' + esc(sc.name) + '</button>';
    });
  } else if (tab === 'actions') {
    S.touchActions.filter((a) => a.enabled).forEach((a) => {
      const item = Favorites.buildAction(a);
      const cls = Favorites.has(item) ? ' is-fav' : '';
      html += '<button type="button" class="fav-picker-item' + cls + '" data-kind="action" data-aid="' + a.id + '">' + esc(a.label) + '</button>';
    });
  } else if (tab === 'palettes') {
    Object.keys(FX_PALETTE_PRESETS).forEach((key) => {
      if (key === 'custom') return;
      const item = Favorites.buildFxPalette(key);
      const cls = Favorites.has(item) ? ' is-fav' : '';
      html += '<button type="button" class="fav-picker-item' + cls + '" data-kind="fx_palette" data-pal="' + key + '">' + esc(FX_PALETTE_PRESETS[key].label) + '</button>';
    });
  } else if (tab === 'movers') {
    S.moverPresets.forEach((p) => {
      const item = Favorites.buildMoverPreset(p);
      const cls = Favorites.has(item) ? ' is-fav' : '';
      html += '<button type="button" class="fav-picker-item' + cls + '" data-kind="mover_preset" data-pid="' + p.id + '">' + esc(p.name) + '</button>';
    });
  } else if (tab === 'gobos') {
    (S.goboCatalog || []).forEach((entry) => {
      (entry.slots || []).forEach((slot) => {
        const item = Favorites.buildGobo(entry, slot.index);
        if (!item) return;
        const cls = Favorites.has(item) ? ' is-fav' : '';
        const bg = item.color ? ' style="background:' + item.color + '"' : '';
        html += '<button type="button" class="fav-picker-item' + cls + '" data-kind="gobo" data-set="' +
          (entry.gobo_set_id != null ? entry.gobo_set_id : '') + '" data-type="' +
          (entry.fixture_type_id != null ? entry.fixture_type_id : '') + '" data-slot="' + slot.index + '"' + bg + '>' +
          esc(item.label) + '</button>';
      });
    });
  }
  html += '</div>';
  body.innerHTML = html;

  body.querySelectorAll('.fav-picker-item:not(.is-fav)').forEach((el) => {
    el.addEventListener('click', () => {
      let item = null;
      if (el.dataset.kind === 'color') item = Favorites.buildColor(+el.dataset.idx);
      else if (el.dataset.kind === 'effect') item = Favorites.buildEffect(S.effects.find((e) => e.id === +el.dataset.eid));
      else if (el.dataset.kind === 'scene') item = Favorites.buildScene(S.scenes.find((s) => s.id === +el.dataset.sid));
      else if (el.dataset.kind === 'action') item = Favorites.buildAction(S.touchActions.find((a) => a.id === +el.dataset.aid));
      else if (el.dataset.kind === 'fx_palette') item = Favorites.buildFxPalette(el.dataset.pal);
      else if (el.dataset.kind === 'mover_preset') item = Favorites.buildMoverPreset(S.moverPresets.find((p) => p.id === +el.dataset.pid));
      else if (el.dataset.kind === 'gobo') {
        const entry = (S.goboCatalog || []).find((e) => {
          if (el.dataset.set) return e.gobo_set_id === +el.dataset.set;
          if (el.dataset.type) return e.fixture_type_id === +el.dataset.type;
          return false;
        });
        item = Favorites.buildGobo(entry, +el.dataset.slot);
      }
      if (item && Favorites.add(item)) UI.renderFavPicker();
    });
  });
};

UI.openFavAddModal = function () {
  const modal = document.getElementById('favAddModal');
  if (!modal) return;
  UI.renderFavPicker();
  modal.classList.add('open');
};

/* ── Panel navigation ── */
UI.setPanel = function (key) {
  S.activePanel = key;
  if (key !== 'favorites') S.favEditMode = false;
  document.querySelectorAll('.panel-page').forEach((el) => {
    el.classList.toggle('active', el.dataset.panel === key);
  });
  document.querySelectorAll('.panel-nav-btn').forEach((el) => {
    el.classList.toggle('active', el.dataset.panel === key);
  });
  if (key === 'favorites') UI.renderFavorites();
  if (key === 'movers') {
    UI.updateMoversSubPanels();
    UI.renderMovers();
    UI.renderGobos();
  }
};

UI.renderPanelNav = function () {
  const fxRunning = Object.values(S.activeEffectSlots).some(Boolean);
  const sceneActive = S.activeSceneId != null;
  const colorActive = S.selectedColor !== null;
  document.querySelectorAll('.panel-nav-btn').forEach((el) => {
    const p = el.dataset.panel;
    const goboLive = S.activeGoboLabel || Object.keys(S.goboOverrideByFixture || {}).length > 0;
    el.classList.toggle('has-activity',
      (p === 'effects' && fxRunning) ||
      (p === 'scenes' && sceneActive) ||
      (p === 'colors' && colorActive) ||
      (p === 'movers' && goboLive));
  });
};

/* ── Render everything ── */
UI.renderAll = function () {
  UI.renderTopButtons();
  UI.renderActionsGrid();
  UI.renderColorTargets();
  UI.renderColors();
  UI.wireFxPalette();
  UI.renderEffects();
  UI.syncEffectSpeed();
  UI.renderScenes();
  UI.renderMovers();
  UI.renderGobos();
  UI.renderMirror();
  UI.syncMasterDim();
  UI.renderGroupToggles();
  UI.renderGroupDimmers();
  UI.renderFixtureGrid();
  UI.renderFavorites();
  UI.setPanel(S.activePanel);
  UI.renderPanelNav();
};
