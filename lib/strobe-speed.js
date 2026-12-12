/**
 * Resolve effective strobe speed (0–255 logical) per fixture: fixture → group → global config.
 */

function clampStrobeSpeed(v) {
  const n = Math.round(+v);
  if (Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(255, n));
}

function normalizeFixtureId(id) {
  const n = Number(id);
  return Number.isFinite(n) ? n : id;
}

/**
 * @param {object} fix — fixture channel map row (group_ids)
 * @param {object} opts
 * @param {number} opts.globalSpeed
 * @param {Record<string|number, number>} [opts.groupSpeeds]
 * @param {Record<string|number, number>} [opts.fixtureOverrides]
 */
function resolveStrobeSpeedForFixture(fix, opts) {
  const globalSpeed = clampStrobeSpeed(opts.globalSpeed ?? 200);
  const groupSpeeds = opts.groupSpeeds || {};
  const fixtureOverrides = opts.fixtureOverrides || {};
  const fid = normalizeFixtureId(fix.id);

  if (fixtureOverrides[fid] != null && fixtureOverrides[fid] !== '') {
    return clampStrobeSpeed(fixtureOverrides[fid]);
  }
  if (fixtureOverrides[fix.id] != null && fixtureOverrides[fix.id] !== '') {
    return clampStrobeSpeed(fixtureOverrides[fix.id]);
  }

  let fromGroup = null;
  for (const gid of fix.group_ids || []) {
    const key = gid;
    const alt = String(gid);
    const v = groupSpeeds[key] ?? groupSpeeds[alt];
    if (v == null || v === '') continue;
    const s = clampStrobeSpeed(v);
    fromGroup = fromGroup == null ? s : Math.min(fromGroup, s);
  }
  if (fromGroup != null) return fromGroup;
  return globalSpeed;
}

function strobeSpeedOptionsFromTouch(touchOverrides, getConfig) {
  const globalSpeed = clampStrobeSpeed(parseInt(getConfig('strobe_speed') || '200', 10));
  return {
    globalSpeed,
    groupSpeeds: touchOverrides?.strobeGroupSpeeds || {},
    fixtureOverrides: touchOverrides?.strobeFixtureOverrides || {},
  };
}

module.exports = {
  clampStrobeSpeed,
  resolveStrobeSpeedForFixture,
  strobeSpeedOptionsFromTouch,
};