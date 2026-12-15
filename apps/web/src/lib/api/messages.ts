import { ApiError } from './client';

const GENERIC = 'Une erreur est survenue. Réessayez plus tard.';

/** User-facing French message for an error raised by the API client. */
export function describeApiError(error: unknown): string {
	if (!(error instanceof ApiError)) return GENERIC;
	if (error.retryAfterSeconds && (error.status === 429 || error.status === 503)) {
		return `${error.message} Réessayez dans ${error.retryAfterSeconds} s.`;
	}
	return error.message;
}
