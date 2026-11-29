#!/usr/bin/env node
/**
 * Boost BEAST mover energy on BACKBONE during chorus (drop) sections.
 * Run once: node scripts/patch-backbone-beast-energy.js
 */
'use strict';

const db = require('../db');
db.init();

const SEQ_NAME = 'BACKBONE';
const BEAST_IDS = [24, 25, 26, 27];
const DROP_ENERGY_MS = 12; // speed channel — lower = faster on MAC Krypton
const PRESET_ROTATIONS = [
  [10, 11, 12, 13, 14],
  [6, 7, 8, 9, 10],
  [14, 6, 7, 8, 9],
  [11, 13, 10, 12, 14],
  [7, 9, 11, 8, 6],
  [13, 14, 10, 11, 12],
];

const seq = db.getSequences().find((s) => s.name === SEQ_NAME);
if (!seq) {
  console.error('Sequence not found:', SEQ_NAME);
  process.exit(1);
}

const ta = seq.track_id ? db.getTrackAnalysis(seq.track_id) : null;
const sections = ta?.sections ? (typeof ta.sections === 'string' ? JSON.parse(ta.sections) : ta.sections) : [];
const dropSections = sections.filter((s) => /^(chorus|drop|buildup)$/i.test(s.label || ''));
if (!dropSections.length) {
  console.error('No chorus/drop/buildup sections on track — nothing to patch.');
  process.exit(1);
}

function inDropSection(ms) {
  return dropSections.some((s) => ms >= s.start_ms && ms < s.end_ms);
}

const cues = db.getSequenceCues(seq.id);
let updated = 0;
let rot = 0;

for (const cue of cues) {
  if (cue.cue_type !== 'movement') continue;
  if (!BEAST_IDS.includes(cue.fixture_id)) continue;
  if (!inDropSection(cue.start_ms)) continue;

  let cv;
  try { cv = typeof cue.channel_values === 'string' ? JSON.parse(cue.channel_values) : { ...cue.channel_values }; }
  catch { cv = {}; }

  cv.speed = DROP_ENERGY_MS;
  const chain = PRESET_ROTATIONS[rot % PRESET_ROTATIONS.length];
  rot++;
  cv.mover_preset_ids = chain;
  delete cv.mover_preset_id;

  db.updateCue(cue.id, { channel_values: cv, label: cue.label || 'move' });
  updated++;
}

console.log(`Patched ${updated} BEAST movement cues in "${SEQ_NAME}" (chorus/drop sections).`);
db.updateSequence(seq.id, { name: seq.name, track_id: seq.track_id, bpm: seq.bpm, duration_ms: seq.duration_ms, beat_offset_ms: seq.beat_offset_ms, loop: seq.loop });