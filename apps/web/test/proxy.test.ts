import { describe, expect, test } from 'bun:test';
import { buildProxyRequest, declaresBodyTooLarge, isApiPath } from '../src/lib/server/proxy';

const API = 'http://api:3001';

describe('isApiPath', () => {
	test('matches /api and its sub paths only', () => {
		expect(isApiPath('/api')).toBe(true);
		expect(isApiPath('/api/health')).toBe(true);
		expect(isApiPath('/apix')).toBe(false);
		expect(isApiPath('/')).toBe(false);
		expect(isApiPath('/other/api/x')).toBe(false);
	});
});

describe('buildProxyRequest', () => {
	test('keeps method, path and query and targets the API origin', () => {
		const request = new Request('http://localhost:3000/api/submissions?page=2', { method: 'GET' });
		const proxied = buildProxyRequest(request, '203.0.113.7', API);
		expect(proxied.url).toBe('http://api:3001/api/submissions?page=2');
		expect(proxied.method).toBe('GET');
	});

	test('overwrites a spoofed X-Forwarded-For with the real client address', () => {
		const request = new Request('http://localhost:3000/api/health', {
			headers: { 'x-forwarded-for': '1.2.3.4', 'x-forwarded-host': 'evil', 'x-forwarded-proto': 'x', forwarded: 'for=1.2.3.4' }
		});
		const proxied = buildProxyRequest(request, '203.0.113.7', API);
		expect(proxied.headers.get('x-forwarded-for')).toBe('203.0.113.7');
		expect(proxied.headers.get('x-forwarded-host')).toBeNull();
		expect(proxied.headers.get('x-forwarded-proto')).toBeNull();
		expect(proxied.headers.get('forwarded')).toBeNull();
	});

	test('keeps cookies and the multipart content type with its boundary', () => {
		const request = new Request('http://localhost:3000/api/analyses', {
			method: 'POST',
			headers: { cookie: 'session=abc', 'content-type': 'multipart/form-data; boundary=xyz' },
			body: 'x'
		});
		const proxied = buildProxyRequest(request, '203.0.113.7', API);
		expect(proxied.headers.get('cookie')).toBe('session=abc');
		expect(proxied.headers.get('content-type')).toBe('multipart/form-data; boundary=xyz');
	});

	test('drops host and hop-by-hop headers and asks for an uncompressed answer', () => {
		const request = new Request('http://localhost:3000/api/health', {
			headers: { host: 'localhost:3000', connection: 'keep-alive', 'keep-alive': 'timeout=5', 'transfer-encoding': 'chunked', 'accept-encoding': 'gzip' }
		});
		const proxied = buildProxyRequest(request, '203.0.113.7', API);
		expect(proxied.headers.get('host')).toBeNull();
		expect(proxied.headers.get('connection')).toBeNull();
		expect(proxied.headers.get('keep-alive')).toBeNull();
		expect(proxied.headers.get('transfer-encoding')).toBeNull();
		expect(proxied.headers.get('accept-encoding')).toBe('identity');
	});

	test('drops Expect: 100-continue, which undici cannot forward', () => {
		const request = new Request('http://localhost:3000/api/analyses', { method: 'POST', headers: { expect: '100-continue' }, body: 'x' });
		expect(buildProxyRequest(request, '203.0.113.7', API).headers.get('expect')).toBeNull();
	});

	test('forwards the request body to the API', async () => {
		const request = new Request('http://localhost:3000/api/auth/sign-in/email', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ a: 1 })
		});
		const proxied = buildProxyRequest(request, '203.0.113.7', API);
		expect(await proxied.json()).toEqual({ a: 1 });
	});

	test('a trailing slash on the API url does not double the slash', () => {
		const proxied = buildProxyRequest(new Request('http://localhost:3000/api/health'), '1.1.1.1', 'http://api:3001/');
		expect(proxied.url).toBe('http://api:3001/api/health');
	});
});

describe('declaresBodyTooLarge', () => {
	const withLength = (value?: string) =>
		new Request('http://localhost:3000/api/analyses', {
			method: 'POST',
			headers: value === undefined ? {} : { 'content-length': value },
			body: 'x'
		});

	test('is true only when the declared length exceeds the limit', () => {
		expect(declaresBodyTooLarge(withLength('16777217'), 16 * 1024 * 1024)).toBe(true);
		expect(declaresBodyTooLarge(withLength('16777216'), 16 * 1024 * 1024)).toBe(false);
		expect(declaresBodyTooLarge(withLength('100'), 16 * 1024 * 1024)).toBe(false);
	});

	test('is false when the length is missing or not a number', () => {
		expect(declaresBodyTooLarge(new Request('http://localhost:3000/api/health'), 10)).toBe(false);
		expect(declaresBodyTooLarge(withLength('abc'), 10)).toBe(false);
	});
});
