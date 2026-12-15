// Test-only worker entry: dies abruptly on the input "crash", otherwise behaves like the real worker.
import { parentPort } from 'node:worker_threads';

parentPort!.on('message', (message: { gpxText?: string }) => {
	if (message?.gpxText === 'crash') process.exit(1);
});

await import('../../src/modules/analysis/worker');
