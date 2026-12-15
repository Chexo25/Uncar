import { createMiddleware } from 'hono/factory';
import type { Auth } from '../../modules/auth/auth';

export interface SessionUser {
	id: string;
	name: string;
	email: string;
}

export type SessionVariables = { user: SessionUser };

export function requireSession(auth: Pick<Auth, 'api'>) {
	return createMiddleware<{ Variables: SessionVariables }>(async (c, next) => {
		const session = await auth.api.getSession({ headers: c.req.raw.headers });
		if (!session?.user) {
			return c.json({ error: 'Non authentifié.' }, 401);
		}
		c.set('user', { id: session.user.id, name: session.user.name, email: session.user.email });
		await next();
	});
}
