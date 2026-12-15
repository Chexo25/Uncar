const HOP_BY_HOP = new Set([
	'connection',
	'keep-alive',
	'proxy-authenticate',
	'proxy-authorization',
	'te',
	'trailer',
	'transfer-encoding',
	'upgrade',
	'host',
	'expect'
]);

export function isApiPath(pathname: string): boolean {
	return pathname === '/api' || pathname.startsWith('/api/');
}

/**
 * Builds the request forwarded to the API. The client address is set from the socket seen by this
 * server: any forwarding header sent by the browser is dropped, so a client cannot choose the
 * identity the API rate limits on.
 */
export function buildProxyRequest(request: Request, clientAddress: string, apiUrl: string): Request {
	const source = new URL(request.url);
	const target = new URL(source.pathname + source.search, apiUrl.endsWith('/') ? apiUrl : `${apiUrl}/`);

	const headers = new Headers();
	for (const [name, value] of request.headers) {
		const lower = name.toLowerCase();
		if (HOP_BY_HOP.has(lower) || lower.startsWith('x-forwarded-') || lower === 'forwarded') continue;
		headers.set(name, value);
	}
	headers.set('x-forwarded-for', clientAddress);
	// the proxy streams the answer untouched: ask for it uncompressed so headers stay accurate
	headers.set('accept-encoding', 'identity');

	const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
	return new Request(target, {
		method: request.method,
		headers,
		body: hasBody ? request.body : undefined,
		// required by fetch when streaming a request body
		duplex: 'half',
		redirect: 'manual'
	} as RequestInit);
}

/** True when the request announces a body larger than `maxBytes` (checked before any streaming). */
export function declaresBodyTooLarge(request: Request, maxBytes: number): boolean {
	const declared = Number(request.headers.get('content-length'));
	return Number.isFinite(declared) && declared > maxBytes;
}
