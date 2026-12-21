/* Thaluxis Touch 3 — thin action layer.
   No DMX is computed here: every control calls a server API and the
   server (same engine as MIDI / OS2L / Companion) drives the DMX output. */
'use strict';

const Actions = {};

/** Fire a server-side action (same engine as MIDI mappings / Companion). */
Actions.trigger = function (actionType, actionData, mode) {
  return post('/api/touch/trigger', {
    action_type: actionType,
    action_data: actionData || {},
    mode: mode || 'on',
    key: 'touch3-' + actionType,
  });
};

/* ── Colors ── */
Actions.colorOn = function (color) {
  const scale = S.colorIntensity / 255;
  const groupId = S.selectedGroup || undefined;
  Actions.trigger('color', {
    red: Math.round(color.r * scale),
    green: Math.round(color.g * scale),
    blue: Math.round(color.b * scale),
    white: (color.r === 255 && color.g === 255 && color.b === 255) ? Math.round(255 * scale) : 0,
    group_id: groupId,
  }, 'on');
};

Actions.colorOff = function () {
  Actions.trigger('color', { red: 0, green: 0, blue: 0, white: 0, group_id: S.selectedGroup || undefined }, 'off');
};

/* ── Atmosphere / show controls ── */
Actions.strobe = (on) => Actions.trigger('strobe', {}, on ? 'on' : 'off');
Actions.smoke = (on) => Actions.trigger('smoke', {}, on ? 'on' : 'off');
Actions.fire = (on) => Actions.trigger('fire', {}, on ? 'on' : 'off');
Actions.fullOn = (on) => Actions.trigger('full_on', {}, on ? 'on' : 'off');
Actions.stopEverything = () => Actions.trigger('stop_all_effects', {}, 'on');

/* ── Output / blackout ── */
Actions.toggleOutput = function () {
  S.outputEnabled = !S.outputEnabled;
  post('/api/dmx/output', { enabled: S.outputEnabled });
};

Actions.setBlackout = function (active) {
  S.blackoutActive = active;
  post('/api/touch/blackout-hold', { active });
  if (active) {
    S.activeEffectSlots = {};
    S.activeSceneId = null;
    S.selectedColor = null;
    UI.renderEffects();
    UI.renderScenes();
    UI.renderColors();
    UI.renderActionsGrid();
    UI.renderPanelNav();
  }
};

/* ── Dimmers / speed ── */
Actions.setMasterDimmer = function (v) {
  S.masterDim = v;
  post('/api/touch/master-dimmer', { value: v });
};

Actions.setGroupDimmer = function (groupId, v) {
  S.groupDimmer[groupId] = v;
  post('/api/touch/group-dimmer', { groupId, value: v });
};

Actions.setEffectSpeed = function (speed) {
  post('/api/touch/effect-speed', { value: speed });
};

/* ── Fixtures ── */
Actions.setFixtureEnabled = function (id, enabled) {
  S.fixtureEnabled[id] = enabled;
  post('/api/touch/fixture-disable', { fixtureId: id, disabled: !enabled });
};

/* ── Effects ── */
Actions.applyFxPalettePreset = function (key) {
  const preset = FX_PALETTE_PRESETS[key];
  if (!preset) return;
  S.fxPalettePreset = key;
  if (preset.mode === 'hsl') {
    S.fxPaletteMode = 'hsl';
  } else {
    S.fxPaletteMode = 'palette';
    if (preset.colors) S.fxPaletteColors = preset.colors.slice(0, 4);
  }
  Actions.pushFxPaletteParams();
  UI.renderFxPalette();
};

let _fxPalDebounce = null;
Actions.pushFxPaletteParams = function () {
  clearTimeout(_fxPalDebounce);
  _fxPalDebounce = setTimeout(async () => {
    const payload = getFxPaletteParams();
    for (const slot of ['color', 'motion', 'multicell', 'rig', 'sound', 'mirror']) {
      if (!S.activeEffectSlots[slot]) continue;
      await post('/api/effects/params', { slot, effect_params: payload });
    }
  }, 80);
};

Actions.toggleEffect = function (effectId, effectType) {
  const effect = S.effects.find((e) => e.id === effectId) || { id: effectId, type: effectType };
  const slot = effectSlot(effectType);
  if (S.activeEffectSlots[slot] === effectId) {
    post('/api/effects/stop', { slot });
    delete S.activeEffectSlots[slot];
  } else {
    post('/api/effects/run', {
      effectId,
      fixtureIds: getEffectFixtureIds(effect),
      effect_params: getFxPaletteParams(),
    });
    S.activeEffectSlots[slot] = effectId;
  }
};

Actions.stopAllEffects = function () {
  post('/api/effects/stop', {});
  S.activeEffectSlots = {};
};

/* ── Movers (server computes the channel values) ── */
Actions.applyMoverPreset = async function (presetId, fixtureIds) {
  const response = await post('/api/touch/mover-preset', { presetId, fixtureIds });
  if (!response?.ok) {
    const data = await response?.json().catch(() => null);
    UI.showToast(data?.error || 'Could not recall mover preset');
  }
  return response;
};

Actions.sendMoverPosition = function (fixtureIds, opts = {}) {
  const body = { fixtureIds };
  if (opts.pan !== undefined && opts.pan !== null) body.pan = opts.pan;
  if (opts.tilt !== undefined && opts.tilt !== null) body.tilt = opts.tilt;
  if (opts.speed !== undefined && opts.speed !== null) body.speed = opts.speed;
  return post('/api/touch/mover-position', body);
};

Actions.clearMovementOverride = function (fixtureIds) {
  return post('/api/touch/movement-override', { fixtureIds, active: false });
};

Actions.setFocusOverride = function (fixtureIds, value) {
  return post('/api/touch/focus', { fixture_ids: fixtureIds, value: Math.round(value), persist: true });
};

Actions.clearFocusOverride = function (fixtureIds) {
  const body = fixtureIds && fixtureIds.length ? { fixture_ids: fixtureIds } : {};
  return post('/api/touch/focus-clear', body);
};

function _goboColorPayload() {
  if (!S.goboApplyColor || S.selectedColor == null) return undefined;
  const c = COLORS[S.selectedColor];
  if (!c) return undefined;
  const scale = S.colorIntensity / 255;
  return {
    red: Math.round(c.r * scale),
    green: Math.round(c.g * scale),
    blue: Math.round(c.b * scale),
    white: (c.r === 255 && c.g === 255 && c.b === 255) ? Math.round(255 * scale) : 0,
  };
}

/** Slot color from Config → Gobo Sets beats Touch Colors fallback. */
function _goboSlotColor(entry, slotIndex) {
  const slot = entry?.slots?.[slotIndex];
  if (!slot) return undefined;
  if (slot.color && (slot.color.red || slot.color.green || slot.color.blue || slot.color.white)) {
    return { ...slot.color };
  }
  if (slot.color_hex) {
    let h = String(slot.color_hex).trim();
    if (h.length === 6 && h[0] !== '#') h = '#' + h;
    const m = /^#([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})$/.exec(h);
    if (m) {
      const red = parseInt(m[1], 16);
      const green = parseInt(m[2], 16);
      const blue = parseInt(m[3], 16);
      return { red, green, blue, white: red === 255 && green === 255 && blue === 255 ? 255 : 0 };
    }
  }
  return undefined;
}

function _resolveGoboApplyColor(entry, slotIndex) {
  return _goboSlotColor(entry, slotIndex) || _goboColorPayload();
}

function _fixtureOnGoboCatalogEntry(f, entry) {
  if (!entry || !f) return false;
  if (Array.isArray(entry.fixture_ids) && entry.fixture_ids.some((id) => id === f.id || id === Number(f.id))) {
    return (f.channels || []).some((c) => c.type === 'gobo');
  }
  if (entry.gobo_set_id != null && f.resolved_gobo_set_id === +entry.gobo_set_id) {
    return (f.channels || []).some((c) => c.type === 'gobo');
  }
  if (entry.fixture_type_id != null && f.fixture_type_id === +entry.fixture_type_id) {
    return (f.channels || []).some((c) => c.type === 'gobo');
  }
  return false;
}

/** Resolve many-to-many gobo targets from Gobos modal selection (not Colors tab). */
function _goboTouchTargetFields(entry) {
  const hasGroups = S.goboTargetGroupIds && S.goboTargetGroupIds.size > 0;
  const focusId = S.goboFocusFixtureId != null ? Number(S.goboFocusFixtureId) : null;
  const base = {};
  if (entry?.gobo_set_id != null) base.gobo_set_id = entry.gobo_set_id;
  else if (entry?.fixture_type_id != null) base.fixture_type_id = entry.fixture_type_id;

  if (!hasGroups && focusId == null) return { ...base, fixture_ids: [] };

  const wheelIds = new Set((entry?.fixture_ids || []).map((id) => Number(id)));
  const resolved = new Set();
  if (focusId != null && wheelIds.has(focusId)) resolved.add(focusId);
  if (hasGroups) {
    for (const f of getEnabledFixtures(S.fixtures || [])) {
      if (!wheelIds.has(Number(f.id))) continue;
      const inGroup = (f.group_ids || []).some((gid) => S.goboTargetGroupIds.has(gid));
      if (inGroup) resolved.add(Number(f.id));
    }
  }
  if (resolved.size === 0) return { ...base, fixture_ids: [] };
  return { ...base, fixture_ids: [...resolved] };
}

Actions.applyGobo = function (goboSetId, slotIndex) {
  const entry = (S.goboCatalog || []).find((e) => e.gobo_set_id === +goboSetId);
  const body = {
    slot_index: slotIndex,
    ..._goboTouchTargetFields(entry || { gobo_set_id: goboSetId }),
    ...(entry ? _goboSlotExtrasBody(entry, slotIndex) : {}),
  };
  if (!body.gobo_set_id) body.gobo_set_id = goboSetId;
  const color = _goboColorPayload();
  if (color) body.color = color;
  return post('/api/touch/gobo', body);
};

function _goboSlotExtrasBody(entry, slotIndex) {
  const slot = entry?.slots?.[slotIndex];
  if (!slot) return {};
  return {
    gobo_rotation: slot.gobo_rotation,
    prism: slot.prism,
    focus: slot.focus,
    _inlineExtras: true,
  };
}

Actions.applyGoboCatalogEntry = function (entry, slotIndex) {
  if (!entry) return;
  const target = _goboTouchTargetFields(entry);
  if (Array.isArray(target.fixture_ids) && target.fixture_ids.length === 0) return;
  const base = {
    slot_index: slotIndex,
    ...target,
    ..._goboSlotExtrasBody(entry, slotIndex),
  };
  const color = _resolveGoboApplyColor(entry, slotIndex);
  if (color) base.color = color;
  if (entry.gobo_set_id != null) {
    return post('/api/touch/gobo', { ...base, gobo_set_id: entry.gobo_set_id });
  }
  if (entry.fixture_type_id != null) {
    return post('/api/touch/gobo', { ...base, fixture_type_id: entry.fixture_type_id });
  }
};

Actions.clearGobo = function () {
  S.activeGoboLabel = null;
  return post('/api/touch/gobo-clear', {});
};

/** ♥ Favorite — apply gobo only to fixtures saved on the favorite (same wheel / selection). */
Actions.applyGoboFavorite = function (payload) {
  if (!payload || payload.slot_index == null) return Promise.resolve();
  const entry = (S.goboCatalog || []).find((e) => {
    if (payload.gobo_set_id != null && e.gobo_set_id === +payload.gobo_set_id) return true;
    if (payload.fixture_type_id != null && e.fixture_type_id === +payload.fixture_type_id) return true;
    return false;
  });
  const fixture_ids = Array.isArray(payload.fixture_ids)
    ? payload.fixture_ids.map((id) => Number(id)).filter((id) => Number.isFinite(id))
    : [];
  if (!fixture_ids.length) return Promise.resolve();
  const body = {
    slot_index: payload.slot_index,
    fixture_ids,
  };
  if (payload.gobo_set_id != null) body.gobo_set_id = +payload.gobo_set_id;
  else if (payload.fixture_type_id != null) body.fixture_type_id = +payload.fixture_type_id;
  if (payload.use_slot_color !== false && entry) {
    const color = _goboSlotColor(entry, payload.slot_index);
    if (color) body.color = color;
    else if (S.goboApplyColor) {
      const fallback = _goboColorPayload();
      if (fallback) body.color = fallback;
    }
  }
  return post('/api/touch/gobo', body);
};

/** Mirror ball motor: cw | ccw | stop (hold buttons send stop on release). */
Actions.mirrorMotor = function (direction, fixtureIds) {
  const ids = fixtureIds && fixtureIds.length
    ? fixtureIds
    : getEnabledFixtures(getMirrorBallFixtures()).map((f) => f.id);
  return post('/api/touch/mirror-motor', { direction, fixtureIds: ids, group_id: S.selectedGroup || undefined });
};

/* ── Scenes ── */
Actions.activateScene = function (id) {
  S.activeSceneId = id;
  return post('/api/scenes/' + id + '/activate');
};

Actions.deactivateScene = function () {
  S.activeSceneId = null;
  return post('/api/scenes/deactivate');
};

/* ── Touch-action board (configured in Config → Touch Actions) ── */
Actions.executeTouchAction = function (action, on) {
  const data = action.action_data || {};
  switch (action.action_type) {
    case 'color':
      if (on) {
        Actions.trigger('color', {
          red: data.red || 0, green: data.green || 0, blue: data.blue || 0, white: data.white || 0,
        }, 'on');
      } else {
        Actions.trigger('color', { red: 0, green: 0, blue: 0, white: 0 }, 'off');
      }
      break;
    case 'quick_action':
      Actions.runQuickAction(data.action, on);
      break;
    case 'mover_preset':
      if (on) {
        const id = data.preset_id ?? S.moverPresets[data.preset_index]?.id;
        if (id) Actions.applyMoverPreset(id, getMoverFixtures().map((f) => f.id));
      }
      break;
    case 'effect':
      if (data.effect_id) Actions.toggleEffect(data.effect_id, (S.effects.find((e) => e.id === data.effect_id) || {}).type);
      break;
    case 'strobe':
      Actions.strobe(on);
      break;
    case 'smoke':
    case 'haze':
      Actions.smoke(on);
      break;
    case 'fire':
      Actions.fire(on);
      break;
    case 'blackout':
      Actions.setBlackout(!!on);
      UI.renderTopButtons();
      break;
    case 'master_dimmer':
      if (on && data.value !== undefined) {
        Actions.setMasterDimmer(data.value);
        UI.syncMasterDim();
      }
      break;
    case 'gobo':
      if (on && data.slot_index != null) {
        if (data.gobo_set_id != null) Actions.applyGobo(+data.gobo_set_id, +data.slot_index);
        else if (data.fixture_type_id != null) {
          post('/api/touch/gobo', {
            fixture_type_id: +data.fixture_type_id,
            slot_index: +data.slot_index,
            group_id: S.selectedGroup || undefined,
          });
        }
      }
      break;
    case 'gobo_clear':
      if (on) Actions.clearGobo();
      break;
    case 'scene':
      // Handled by the scene toggle logic in the grid renderer
      break;
  }
};

/** Legacy quick-action names used by the touch-action board. */
Actions.runQuickAction = function (name, on) {
  switch (name) {
    case 'fullWhite':
      Actions.trigger('color', { red: 255, green: 255, blue: 255, white: 255 }, on ? 'on' : 'off');
      break;
    case 'fullColor':
      if (on) {
        if (S.selectedColor === null) S.selectedColor = 0;
        Actions.colorOn(COLORS[S.selectedColor]);
      } else {
        Actions.colorOff();
      }
      break;
    case 'dimWarm':
      Actions.trigger('color', { red: 180, green: 100, blue: 40, white: 80 }, on ? 'on' : 'off');
      break;
    case 'uvMode':
      Actions.trigger('color', { red: 120, green: 0, blue: 255, white: 0 }, on ? 'on' : 'off');
      break;
    case 'strobe':
      Actions.strobe(on);
      break;
    case 'allOff':
      if (on) Actions.stopEverything();
      break;
  }
};
