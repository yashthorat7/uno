import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  closeDatabase,
  createDatabase,
  initDatabase,
  isDbEnabled,
  query,
  withTransaction
} from '../server/src/db.js';
import { SCHEMA_STATEMENTS } from '../server/src/dbSchema.js';

function createMockPoolFactory(hooks = {}) {
  const instances = [];

  class MockPool {
    constructor(options) {
      this.options = options;
      this.handlers = new Map();
      this.queries = [];
      this.ended = false;
      instances.push(this);
    }

    on(event, fn) {
      this.handlers.set(event, fn);
      return this;
    }

    async query(sql, params) {
      this.queries.push({ sql, params });
      if (hooks.onQuery) return hooks.onQuery(sql, params);
      return { rows: [], rowCount: 0 };
    }

    async connect() {
      return hooks.client;
    }

    async end() {
      this.ended = true;
    }
  }

  return { MockPool, instances };
}

describe('database pool & schema bootstrap', () => {
  let savedDatabaseUrl;

  beforeEach(() => {
    savedDatabaseUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
  });

  afterEach(async () => {
    await closeDatabase();
    if (savedDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = savedDatabaseUrl;
  });

  it('no-ops safely when DATABASE_URL is empty', async () => {
    expect(isDbEnabled()).toBe(false);
    expect(await initDatabase()).toBe(false);
    expect(await query('SELECT 1')).toEqual({ rows: [], rowCount: 0 });
    const txSpy = vi.fn();
    expect(await withTransaction(txSpy)).toBeNull();
    expect(txSpy).not.toHaveBeenCalled();
  });

  it('creates singleton Neon SSL pool and executes idempotent schema DDL', async () => {
    const { MockPool, instances } = createMockPoolFactory();
    const db = createDatabase({
      getConnectionString: () =>
        'postgres://user:pass@ep-cool.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
      PoolClass: MockPool
    });

    expect(db.isDbEnabled()).toBe(true);
    expect(await db.initDatabase()).toBe(true);
    expect(await db.initDatabase()).toBe(true);
    expect(instances).toHaveLength(1);

    const pool = instances[0];
    expect(pool.options.max).toBe(5);
    expect(pool.options.idleTimeoutMillis).toBe(30000);
    expect(pool.options.connectionTimeoutMillis).toBe(10000);
    expect(pool.options.ssl).toEqual({ rejectUnauthorized: false });
    expect(typeof pool.handlers.get('error')).toBe('function');

    const executedSql = pool.queries.map((q) => q.sql);
    expect(executedSql).toEqual(SCHEMA_STATEMENTS);

    const joined = executedSql.join('\n');
    expect(joined).toContain('CREATE SCHEMA IF NOT EXISTS logs');
    expect(joined).toContain('CREATE SCHEMA IF NOT EXISTS stats');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS public.rooms');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS logs.name_history');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS logs.app_events');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS logs.matches');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS stats.daily_visitors');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS stats.daily');
    expect(joined).toContain('CREATE OR REPLACE VIEW stats.all_time');

    await db.closeDatabase();
    expect(pool.ended).toBe(true);
  });

  it('forwards parameterized queries and handles pool error listener safely', async () => {
    const { MockPool, instances } = createMockPoolFactory({
      onQuery: async (sql, params) => ({ rows: [{ sql, params }], rowCount: 1 })
    });
    const db = createDatabase({
      getConnectionString: () => 'postgresql://uno:secret@localhost:5432/uno',
      PoolClass: MockPool
    });

    const res = await db.query('SELECT $1::text AS code', ['AB123']);
    expect(res.rowCount).toBe(1);
    expect(instances[0].options.ssl).toBe(false);
    expect(instances[0].queries[0]).toEqual({
      sql: 'SELECT $1::text AS code',
      params: ['AB123']
    });

    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    instances[0].handlers.get('error')(new Error('idle suspend'));
    expect(stderrSpy).toHaveBeenCalled();
    stderrSpy.mockRestore();

    await db.closeDatabase();
    expect(instances[0].ended).toBe(true);
  });

  it('commits and rolls back transactions cleanly and resets init on failure', async () => {
    const txQueries = [];
    let released = 0;
    let shouldFail = true;

    const { MockPool } = createMockPoolFactory({
      onQuery: async () => {
        if (shouldFail) throw new Error('connect failed');
        return { rows: [], rowCount: 0 };
      },
      client: {
        async query(sql) {
          txQueries.push(sql);
          return { rows: [] };
        },
        release() {
          released += 1;
        }
      }
    });

    const db = createDatabase({
      getConnectionString: () => 'postgres://user:pass@ep-cool.neon.tech/neondb',
      PoolClass: MockPool
    });

    const value = await db.withTransaction(async (client) => {
      await client.query('INSERT INTO stats.daily DEFAULT VALUES');
      return 42;
    });
    expect(value).toBe(42);
    expect(txQueries).toEqual(['BEGIN', 'INSERT INTO stats.daily DEFAULT VALUES', 'COMMIT']);
    expect(released).toBe(1);

    txQueries.length = 0;
    await expect(
      db.withTransaction(async () => {
        throw new Error('boom');
      })
    ).rejects.toThrow('boom');
    expect(txQueries).toEqual(['BEGIN', 'ROLLBACK']);
    expect(released).toBe(2);

    await expect(db.initDatabase()).rejects.toThrow('connect failed');
    shouldFail = false;
    expect(await db.initDatabase()).toBe(true);

    await db.closeDatabase();
  });
});
