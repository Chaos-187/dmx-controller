/**
 * Gobo wheel helpers — resolve DMX values and match fixtures for overrides.
 */

function goboSlotCenter(slot) {
  if (!slot) return null;
  const lo = Math.max(0, Math.min(255, +slot.dmx_start || 0));
  const hi = Math.max(0, Math.min(255, +slot.dmx_end ?? lo));
  return Math.round((lo + hi) / 2);
}

function clampOptionalDmx(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Math.round(+v);
  if (Number.isNaN(n)) return null;
  return Math.max(0, Math.min(255, n));
}

/**
 * Optional per-slot gobo_rotation / prism DMX from payload or wheel map slot.
 */
function resolveGoboExtrasFromPayload(fix, payload) {
  const out = { gobo_rotation: null, prism: null, focus: null };
  if (!payload || typeof payload !== 'object') return out;
  if (payload.gobo_rotation != null && payload.gobo_rotation !== '') {
    out.gobo_rotation = clampOptionalDmx(payload.gobo_rotation);
  }
  if (payload.prism != null && payload.prism !== '') {
    out.prism = clampOptionalDmx(payload.prism);
  }
  if (payload.focus != null && payload.focus !== '') {
    out.focus = clampOptionalDmx(payload.focus);
  }
  const map = fix?.gobo_wheel_map;
  if (!map?.length) return out;
  let slot = null;
  if (payload.slot_index != null && payload.slot_index !== '') {
    const idx = Math.max(0, Math.min(map.length - 1, Math.round(+payload.slot_index)));
    slot = map[idx];
  } else if (payload.slot_label) {
    const label = String(payload.slot_label).trim().toLowerCase();
    slot = map.find((s) => String(s.label || '').trim().toLowerCase() === label);
  }
  if (slot && !payload._inlineExtras) {
    if (out.gobo_rotation == null) out.gobo_rotation = clampOptionalDmx(slot.gobo_rotation);
    if (out.prism == null) out.prism = clampOptionalDmx(slot.prism);
    if (out.focus == null) out.focus = clampOptionalDmx(slot.focus);
  }
  return out;
}

/** DMX in the fixture’s “prism off” band (MAC 250 Krypton: 0–19 and 150–215). */
function prismOffDmxForChannel(ch) {
  if (!ch?.ranges?.length) return 0;
  const offs = ch.ranges.filter((r) => /\bprism\s*off\b/i.test(r.label || ''));
  if (offs.length) {
    const band = offs.find((r) => r.min <= 19) || offs[0];
    return Math.round((band.min + band.max) / 2);
  }
  const low = ch.ranges.find((r) => r.type === 'other' && r.max <= 19);
  if (low) return Math.round((low.min + low.max) / 2);
  return 0;
}

/**
 * Map logical / absolute intent to prism channel DMX.
 * Avoids mapping “0” into the first rotating-prism range (20+ on MAC Krypton).
 */
function mapPrismChannelDmx(value, ch) {
  if (value == null || value === '') return prismOffDmxForChannel(ch);
  const v = Math.max(0, Math.min(255, Math.round(+value)));
  if (!ch?.ranges?.length) return v;
  if (ch.ranges.some((r) => v >= r.min && v <= r.max)) return v;
  const rot = ch.ranges.find((r) => r.type === 'prism');
  if (rot) return Math.round(rot.min + (v / 255) * (rot.max - rot.min));
  return v;
}

/** Prism DMX when applying a gobo slot; cleared slot → prism off band, not logical 0. */
function prismDmxForGoboApply(extras, prismCh) {
  if (extras?.prism != null && extras.prism !== '') {
    return mapPrismChannelDmx(clampOptionalDmx(extras.prism), prismCh);
  }
  return prismOffDmxForChannel(prismCh);
}

function fixtureHasGobo(fix) {
  return !!(fix?.channels?.some((c) => c.type === 'gobo'));
}

/** Parse #RRGGBB → { red, green, blue, white } or null. */
function colorHexToRgb(hex) {
  if (!hex || typeof hex !== 'string') return null;
  let h = hex.trim();
  if (h.length === 6 && h[0] !== '#') h = `#${h}`;
  const m = /^#([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})$/.exec(h);
  if (!m) return null;
  const red = parseInt(m[1], 16);
  const green = parseInt(m[2], 16);
  const blue = parseInt(m[3], 16);
  const white = red === 255 && green === 255 && blue === 255 ? 255 : 0;
  return { red, green, blue, white };
}

/**
 * @param {object} fix
 * @param {{ group_id?: number, fixture_type_id?: number, gobo_set_id?: number, fixture_ids?: number[] }} target
 */
function fixtureMatchesGoboTarget(fix, target) {
  if (!fixtureHasGobo(fix)) return false;
  const ids = target.fixture_ids;
  if (Array.isArray(ids)) {
    if (ids.length === 0) return false;
    return ids.some((id) => id === fix.id || id === Number(fix.id));
  }
  if (target.gobo_set_id != null) {
    if (+fix.resolved_gobo_set_id !== +target.gobo_set_id) return false;
  } else if (target.fixture_type_id != null && +fix.fixture_type_id !== +target.fixture_type_id) {
    return false;
  }
  if (target.group_id != null && !(fix.group_ids || []).some((g) => +g === +target.group_id)) return false;
  return true;
}

/**
 * Resolve DMX for a gobo slot from action payload or fixture's resolved wheel map.
 */
/** Wheel slot used when clearing a live gobo override (Open label, else first slot). */
function findGoboOpenSlot(fix) {
  const map = fix?.gobo_wheel_map;
  if (!map?.length) return null;
  const labeled = map.find((s) => /\bopen\b/i.test(String(s.label || '').trim()));
  return labeled || map[0];
}

function resolveGoboClearDmxForFixture(fix) {
  const slot = findGoboOpenSlot(fix);
  if (slot) return goboSlotCenter(slot);
  return 0;
}

/** Prism off + open-slot rotation/focus when releasing a gobo latch. */
function resolveGoboClearExtrasForFixture(fix) {
  const map = fix?.gobo_wheel_map || [];
  const slot = findGoboOpenSlot(fix);
  const slotIndex = slot && map.length ? Math.max(0, map.indexOf(slot)) : 0;
  return resolveGoboExtrasFromPayload(fix, { slot_index: slotIndex });
}

function resolveGoboDmxFromPayload(fix, payload) {
  if (payload.dmx_value != null && payload.dmx_value !== '') {
    return Math.max(0, Math.min(255, Math.round(+payload.dmx_value)));
  }
  const direct = payload.dmx_start != null ? Math.round(+payload.dmx_start) : null;
  if (direct != null && !Number.isNaN(direct)) return Math.max(0, Math.min(255, direct));

  const map = fix.gobo_wheel_map;
  if (!map?.length) return null;

  if (payload.slot_index != null && payload.slot_index !== '') {
    const idx = Math.max(0, Math.min(map.length - 1, Math.round(+payload.slot_index)));
    return goboSlotCenter(map[idx]);
  }
  if (payload.slot_label) {
    const label = String(payload.slot_label).trim().toLowerCase();
    const slot = map.find((s) => String(s.label || '').trim().toLowerCase() === label);
    if (slot) return goboSlotCenter(slot);
  }
  return null;
}

/**
 * Build catalog rows for touch / companion (gobo sets in use on the rig).
 */
function buildGoboCatalog(db) {
  const slotMaps = db.getAllGoboSetSlotMaps();
  const setsById = Object.fromEntries(db.getGoboSets().map((s) => [s.id, s]));
  const channelMap = db.getFixtureChannelMap();
  const bySet = new Map();

  for (const fix of channelMap) {
    if (!fixtureHasGobo(fix)) continue;
    const map = fix.gobo_wheel_map;
    if (!map?.length) continue;
    const key = fix.resolved_gobo_set_id
      ? `s:${fix.resolved_gobo_set_id}`
      : `t:${fix.fixture_type_id}`;
    if (!bySet.has(key)) {
      bySet.set(key, { fixture_ids: [], type_ids: new Set(), wheel_map: map });
    }
    const row = bySet.get(key);
    row.fixture_ids.push(fix.id);
    row.type_ids.add(fix.fixture_type_id);
    if (!row.wheel_map?.length) row.wheel_map = map;
  }

  const out = [];
  for (const [key, meta] of bySet) {
    const typeIds = [...meta.type_ids];
  const isSet = key.startsWith('s:');
    const setId = isSet ? +key.slice(2) : null;
    const typeId = isSet ? (typeIds.length === 1 ? typeIds[0] : null) : +key.slice(2);
    const set = setId ? setsById[setId] : null;
    const slots = (setId && slotMaps[setId]?.length) ? slotMaps[setId] : (meta.wheel_map || []);
    if (!slots.length) continue;
    const typeName = channelMap.find((f) => f.fixture_type_id === typeId)?.type_name;
    out.push({
      gobo_set_id: setId,
      name: set?.name || typeName || (typeId ? `Type ${typeId}` : `Gobo set ${setId}`),
      type_name: set?.name || typeName || `Gobo set ${setId || typeId}`,
      fixture_type_id: typeId,
      slots: slots.map((s, i) => {
        const color = colorHexToRgb(s.color_hex);
        return {
          index: i,
          dmx_start: s.dmx_start,
          dmx_end: s.dmx_end,
          dmx_value: goboSlotCenter(s),
          label: s.label || `Slot ${i + 1}`,
          image_url: s.image_url || '',
          color_hex: s.color_hex || '',
          gobo_rotation: clampOptionalDmx(s.gobo_rotation),
          prism: clampOptionalDmx(s.prism),
          focus: clampOptionalDmx(s.focus),
          color: color || null,
        };
      }),
      fixture_ids: meta.fixture_ids,
    });
  }
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

/**
 * Resolve touch/companion gobo body → action_data for triggerAction (target + dmx + slot extras).
 * @param {object[]} channelMap
 * @param {object} raw
 * @returns {{ action_data?: object, error?: string, fixture_count?: number }}
 */
function enrichGoboTriggerPayload(channelMap, raw) {
  const body = raw && typeof raw === 'object' ? raw : {};
  const target = {
    gobo_set_id: body.gobo_set_id != null ? +body.gobo_set_id : undefined,
    fixture_type_id: body.fixture_type_id != null ? +body.fixture_type_id : undefined,
    group_id: body.group_id != null && body.group_id !== '' ? +body.group_id : undefined,
    fixture_ids: Array.isArray(body.fixture_ids) ? body.fixture_ids.map((id) => +id) : undefined,
  };
  if (target.gobo_set_id == null && target.fixture_type_id == null && !target.fixture_ids?.length) {
    return { error: 'gobo_set_id, fixture_type_id, or fixture_ids required' };
  }
  const sampleFix = (channelMap || []).find((f) => fixtureMatchesGoboTarget(f, target));
  if (!sampleFix) {
    return { error: 'No matching fixtures with a gobo channel for this gobo set or fixture type' };
  }
  const slot_index = body.slot_index != null && body.slot_index !== '' ? +body.slot_index : undefined;
  const payload = {
    slot_index,
    dmx_start: body.dmx_start,
    dmx_value: body.dmx_value,
    slot_label: body.slot_label,
    gobo_rotation: body.gobo_rotation,
    prism: body.prism,
    focus: body.focus,
    _inlineExtras: body._inlineExtras === true,
  };
  const resolvedDmx = resolveGoboDmxFromPayload(sampleFix, payload);
  if (resolvedDmx == null) {
    return { error: 'Could not resolve gobo DMX — check slot index and gobo wheel map' };
  }
  let color = body.color && typeof body.color === 'object' ? body.color : null;
  if (!color && slot_index != null && sampleFix.gobo_wheel_map?.[slot_index]?.color_hex) {
    color = colorHexToRgb(sampleFix.gobo_wheel_map[slot_index].color_hex);
  }
  const extras = resolveGoboExtrasFromPayload(sampleFix, {
    ...payload,
    slot_index,
    dmx_value: resolvedDmx,
  });
  const fixture_count = channelMap.filter((f) => fixtureMatchesGoboTarget(f, target)).length;
  return {
    action_data: {
      ...target,
      dmx_value: resolvedDmx,
      slot_index,
      slot_label: body.slot_label || sampleFix.gobo_wheel_map?.[slot_index]?.label,
      gobo_rotation: extras.gobo_rotation,
      prism: extras.prism,
      focus: extras.focus,
      color: color || undefined,
    },
    fixture_count,
  };
}

module.exports = {
  goboSlotCenter,
  clampOptionalDmx,
  colorHexToRgb,
  fixtureHasGobo,
  fixtureMatchesGoboTarget,
  findGoboOpenSlot,
  resolveGoboClearDmxForFixture,
  resolveGoboClearExtrasForFixture,
  resolveGoboDmxFromPayload,
  resolveGoboExtrasFromPayload,
  prismOffDmxForChannel,
  mapPrismChannelDmx,
  prismDmxForGoboApply,
  buildGoboCatalog,
  enrichGoboTriggerPayload,
};