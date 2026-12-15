import { createDb } from './db/client';
import { runMigrations } from './db/migrate';

const url = process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL is required');
	process.exit(1);
}

const database = createDb(url);
try {
	await runMigrations(database.db);
	console.log('Migrations applied.');
} catch (error) {
	console.error('Migration failed:', error);
	process.exitCode = 1;
} finally {
	await database.close();
}
