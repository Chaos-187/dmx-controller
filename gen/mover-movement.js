/**
 * Mover Movement Generation
 *
 * Generates movement cues for pan/tilt fixtures using saved mover presets.
 * Section-aware timing: energetic sections get faster cycling, calm sections
 * get slower sweeps. Speed channel is set directly (gobos: color track or Touch, not movement).
 *
 * Group-aware: movers in the same fixture group coordinate their movement
 * using sync, mirror, fan, cascade, or opposite patterns.
 */

const { getFixtureGroup, pickCoordMode, getPresetOffset, getTimingOffset } = require('./group-coordination');
const { walkBeats, stableRoll } = require('./helpers');

const MOVEMENT_STYLES = {
  intro:     { barsPerMove: 4,   range: 0.4, speed: 'slow' },
  verse:     { barsPerMove: 2,   range: 0.5, speed: 'medium' },
  chorus:    { barsPerMove: 1,   range: 0.8, speed: 'fast' },
  bridge:    { barsPerMove: 2,   range: 0.5, speed: 'medium' },
  breakdown: { barsPerMove: 4,   range: 0.3, speed: 'slow' },
  buildup:   { barsPerMove: 0.5, range: 0.8, speed: 'fast' },
  drop:      { barsPerMove: 0.5, range: 1.0, speed: 'fast' },
  outro:     { barsPerMove: 4,   range: 0.3, speed: 'slow' },
};
const DEFAULT_MOVEMENT = { barsPerMove: 2, range: 0.5, speed: 'medium' };

// Speed channel DMX values — most movers use 0 = fastest, 255 = slowest
const SPEED_DMX = { slow: 200, medium: 140, fast: 40, turbo: 8 };
const ENERGETIC_SECTIONS = new Set(['chorus', 'drop', 'buildup']);
const REF_BPM = 120;
const MIN_BPM = 70;
const MAX_BPM = 185;

function clampBpm(bpm) {
  return Math.max(MIN_BPM, Math.min(MAX_BPM, bpm || REF_BPM));
}

/** >1 when the track is slower than reference — longer cue chunks, slower hardware speed DMX. */
function moverTempoScale(bpm) {
  return REF_BPM / clampBpm(bpm);
}

const { findMoverSpeedChannel } = require('../effects-engine');

/**
 * Fixture speed channel DMX (0 = fastest, 255 = slowest on most movers including MAC Krypton).
 * Scales with song BPM so BEASTs / spots ease off on slow tracks and snap on fast ones.
 */
function movementSpeedDmx(speedKey, bpm, energetic, activeSpd) {
  const spd = activeSpd || SPEED_DMX;
  const tempo = moverTempoScale(bpm);
  let key = speedKey || 'medium';
  if (energetic) {
    const b = clampBpm(bpm);
    if (b >= REF_BPM * 1.08) key = 'turbo';
    else if (b >= 95) key = 'fast';
    else key = 'medium';
  }
  let dmx = Math.round((spd[key] ?? spd.medium) * tempo);
  if (energetic && clampBpm(bpm) >= REF_BPM) {
    dmx = Math.min(dmx, spd.turbo ?? 8);
  }
  return Math.max(spd.turbo ?? 0, Math.min(spd.slow ?? 255, dmx));
}

/** hold = pose on; snap = move once to new pose; sweep = short multi-preset travel */
function pickMovementPhase(sectionLabel, si, ci, gi) {
  const key = `mvphase-${gi?.groupId ?? 'x'}-${si}-${ci}`;
  const roll = stableRoll(key);
  const energetic = ENERGETIC_SECTIONS.has(sectionLabel);
  if (sectionLabel === 'breakdown' || sectionLabel === 'intro' || sectionLabel === 'outro') {
    if (roll < 0.65) return 'hold';
    if (roll < 0.9) return 'snap';
    return 'sweep';
  }
  if (!energetic) {
    if (roll < 0.5) return 'hold';
    if (roll < 0.82) return 'snap';
    return 'sweep';
  }
  if (roll < 0.38) return 'hold';
  if (roll < 0.72) return 'snap';
  return 'sweep';
}

/**
 * Generate mover movement cues that reference saved mover presets by ID.
 * Instead of embedding explicit pan/tilt values, each cue stores the preset
 * IDs to cycle through. At playback the engine looks up current preset
 * positions, so changing presets per-venue updates all sequences automatically.
 */
const MOVER_FX_TYPES = ['circle', 'figure_eight', 'random_move', 'pan_sweep', 'tilt_sweep'];

/** When no saved mover presets exist, drive pan/tilt with moving-head effect cues. */
function generateMoverEffectMovement(cues, movers, sections, ctx) {
  const effects = ctx.effects || [];
  const pool = effects.filter(e => MOVER_FX_TYPES.includes(e.type));
  if (pool.length === 0) return;

  const { durationMs, barMs, bpm } = ctx;
  const tempo = moverTempoScale(bpm);
  const useSections = sections && sections.length > 0;

  for (let fiIdx = 0; fiIdx < movers.length; fiIdx++) {
    const fix = movers[fiIdx];
    const hasPanTilt = fix.channels.some(c => c.type === 'pan' || c.type === 'pan_fine')
      && fix.channels.some(c => c.type === 'tilt' || c.type === 'tilt_fine');
    if (!hasPanTilt) continue;

    const existingCue = cues.find(c => c.fixture_id === fix.id);
    const lane = existingCue ? existingCue.lane : fiIdx;

    if (useSections) {
      for (let si = 0; si < sections.length; si++) {
        const sec = sections[si];
        const secStartMs = si === 0 ? 0 : Math.round(sec.start_ms || 0);
        const secEndMs = si === sections.length - 1
          ? Math.round(durationMs)
          : Math.round(sec.end_ms || durationMs);
        const secDur = secEndMs - secStartMs;
        if (secDur <= barMs * 0.5) continue;

        const rollKey = `mfx-${fix.id}-${sec.label || si}`;
        const effect = pool[Math.floor(stableRoll(rollKey) * pool.length)];
        const hot = sec.label === 'chorus' || sec.label === 'drop';
        const bpmNorm = clampBpm(bpm) / REF_BPM;
        const speed = hot
          ? Math.min(1, 0.45 + 0.45 * bpmNorm)
          : Math.min(0.85, 0.35 + 0.35 * bpmNorm);

        cues.push({
          lane,
          start_ms: secStartMs,
          duration_ms: secDur,
          cue_type: 'effect',
          fixture_id: fix.id,
          track: 'move',
          effect_id: effect.id,
          effect_params: { speed, seconds_per_cycle: 24 * tempo },
          channel_values: {},
          color: '#4488ff',
          label: sec.label ? `${sec.label} move` : 'move fx',
        });
      }
    } else {
      const effect = pool.find(e => e.type === 'circle') || pool[0];
      const bpmNorm = clampBpm(bpm) / REF_BPM;
      cues.push({
        lane,
        start_ms: 0,
        duration_ms: Math.round(durationMs),
        cue_type: 'effect',
        fixture_id: fix.id,
        track: 'move',
        effect_id: effect.id,
        effect_params: { speed: Math.min(0.9, 0.4 + 0.4 * bpmNorm), seconds_per_cycle: 24 * tempo },
        channel_values: {},
        color: '#4488ff',
        label: 'move fx',
      });
    }
  }
}

function generateMoverMovement(cues, movers, sections, beats, ctx, moverPresets) {
  const { barMs, beatMs, rand, preset, durationMs, snapBar } = ctx;
  const groupMap = ctx.groupMap;

  if (!moverPresets || moverPresets.length === 0) {
    generateMoverEffectMovement(cues, movers, sections, ctx);
    return;
  }

  const bpm = ctx.bpm || REF_BPM;
  const tempo = moverTempoScale(bpm);

  const presetIds = moverPresets.map(p => p.id);
  const useSections = sections && sections.length > 0;

  // Build a set of all mover IDs so group filtering works
  const moverIdSet = new Set(movers.map(m => m.id));

  // ── Pre-compute group info for every mover ────────────────────────
  // Each mover gets its groupInfo (members, index, count) and a per-section
  // coordination mode that is the SAME for all movers in the group.
  const moverGroupInfo = new Map();
  const sectionCoordModes = new Map(); // `${groupId}-${si}` → mode

  for (const fix of movers) {
    const gi = groupMap ? getFixtureGroup(fix, groupMap, moverIdSet) : null;
    moverGroupInfo.set(fix.id, gi);
  }

  for (let mi = 0; mi < movers.length; mi++) {
    const fix = movers[mi];
    const existingCue = cues.find(c => c.fixture_id === fix.id);
    const lane = existingCue ? existingCue.lane : mi;
    const hasSpeed = !!findMoverSpeedChannel(fix.channels);
    const gi = moverGroupInfo.get(fix.id);

    if (useSections) {
      const MOVE_DENSITY = {
        intro: 0.35, verse: 0.42, chorus: 0.62, bridge: 0.45,
        breakdown: 0.22, buildup: 0.58, drop: 0.72, outro: 0.28,
      };

      const followedByDrop = sections.map((sec, i) => {
        const next = sections[i + 1];
        return next && next.label === 'drop';
      });

      for (let si = 0; si < sections.length; si++) {
        const sec = sections[si];
        const activeMovStyles = ctx.activeMovementStyles || MOVEMENT_STYLES;
        const activeSpd = ctx.activeSpeedDmx || SPEED_DMX;
        const style = activeMovStyles[sec.label] || DEFAULT_MOVEMENT;
        const secStartMs = si === 0 ? 0 : snapBar(Math.round(sec.start_ms));
        const secEndMs = si === sections.length - 1 ? Math.round(durationMs) : Math.round(sec.end_ms);
        const secDurMs = secEndMs - secStartMs;
        if (secDurMs <= 0) continue;

        // ── Pick coordination mode per group+section (stable for all members) ──
        let coordMode = 'sync';
        if (gi) {
          const key = `${gi.groupId}-${si}`;
          if (!sectionCoordModes.has(key)) {
            sectionCoordModes.set(key, pickCoordMode(sec.label, rand));
          }
          coordMode = sectionCoordModes.get(key);
        }

        const energetic = ENERGETIC_SECTIONS.has(sec.label);
        const holdSection = sec.label === 'breakdown' || sec.label === 'intro' || sec.label === 'outro';
        let chunkBars = energetic
          ? Math.max(0.75, style.barsPerMove * tempo * 1.1)
          : Math.max(1, Math.round(style.barsPerMove * tempo * 1.35));
        if (holdSection) chunkBars = Math.max(2, chunkBars * 1.4);
        const chunkMs = Math.max(barMs * 0.5, chunkBars * barMs);
        const chunkBeats = chunkBars * 4;
        const numChunks = Math.max(1, Math.floor(secDurMs / chunkMs));
        const baseDensity = MOVE_DENSITY[sec.label] || 0.5;

        // Re-use the last target preset when a chunk "skips" a new move, so we still
        // emit a cue for every time slice — no dead air with heads stuck in limbo
        // between separate movement cues.
        let lastMoverPresetId = null;

        for (let ci = 0; ci < numChunks; ci++) {
          const chunkStart = ci === 0 ? secStartMs : walkBeats(secStartMs, ci * chunkBeats, ctx.beats, beatMs);
          const chunkEnd = ci < numChunks - 1
            ? walkBeats(secStartMs, (ci + 1) * chunkBeats, ctx.beats, beatMs)
            : secEndMs;
          const chunkDur = chunkEnd - chunkStart;
          if (chunkDur <= 0) continue;

          let density = baseDensity;
          if (sec.label === 'buildup' && numChunks > 1) {
            const progress = ci / (numChunks - 1);
            const ceiling = followedByDrop[si] ? 0.9 : 0.6;
            density = baseDensity + (ceiling - baseDensity) * progress;
          }

          const phase = pickMovementPhase(sec.label, si, ci, gi);
          let shouldChange;
          if (gi) {
            const groupRollKey = `mv-${gi.groupId}-${si}-${ci}`;
            shouldChange = phase !== 'hold' && (phase === 'sweep' || stableRoll(groupRollKey) < density);
          } else {
            shouldChange = phase !== 'hold' && (phase === 'sweep' || rand() < density);
          }
          if (lastMoverPresetId == null) shouldChange = true;

          // ── Group-coordinated preset ordering (stable per group+chunk) ──
          const presetRollKey = gi
            ? `mv-preset-${gi.groupId}-${si}-${ci}`
            : `mv-preset-${fix.id}-${si}-${ci}`;
          const basePresetIdx = Math.floor(stableRoll(presetRollKey) * presetIds.length);
          const adjustedIdx = gi
            ? getPresetOffset(gi, coordMode, presetIds.length, basePresetIdx)
            : basePresetIdx;

          // Reorder presets starting from the adjusted index
          const coordPresetIds = [
            ...presetIds.slice(adjustedIdx),
            ...presetIds.slice(0, adjustedIdx),
          ];

          // If we *don't* pick a "new" move this bar, re-use the last preset so the
          // show still has a fully-populated move lane (continuous cues, no silent gaps).
          // If we *do* change, keep the same behaviour as before: first entry in the
          // (freshly) rotated list for this chunk.
          let pickedPresetId;
          if (shouldChange || lastMoverPresetId == null) {
            pickedPresetId = coordPresetIds[0];
            lastMoverPresetId = pickedPresetId;
          } else {
            pickedPresetId = lastMoverPresetId;
          }

          const chVals = {};
          if (phase === 'sweep' && shouldChange && coordPresetIds.length >= 2) {
            chVals.mover_preset_ids = coordPresetIds.slice(0, Math.min(3, coordPresetIds.length));
          } else {
            chVals.mover_preset_id = pickedPresetId;
          }

          if (hasSpeed) {
            let spd = movementSpeedDmx(style.speed, bpm, energetic && phase !== 'hold', activeSpd);
            if (phase === 'hold') spd = Math.min(255, spd + (energetic ? 28 : 45));
            else if (phase === 'snap') spd = Math.min(255, Math.round(spd * 0.85));
            chVals.speed = spd;
          }

          // ── Group-coordinated timing offset (cascade mode) ──
          const cascadeSpreadMs = coordMode === 'cascade'
            ? Math.min(beatMs * (phase === 'snap' ? 1.2 : 0.85), chunkDur * 0.55)
            : Math.min(beatMs * 0.4, chunkDur * 0.25);
          const timingOffset = gi
            ? getTimingOffset(gi, coordMode, cascadeSpreadMs)
            : 0;

          cues.push({
            lane,
            start_ms: Math.round(chunkStart) + timingOffset,
            duration_ms: Math.max(Math.round(barMs * 0.5), Math.round(chunkDur) - timingOffset),
            cue_type: 'movement',
            fixture_id: fix.id,
            track: 'move',
            channel_values: chVals,
            color: '#4488ff',
            label: 'move',
          });
        }
      }
    } else {
      const coordPresetIds = gi
        ? (() => {
            const offset = getPresetOffset(gi, 'cascade', presetIds.length, 0);
            return [...presetIds.slice(offset), ...presetIds.slice(0, offset)];
          })()
        : presetIds;
      const pickedPresetId = coordPresetIds[0];
      const chVals = { mover_preset_id: pickedPresetId };

      if (hasSpeed) {
        const activeSpd = ctx.activeSpeedDmx || SPEED_DMX;
        chVals.speed = movementSpeedDmx('medium', bpm, false, activeSpd);
      }

      cues.push({
        lane,
        start_ms: 0,
        duration_ms: Math.round(durationMs),
        cue_type: 'movement',
        fixture_id: fix.id,
        track: 'move',
        channel_values: chVals,
        color: '#4488ff',
        label: 'move',
      });
    }
  }

  cues.sort((a, b) => a.start_ms - b.start_ms || a.lane - b.lane);
}

module.exports = {
  MOVEMENT_STYLES, DEFAULT_MOVEMENT, SPEED_DMX, generateMoverMovement,
  moverTempoScale, movementSpeedDmx, REF_BPM,
};
