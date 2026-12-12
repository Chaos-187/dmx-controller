/**
 * Apply global / group-filtered strobe to the rig (hardware + software paths).
 */

const { resolveStrobeSpeedForFixture, strobeSpeedOptionsFromTouch } = require('./strobe-speed');

/**
 * @param {boolean} activate
 * @param {object} deps
 * @param {object} [scope] — optional { group_id } limits which fixtures strobe
 */
function runStrobeForRig(activate, deps, scope = {}) {
  const {
    db,
    touchOverrides,
    getFixtureChannelMapCached,
    mapShutterStrobeValue,
    getDmxOutputEnabled,
    artnetServer,
    dmxUsbServer,
    fixtureHasHardwareStrobe,
    fixtureSupportsSoftwareStrobe,
    strobeColorForFixture,
    startSoftwareStrobeBuckets,
    stopSoftwareStrobe,
    onHardwareStrobeFixtures,
  } = deps;

  const groupFilter = scope.group_id != null && scope.group_id !== ''
    ? +scope.group_id
    : null;

  const channelMap = getFixtureChannelMapCached();
  const channelUpdates = {};
  const strobeFixtureIds = [];
  const softwareBuckets = new Map();

  const speedOpts = strobeSpeedOptionsFromTouch(touchOverrides, (k) => db.getConfig(k));

  for (const fix of channelMap) {
    if (groupFilter != null && !(fix.group_ids || []).includes(groupFilter)) continue;

    const speed = resolveStrobeSpeedForFixture(fix, speedOpts);
    const u = fix.universe;
    if (!channelUpdates[u]) channelUpdates[u] = [];
    let fixAffected = false;

    for (const ch of fix.channels) {
      const hasStrobeRange = ch.ranges && ch.ranges.some((r) => r.type === 'strobe' || r.type === 'shutter_open');
      if (ch.type === 'strobe' || hasStrobeRange) {
        const mapped = mapShutterStrobeValue(activate ? speed : 0, ch);
        channelUpdates[u].push({ ch: ch.dmx_address, val: mapped });
        fixAffected = true;
      }
    }

    if (fixAffected) {
      strobeFixtureIds.push(fix.id);
    } else if (activate && fixtureSupportsSoftwareStrobe(fix) && strobeColorForFixture(fix)) {
      if (!softwareBuckets.has(speed)) softwareBuckets.set(speed, []);
      softwareBuckets.get(speed).push(fix.id);
    }
  }

  if (activate) {
    startSoftwareStrobeBuckets(softwareBuckets);
  } else {
    stopSoftwareStrobe(true);
  }

  if (getDmxOutputEnabled()) {
    for (const [u, channels] of Object.entries(channelUpdates)) {
      if (channels.length > 0) {
        artnetServer.setChannels(+u, channels);
        dmxUsbServer.setChannels(+u, channels);
      }
    }
  }

  if (onHardwareStrobeFixtures) {
    onHardwareStrobeFixtures(strobeFixtureIds, activate, softwareBuckets);
  }

  return { strobeFixtureIds, softwareBuckets };
}

module.exports = { runStrobeForRig };