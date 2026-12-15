import { describe, expect, test } from 'bun:test';
import { EnvError, loadEnv } from '../../src/config/env';

const valid = {
	DATABASE_URL: 'postgres://u:p@localhost:5432/db',
	BETTER_AUTH_SECRET: 'x'.repeat(32),
	BETTER_AUTH_URL: 'http://localhost:3000',
	UPLOAD_DIR: '/data/gpx',
	GTFS_DIR: '/data/gtfs'
};

describe('loadEnv', () => {
	test('applies defaults for optional values', () => {
		const env = loadEnv(valid);
		expect(env.port).toBe(3001);
		expect(env.trustProxy).toBe(false);
		expect(env.analysisWorkers).toBe(2);
		expect(env.analysisQueueMax).toBe(4);
		expect(env.rateLimits).toEqual({
			signInPerMinute: 5,
			signUpPerHour: 5,
			deleteUserPerHour: 3,
			analysesPerMinute: 10,
			analysesPerDay: 100,
			submissionsPerHour: 20,
			listSubmissionsPerMinute: 60,
			globalPerMinute: 300
		});
	});

	test('lists every invalid key in a single EnvError', () => {
		try {
			loadEnv({ ...valid, DATABASE_URL: undefined, BETTER_AUTH_SECRET: 'short' });
			throw new Error('should have thrown');
		} catch (error) {
			expect(error).toBeInstanceOf(EnvError);
			expect((error as Error).message).toContain('DATABASE_URL');
			expect((error as Error).message).toContain('BETTER_AUTH_SECRET');
		}
	});

	test('parses TRUST_PROXY=true to boolean', () => {
		expect(loadEnv({ ...valid, TRUST_PROXY: 'true' }).trustProxy).toBe(true);
		expect(loadEnv({ ...valid, TRUST_PROXY: 'false' }).trustProxy).toBe(false);
	});

	test('honours a rate limit override', () => {
		expect(loadEnv({ ...valid, RATE_LIMIT_ANALYSES_PER_MINUTE: '3' }).rateLimits.analysesPerMinute).toBe(3);
	});

	test('rejects non numeric numbers and zero workers', () => {
		expect(() => loadEnv({ ...valid, PORT: 'abc' })).toThrow(EnvError);
		expect(() => loadEnv({ ...valid, ANALYSIS_WORKERS: '0' })).toThrow(EnvError);
	});
});
