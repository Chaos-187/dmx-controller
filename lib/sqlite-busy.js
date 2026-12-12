/**
 * Helpers for SQLite SQLITE_BUSY / "database is locked" on Windows (hub, satellite, VDJ cache).
 */

const DEFAULT_BUSY_TIMEOUT_MS = 15000;

function isSqliteBusyError(err) {
  const msg = String(err?.message || err || '');
  const code = err?.code;
  return code === 'SQLITE_BUSY' || /database is locked/i.test(msg);
}

function sleepSync(ms) {
  if (ms <= 0) return;
  const buf = new Int32Array(new SharedArrayBuffer(4));
  Atomics.wait(buf, 0, 0, ms);
}

function configureSqliteBusyTimeout(database, timeoutMs = DEFAULT_BUSY_TIMEOUT_MS) {
  if (!database) return;
  database.pragma(`busy_timeout = ${Math.max(0, Math.floor(timeoutMs))}`);
}

function runWithBusyRetry(fn, { attempts = 6, baseDelayMs = 40 } = {}) {
  for (let i = 0; i < attempts; i++) {
    try {
      return fn();
    } catch (e) {
      if (!isSqliteBusyError(e) || i === attempts - 1) throw e;
      sleepSync(baseDelayMs * (i + 1));
    }
  }
  return undefined;
}

module.exports = {
  DEFAULT_BUSY_TIMEOUT_MS,
  isSqliteBusyError,
  configureSqliteBusyTimeout,
  runWithBusyRetry,
};