import type { ErrorHandler } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { ZodError } from 'zod';
import { InvalidOperationError } from '@uncar/shared';
import { InvalidGpxError } from '../../modules/analysis/gpxParser';
import { PoolBusyError } from '../../modules/analysis/pool';
import { SubmissionError } from '../../modules/submissions/service';

export const errorHandler: ErrorHandler = (error, c) => {
	if (error instanceof HTTPException) return error.getResponse();

	if (error instanceof InvalidGpxError || error instanceof SubmissionError || error instanceof InvalidOperationError) {
		return c.json({ error: error.message }, 400);
	}
	if (error instanceof ZodError) {
		return c.json({ error: 'Requête invalide.' }, 400);
	}
	if (error instanceof PoolBusyError) {
		c.header('Retry-After', String(error.retryAfterSeconds));
		return c.json({ error: error.message }, 503);
	}

	console.error('Unhandled error:', error);
	return c.json({ error: 'Une erreur interne est survenue.' }, 500);
};
