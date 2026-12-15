import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AnalysisResult } from '@uncar/shared';
import { loadEnv } from '../../src/config/env';
import { createApp } from '../../src/http/app';
import { createMemoryRateLimitStore } from '../../src/http/rateLimitStore';
import type { AnalysisPool } from '../../src/modules/analysis/pool';
import { createAuth } from '../../src/modules/auth/auth';
import { createWorkbookService } from '../../src/modules/export/workbookService';
import { createSubmissionsRepository } from '../../src/modules/submissions/repository';
import { createSubmissionsService } from '../../src/modules/submissions/service';
import { createStorage } from '../../src/modules/submissions/storage';
import type { TestDb } from './test-db';
import { makeSegment } from './tracks';

export const defaultAnalysis = (): AnalysisResult => ({
	segments: [makeSegment(1, 'walk', 0, 100, 100), makeSegment(2, 'car', 100, 200, 3000), makeSegment(3, 'bike', 200, 300, 400)],
	totalDistanceMeters: 3500,
	durationSeconds: 300,
	maxSpeed: 40
});

export interface TestAppOptions {
	env?: Record<string, string>;
	analyze?: (gpxText: string) => Promise<AnalysisResult>;
}

let ipCounter = 0;
/** Unique client IP per call: Better Auth keeps its memory rate-limit store at module level. */
export const freshIp = () => `10.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}.${(ipCounter * 7) % 250}`;

export async function createTestApp(testDb: TestDb, options: TestAppOptions = {}) {
	const uploadDir = await mkdtemp(path.join(tmpdir(), 'app-'));
	const env = loadEnv({
		DATABASE_URL: testDb.databaseUrl,
		BETTER_AUTH_SECRET: 'x'.repeat(32),
		BETTER_AUTH_URL: 'http://localhost:3000',
		UPLOAD_DIR: uploadDir,
		GTFS_DIR: '/tmp/unused',
		TRUST_PROXY: 'true',
		RATE_LIMIT_GLOBAL_PER_MINUTE: '10000',
		...options.env
	});

	const analyze = options.analyze ?? (async () => defaultAnalysis());
	const pool: AnalysisPool = { analyze, close: async () => {} };
	const storage = createStorage(uploadDir);
	const repo = createSubmissionsRepository(testDb.db);
	const workbook = createWorkbookService({ uploadRoot: uploadDir, listRows: (excluded) => repo.listWorkbookRows(excluded) });
	const submissions = createSubmissionsService({ repo, storage, workbook, analyze: (text) => pool.analyze(text) });
	const auth = createAuth({ db: testDb.db, env, deleteUserData: (userId) => submissions.deleteAllForUser(userId) });
	const rateLimitStore = createMemoryRateLimitStore();
	const app = createApp({ env, auth, pool, submissions, rateLimitStore });

	async function signUp(email = `${crypto.randomUUID()}@example.com`): Promise<{ cookie: string; email: string }> {
		const response = await app.request('/api/auth/sign-up/email', {
			method: 'POST',
			headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', 'x-forwarded-for': freshIp() },
			body: JSON.stringify({ name: 'T', email, password: 'correct-horse-battery', consent: true })
		});
		if (response.status !== 200) throw new Error(`sign-up failed: ${response.status} ${await response.text()}`);
		const cookie = response.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
		return { cookie, email };
	}

	return {
		app,
		env,
		uploadDir,
		signUp,
		rateLimitStore,
		cleanup: () => rm(uploadDir, { recursive: true, force: true })
	};
}

export function gpxForm(
	fields: { content?: string | Uint8Array; name?: string; operations?: unknown; extra?: Record<string, string> } = {}
): FormData {
	const form = new FormData();
	const content = fields.content ?? '<gpx><trk><trkseg><trkpt lat="1" lon="1"><time>2024-01-15T08:00:00Z</time></trkpt></trkseg></trk></gpx>';
	form.set('file', new File([content as BlobPart], fields.name ?? 'trip.gpx', { type: 'application/gpx+xml' }));
	if (fields.operations !== undefined) form.set('operations', JSON.stringify(fields.operations));
	for (const [key, value] of Object.entries(fields.extra ?? {})) form.set(key, value);
	return form;
}
