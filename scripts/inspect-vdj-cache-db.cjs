const Database = require('better-sqlite3');
const path = require('path');

const dbPath = process.argv[2];
if (!dbPath) {
  console.error('Usage: node scripts/inspect-vdj-cache-db.cjs <path-to-cache.db>');
  process.exit(1);
}

const db = new Database(dbPath, { readonly: true, fileMustExist: true });

function qIdent(name) {
  return `"${String(name).replace(/"/g, '""')}"`;
}

const tables = db
  .prepare("SELECT name, sql FROM sqlite_master WHERE type='table' ORDER BY name")
  .all();

console.log('Database:', path.resolve(dbPath));
console.log('Tables:', tables.length);

for (const t of tables) {
  console.log('\n===', t.name, '===');
  const sql = t.sql || '';
  console.log(sql.length > 800 ? `${sql.slice(0, 800)}...` : sql);
  const info = db.pragma(`table_info(${t.name})`);
  console.log('Columns:', info.map((c) => `${c.name} (${c.type || '?'})`).join(', '));
  const count = db.prepare(`SELECT COUNT(*) AS n FROM ${qIdent(t.name)}`).get().n;
  console.log('Row count:', count);
}

const waveCols = [];
for (const t of tables) {
  const info = db.pragma(`table_info(${t.name})`);
  for (const c of info) {
    const n = c.name.toLowerCase();
    if (/wave|peak|overview|bitmap|blob|audio|spectrum|zoom|cache|preview|render/.test(n)) {
      waveCols.push({ table: t.name, column: c.name, type: c.type });
    }
  }
}

if (waveCols.length) {
  console.log('\n=== Likely waveform / cache columns ===');
  for (const w of waveCols) console.log(`  ${w.table}.${w.column} (${w.type || '?'})`);
}

// Sample one row from tables with blob columns
for (const t of tables) {
  const info = db.pragma(`table_info(${t.name})`);
  const blobs = info.filter((c) => /blob/i.test(c.type || ''));
  if (!blobs.length) continue;
  const row = db.prepare(`SELECT * FROM ${qIdent(t.name)} LIMIT 1`).get();
  if (!row) continue;
  console.log(`\n--- Sample blob sizes in ${t.name} ---`);
  for (const b of blobs) {
    const v = row[b.name];
    const len = Buffer.isBuffer(v) ? v.length : (v == null ? 0 : String(v).length);
    console.log(`  ${b.name}: ${len} bytes`);
    if (Buffer.isBuffer(v) && v.length >= 4) {
      console.log(`    head hex: ${v.subarray(0, 16).toString('hex')}`);
      console.log(`    head ascii: ${v.subarray(0, 32).toString('latin1').replace(/[^\x20-\x7e]/g, '.')}`);
    }
  }
  // Show non-blob keys for context
  const keys = Object.keys(row).filter((k) => !blobs.some((b) => b.name === k));
  const preview = {};
  for (const k of keys.slice(0, 12)) {
    const v = row[k];
    preview[k] = typeof v === 'string' && v.length > 80 ? `${v.slice(0, 80)}…` : v;
  }
  console.log('  other fields:', JSON.stringify(preview));
}

db.close();