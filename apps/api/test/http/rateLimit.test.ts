import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { createMemoryRateLimitStore } from '../../src/http/rateLimitStore';
import { rateLimit } from '../../src/http/middleware/rateLimit';

describe('memory rate limit store', () => {
	test('counts hits in a window and exposes the reset time', () => {
		const store = createMemoryRateLimitStore();
		expect(store.hit('k', 1000, 0)).toEqual({ count: 1, resetAt: 1000 });
		expect(store.hit('k', 1000, 100).count).toBe(2);
		expect(store.hit('k', 1000, 200).count).toBe(3);
	});

	test('keys are independent', () => {
		const store = createMemoryRateLimitStore();
		store.hit('a', 1000, 0);
		store.hit('a', 1000, 0);
		expect(store.hit('b', 1000, 0).count).toBe(1);
	});

	test('the previous window decays linearly (sliding window counter)', () => {
		const store = createMemoryRateLimitStore();
		for (let i = 0; i < 4; i++) store.hit('k', 1000, 100);
		// halfway through the next window half of the previous 4 hits still weigh: 2 + this hit
		expect(store.hit('k', 1000, 1500).count).toBe(3);
		// a full window of silence later the counter is clean
		expect(store.hit('k', 1000, 4000).count).toBe(1);
	});

	test('clear() forgets everything', () => {
		const store = createMemoryRateLimitStore();
		store.hit('k', 1000, 0);
		store.clear();
		expect(store.hit('k', 1000, 0).count).toBe(1);
	});
});

function appWith(max: number, key: (c: any) => string = () => 'same') {
	const store = createMemoryRateLimitStore();
	const app = new Hono();
	app.use('*', rateLimit({ store, name: 't', windowMs: 60_000, max, key }));
	app.get('/', (c) => c.text('ok'));
	return app;
}

describe('rateLimit middleware', () => {
	test('lets max requests through with remaining headers, then answers 429 with Retry-After', async () => {
		const app = appWith(2);
		const first = await app.request('/');
		expect(first.status).toBe(200);
		expect(first.headers.get('RateLimit-Limit')).toBe('2');
		expect(first.headers.get('RateLimit-Remaining')).toBe('1');
		expect((await app.request('/')).headers.get('RateLimit-Remaining')).toBe('0');

		const blocked = await app.request('/');
		expect(blocked.status).toBe(429);
		expect(Number(blocked.headers.get('Retry-After'))).toBeGreaterThanOrEqual(1);
		expect(Number(blocked.headers.get('RateLimit-Reset'))).toBeGreaterThanOrEqual(1);
		expect(await blocked.json()).toEqual({ error: 'Trop de requêtes. Réessayez plus tard.' });
	});

	test('limits per key', async () => {
		const app = appWith(1, (c) => c.req.header('x-user') ?? 'anon');
		expect((await app.request('/', { headers: { 'x-user': 'a' } })).status).toBe(200);
		expect((await app.request('/', { headers: { 'x-user': 'a' } })).status).toBe(429);
		expect((await app.request('/', { headers: { 'x-user': 'b' } })).status).toBe(200);
	});

	test('different limiter names do not share counters', async () => {
		const store = createMemoryRateLimitStore();
		const app = new Hono();
		app.use('/a', rateLimit({ store, name: 'a', windowMs: 60_000, max: 1, key: () => 'k' }));
		app.use('/b', rateLimit({ store, name: 'b', windowMs: 60_000, max: 1, key: () => 'k' }));
		app.get('/a', (c) => c.text('a'));
		app.get('/b', (c) => c.text('b'));
		expect((await app.request('/a')).status).toBe(200);
		expect((await app.request('/b')).status).toBe(200);
		expect((await app.request('/a')).status).toBe(429);
	});
});
