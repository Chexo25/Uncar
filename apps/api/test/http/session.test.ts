import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { requireSession, type SessionVariables } from '../../src/http/middleware/session';

function appWith(session: unknown) {
	const auth = { api: { getSession: async () => session } } as never;
	const app = new Hono<{ Variables: SessionVariables }>();
	app.use('*', requireSession(auth));
	app.get('/', (c) => c.json({ id: c.get('user').id }));
	return app;
}

describe('requireSession', () => {
	test('answers 401 in French without a session', async () => {
		const response = await appWith(null).request('/');
		expect(response.status).toBe(401);
		expect(await response.json()).toEqual({ error: 'Non authentifié.' });
	});

	test('exposes the user to the handler', async () => {
		const response = await appWith({ user: { id: 'u1', name: 'N', email: 'e@x.y' } }).request('/');
		expect(await response.json()).toEqual({ id: 'u1' });
	});
});
