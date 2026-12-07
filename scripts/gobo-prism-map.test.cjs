#!/usr/bin/env node
const assert = require('assert');
const {
  prismDmxForGoboApply,
  prismOffDmxForChannel,
  mapPrismChannelDmx,
} = require('../lib/gobo-control');

const MAC_PRISM_CH = {
  type: 'prism',
  ranges: [
    { min: 0, max: 19, label: 'Prism off', type: 'other' },
    { min: 20, max: 79, label: 'Rotating prism CCW', type: 'prism' },
    { min: 150, max: 215, label: 'Prism off', type: 'other' },
  ],
};

assert.strictEqual(prismOffDmxForChannel(MAC_PRISM_CH), 10);
assert.strictEqual(mapPrismChannelDmx(0, MAC_PRISM_CH), 0);
assert.strictEqual(mapPrismChannelDmx(50, MAC_PRISM_CH), 50);
assert.strictEqual(prismDmxForGoboApply({ prism: null }, MAC_PRISM_CH), 10);
assert.strictEqual(prismDmxForGoboApply({}, MAC_PRISM_CH), 10);
assert.strictEqual(prismDmxForGoboApply({ prism: 40 }, MAC_PRISM_CH), 40);

console.log('gobo-prism-map.test.cjs: OK');