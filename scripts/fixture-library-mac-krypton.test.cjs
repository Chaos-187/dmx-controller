#!/usr/bin/env node
/**
 * Smoke test: MAC 250 Krypton channel naming → internal types (manual pp.27–33).
 */
const assert = require('assert');
const { convertOflMode } = require('../fixture-library');
const { moverPanTiltSpeedSliderToDmx, findMoverSpeedChannel } = require('../effects-engine');

const MAC_CH16_RANGES = [
  { min: 0, max: 2, label: 'Tracking fast', type: 'other' },
  { min: 3, max: 245, label: 'Pan/tilt speed fast→slow', type: 'speed' },
  { min: 252, max: 255, label: 'Blackout while moving', type: 'other' },
];
const macSpeedCh = { type: 'speed', name: 'Pan/Tilt Speed', ranges: MAC_CH16_RANGES };
assert.strictEqual(moverPanTiltSpeedSliderToDmx(0, macSpeedCh), 3);
assert.strictEqual(moverPanTiltSpeedSliderToDmx(255, macSpeedCh), 245);
assert(moverPanTiltSpeedSliderToDmx(128, macSpeedCh) > 100);
assert(moverPanTiltSpeedSliderToDmx(128, macSpeedCh) < 150);
assert.strictEqual(findMoverSpeedChannel([{ type: 'fixture_speed' }, macSpeedCh]).dmx_address, undefined);

const kryptonOfl = {
  manufacturerKey: 'martin',
  name: 'Mac 250 Krypton',
  wheels: {
    'Color Wheel': {
      slots: [{ type: 'Open' }, { type: 'Color', name: 'CTB', colors: ['#0000ff'] }],
    },
    'Gobo Wheel': {
      slots: [{ type: 'Open' }, { type: 'Gobo', name: 'Gobo 1' }],
    },
  },
  availableChannels: {
    'Shutter / Maintenance': {
      capabilities: [
        { dmxRange: [0, 19], type: 'ShutterStrobe', shutterEffect: 'Closed' },
        { dmxRange: [20, 49], type: 'ShutterStrobe', shutterEffect: 'Open' },
        { dmxRange: [208, 217], type: 'Maintenance', comment: 'Reset (hold 5s)' },
        { dmxRange: [228, 237], type: 'Maintenance', comment: 'Lamp on (hold 2s)' },
        { dmxRange: [248, 255], type: 'Maintenance', comment: 'Lamp off (hold 2s)' },
      ],
    },
    Dimmer: {
      fineChannelAliases: ['Dimmer fine'],
      defaultValue: 32768,
      capability: { dmxRange: [0, 255], type: 'Intensity' },
    },
    'Dimmer fine': { capability: { dmxRange: [0, 255], type: 'Generic' } },
    'Color Wheel': {
      fineChannelAliases: ['Color Wheel fine'],
      capabilities: [{ dmxRange: [0, 255], type: 'WheelSlot', wheel: 'Color Wheel', slotNumber: 1 }],
    },
    'Color Wheel fine': { capability: { dmxRange: [0, 255], type: 'Generic' } },
    'Gobo Wheel': {
      capabilities: [{ dmxRange: [0, 4], type: 'WheelSlot', wheel: 'Gobo Wheel', slotNumber: 1 }],
    },
    'Gobo Rotation': {
      fineChannelAliases: ['Gobo Rotation fine'],
      capability: { dmxRange: [0, 255], type: 'WheelSlotRotation' },
    },
    'Gobo Rotation fine': { capability: { dmxRange: [0, 255], type: 'Generic' } },
    Focus: {
      fineChannelAliases: ['Focus fine'],
      capability: { dmxRange: [0, 255], type: 'Focus' },
    },
    'Focus fine': { capability: { dmxRange: [0, 255], type: 'Generic' } },
    'Prism / Macros': {
      capabilities: [
        { dmxRange: [0, 19], type: 'Prism', comment: 'No prism' },
        { dmxRange: [216, 220], type: 'Effect', effectName: 'Macro 1' },
      ],
    },
    Pan: { fineChannelAliases: ['Pan fine'], capability: { dmxRange: [0, 255], type: 'Pan' } },
    'Pan fine': { capability: { dmxRange: [0, 255], type: 'Generic' } },
    Tilt: { fineChannelAliases: ['Tilt fine'], capability: { dmxRange: [0, 255], type: 'Tilt' } },
    'Tilt fine': { capability: { dmxRange: [0, 255], type: 'Generic' } },
    'Pan/Tilt Speed': {
      capabilities: [{ dmxRange: [0, 255], type: 'PanTiltSpeed' }],
    },
    'Dimmer/Focus/Color/Gobo/Prism Speed': {
      capabilities: [{ dmxRange: [0, 255], type: 'EffectSpeed' }],
    },
  },
};

const mode = {
  name: '16bit',
  shortName: '16',
  channels: [
    'Shutter / Maintenance',
    'Dimmer',
    'Dimmer fine',
    'Color Wheel',
    'Gobo Wheel',
    'Gobo Rotation',
    'Gobo Rotation fine',
    'Focus',
    'Prism / Macros',
    'Pan',
    'Pan fine',
    'Tilt',
    'Tilt fine',
    'Pan/Tilt Speed',
    'Dimmer/Focus/Color/Gobo/Prism Speed',
  ],
};

const converted = convertOflMode(kryptonOfl, mode);
const types = converted.channels.map((c) => c.type);
assert.deepStrictEqual(types, [
  'strobe',
  'dimmer',
  'dimmer_fine',
  'color_wheel',
  'gobo',
  'gobo_rotation',
  'gobo_rotation_fine',
  'focus',
  'prism',
  'pan',
  'pan_fine',
  'tilt',
  'tilt_fine',
  'speed',
  'fixture_speed',
]);

const shutter = converted.channels[0];
assert(shutter.ranges.some((r) => r.type === 'shutter_open'));
assert(shutter.ranges.some((r) => r.type === 'lamp_on'));

console.log('fixture-library-mac-krypton.test.cjs: OK');