'use strict';

const {
  colorHexToRgb, resolveGoboDmxFromPayload, resolveGoboExtrasFromPayload, prismDmxForGoboApply,
} = require('./gobo-control');

// A look references a position preset; never snapshot its pan/tilt or the wheel's DMX values.
function validateMoverLook(source, positions) {
  if (!source || source.source_preset_id != null) return 'Choose a saved position, not another look';
  if (!Array.isArray(positions) || !positions.length) return 'Select at least one mover';
  const available = new Set(source.positions.map(p => p.fixture_id));
  for (const pos of positions) {
    if (!available.delete(pos?.fixture_id)) return 'Each mover must appear once in the selected position';
    for (const key of ['focus', 'prism', 'gobo_rotation']) {
      const v = pos[key];
      if (v != null && (!Number.isInteger(v) || v < 0 || v > 255)) return `${key} must be 0–255`;
    }
    if (pos.slot_index != null && (!Number.isInteger(pos.slot_index) || pos.slot_index < 0)) return 'Invalid gobo slot';
    if (pos.slot_label != null && typeof pos.slot_label !== 'string') return 'Invalid gobo label';
    if (pos.color_hex != null && !colorHexToRgb(pos.color_hex)) return 'Invalid look color';
  }
  return null;
}

function resolveMoverLook(fix, settings) {
  let slot;
  let slot_index = settings.slot_index;
  if (slot_index != null) {
    const slots = fix.gobo_wheel_map || [];
    // Follow a named slot if the operator reordered the wheel. Never clamp a missing slot.
    if (settings.slot_label && slots[slot_index]?.label !== settings.slot_label) {
      slot_index = slots.findIndex(s => s.label === settings.slot_label);
    }
    slot = slots[slot_index];
    if (!slot || !fix.channels.some(c => c.type === 'gobo')) {
      throw new Error(`${fix.name}: gobo not found. Reselect the slot in Motion.`);
    }
  }
  const values = resolveGoboExtrasFromPayload(fix, {
    slot_index, focus: settings.focus, prism: settings.prism, gobo_rotation: settings.gobo_rotation,
  });
  if (slot) values.gobo = resolveGoboDmxFromPayload(fix, { slot_index });
  values.color = colorHexToRgb(settings.color_hex || slot?.color_hex);
  return values;
}

function writeMoverLook(updates, fix, values, { applyTouchColorToFixture, mapValueToRange, applyInvert }) {
  if (values.color) applyTouchColorToFixture(updates, fix, values.color);
  const out = updates[fix.universe] ||= {};
  for (const ch of fix.channels) {
    let value;
    switch (ch.type) {
      case 'gobo': case 'gobo_rotation':
        // Wheel slots and rotation bands are already absolute DMX.
        value = values[ch.type];
        break;
      case 'prism':
        if (values.prism == null && values.gobo == null) continue;
        value = prismDmxForGoboApply(values, ch);
        break;
      case 'focus':
        if (values.focus == null) continue;
        value = mapValueToRange(values.focus, ch, 'focus');
        break;
      default: continue;
    }
    if (value != null) out[ch.dmx_address] = applyInvert(value, ch);
  }
}

module.exports = { validateMoverLook, resolveMoverLook, writeMoverLook };
