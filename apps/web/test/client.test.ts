import { describe, expect, test } from 'bun:test';
import { ApiError, createApiClient } from '../src/lib/api/client';

interface Recorded {
	url: string;
	init: RequestInit;
}

function fakeFetch(response: Response | (() => Response) | Error) {
	const calls: Recorded[] = [];
	const fetchFn = (async (url: string, init: RequestInit) => {
		calls.push({ url, init });
		if (response instanceof Error) throw response;
		return typeof response === 'function' ? response() : response.clone();
	}) as unknown as typeof fetch;
	return { fetchFn, calls };
}

const file = new File(['<gpx/>'], 'trip.gpx');
const analysisBody = {
	segments: [
		{
			id: 1,
			mode: 'walk',
			confidence: 80,
			startTime: '2024-01-15T08:00:00.000Z',
			endTime: '2024-01-15T08:10:00.000Z',
			distanceMeters: 800,
			durationSeconds: 600,
			avgSpeed: 1.3
		}
	],
	totalDistanceMeters: 800,
	durationSeconds: 600,
	maxSpeed: 6
};

describe('analyze', () => {
	test('posts the file as multipart to /api/analyses and revives dates', async () => {
		const { fetchFn, calls } = fakeFetch(Response.json(analysisBody));
		const result = await createApiClient(fetchFn).analyze(file);

		expect(calls[0].url).toBe('/api/analyses');
		expect(calls[0].init.method).toBe('POST');
		const form = calls[0].init.body as FormData;
		expect((form.get('file') as File).name).toBe('trip.gpx');
		expect(result.segments[0].startTime).toBeInstanceOf(Date);
		expect(result.totalDistanceMeters).toBe(800);
	});
});

describe('submit', () => {
	test('sends the file and the operations JSON, never segments', async () => {
		const { fetchFn, calls } = fakeFetch(Response.json({ success: true, submissionId: 'abc', createdAt: '2024-01-15T09:00:00Z' }, { status: 201 }));
		const result = await createApiClient(fetchFn).submit(file, [{ type: 'delete', segmentId: 2 }]);

		expect(calls[0].url).toBe('/api/submissions');
		const form = calls[0].init.body as FormData;
		expect(JSON.parse(form.get('operations') as string)).toEqual([{ type: 'delete', segmentId: 2 }]);
		expect(form.has('segments')).toBe(false);
		expect(result.submissionId).toBe('abc');
	});
});

describe('listSubmissions', () => {
	test('returns the list', async () => {
		const { fetchFn, calls } = fakeFetch(Response.json({ submissions: [{ id: 'a', fileSizeBytes: 10, createdAt: '2024-01-15T09:00:00Z' }] }));
		const list = await createApiClient(fetchFn).listSubmissions();
		expect(calls[0].url).toBe('/api/submissions');
		expect(list).toHaveLength(1);
	});
});

describe('errors', () => {
	test.each([
		[401, 'Non authentifié.'],
		[400, 'Le fichier ne semble pas être un tracé GPX valide.'],
		[413, 'Fichier trop volumineux (max 15 Mo).']
	])('status %i throws ApiError with the server French message', async (status, message) => {
		const { fetchFn } = fakeFetch(Response.json({ error: message }, { status }));
		const error = await createApiClient(fetchFn).analyze(file).then(() => null, (e: unknown) => e);
		expect(error).toBeInstanceOf(ApiError);
		expect((error as ApiError).status).toBe(status);
		expect((error as ApiError).message).toBe(message);
	});

	test('429 and 503 expose Retry-After in seconds', async () => {
		for (const status of [429, 503]) {
			const { fetchFn } = fakeFetch(Response.json({ error: 'Trop de requêtes. Réessayez plus tard.' }, { status, headers: { 'Retry-After': '42' } }));
			const error = (await createApiClient(fetchFn).analyze(file).then(() => null, (e: unknown) => e)) as ApiError;
			expect(error.retryAfterSeconds).toBe(42);
		}
	});

	test('a non JSON error body falls back to a generic French message', async () => {
		const { fetchFn } = fakeFetch(new Response('<html>bad gateway</html>', { status: 502 }));
		const error = (await createApiClient(fetchFn).analyze(file).then(() => null, (e: unknown) => e)) as ApiError;
		expect(error.status).toBe(502);
		expect(error.message).toBe('Une erreur est survenue. Réessayez plus tard.');
	});

	test('a network failure becomes ApiError with status 0', async () => {
		const { fetchFn } = fakeFetch(new TypeError('network down'));
		const error = (await createApiClient(fetchFn).analyze(file).then(() => null, (e: unknown) => e)) as ApiError;
		expect(error).toBeInstanceOf(ApiError);
		expect(error.status).toBe(0);
	});

	test('a malformed success body is rejected', async () => {
		const { fetchFn } = fakeFetch(Response.json({ segments: 'nope' }));
		const error = await createApiClient(fetchFn).analyze(file).then(() => null, (e: unknown) => e);
		expect(error).toBeInstanceOf(Error);
	});
});
