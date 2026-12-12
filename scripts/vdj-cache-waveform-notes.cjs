const Database = require('better-sqlite3');

const dbPath = process.argv[2] || 'D:\\VirtualDJ\\Cache\\cache - Copy.db';
const db = new Database(dbPath, { readonly: true, fileMustExist: true });

const both = db.prepare(`
  SELECT filepath, COUNT(*) c,
    SUM(CASE WHEN type = 0 THEN 1 ELSE 0 END) AS t0,
    SUM(CASE WHEN type = 1 THEN 1 ELSE 0 END) AS t1
  FROM waveforms
  WHERE length(filepath) > 30
  GROUP BY filepath
  HAVING t0 > 0 AND t1 > 0
  LIMIT 3
`).all();
console.log('Tracks with both type 0 and type 1 rows:', both.length, 'sample:', both[0]?.filepath);
if (both[0]) {
  console.log(db.prepare(
    'SELECT id, type, version, valuesPerSecond, length(waveform) AS bytes FROM waveforms WHERE filepath = ?'
  ).all(both[0].filepath));
}

/** Decode type-1 v4 overview: 4-byte zero header + int16 min/max pairs */
function decodeType1Overview(blob, vps) {
  const off = blob.length >= 4 && blob.readUInt32LE(0) === 0 ? 4 : 0;
  const peaks = [];
  for (let i = off; i + 3 < blob.length; i += 4) {
    const min = blob.readInt16LE(i);
    const max = blob.readInt16LE(i + 2);
    peaks.push({ min, max, amp: Math.max(Math.abs(min), Math.abs(max)) });
  }
  const durationSec = peaks.length / vps;
  const norm = peaks.map((p) => Math.min(1, p.amp / 32767));
  return { durationSec, pointCount: peaks.length, normSample: norm.slice(0, 8), normTail: norm.slice(-4) };
}

const row = db.prepare('SELECT * FROM waveforms WHERE id = 1').get();
const decoded = decodeType1Overview(row.waveform, row.valuesPerSecond);
console.log('\nDecoded type-1 id=1 overview:', decoded);

db.close();