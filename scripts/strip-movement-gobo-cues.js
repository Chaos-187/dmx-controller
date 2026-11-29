#!/usr/bin/env node
/**
 * Remove gobo/gobo_rotation from movement cues (random values often hit rotate/shake ranges).
 * Usage: node scripts/strip-movement-gobo-cues.js [sequenceName]
 */
'use strict';

const db = require('../db');
db.init();

const onlySeq = process.argv[2];
let seqIds = null;
if (onlySeq) {
  const seq = db.getSequences().find((s) => s.name === onlySeq);
  if (!seq) {
    console.error('Sequence not found:', onlySeq);
    process.exit(1);
  }
  seqIds = new Set([seq.id]);
}

const Database = require('better-sqlite3');
const raw = Database('data/dmx-controller.db');
const cues = raw
  .prepare("SELECT id, sequence_id, channel_values FROM sequence_cues WHERE cue_type = 'movement'")
  .all();

let patched = 0;
for (const row of cues) {
  if (seqIds && !seqIds.has(row.sequence_id)) continue;
  let cv;
  try {
    cv = typeof row.channel_values === 'string' ? JSON.parse(row.channel_values) : { ...row.channel_values };
  } catch {
    continue;
  }
  if (cv.gobo == null && cv.gobo_rotation == null) continue;
  delete cv.gobo;
  delete cv.gobo_rotation;
  db.updateCue(row.id, { channel_values: cv });
  patched++;
}

console.log(`Stripped gobo from ${patched} movement cue(s)${onlySeq ? ` in ${onlySeq}` : ''}.`);