'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { resolveMoverLook, writeMoverLook } = require('../lib/mover-look');
const { buildCompanionConfig } = require('../companion/lib/config-builder.cjs');

const star = { label: 'Star', dmx_start: 45, dmx_end: 55, focus: 96, prism: 70, gobo_rotation: 132, color_hex: '#ff8040' };
const head = {
  name: 'Left', universe: 1,
  channels: ['pan', 'tilt', 'gobo', 'prism', 'focus', 'gobo_rotation'].map((type, i) => ({ type, dmx_address: i + 1 })),
  gobo_wheel_map: [{ label: 'Open', dmx_start: 0, dmx_end: 9 }, star],
};

test('linked positions survive a restart; look fields never enter generated movement', t => {
  const dir = mkdtempSync(join(tmpdir(), 'dmx-mover-'));
  process.env.DMX_DATA_DIR = dir;
  process.env.DMX_DB_PATH = join(dir, 'test.db');
  const db = require('../db');
  t.after(() => {
    db.closeDatabase();
    rmSync(dir, { recursive: true, force: true });
  });
  db.init();
  const base = db.createMoverPreset({ name: 'Stage', positions: [{ fixture_id: 1, pan: 55, tilt: 142 }] });
  const draft = { name: 'First dance', source_preset_id: base.id, positions: [{ fixture_id: 1, focus: 0, slot_index: 1, slot_label: 'Star' }] };
  const look = db.createMoverPreset(draft);
  assert.ok(look.id, look.error);
  assert.equal(look.exclude_from_sequence, true);
  assert.ok(db.createMoverPreset({ ...draft, name: 'Bad ID', positions: [{ fixture_id: 2 }] }).error);
  assert.ok(db.createMoverPreset({ ...draft, name: 'Bad focus', positions: [{ fixture_id: 1, focus: 256 }] }).error);
  assert.ok(db.createMoverPreset({ ...draft, name: 'Nested', source_preset_id: look.id }).error);
  assert.ok(db.updateMoverPreset(base.id, { positions: [{ fixture_id: 2, pan: 80, tilt: 0 }] }).error);
  assert.ok(db.deleteMoverPreset(base.id).error);
  db.updateMoverPreset(base.id, { positions: [{ fixture_id: 1, pan: 101, tilt: 0 }] });
  db.updateMoverPreset(look.id, { exclude_from_sequence: false });
  db.closeDatabase();
  db.init();
  const saved = db.getMoverPreset(look.id);
  assert.equal(db.getMoverPreset(saved.source_preset_id).positions[0].pan, 101);
  assert.deepEqual(saved.positions, draft.positions);
  assert.ok(!db.getMoverPresetsForSequence().some(p => p.id === look.id));
  assert.ok(db.deleteMoverPreset(look.id).deleted);
  assert.ok(db.deleteMoverPreset(base.id).deleted);
});

test('resolve slot defaults per fixture, follow reordering, preserve zero and reject stale slots', () => {
  const settings = { slot_index: 1, slot_label: 'Star', focus: 0 };
  const values = resolveMoverLook(head, settings);
  assert.deepEqual(values, { gobo: 50, focus: 0, prism: 70, gobo_rotation: 132, color: { red: 255, green: 128, blue: 64, white: 0 } });
  const other = { ...head, gobo_wheel_map: [{ ...star, dmx_start: 90, dmx_end: 100 }] };
  const second = resolveMoverLook(other, { ...settings, prism: 0, color_hex: '#0000ff' });
  assert.equal(second.gobo, 95);
  assert.equal(second.prism, 0);
  assert.equal(second.color.blue, 255);
  assert.throws(() => resolveMoverLook(head, { slot_index: 3 }), /gobo not found/);
  assert.throws(() => resolveMoverLook(head, { ...settings, slot_label: 'Missing' }), /gobo not found/);
});

test('only selected beam channels are written, including focus without a gobo', () => {
  const output = {
    applyInvert: v => v, mapValueToRange: v => v,
    applyTouchColorToFixture: (updates, fix, color) => { updates[fix.universe][7] = color.red; },
  };
  const updates = { 1: { 1: 80, 2: 120 } };
  writeMoverLook(updates, head, resolveMoverLook(head, { focus: 0 }), output);
  assert.deepEqual(updates[1], { 1: 80, 2: 120, 5: 0 });
  writeMoverLook(updates, head, resolveMoverLook(head, { slot_index: 1 }), output);
  assert.deepEqual(updates[1], { 1: 80, 2: 120, 3: 50, 4: 70, 5: 96, 6: 132, 7: 255 });
});

test('shared hub handler scopes recall, rejects partial looks, holds settings and releases by fixture', () => {
  // Exercise the hub handlers without starting network or DMX workers.
  const server = require('node:fs').readFileSync(require.resolve('../server'), 'utf8');
  const handlers = server.slice(server.indexOf('function resolveMoverPresetFixtureFilter'), server.indexOf("app.post('/api/touch/mover-preset'"));
  const base = { id: 8, name: 'Aim', positions: [1, 2].map(fixture_id => ({ fixture_id, pan: 43, tilt: 56 })) };
  const look = { id: 9, name: 'Look', source_preset_id: 8, positions: [1, 2].map(fixture_id => ({ fixture_id, slot_index: 1 })) };
  const fixtures = { 1: { ...head, id: 1 }, 2: { ...head, id: 2, universe: 2, gobo_wheel_map: [] } };
  const touchOverrides = {
    movementOverrideFixtures: new Set(), moverLooks: new Map(), moverSpeedOverrideFixtures: new Set(),
    moverSpeedOverrideByFixture: new Map(), focusOverrideByFixture: new Map([[1, { dmx_value: 30 }]]),
  };
  const frames = [];
  const hub = {
    ...require('../effects-engine'), resolveMoverLook, writeMoverLook, touchOverrides,
    db: { getMoverPreset: id => id === base.id ? base : look, getGroup: id => id === 5 ? { fixture_ids: [1] } : null },
    normalizeFixtureId: Number, getFixtureChannelMapByIdCached: id => fixtures[id], isFixtureDisabled: () => false,
    dmxOutputEnabled: true, isAnySequencePlaying: () => false, broadcast() {}, buildChannelCtx: () => ({}),
    applyTouchColorToFixture: (out, fix, color) => { out[fix.universe][7] = color.red; },
    mapValueToRange: v => v, applyInvert: v => v, sendChannelUpdates: frame => frames.push(frame),
  };
  require('node:vm').runInNewContext(handlers, hub);
  assert.match(hub.applyMoverPresetHub(9).error, /gobo not found/);
  assert.ok(hub.applyMoverPresetHub(9, { groupId: 999 }).error);
  assert.ok(hub.applyMoverPresetHub(9, { fixtureIds: [] }).error);
  assert.equal(frames.length, 0);
  assert.equal(touchOverrides.movementOverrideFixtures.size, 0);
  assert.ok(hub.applyMoverPresetHub(9, { groupId: 5 }).ok);
  assert.equal(frames[0][1][1], 43);
  assert.equal(frames[0][1][3], 50);
  assert.equal(frames[0][2], undefined);
  const frame = { 1: { 1: 90, 3: 20 } };
  hub.applyActiveMoverLooks(frame);
  assert.equal(frame[1][1], undefined);
  assert.equal(frame[1][3], 50);
  hub.clearMovementOverrideHub({ fixtureIds: [1] });
  assert.equal(touchOverrides.moverLooks.size, 0);
  assert.equal(touchOverrides.focusOverrideByFixture.get(1).dmx_value, 30);
  base.positions[0].pan = 92;
  hub.applyMoverPresetHub(9, { fixtureIds: [1] });
  assert.equal(frames[1][1][1], 92);
  hub.applyMoverPresetHub(8, { fixtureIds: [1] });
  assert.deepEqual({ ...frames[2][1] }, { 1: 92, 2: 56 });
  assert.equal(touchOverrides.moverLooks.size, 0);
});

for (const layout of ['streamdeck15', 'streamdeck-xl']) {
  test(`${layout}: every preset and look is reachable, with clear on every Motion page`, () => {
    const moverPresets = Array.from({ length: 32 }, (_, i) => ({ id: i + 1, name: `Position ${i}` }));
    moverPresets.push({ id: 33, source_preset_id: 1, name: 'Wedding' });
    const { pages } = buildCompanionConfig({ layout, moverPresets });
    const motion = Object.values(pages).filter(p => p.name.startsWith('Motion Presets'));
    assert.ok(motion.length > 1);
    const ids = [];
    for (const page of motion) {
      const actions = Object.values(page.controls).flatMap(row => Object.values(row))
        .map(btn => btn.steps['0'].action_sets.down[0]);
      assert.ok(actions.some(a => a.definitionId === 'clear_movement_override'));
      ids.push(...actions.filter(a => a.definitionId === 'apply_mover_preset').map(a => +a.options.preset_id.value));
    }
    assert.equal(ids[0], 33);
    assert.deepEqual(ids.sort((a, b) => a - b), moverPresets.map(p => p.id));
  });
}
