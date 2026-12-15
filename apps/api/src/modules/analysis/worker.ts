import { parentPort, workerData } from 'node:worker_threads';
import { loadGtfsIndex } from '../gtfs/loader';
import { analyzeGpx } from './analyze';

if (!parentPort) throw new Error('worker.ts must run inside a worker thread');
const port = parentPort;

export interface WorkerRequest {
	id: number;
	gpxText: string;
}

export type WorkerResponse =
	| { type: 'ready' }
	| { type: 'result'; id: number; ok: true; result: ReturnType<typeof analyzeGpx> }
	| { type: 'result'; id: number; ok: false; error: { name: string; message: string } };

const gtfs = await loadGtfsIndex((workerData as { gtfsDir: string }).gtfsDir);

port.on('message', (request: WorkerRequest) => {
	try {
		const result = analyzeGpx(request.gpxText, gtfs);
		port.postMessage({ type: 'result', id: request.id, ok: true, result } satisfies WorkerResponse);
	} catch (error) {
		const err = error instanceof Error ? error : new Error(String(error));
		port.postMessage({
			type: 'result',
			id: request.id,
			ok: false,
			error: { name: err.name, message: err.message }
		} satisfies WorkerResponse);
	}
});

port.postMessage({ type: 'ready' } satisfies WorkerResponse);
