/**
 * Gobo set JSON export / import (portable wheel libraries).
 */

const FORMAT = 'dmx-controller-gobo-set-export';
const VERSION = 1;

function normSlotExtra(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Math.round(+v);
  if (Number.isNaN(n)) return null;
  return Math.max(0, Math.min(255, n));
}

function sanitizeSlot(s, index) {
  const rawStart = Math.round(+s.dmx_start);
  const rawEnd = Math.round(+(s.dmx_end ?? s.dmx_start));
  if (Number.isNaN(rawStart)) {
    return { error: `Slot ${index + 1}: invalid dmx_start` };
  }
  const dmx_start = Math.max(0, Math.min(255, rawStart));
  const dmx_end = Math.max(0, Math.min(255, Number.isNaN(rawEnd) ? dmx_start : rawEnd));
  return {
    slot: {
      dmx_start: Math.min(dmx_start, dmx_end),
      dmx_end: Math.max(dmx_start, dmx_end),
      label: String(s.label ?? '').trim(),
      image_url: String(s.image_url ?? '').trim(),
      color_hex: String(s.color_hex ?? '').trim(),
      gobo_rotation: normSlotExtra(s.gobo_rotation),
      prism: normSlotExtra(s.prism),
      focus: normSlotExtra(s.focus),
      sort_order: index,
    },
  };
}

function exportGoboSetRecord(set) {
  const slots = (set.slots || []).map((s, i) => {
    const r = sanitizeSlot(s, i);
    return r.slot || r;
  });
  return {
    name: String(set.name || '').trim(),
    notes: set.notes || '',
    manufacturer: set.manufacturer || '',
    model: set.model || '',
    slots,
  };
}

function buildExportPayload(setOrSets) {
  if (Array.isArray(setOrSets)) {
    return {
      _format: FORMAT,
      _version: VERSION,
      exported_at: new Date().toISOString(),
      gobo_sets: setOrSets.map(exportGoboSetRecord),
    };
  }
  return {
    _format: FORMAT,
    _version: VERSION,
    exported_at: new Date().toISOString(),
    gobo_set: exportGoboSetRecord(setOrSets),
  };
}

function exportFilename(name, { all = false } = {}) {
  if (all) return 'gobo-sets-export.json';
  const slug = String(name || 'gobo-set')
    .replace(/[^\w\-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'gobo-set';
  return `${slug}.gobo-set.json`;
}

function parseImportPayload(data) {
  if (!data || typeof data !== 'object') return { error: 'Invalid JSON object' };
  if (data._format !== FORMAT) {
    return { error: `Not a gobo set export (expected _format "${FORMAT}")` };
  }
  const version = +data._version || 0;
  if (version > VERSION) {
    return { error: `Unsupported export version ${version}` };
  }

  let rawSets = [];
  if (data.gobo_set && typeof data.gobo_set === 'object') rawSets = [data.gobo_set];
  else if (Array.isArray(data.gobo_sets)) rawSets = data.gobo_sets;
  else return { error: 'File must contain gobo_set or gobo_sets' };

  const sets = [];
  for (let i = 0; i < rawSets.length; i++) {
    const raw = rawSets[i];
    const name = String(raw?.name || '').trim();
    if (!name) return { error: `Set ${i + 1}: name is required` };
    const slots = [];
    const slotList = Array.isArray(raw.slots) ? raw.slots : [];
    for (let j = 0; j < slotList.length; j++) {
      const parsed = sanitizeSlot(slotList[j], j);
      if (parsed.error) return { error: `${name}: ${parsed.error}` };
      slots.push(parsed.slot);
    }
    sets.push({
      name,
      notes: raw.notes || '',
      manufacturer: raw.manufacturer || '',
      model: raw.model || '',
      slots,
    });
  }
  return { sets };
}

/**
 * @param {object} db — database module (createGoboSet, updateGoboSet, setGoboSetSlots, findGoboSetByName, getGoboSet)
 * @param {object[]} sets — normalized sets from parseImportPayload
 * @param {'replace'|'create'|'skip'} on_name_conflict
 */
function applyGoboSetImport(db, sets, { on_name_conflict = 'replace' } = {}) {
  const results = [];
  for (const set of sets) {
    const existing = db.findGoboSetByName(set.name);
    if (existing && on_name_conflict === 'skip') {
      results.push({ name: set.name, action: 'skipped', id: existing.id, reason: 'name exists' });
      continue;
    }
    if (existing && on_name_conflict === 'replace') {
      db.updateGoboSet(existing.id, {
        name: set.name,
        notes: set.notes,
        manufacturer: set.manufacturer,
        model: set.model,
      });
      db.setGoboSetSlots(existing.id, set.slots);
      results.push({ name: set.name, action: 'updated', id: existing.id, slot_count: set.slots.length });
      continue;
    }

    let importName = set.name;
    if (existing && on_name_conflict === 'create') {
      let n = 2;
      while (db.findGoboSetByName(`${set.name} (import ${n})`)) n += 1;
      importName = `${set.name} (import ${n})`;
    }
    const created = db.createGoboSet({ ...set, name: importName });
    if (created?.error) {
      results.push({ name: set.name, action: 'error', error: created.error });
      continue;
    }
    results.push({
      name: importName,
      action: existing ? 'created_renamed' : 'created',
      id: created.id,
      slot_count: set.slots.length,
    });
  }
  return results;
}

module.exports = {
  FORMAT,
  VERSION,
  buildExportPayload,
  exportFilename,
  parseImportPayload,
  applyGoboSetImport,
};