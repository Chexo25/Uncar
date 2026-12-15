import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { user } from '../../src/db/schema';
import { loadEnv } from '../../src/config/env';
import { createAuth } from '../../src/modules/auth/auth';
import { createTestDb, type TestDb } from '../helpers/test-db';

let testDb: TestDb;
beforeAll(async () => {
	testDb = await createTestDb();
});
afterAll(async () => {
	await testDb.drop();
});

const baseEnv = {
	DATABASE_URL: 'postgres://unused',
	BETTER_AUTH_SECRET: 'x'.repeat(32),
	BETTER_AUTH_URL: 'http://localhost:3000',
	UPLOAD_DIR: '/tmp/unused',
	GTFS_DIR: '/tmp/unused',
	TRUST_PROXY: 'true'
};
// Better Auth keeps its memory rate-limit store at module level: every test uses its own IP.

function setup(overrides: Record<string, string> = {}) {
	const deleted: string[] = [];
	const env = loadEnv({ ...baseEnv, ...overrides });
	const auth = createAuth({
		db: testDb.db,
		env,
		deleteUserData: async (userId) => void deleted.push(userId)
	});
	const call = (path: string, body: unknown, headers: Record<string, string> = {}) =>
		auth.handler(
			new Request(`http://localhost:3000/api/auth${path}`, {
				method: 'POST',
				headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', ...headers },
				body: JSON.stringify(body)
			})
		);
	return { auth, call, deleted };
}

const signUp = (email: string, extra: Record<string, unknown> = {}) => ({
	name: 'Test',
	email,
	password: 'correct-horse-battery',
	...extra
});

describe('consent', () => {
	test('sign-up without consent is rejected with 400', async () => {
		const { call } = setup();
		const response = await call('/sign-up/email', signUp('noconsent@example.com'), { 'x-forwarded-for': '10.0.0.1' });
		expect(response.status).toBe(400);
		expect(await testDb.db.select().from(user).where(eq(user.email, 'noconsent@example.com'))).toHaveLength(0);
	});

	test('sign-up with consent=false is rejected too', async () => {
		const { call } = setup();
		const response = await call('/sign-up/email', signUp('false@example.com', { consent: false }), { 'x-forwarded-for': '10.0.0.2' });
		expect(response.status).toBe(400);
	});

	test('sign-up with consent stores the consent timestamp', async () => {
		const { call } = setup();
		const response = await call('/sign-up/email', signUp('ok@example.com', { consent: true }), { 'x-forwarded-for': '10.0.0.3' });
		expect(response.status).toBe(200);
		const [row] = await testDb.db.select().from(user).where(eq(user.email, 'ok@example.com'));
		expect(row.consentGivenAt).toBeInstanceOf(Date);
		expect(Math.abs(Date.now() - row.consentGivenAt.getTime())).toBeLessThan(10_000);
	});
});

describe('sign-in', () => {
	test('wrong password returns 401', async () => {
		const { call } = setup();
		await call('/sign-up/email', signUp('login@example.com', { consent: true }), { 'x-forwarded-for': '10.0.1.1' });
		const response = await call('/sign-in/email', { email: 'login@example.com', password: 'nope-nope-nope' }, { 'x-forwarded-for': '10.0.1.2' });
		expect(response.status).toBe(401);
	});

	test('the 6th sign-in within a minute from one IP is rate limited, another IP is not', async () => {
		const { call } = setup();
		const attempt = (ip: string) =>
			call('/sign-in/email', { email: 'nobody@example.com', password: 'whatever-123' }, { 'x-forwarded-for': ip });
		for (let i = 0; i < 5; i++) expect((await attempt('10.0.2.1')).status).toBe(401);
		const limited = await attempt('10.0.2.1');
		expect(limited.status).toBe(429);
		expect(Number(limited.headers.get('x-retry-after'))).toBeGreaterThan(0);
		expect((await attempt('10.0.2.2')).status).toBe(401);
	});

	test('without TRUST_PROXY the forwarded IP is ignored: spoofing headers cannot dodge the limit', async () => {
		const { call } = setup({ TRUST_PROXY: 'false' });
		const attempt = (ip: string) =>
			call('/sign-in/email', { email: 'nobody@example.com', password: 'whatever-123' }, { 'x-forwarded-for': ip });
		for (let i = 0; i < 5; i++) expect((await attempt(`10.0.3.${i}`)).status).toBe(401);
		expect((await attempt('10.0.3.99')).status).toBe(429);
	});
});

describe('account deletion', () => {
	test('delete-user removes the row and calls deleteUserData with the user id first', async () => {
		const { call, deleted } = setup();
		const ip = { 'x-forwarded-for': '10.0.4.1' };
		const signedUp = await call('/sign-up/email', signUp('bye@example.com', { consent: true }), ip);
		const cookie = (signedUp.headers.getSetCookie() ?? []).map((c) => c.split(';')[0]).join('; ');
		const [row] = await testDb.db.select().from(user).where(eq(user.email, 'bye@example.com'));

		const response = await call('/delete-user', { password: 'correct-horse-battery' }, { ...ip, cookie });

		expect(response.status).toBe(200);
		expect(deleted).toEqual([row.id]);
		expect(await testDb.db.select().from(user).where(eq(user.email, 'bye@example.com'))).toHaveLength(0);
	});
});
