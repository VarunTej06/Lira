import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import { CONFIG, type Config } from '../config';
import { currentScope, scopeSettings } from './scope';

/** Anything that can run a query: the pool, or one connection inside a transaction. */
export interface Queryable {
  query<R extends QueryResultRow = QueryResultRow>(text: string, params?: unknown[]): Promise<QueryResult<R>>;
}

/** The database connection. Every query is parameterised; a value from a request is never put into the SQL text. */
@Injectable()
export class DbService implements OnModuleDestroy, Queryable {
  private readonly pool: Pool;

  constructor(@Inject(CONFIG) config: Config) {
    this.pool = new Pool({
      connectionString: config.databaseUrl,
      ssl: config.databaseSsl ? { rejectUnauthorized: true } : false,
      max: 5,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
    });
    // An idle connection that the server dropped must not crash the process.
    this.pool.on('error', () => undefined);
  }

  /** Runs one query in its own short transaction, so the scope of the work in progress (db/scope.ts) applies to it and to nothing else. */
  query<R extends QueryResultRow = QueryResultRow>(text: string, params?: unknown[]): Promise<QueryResult<R>> {
    return this.transaction(client => client.query<R>(text, params));
  }

  /** Runs `work` in one transaction with the current scope: committed when it returns, rolled back when it throws. */
  async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // Which organisation the database may show (row-level security). Local to this transaction, so it never outlives it on a pooled connection.
      await client.query("SELECT set_config('lira.scope', $1, true), set_config('lira.org_id', $2, true)", scopeSettings(currentScope()));
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  /** True when the database answers. Used by the readiness check. */
  async ping(): Promise<boolean> {
    try { await this.pool.query('SELECT 1'); return true; } catch { return false; }
  }

  onModuleDestroy(): Promise<void> {
    return this.pool.end();
  }
}
