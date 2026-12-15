import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { analysisResponseSchema } from '@uncar/shared';
import { gpxSubmissions } from '../../src/db/schema';
import { InvalidGpxError } from '../../src/modules/analysis/gpxParser';
import { PoolBusyError } from '../../src/modules/analysis/pool';
import { createTestApp, freshIp, gpxForm } from '../helpers/app';
import { createTestDb, type TestDb } from '../helpers/test-db';

let testDb: TestDb;
const cleanups: Array<() => Promise<void>> = [];
beforeAll(async () => {
	testDb = await createTestDb();
});
afterAll(async () => {
	await testDb.drop();
});
afterEach(async () => {
	await Promise.all(cleanups.splice(0).map((c) => c()));
});

async function setup(options: Parameters<typeof createTestApp>[1] = {}) {
	const ctx = await createTestApp(testDb, options);
	cleanups.push(ctx.cleanup);
	return ctx;
}

const post = (app: { request: Function }, path: string, cookie: string | undefined, body: FormData, ip = freshIp()) =>
	app.request(path, { method: 'POST', body, headers: { ...(cookie ? { cookie } : {}), 'x-forwarded-for': ip } }) as Promise<Response>;

describe('health', () => {
	test('answers ok without a session', async () => {
		const { app } = await setup();
		const response = await app.request('/api/health');
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ status: 'ok', service: 'uncar-backend' });
	});
});

describe('POST /api/analyses', () => {
	test('requires a session', async () => {
		const { app } = await setup();
		expect((await post(app, '/api/analyses', undefined, gpxForm())).status).toBe(401);
	});

	test('returns segment summaries without points, matching the shared schema', async () => {
		const { app, signUp } = await setup();
		const { cookie } = await signUp();
		const response = await post(app, '/api/analyses', cookie, gpxForm());
		expect(response.status).toBe(200);
		const body = await response.json();
		expect(body.segments).toHaveLength(3);
		expect(body.segments[0]).not.toHaveProperty('points');
		expect(analysisResponseSchema.parse(body).segments[0].startTime).toBeInstanceOf(Date);
		expect(body.totalDistanceMeters).toBe(3500);
	});

	test('rejects a missing file, an empty file and a non .gpx extension with 400', async () => {
		const { app, signUp } = await setup();
		const { cookie } = await signUp();
		expect((await post(app, '/api/analyses', cookie, new FormData())).status).toBe(400);
		expect((await post(app, '/api/analyses', cookie, gpxForm({ content: '' }))).status).toBe(400);
		expect((await post(app, '/api/analyses', cookie, gpxForm({ name: 'trip.txt' }))).status).toBe(400);
	});

	test('rejects a body that is not multipart with 400', async () => {
		const { app, signUp } = await setup();
		const { cookie } = await signUp();
		const response = await app.request('/api/analyses', {
			method: 'POST',
			body: 'hello',
			headers: { cookie, 'x-forwarded-for': freshIp() }
		});
		expect(response.status).toBe(400);
	});

	test('rejects a file over 15 MB with 413 before analysing it', async () => {
		let analysed = false;
		const { app, signUp } = await setup({
			analyze: async () => {
				analysed = true;
				throw new Error('should not run');
			}
		});
		const { cookie } = await signUp();
		const big = new Uint8Array(15 * 1024 * 1024 + 1024);
		expect((await post(app, '/api/analyses', cookie, gpxForm({ content: big }))).status).toBe(413);
		const huge = new Uint8Array(17 * 1024 * 1024);
		expect((await post(app, '/api/analyses', cookie, gpxForm({ content: huge }))).status).toBe(413);
		expect(analysed).toBe(false);
	});

	test('garbage GPX is a 400 with the French message, not a 500', async () => {
		const { app, signUp } = await setup({
			analyze: async () => {
				throw new InvalidGpxError();
			}
		});
		const { cookie } = await signUp();
		const response = await post(app, '/api/analyses', cookie, gpxForm({ content: 'not a gpx' }));
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ error: 'Le fichier ne semble pas être un tracé GPX valide.' });
	});

	test('answers 503 with Retry-After when the analysis pool is busy', async () => {
		const { app, signUp } = await setup({
			analyze: async () => {
				throw new PoolBusyError(9);
			}
		});
		const { cookie } = await signUp();
		const response = await post(app, '/api/analyses', cookie, gpxForm());
		expect(response.status).toBe(503);
		expect(response.headers.get('Retry-After')).toBe('9');
	});

	test('the 11th analysis within a minute is rate limited per user, whatever the IP', async () => {
		const { app, signUp } = await setup();
		const { cookie } = await signUp();
		for (let i = 0; i < 10; i++) expect((await post(app, '/api/analyses', cookie, gpxForm())).status).toBe(200);
		const blocked = await post(app, '/api/analyses', cookie, gpxForm());
		expect(blocked.status).toBe(429);
		expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);
		const other = await signUp();
		expect((await post(app, '/api/analyses', other.cookie, gpxForm())).status).toBe(200);
	});
});

describe('POST /api/submissions', () => {
	test('requires a session', async () => {
		const { app } = await setup();
		expect((await post(app, '/api/submissions', undefined, gpxForm({ operations: [] }))).status).toBe(401);
	});

	test('stores the replayed result: row, files and relative keys', async () => {
		const { app, signUp, uploadDir } = await setup();
		const { cookie } = await signUp();
		const response = await post(app, '/api/submissions', cookie, gpxForm({ operations: [{ type: 'merge', segmentId: 1 }] }));
		expect(response.status).toBe(201);
		const body = await response.json();
		expect(body.success).toBe(true);
		const [row] = await testDb.db.select().from(gpxSubmissions).where(eq(gpxSubmissions.id, body.submissionId));
		expect(row.storedPath.startsWith('/')).toBe(false);
		expect((row.validatedSegments as unknown[]).length).toBe(2);
		expect(await readdir(path.join(uploadDir, row.userId))).toHaveLength(3);
	});

	test('ignores a forged segments field', async () => {
		const { app, signUp } = await setup();
		const { cookie } = await signUp();
		const forged = JSON.stringify([{ id: 1, mode: 'train' }]);
		const response = await post(app, '/api/submissions', cookie, gpxForm({ operations: [], extra: { segments: forged } }));
		const { submissionId } = await response.json();
		const [row] = await testDb.db.select().from(gpxSubmissions).where(eq(gpxSubmissions.id, submissionId));
		expect((row.validatedSegments as Array<{ mode: string }>).map((s) => s.mode)).toEqual(['walk', 'car', 'bike']);
	});

	test('an operation on an unknown segment is a 400 and nothing is stored', async () => {
		const { app, signUp } = await setup();
		const { cookie } = await signUp();
		const response = await post(app, '/api/submissions', cookie, gpxForm({ operations: [{ type: 'delete', segmentId: 42 }] }));
		expect(response.status).toBe(400);
		const list = await app.request('/api/submissions', { headers: { cookie, 'x-forwarded-for': freshIp() } });
		expect((await list.json()).submissions).toEqual([]);
	});

	test('malformed or invalid operations are a 400', async () => {
		const { app, signUp } = await setup();
		const { cookie } = await signUp();
		const bad = gpxForm();
		bad.set('operations', '{not json');
		expect((await post(app, '/api/submissions', cookie, bad)).status).toBe(400);
		expect((await post(app, '/api/submissions', cookie, gpxForm({ operations: [{ type: 'explode', segmentId: 1 }] }))).status).toBe(400);
	});

	test('the 21st submission within an hour is rate limited', async () => {
		const { app, signUp } = await setup({ env: { RATE_LIMIT_SUBMISSIONS_PER_HOUR: '2' } });
		const { cookie } = await signUp();
		expect((await post(app, '/api/submissions', cookie, gpxForm({ operations: [] }))).status).toBe(201);
		expect((await post(app, '/api/submissions', cookie, gpxForm({ operations: [] }))).status).toBe(201);
		expect((await post(app, '/api/submissions', cookie, gpxForm({ operations: [] }))).status).toBe(429);
	});
});

describe('GET /api/submissions', () => {
	test('requires a session and returns only the caller rows', async () => {
		const { app, signUp } = await setup();
		expect((await app.request('/api/submissions')).status).toBe(401);
		const a = await signUp();
		const b = await signUp();
		await post(app, '/api/submissions', a.cookie, gpxForm({ operations: [] }));
		await post(app, '/api/submissions', b.cookie, gpxForm({ operations: [] }));
		const list = await app.request('/api/submissions', { headers: { cookie: a.cookie, 'x-forwarded-for': freshIp() } });
		const { submissions } = await list.json();
		expect(submissions).toHaveLength(1);
		expect(submissions[0]).not.toHaveProperty('storedPath');
	});
});

describe('account deletion', () => {
	test('deleting the account removes its files and its rows, and keeps other users data', async () => {
		const { app, signUp, uploadDir } = await setup();
		const leaving = await signUp();
		const staying = await signUp();
		const submitted = await post(app, '/api/submissions', leaving.cookie, gpxForm({ operations: [] }));
		const { submissionId } = await submitted.json();
		await post(app, '/api/submissions', staying.cookie, gpxForm({ operations: [] }));
		const [row] = await testDb.db.select().from(gpxSubmissions).where(eq(gpxSubmissions.id, submissionId));
		expect(await readdir(path.join(uploadDir, row.userId))).toHaveLength(3);

		const response = await app.request('/api/auth/delete-user', {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				origin: 'http://localhost:3000',
				cookie: leaving.cookie,
				'x-forwarded-for': freshIp()
			},
			body: JSON.stringify({ password: 'correct-horse-battery' })
		});

		expect(response.status).toBe(200);
		expect(await readdir(uploadDir)).not.toContain(row.userId);
		expect(await testDb.db.select().from(gpxSubmissions).where(eq(gpxSubmissions.userId, row.userId))).toHaveLength(0);
		const list = await app.request('/api/submissions', { headers: { cookie: staying.cookie, 'x-forwarded-for': freshIp() } });
		expect((await list.json()).submissions).toHaveLength(1);
	});
});

describe('rate limiting and client IP', () => {
	test('without TRUST_PROXY a spoofed X-Forwarded-For cannot dodge the global per-IP limit', async () => {
		const { app } = await setup({ env: { TRUST_PROXY: 'false', RATE_LIMIT_GLOBAL_PER_MINUTE: '3' } });
		const statuses: number[] = [];
		for (let i = 0; i < 5; i++) {
			const response = await app.request('/api/health', { headers: { 'x-forwarded-for': `9.9.9.${i}` } });
			statuses.push(response.status);
		}
		expect(statuses).toEqual([200, 200, 200, 429, 429]);
	});

	test('with TRUST_PROXY each forwarded address has its own global bucket', async () => {
		const { app } = await setup({ env: { TRUST_PROXY: 'true', RATE_LIMIT_GLOBAL_PER_MINUTE: '2' } });
		const hit = async (ip: string) => (await app.request('/api/health', { headers: { 'x-forwarded-for': ip } })).status;
		expect([await hit('7.7.7.1'), await hit('7.7.7.1'), await hit('7.7.7.1')]).toEqual([200, 200, 429]);
		expect(await hit('7.7.7.2')).toBe(200);
	});

	test('auth rate limit answers a French 429 with Retry-After', async () => {
		const { app } = await setup();
		const ip = freshIp();
		const attempt = () =>
			app.request('/api/auth/sign-in/email', {
				method: 'POST',
				headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', 'x-forwarded-for': ip },
				body: JSON.stringify({ email: 'nobody@example.com', password: 'whatever-123' })
			});
		for (let i = 0; i < 5; i++) await attempt();
		const blocked = await attempt();
		expect(blocked.status).toBe(429);
		expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThan(0);
		expect(await blocked.json()).toEqual({ error: 'Trop de requêtes. Réessayez plus tard.' });
	});
});
