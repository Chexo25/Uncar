import { z } from 'zod';

export class EnvError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'EnvError';
	}
}

const positiveInt = (fallback: number) =>
	z
		.string()
		.regex(/^\d+$/, 'must be a positive integer')
		.transform(Number)
		.refine((n) => n > 0, 'must be greater than 0')
		.optional()
		.transform((n) => n ?? fallback);

const schema = z.object({
	DATABASE_URL: z.string().min(1),
	BETTER_AUTH_SECRET: z.string().min(32, 'must be at least 32 characters'),
	BETTER_AUTH_URL: z.string().url(),
	UPLOAD_DIR: z.string().min(1),
	GTFS_DIR: z.string().min(1),
	TRUST_PROXY: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
	PORT: positiveInt(3001),
	ANALYSIS_WORKERS: positiveInt(2),
	ANALYSIS_QUEUE_MAX: positiveInt(4),
	RATE_LIMIT_SIGN_IN_PER_MINUTE: positiveInt(5),
	RATE_LIMIT_SIGN_UP_PER_HOUR: positiveInt(5),
	RATE_LIMIT_DELETE_USER_PER_HOUR: positiveInt(3),
	RATE_LIMIT_ANALYSES_PER_MINUTE: positiveInt(10),
	RATE_LIMIT_ANALYSES_PER_DAY: positiveInt(100),
	RATE_LIMIT_SUBMISSIONS_PER_HOUR: positiveInt(20),
	RATE_LIMIT_LIST_SUBMISSIONS_PER_MINUTE: positiveInt(60),
	RATE_LIMIT_GLOBAL_PER_MINUTE: positiveInt(300)
});

export interface RateLimits {
	signInPerMinute: number;
	signUpPerHour: number;
	deleteUserPerHour: number;
	analysesPerMinute: number;
	analysesPerDay: number;
	submissionsPerHour: number;
	listSubmissionsPerMinute: number;
	globalPerMinute: number;
}

export interface Env {
	databaseUrl: string;
	betterAuthSecret: string;
	betterAuthUrl: string;
	uploadDir: string;
	gtfsDir: string;
	trustProxy: boolean;
	port: number;
	analysisWorkers: number;
	analysisQueueMax: number;
	rateLimits: RateLimits;
}

export function loadEnv(source: Record<string, string | undefined>): Env {
	const parsed = schema.safeParse(source);
	if (!parsed.success) {
		const problems = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
		throw new EnvError(`Invalid environment configuration:\n- ${problems.join('\n- ')}`);
	}
	const v = parsed.data;
	return {
		databaseUrl: v.DATABASE_URL,
		betterAuthSecret: v.BETTER_AUTH_SECRET,
		betterAuthUrl: v.BETTER_AUTH_URL,
		uploadDir: v.UPLOAD_DIR,
		gtfsDir: v.GTFS_DIR,
		trustProxy: v.TRUST_PROXY,
		port: v.PORT,
		analysisWorkers: v.ANALYSIS_WORKERS,
		analysisQueueMax: v.ANALYSIS_QUEUE_MAX,
		rateLimits: {
			signInPerMinute: v.RATE_LIMIT_SIGN_IN_PER_MINUTE,
			signUpPerHour: v.RATE_LIMIT_SIGN_UP_PER_HOUR,
			deleteUserPerHour: v.RATE_LIMIT_DELETE_USER_PER_HOUR,
			analysesPerMinute: v.RATE_LIMIT_ANALYSES_PER_MINUTE,
			analysesPerDay: v.RATE_LIMIT_ANALYSES_PER_DAY,
			submissionsPerHour: v.RATE_LIMIT_SUBMISSIONS_PER_HOUR,
			listSubmissionsPerMinute: v.RATE_LIMIT_LIST_SUBMISSIONS_PER_MINUTE,
			globalPerMinute: v.RATE_LIMIT_GLOBAL_PER_MINUTE
		}
	};
}
