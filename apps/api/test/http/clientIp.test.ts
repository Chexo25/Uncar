import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { getClientIp } from '../../src/http/middleware/clientIp';

async function ipFor(trustProxy: boolean, headers: Record<string, string>, env?: unknown) {
	const app = new Hono();
	app.get('/', (c) => c.text(getClientIp(c, trustProxy)));
	const response = await app.request('/', { headers }, env as never);
	return response.text();
}

describe('getClientIp', () => {
	test('ignores X-Forwarded-For when the proxy is not trusted', async () => {
		expect(await ipFor(false, { 'x-forwarded-for': '1.2.3.4' })).toBe('unknown');
	});

	test('uses the first X-Forwarded-For hop when the proxy is trusted', async () => {
		expect(await ipFor(true, { 'x-forwarded-for': '1.2.3.4, 10.0.0.1' })).toBe('1.2.3.4');
	});

	test('falls back for a missing or malformed header', async () => {
		expect(await ipFor(true, {})).toBe('unknown');
		expect(await ipFor(true, { 'x-forwarded-for': 'not-an-ip' })).toBe('unknown');
		expect(await ipFor(true, { 'x-forwarded-for': '' })).toBe('unknown');
	});

	test('uses the socket address provided by the server when no trusted header applies', async () => {
		const env = { server: { requestIP: () => ({ address: '192.168.1.5' }) } };
		expect(await ipFor(false, { 'x-forwarded-for': '1.2.3.4' }, env)).toBe('192.168.1.5');
		expect(await ipFor(true, {}, env)).toBe('192.168.1.5');
	});

	test('accepts IPv6', async () => {
		expect(await ipFor(true, { 'x-forwarded-for': '2001:db8::1' })).toBe('2001:db8::1');
	});
});
