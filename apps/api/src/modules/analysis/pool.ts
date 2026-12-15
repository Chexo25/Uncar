import { Worker } from 'node:worker_threads';
import type { AnalysisResult } from '@uncar/shared';
import { InvalidGpxError } from './gpxParser';
import type { WorkerRequest, WorkerResponse } from './worker';

export class PoolBusyError extends Error {
	constructor(public readonly retryAfterSeconds = 5) {
		super('Le serveur est occupé. Réessayez dans quelques instants.');
		this.name = 'PoolBusyError';
	}
}

export interface AnalysisPool {
	analyze(gpxText: string): Promise<AnalysisResult>;
	close(): Promise<void>;
}

export interface AnalysisPoolOptions {
	size: number;
	maxQueue: number;
	gtfsDir: string;
	/** Worker entry point; overridable for tests. */
	workerUrl?: URL;
}

interface Job {
	gpxText: string;
	resolve: (result: AnalysisResult) => void;
	reject: (error: Error) => void;
}

interface Slot {
	worker: Worker;
	ready: boolean;
	current: (Job & { id: number }) | null;
}

function reviveError(error: { name: string; message: string }): Error {
	if (error.name === 'InvalidGpxError') return new InvalidGpxError(error.message);
	const revived = new Error(error.message);
	revived.name = error.name;
	return revived;
}

/**
 * Fixed-size pool of analysis worker threads. Each worker loads its own GTFS index
 * (about 700 MB of RSS per worker on the real dataset). At most `size` analyses run and
 * `maxQueue` wait; further calls fail fast with `PoolBusyError`.
 */
export async function createAnalysisPool(options: AnalysisPoolOptions): Promise<AnalysisPool> {
	const workerUrl = options.workerUrl ?? new URL('./worker.ts', import.meta.url);
	const queue: Job[] = [];
	const slots: Slot[] = [];
	let closed = false;
	let nextId = 1;

	function spawn(slot?: Slot): Promise<Slot> {
		const worker = new Worker(workerUrl, { workerData: { gtfsDir: options.gtfsDir } });
		const target: Slot = slot ?? { worker, ready: false, current: null };
		target.worker = worker;
		target.ready = false;
		if (!slot) slots.push(target);

		return new Promise<Slot>((resolveReady, rejectReady) => {
			let settled = false;

			worker.on('message', (message: WorkerResponse) => {
				if (message.type === 'ready') {
					target.ready = true;
					settled = true;
					resolveReady(target);
					dispatch();
					return;
				}
				const job = target.current;
				if (!job || job.id !== message.id) return;
				target.current = null;
				if (message.ok) job.resolve(message.result);
				else job.reject(reviveError(message.error));
				dispatch();
			});

			const onDeath = (error: Error) => {
				if (target.worker !== worker) return;
				const job = target.current;
				target.current = null;
				target.ready = false;
				job?.reject(new Error('L’analyse a échoué de façon inattendue.', { cause: error }));
				if (!settled) {
					settled = true;
					rejectReady(error);
				}
				if (!closed) {
					spawn(target).catch((spawnError) => console.error('Analysis worker restart failed:', spawnError));
				}
			};
			worker.on('error', onDeath);
			worker.on('exit', (code) => {
				if (code !== 0 || target.current) onDeath(new Error(`Analysis worker exited with code ${code}`));
			});
		});
	}

	function dispatch() {
		while (queue.length > 0) {
			const slot = slots.find((s) => s.ready && !s.current);
			if (!slot) return;
			const job = queue.shift()!;
			const id = nextId++;
			slot.current = { ...job, id };
			slot.worker.postMessage({ id, gpxText: job.gpxText } satisfies WorkerRequest);
		}
	}

	await Promise.all(Array.from({ length: options.size }, () => spawn()));

	return {
		analyze(gpxText) {
			if (closed) return Promise.reject(new Error('Le service d’analyse est fermé.'));
			const idle = slots.some((s) => s.ready && !s.current);
			if (!idle && queue.length >= options.maxQueue) {
				return Promise.reject(new PoolBusyError());
			}
			return new Promise<AnalysisResult>((resolve, reject) => {
				queue.push({ gpxText, resolve, reject });
				dispatch();
			});
		},

		async close() {
			closed = true;
			const closing = new Error('Le service d’analyse est fermé.');
			for (const job of queue.splice(0)) job.reject(closing);
			await Promise.all(
				slots.map((slot) => {
					slot.current?.reject(closing);
					slot.current = null;
					return slot.worker.terminate();
				})
			);
		}
	};
}
