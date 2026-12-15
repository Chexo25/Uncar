import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { AnalysisResult } from '@uncar/shared';
import { rateLimit } from '../middleware/rateLimit';
import type { SessionVariables } from '../middleware/session';
import type { RateLimitStore } from '../rateLimitStore';
import { MAX_BODY_BYTES, readGpxUpload } from '../uploads';

export interface AnalysesRouteDeps {
	pool: { analyze(gpxText: string): Promise<AnalysisResult> };
	store: RateLimitStore;
	limits: { perMinute: number; perDay: number };
	requireSession: MiddlewareHandler;
}

/** Summaries only: points stay on the server (they can be hundreds of thousands). */
export function toSummary(result: AnalysisResult) {
	return {
		segments: result.segments.map(({ points: _points, ...summary }) => summary),
		totalDistanceMeters: result.totalDistanceMeters,
		durationSeconds: result.durationSeconds,
		maxSpeed: result.maxSpeed
	};
}

export function analysesRoutes(deps: AnalysesRouteDeps) {
	const userKey = (c: { get(key: 'user'): { id: string } }) => c.get('user').id;
	const routes = new Hono<{ Variables: SessionVariables }>();

	routes.post(
		'/',
		bodyLimit({
			maxSize: MAX_BODY_BYTES,
			onError: (c) => c.json({ error: 'Fichier trop volumineux (max 15 Mo).' }, 413)
		}),
		deps.requireSession,
		rateLimit({ store: deps.store, name: 'analyses-minute', windowMs: 60_000, max: deps.limits.perMinute, key: userKey }),
		rateLimit({ store: deps.store, name: 'analyses-day', windowMs: 86_400_000, max: deps.limits.perDay, key: userKey }),
		async (c) => {
			const upload = await readGpxUpload(c);
			const result = await deps.pool.analyze(new TextDecoder().decode(upload.bytes));
			return c.json(toSummary(result));
		}
	);

	return routes;
}
