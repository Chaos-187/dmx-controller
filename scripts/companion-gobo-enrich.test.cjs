#!/usr/bin/env node
const assert = require('assert');
const {
  enrichGoboTriggerPayload,
  fixtureMatchesGoboTarget,
} = require('../lib/gobo-control');

const channelMap = [
  {
    id: 1,
    fixture_type_id: 12,
    resolved_gobo_set_id: 93,
    group_ids: [5],
    channels: [{ type: 'gobo', dmx_address: 10 }],
    gobo_wheel_map: [
      { dmx_start: 0, dmx_end: 8, label: 'Open' },
      { dmx_start: 20, dmx_end: 28, label: 'Star' },
    ],
  },
];

assert.strictEqual(
  fixtureMatchesGoboTarget(channelMap[0], { gobo_set_id: '93' }),
  true,
  'coerce gobo_set_id string',
);

const ok = enrichGoboTriggerPayload(channelMap, { gobo_set_id: 93, slot_index: 1 });
assert.ok(ok.action_data, ok.error);
assert.strictEqual(ok.action_data.dmx_value, 24);
assert.strictEqual(ok.fixture_count, 1);

const bad = enrichGoboTriggerPayload(channelMap, { gobo_set_id: 99, slot_index: 0 });
assert.ok(bad.error);

console.log('companion-gobo-enrich.test.cjs OK');