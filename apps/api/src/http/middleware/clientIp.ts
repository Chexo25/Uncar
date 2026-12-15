import { isIP } from 'node:net';
import type { Context } from 'hono';

/** Bindings made available to handlers by `Bun.serve` (`app.fetch(request, { server })`). */
export interface ServerBindings {
	server?: { requestIP(request: Request): { address: string } | null };
}

/**
 * Client address used as rate limit key. `X-Forwarded-For` is only honoured when the API sits
 * behind our own proxy (`TRUST_PROXY=true`); otherwise any client could pick its own bucket.
 */
export function getClientIp(c: Context, trustProxy: boolean): string {
	if (trustProxy) {
		const first = c.req.header('x-forwarded-for')?.split(',')[0]?.trim();
		if (first && isIP(first)) return first;
	}
	const bindings = c.env as ServerBindings | undefined;
	return bindings?.server?.requestIP(c.req.raw)?.address ?? 'unknown';
}
