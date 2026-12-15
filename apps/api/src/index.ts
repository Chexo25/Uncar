import { EnvError, loadEnv, type Env } from './config/env';
import { createDb } from './db/client';
import { assertMigrationsApplied } from './db/migrate';
import { createApp } from './http/app';
import { MAX_BODY_BYTES } from './http/uploads';
import { createMemoryRateLimitStore } from './http/rateLimitStore';
import { createAnalysisPool } from './modules/analysis/pool';
import { createAuth } from './modules/auth/auth';
import { createWorkbookService } from './modules/export/workbookService';
import { createSubmissionsRepository } from './modules/submissions/repository';
import { createSubmissionsService } from './modules/submissions/service';
import { createStorage } from './modules/submissions/storage';

export interface RunningServer {
	port: number;
	stop(): Promise<void>;
}

export async function startServer(env: Env, options: { port?: number } = {}): Promise<RunningServer> {
	const database = createDb(env.databaseUrl);
	let pool: Awaited<ReturnType<typeof createAnalysisPool>> | undefined;

	try {
		await assertMigrationsApplied(database.db);
		pool = await createAnalysisPool({
			size: env.analysisWorkers,
			maxQueue: env.analysisQueueMax,
			gtfsDir: env.gtfsDir
		});

		const storage = createStorage(env.uploadDir);
		const repo = createSubmissionsRepository(database.db);
		const workbook = createWorkbookService({
			uploadRoot: env.uploadDir,
			listRows: (excludedUserId) => repo.listWorkbookRows(excludedUserId)
		});
		const analysisPool = pool;
		const submissions = createSubmissionsService({
			repo,
			storage,
			workbook,
			analyze: (gpxText) => analysisPool.analyze(gpxText)
		});
		const auth = createAuth({
			db: database.db,
			env,
			deleteUserData: (userId) => submissions.deleteAllForUser(userId)
		});
		const app = createApp({
			env,
			auth,
			pool: analysisPool,
			submissions,
			rateLimitStore: createMemoryRateLimitStore()
		});

		const server = Bun.serve({
			port: options.port ?? env.port,
			// the app receives the server binding to resolve the client socket address
			fetch: (request, bunServer) => app.fetch(request, { server: bunServer }),
			maxRequestBodySize: MAX_BODY_BYTES + 1024 * 1024,
			idleTimeout: 120
		});

		return {
			port: server.port as number,
			async stop() {
				await server.stop(true);
				await analysisPool.close();
				await database.close();
			}
		};
	} catch (error) {
		await pool?.close().catch(() => undefined);
		await database.close().catch(() => undefined);
		throw error;
	}
}

if (import.meta.main) {
	let env: Env;
	try {
		env = loadEnv(process.env);
	} catch (error) {
		console.error(error instanceof EnvError ? error.message : error);
		process.exit(1);
	}

	const running = await startServer(env).catch((error) => {
		console.error('Failed to start the API:', error);
		process.exit(1);
	});
	console.log(`Uncar API listening on :${running.port}`);

	const shutdown = async () => {
		await running.stop();
		process.exit(0);
	};
	process.on('SIGTERM', shutdown);
	process.on('SIGINT', shutdown);
}
