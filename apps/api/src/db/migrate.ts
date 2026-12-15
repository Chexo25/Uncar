import { migrate } from 'drizzle-orm/node-postgres/migrator';
import path from 'node:path';
import type { Db } from './client';

export const MIGRATIONS_FOLDER = path.join(import.meta.dir, 'migrations');

export async function runMigrations(db: Db): Promise<void> {
	await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}
