import { Hono } from 'hono';
import type { AnalysisResult } from '@uncar/shared';
import type { Env } from '../config/env';
import type { Auth } from '../modules/auth/auth';
import type { SubmissionsService } from '../modules/submissions/service';
import { getClientIp } from './middleware/clientIp';
import { errorHandler } from './middleware/errors';
import { rateLimit } from './middleware/rateLimit';
import { requireSession } from './middleware/session';
import type { RateLimitStore } from './rateLimitStore';
import { analysesRoutes } from './routes/analyses';
import { submissionsRoutes } from './routes/submissions';

export interface AppDeps {
	env: Env;
	auth: Auth;
	pool: { analyze(gpxText: string): Promise<AnalysisResult> };
	submissions: SubmissionsService;
	rateLimitStore: RateLimitStore;
}

export function createApp(deps: AppDeps) {
	const { env, auth, rateLimitStore: store } = deps;
	const app = new Hono().basePath('/api');
	const session = requireSession(auth);

	app.onError(errorHandler);

	app.use(
		'*',
		rateLimit({
			store,
			name: 'global',
			windowMs: 60_000,
			max: env.rateLimits.globalPerMinute,
			key: (c) => getClientIp(c, env.trustProxy)
		})
	);

	app.get('/health', (c) => c.json({ status: 'ok', service: 'uncar-backend' }));

	// Better Auth applies its own limits (sign-in, sign-up, delete-user); its 429 is re-shaped here
	// so every limit answers the same way (French message, standard Retry-After header).
	app.on(['GET', 'POST'], '/auth/*', async (c) => {
		const response = await auth.handler(c.req.raw);
		if (response.status === 429) {
			const retryAfter = response.headers.get('x-retry-after') ?? '60';
			return c.json({ error: 'Trop de requêtes. Réessayez plus tard.' }, 429, { 'Retry-After': retryAfter });
		}
		return response;
	});

	app.route(
		'/analyses',
		analysesRoutes({
			pool: deps.pool,
			store,
			limits: { perMinute: env.rateLimits.analysesPerMinute, perDay: env.rateLimits.analysesPerDay },
			requireSession: session
		})
	);
	app.route(
		'/submissions',
		submissionsRoutes({
			submissions: deps.submissions,
			store,
			limits: { submitPerHour: env.rateLimits.submissionsPerHour, listPerMinute: env.rateLimits.listSubmissionsPerMinute },
			requireSession: session
		})
	);

	return app;
}
