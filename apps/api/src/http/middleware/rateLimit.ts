import type { Context, MiddlewareHandler } from 'hono';
import type { RateLimitStore } from '../rateLimitStore';

export interface RateLimitOptions {
	store: RateLimitStore;
	/** Namespace of this limiter; counters of different names never mix. */
	name: string;
	windowMs: number;
	max: number;
	key: (c: Context) => string;
}

export function rateLimit(options: RateLimitOptions): MiddlewareHandler {
	return async (c, next) => {
		const now = Date.now();
		const { count, resetAt } = options.store.hit(`${options.name}:${options.key(c)}`, options.windowMs, now);
		const resetSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));

		c.header('RateLimit-Limit', String(options.max));
		c.header('RateLimit-Remaining', String(Math.max(0, options.max - count)));
		c.header('RateLimit-Reset', String(resetSeconds));

		if (count > options.max) {
			c.header('Retry-After', String(resetSeconds));
			return c.json({ error: 'Trop de requêtes. Réessayez plus tard.' }, 429);
		}
		await next();
	};
}
