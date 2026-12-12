const Database = require('better-sqlite3');

const db = new Database(process.argv[2] || 'D:\\VirtualDJ\\Cache\\cache - Copy.db', {
  readonly: true,
  fileMustExist: true,
});

function describeRow(label, r) {
  const b = r.waveform;
  console.log(`\n=== ${label} ===`);
  console.log({
    id: r.id,
    type: r.type,
    version: r.version,
    valuesPerSecond: r.valuesPerSecond,
    blobLen: b.length,
    filename: r.filename,
  });

  let firstNz = -1;
  for (let i = 0; i < b.length; i++) {
    if (b[i] !== 0) {
      firstNz = i;
      break;
    }
  }
  console.log('first non-zero byte index:', firstNz);
  if (firstNz >= 0) {
    console.log('hex @nz:', b.subarray(firstNz, firstNz + 24).toString('hex'));
  }

  const off = firstNz > 0 ? firstNz : 0;
  const i16 = [];
  for (let i = off; i < Math.min(b.length, off + 32); i += 2) {
    i16.push(b.readInt16LE(i));
  }
  console.log('int16 LE from', off, ':', i16.join(', '));

  const u8 = [];
  for (let i = off; i < Math.min(b.length, off + 24); i++) u8.push(b[i]);
  console.log('uint8 from', off, ':', u8.join(', '));

  const pairs = Math.floor((b.length - off) / 4);
  const estSecI16 = (b.length - off) / 2 / r.valuesPerSecond;
  const estSecPairs = pairs / r.valuesPerSecond;
  console.log('est sec (bytes as int16 pairs / vps):', estSecI16.toFixed(2));
  console.log('est sec (bytes as min/max pairs / vps):', estSecPairs.toFixed(2));
}

const id1 = db.prepare('SELECT * FROM waveforms WHERE id = 1').get();
describeRow('type1 small (id=1)', id1);

const type0 = db.prepare('SELECT * FROM waveforms WHERE type = 0 ORDER BY length(waveform) DESC LIMIT 1').get();
describeRow('type0 largest', type0);

const type0med = db.prepare('SELECT * FROM waveforms WHERE type = 0 ORDER BY length(waveform) ASC LIMIT 1').get();
describeRow('type0 smallest', type0med);

const hiVps = db.prepare('SELECT * FROM waveforms WHERE type = 1 AND valuesPerSecond > 100 ORDER BY length(waveform) DESC LIMIT 1').get();
if (hiVps) describeRow('type1 high vps', hiVps);

db.close();