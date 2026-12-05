import pg from 'pg';
import { config } from './config.js';
import { SCHEMA_STATEMENTS, migrateLegacySchema } from './dbSchema.js';

const { Pool } = pg;

function shouldUseSsl(connectionString) {
  try {
    const { hostname, searchParams } = new URL(connectionString);
    if (searchParams.get('sslmode') === 'disable') return false;
    return hostname !== 'localhost' && hostname !== '127.0.0.1';
  } catch {
    return true;
  }
}

export function createDatabase({
  getConnectionString = () => config.databaseUrl,
  getStatsTz = () => config.statsTz,
  PoolClass = Pool
} = {}) {
  let pool = null;
  let initPromise = null;

  function isDbEnabled() {
    return Boolean(getConnectionString());
  }

  function getPool() {
    const connectionString = getConnectionString();
    if (!connectionString) return null;
    if (!pool) {
      pool = new PoolClass({
        connectionString,
        max: 5,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
        ssl: shouldUseSsl(connectionString) ? { rejectUnauthorized: false } : false
      });
      // neon idle auto-suspend drops pooled sockets cleanly when error listener is attached
      pool.on('error', (err) => {
        process.stderr.write(`[db] pool error: ${err?.message || err}\n`);
      });
    }
    return pool;
  }

  async function query(sql, params = []) {
    const activePool = getPool();
    if (!activePool) return { rows: [], rowCount: 0 };
    return activePool.query(sql, params);
  }

  async function withTransaction(fn) {
    const activePool = getPool();
    if (!activePool) return null;
    const client = await activePool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignore rollback errors on broken connections
      }
      throw err;
    } finally {
      client.release();
    }
  }

  async function initDatabase() {
    if (!isDbEnabled()) return false;
    if (!initPromise) {
      initPromise = (async () => {
        const activePool = getPool();
        await migrateLegacySchema(activePool, { statsTz: getStatsTz() });
        for (const statement of SCHEMA_STATEMENTS) {
          await activePool.query(statement);
        }
        return true;
      })().catch((err) => {
        initPromise = null;
        throw err;
      });
    }
    return initPromise;
  }

  async function closeDatabase() {
    const activePool = pool;
    pool = null;
    initPromise = null;
    if (activePool) await activePool.end();
  }

  return {
    isDbEnabled,
    query,
    withTransaction,
    initDatabase,
    closeDatabase
  };
}

const defaultDb = createDatabase();

export const { isDbEnabled, query, withTransaction, initDatabase, closeDatabase } = defaultDb;
