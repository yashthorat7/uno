import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  closeDatabase,
  createDatabase,
  initDatabase,
  isDbEnabled,
  query,
  withTransaction
} from '../server/src/db.js';
import { SCHEMA_STATEMENTS, migrateLegacySchema } from '../server/src/dbSchema.js';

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

describe('database pool & flat schema bootstrap', () => {
  afterEach(async () => {
    await closeDatabase();
  });

  it('no-ops safely when DATABASE_URL is empty', async () => {
    expect(isDbEnabled()).toBe(false);
    expect(await initDatabase()).toBe(false);
    expect(await query('SELECT 1')).toEqual({ rows: [], rowCount: 0 });
    const txSpy = vi.fn();
    expect(await withTransaction(txSpy)).toBeNull();
    expect(txSpy).not.toHaveBeenCalled();
  });

  it('creates singleton Neon SSL pool and executes flat public-only DDL', async () => {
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
    expect(executedSql.slice(1)).toEqual(SCHEMA_STATEMENTS);

    const joined = SCHEMA_STATEMENTS.join('\n');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS rooms');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS players');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS games');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS game_players');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS logs');
    expect(joined).toContain('CREATE TABLE IF NOT EXISTS stats');
    expect(joined).toContain('host TEXT');
    expect(joined).toContain('other_players TEXT');
    expect(joined).toContain('winner TEXT');
    expect(joined).toContain('page TEXT');
    expect(joined).toContain('last_seen_at TIMESTAMPTZ');
    expect(joined).toContain('started INTEGER NOT NULL DEFAULT 0');
    expect(joined).toContain('GENERATED ALWAYS AS (ROUND(play_sec / 60.0, 2)) STORED');
    expect(joined).not.toContain('mode TEXT NOT NULL');
    expect(joined).not.toContain('CREATE SCHEMA');
    expect(joined).not.toContain('logs.');
    expect(joined).not.toContain('stats.');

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
      await client.query("INSERT INTO stats (day) VALUES ('total')");
      return 42;
    });
    expect(value).toBe(42);
    expect(txQueries).toEqual(['BEGIN', "INSERT INTO stats (day) VALUES ('total')", 'COMMIT']);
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

  it('skips legacy migration when no legacy schemas or columns exist', async () => {
    const queries = [];
    const fakePool = {
      async query(sql) {
        queries.push(sql);
        return {
          rows: [
            {
              has_schemas: false,
              has_legacy_games: false,
              has_legacy_players: false,
              has_legacy_rooms: false,
              has_legacy_stats: false,
              needs_v4_logs: false,
              needs_game_players: false
            }
          ],
          rowCount: 1
        };
      }
    };
    expect(await migrateLegacySchema(fakePool)).toBe(false);
    expect(queries).toHaveLength(1);
  });
});
