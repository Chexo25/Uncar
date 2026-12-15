import { describe, expect, test } from 'bun:test';
import { confidenceBadgeClass, formatDuration, formatTotalDuration } from '../src/lib/format';
import { describeApiError } from '../src/lib/api/messages';
import { ApiError } from '../src/lib/api/client';

describe('format', () => {
	test('formatDuration shows minutes and seconds', () => {
		expect(formatDuration(0)).toBe('0m 0s');
		expect(formatDuration(125.7)).toBe('2m 5s');
	});

	test('formatTotalDuration shows hours and minutes', () => {
		expect(formatTotalDuration(3 * 3600 + 25 * 60 + 59)).toBe('3h 25m');
		expect(formatTotalDuration(59)).toBe('0h 0m');
	});

	test('confidenceBadgeClass has green >= 80, yellow >= 60, red below', () => {
		expect(confidenceBadgeClass(95)).toContain('green');
		expect(confidenceBadgeClass(80)).toContain('green');
		expect(confidenceBadgeClass(79)).toContain('yellow');
		expect(confidenceBadgeClass(60)).toContain('yellow');
		expect(confidenceBadgeClass(59)).toContain('red');
	});
});

describe('describeApiError', () => {
	test('appends the wait time for rate limited and busy answers', () => {
		expect(describeApiError(new ApiError(429, 'Trop de requêtes. Réessayez plus tard.', 42))).toBe(
			'Trop de requêtes. Réessayez plus tard. Réessayez dans 42 s.'
		);
		expect(describeApiError(new ApiError(503, 'Le serveur est occupé.', 5))).toBe('Le serveur est occupé. Réessayez dans 5 s.');
	});

	test('keeps the plain message otherwise and handles unknown errors', () => {
		expect(describeApiError(new ApiError(400, 'Fichier invalide.'))).toBe('Fichier invalide.');
		expect(describeApiError(new Error('boom'))).toBe('Une erreur est survenue. Réessayez plus tard.');
		expect(describeApiError('weird')).toBe('Une erreur est survenue. Réessayez plus tard.');
	});
});
