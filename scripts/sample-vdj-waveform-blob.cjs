const Database = require('better-sqlite3');

const dbPath = process.argv[2] || 'D:\\VirtualDJ\\Cache\\cache - Copy.db';
const db = new Database(dbPath, { readonly: true });

const rows = db.prepare(`
  SELECT id, filepath, filesize, type, version, valuesPerSecond, length(waveform) AS blobLen, waveform
  FROM waveforms
  ORDER BY blobLen DESC
  LIMIT 5
`).all();

console.log('Largest waveform blobs:');
for (const r of rows) {
  console.log({ id: r.id, type: r.type, version: r.version, vps: r.valuesPerSecond, blobLen: r.blobLen, filesize: r.filesize });
  analyzeBlob(r.waveform, r.valuesPerSecond);
}

const median = db.prepare(`
  SELECT type, version, COUNT(*) AS n,
         AVG(valuesPerSecond) AS avgVps,
         AVG(length(waveform)) AS avgBlob,
         MIN(length(waveform)) AS minBlob,
         MAX(length(waveform)) AS maxBlob
  FROM waveforms
  GROUP BY type, version
  ORDER BY n DESC
`).all();
console.log('\nBy type/version:');
console.table(median);

function analyzeBlob(buf, vps) {
  if (!Buffer.isBuffer(buf) || buf.length < 8) return;
  const u32le = buf.readUInt32LE(0);
  const u32be = buf.readUInt32BE(0);
  const f32le = buf.readFloatLE(0);
  console.log('  header u32le:', u32le, 'u32be:', u32be, 'f32le:', f32le);

  // Try skip 4-byte header then int16 peaks
  const i16Count = (buf.length - 4) / 2;
  const peaksI16 = [];
  for (let i = 4; i < Math.min(buf.length, 4 + 20 * 2); i += 2) {
    peaksI16.push(buf.readInt16LE(i));
  }
  console.log('  first int16@+4:', peaksI16.slice(0, 12).join(', '));

  const estDurSec = vps > 0 ? i16Count / vps : null;
  console.log('  est duration (int16@+4 / vps):', estDurSec != null ? `${estDurSec.toFixed(1)}s` : '—');

  // Try no header - int16 from 0
  const i16Count0 = buf.length / 2;
  console.log('  est duration (full int16 / vps):', vps > 0 ? `${(i16Count0 / vps).toFixed(1)}s` : '—');

  // floats after header
  const fCount = (buf.length - 4) / 4;
  const floats = [];
  for (let i = 4; i < Math.min(buf.length, 4 + 8 * 4); i += 4) {
    floats.push(buf.readFloatLE(i).toFixed(4));
  }
  console.log('  first float32@+4:', floats.join(', '));
  console.log('  est duration (float@+4 / vps):', vps > 0 ? `${(fCount / vps).toFixed(1)}s` : '—');
  console.log('');
}

db.close();