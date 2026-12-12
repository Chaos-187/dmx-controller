#!/usr/bin/env node
const assert = require('assert');
const { buildCompanionConfig, goboPageKey, chunkGoboSlots } = require('../companion/lib/config-builder.cjs');

const sampleCatalog = [{
  gobo_set_id: 7,
  fixture_type_id: 12,
  name: 'Test Wheel',
  slots: [
    { index: 0, label: 'Open', color_hex: '#ffffff' },
    { index: 1, label: 'Star', color_hex: '#4488ff' },
  ],
}];

assert.strictEqual(goboPageKey(sampleCatalog[0]), 'Gobo:s:7');
assert.deepStrictEqual(chunkGoboSlots(sampleCatalog[0].slots, 5, 3), [sampleCatalog[0].slots]);

const cfg = buildCompanionConfig({
  layout: 'streamdeck15',
  host: '127.0.0.1',
  port: 80,
  effects: [],
  midiMappings: [],
  fixtures: [],
  scenes: [],
  goboCatalog: sampleCatalog,
});

const names = Object.values(cfg.pages).map((p) => p.name);
assert.ok(names.includes('Gobos'), 'hub page');
assert.ok(names.some((n) => n.startsWith('Gobos · Test Wheel')), 'set page');

const hub = Object.values(cfg.pages).find((p) => p.name === 'Gobos');
const firstBtn = hub.controls['0']?.['0'];
assert.ok(firstBtn, 'hub has a button');
assert.strictEqual(firstBtn.steps['0'].action_sets.down[0].definitionId, 'set_page');

const setPage = Object.values(cfg.pages).find((p) => p.name === 'Gobos · Test Wheel');
const slotBtn = setPage.controls['0']?.['0'];
assert.strictEqual(slotBtn.steps['0'].action_sets.down[0].definitionId, 'set_gobo');
assert.strictEqual(
  slotBtn.steps['0'].action_sets.down[0].options.gobo_set_id.value,
  7,
);
assert.strictEqual(slotBtn.steps['0'].action_sets.down[0].options.fixture_type_id.value, '0');
assert.strictEqual(slotBtn.steps['0'].action_sets.down[0].options.group_id.value, '');

console.log('companion-config-gobos.test.cjs OK');