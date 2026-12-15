import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema';

export type Db = NodePgDatabase<typeof schema>;

export function createDb(databaseUrl: string): { db: Db; pool: pg.Pool; close(): Promise<void> } {
	const pool = new pg.Pool({ connectionString: databaseUrl });
	return {
		db: drizzle(pool, { schema }),
		pool,
		close: () => pool.end()
	};
}
