import type { Handle } from '@sveltejs/kit/hooks';
import { buildProxyRequest, declaresBodyTooLarge, isApiPath } from '#lib/server/proxy.js';

// Same ceiling as the API (16 MB for the whole multipart body).
const MAX_BODY_BYTES = 16 * 1024 * 1024;

// Read straight from the process environment: the container sets it at run time.
const API_URL = process.env.API_URL ?? 'http://localhost:3001';

/** Forwards `/api/*` to the API service, streaming bodies in both directions. */
export const handle: Handle = async ({ event, resolve }) => {
	if (!isApiPath(event.url.pathname)) return resolve(event);

	// An oversized upload is refused here: the API would close the connection while it is still being
	// streamed, which the browser would see as a gateway error instead of a clear 413.
	if (declaresBodyTooLarge(event.request, MAX_BODY_BYTES)) {
		return Response.json({ error: 'Fichier trop volumineux (max 15 Mo).' }, { status: 413 });
	}

	const proxied = buildProxyRequest(event.request, event.getClientAddress(), API_URL);
	try {
		return await fetch(proxied);
	} catch (error) {
		console.error('API proxy error:', error);
		return Response.json({ error: 'Le service est momentanément indisponible.' }, { status: 502 });
	}
};
