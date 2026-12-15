// Integration tests need a Postgres server (docker compose up -d postgres).
// TEST_DATABASE_URL must point to an admin connection able to CREATE DATABASE.
import pg from 'pg';
import { createDb, type Db } from '../../src/db/client';
import { runMigrations } from '../../src/db/migrate';

export const ADMIN_URL =
	process.env.TEST_DATABASE_URL ?? 'postgres://uncar_user:uncar_dev_password@localhost:5432/postgres';

export interface TestDb {
	db: Db;
	databaseUrl: string;
	drop(): Promise<void>;
}

export async function createTestDb(options: { migrate?: boolean } = {}): Promise<TestDb> {
	const name = `uncar_test_${crypto.randomUUID().replaceAll('-', '')}`;
	const admin = new pg.Client({ connectionString: ADMIN_URL });
	await admin.connect();
	await admin.query(`CREATE DATABASE ${name}`);
	await admin.end();

	const url = new URL(ADMIN_URL);
	url.pathname = `/${name}`;
	const databaseUrl = url.toString();
	const handle = createDb(databaseUrl);
	if (options.migrate !== false) await runMigrations(handle.db);

	return {
		db: handle.db,
		databaseUrl,
		async drop() {
			await handle.close();
			const cleanup = new pg.Client({ connectionString: ADMIN_URL });
			await cleanup.connect();
			await cleanup.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
			await cleanup.end();
		}
	};
}
