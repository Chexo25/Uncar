import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { z } from 'zod';
import { InvalidOperationError } from '@uncar/shared';
import { errorHandler } from '../../src/http/middleware/errors';
import { InvalidGpxError } from '../../src/modules/analysis/gpxParser';
import { PoolBusyError } from '../../src/modules/analysis/pool';
import { SubmissionError } from '../../src/modules/submissions/service';

async function respond(error: unknown) {
	const app = new Hono();
	app.onError(errorHandler);
	app.get('/', () => {
		throw error;
	});
	const response = await app.request('/');
	return { response, body: (await response.json()) as { error: string } };
}

describe('errorHandler', () => {
	test('maps domain errors to 400 with their French message', async () => {
		for (const error of [new InvalidGpxError(), new SubmissionError('Vide.'), new InvalidOperationError('Segment inconnu.')]) {
			const { response, body } = await respond(error);
			expect(response.status).toBe(400);
			expect(body.error).toBe(error.message);
		}
	});

	test('maps validation errors to 400', async () => {
		const parsed = z.object({ a: z.string() }).safeParse({});
		const { response, body } = await respond(parsed.error);
		expect(response.status).toBe(400);
		expect(body.error).toBe('Requête invalide.');
	});

	test('maps a busy pool to 503 with Retry-After', async () => {
		const { response } = await respond(new PoolBusyError(7));
		expect(response.status).toBe(503);
		expect(response.headers.get('Retry-After')).toBe('7');
	});

	test('never leaks the message of an unknown error', async () => {
		const original = console.error;
		console.error = () => {};
		try {
			const { response, body } = await respond(new Error('secret db password'));
			expect(response.status).toBe(500);
			expect(body.error).toBe('Une erreur interne est survenue.');
			expect(JSON.stringify(body)).not.toContain('secret');
		} finally {
			console.error = original;
		}
	});
});
