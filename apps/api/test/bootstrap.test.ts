import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadEnv } from '../src/config/env';
import { startServer } from '../src/index';
import { createTestDb, type TestDb } from './helpers/test-db';

const gtfsDir = path.join(import.meta.dir, 'fixtures', 'gtfs');
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	await Promise.all(cleanups.splice(0).map((c) => c()));
});

async function envFor(testDb: TestDb, overrides: Record<string, string> = {}) {
	const uploadDir = await mkdtemp(path.join(tmpdir(), 'boot-'));
	cleanups.push(() => rm(uploadDir, { recursive: true, force: true }));
	return loadEnv({
		DATABASE_URL: testDb.databaseUrl,
		BETTER_AUTH_SECRET: 'x'.repeat(32),
		BETTER_AUTH_URL: 'http://localhost:3000',
		UPLOAD_DIR: uploadDir,
		GTFS_DIR: gtfsDir,
		ANALYSIS_WORKERS: '1',
		...overrides
	});
}

describe('startServer', () => {
	test('serves /api/health and releases the port on stop()', async () => {
		const testDb = await createTestDb();
		cleanups.push(() => testDb.drop());
		const server = await startServer(await envFor(testDb), { port: 0 });
		const response = await fetch(`http://127.0.0.1:${server.port}/api/health`);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ status: 'ok', service: 'uncar-backend' });

		await server.stop();
		const after = await fetch(`http://127.0.0.1:${server.port}/api/health`).then(
			() => 'up',
			() => 'down'
		);
		expect(after).toBe('down');
	});

	test('answers authenticated routes with 401 (the whole stack is wired)', async () => {
		const testDb = await createTestDb();
		cleanups.push(() => testDb.drop());
		const server = await startServer(await envFor(testDb), { port: 0 });
		cleanups.push(() => server.stop());
		const response = await fetch(`http://127.0.0.1:${server.port}/api/submissions`);
		expect(response.status).toBe(401);
	});

	test('refuses to start on a database without migrations', async () => {
		const testDb = await createTestDb({ migrate: false });
		cleanups.push(() => testDb.drop());
		const error = await startServer(await envFor(testDb), { port: 0 }).then(() => null, (e: Error) => e);
		expect(error?.message).toMatch(/migrat/i);
	});

	test('refuses to start when the GTFS directory is missing', async () => {
		const testDb = await createTestDb();
		cleanups.push(() => testDb.drop());
		const env = await envFor(testDb, { GTFS_DIR: path.join(tmpdir(), 'does-not-exist-gtfs') });
		const error = await startServer(env, { port: 0 }).then(() => null, (e: Error) => e);
		expect(error).toBeInstanceOf(Error);
	});
});
