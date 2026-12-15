import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import type { Env } from '../../config/env';
import type { Db } from '../../db/client';
import * as schema from '../../db/schema';

export interface AuthDeps {
	db: Db;
	env: Env;
	/** Removes every stored file of the user; called before the account row is deleted. */
	deleteUserData: (userId: string) => Promise<void>;
}

const MINUTE = 60;
const HOUR = 3600;

export function createAuth({ db, env, deleteUserData }: AuthDeps) {
	return betterAuth({
		database: drizzleAdapter(db, { provider: 'pg', schema }),
		secret: env.betterAuthSecret,
		baseURL: env.betterAuthUrl,
		advanced: {
			database: { generateId: () => crypto.randomUUID() },
			// The client IP is only trusted when it comes from our own proxy.
			ipAddress: { ipAddressHeaders: env.trustProxy ? ['x-forwarded-for'] : [] }
		},

		emailAndPassword: { enabled: true, minPasswordLength: 8 },

		rateLimit: {
			enabled: true,
			storage: 'memory',
			customRules: {
				'/sign-in/email': { window: MINUTE, max: env.rateLimits.signInPerMinute },
				'/sign-up/email': { window: HOUR, max: env.rateLimits.signUpPerHour },
				'/delete-user': { window: HOUR, max: env.rateLimits.deleteUserPerHour }
			}
		},

		user: {
			additionalFields: {
				// GDPR: timestamp of the explicit consent given at sign-up
				consentGivenAt: {
					type: 'date',
					required: true,
					input: false,
					defaultValue: () => new Date()
				}
			},
			deleteUser: { enabled: true }
		},

		hooks: {
			before: createAuthMiddleware(async (ctx) => {
				if (ctx.path === '/sign-up/email') {
					const body = ctx.body as { consent?: unknown } | undefined;
					if (body?.consent !== true) {
						throw new APIError('BAD_REQUEST', { message: 'Le consentement est requis.' });
					}
				}
			})
		},

		databaseHooks: {
			user: {
				delete: {
					before: async (user) => {
						await deleteUserData(user.id);
					}
				}
			}
		}
	});
}

export type Auth = ReturnType<typeof createAuth>;
