import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import path from 'node:path';
import type { Db } from './client';

export const MIGRATIONS_FOLDER = path.join(import.meta.dir, 'migrations');

export async function runMigrations(db: Db): Promise<void> {
	await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}

/** Throws when the database does not contain every migration shipped with this build. */
export async function assertMigrationsApplied(db: Db): Promise<void> {
	const journal = (await Bun.file(path.join(MIGRATIONS_FOLDER, 'meta', '_journal.json')).json()) as {
		entries: unknown[];
	};
	let applied = 0;
	try {
		const result = await db.execute(sql`select count(*)::int as n from drizzle."__drizzle_migrations"`);
		applied = Number((result.rows[0] as { n: number }).n);
	} catch {
		applied = 0;
	}
	if (applied < journal.entries.length) {
		throw new Error(
			`Database migrations are not applied (${applied}/${journal.entries.length}). Run the migrate step first.`
		);
	}
}
