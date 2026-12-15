import { afterEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { analyzeGpx } from '../../src/modules/analysis/analyze';
import { InvalidGpxError } from '../../src/modules/analysis/gpxParser';
import { createAnalysisPool, PoolBusyError, type AnalysisPool } from '../../src/modules/analysis/pool';
import { loadGtfsIndex } from '../../src/modules/gtfs/loader';

const fixtures = path.join(import.meta.dir, '..', 'fixtures');
const gtfsDir = path.join(fixtures, 'gtfs');
const gpx = (name: string) => readFileSync(path.join(fixtures, 'gpx', `${name}.gpx`), 'utf-8');
// `expect(promise).rejects` blocks Bun from delivering worker messages: await the outcome instead.
const failure = (promise: Promise<unknown>): Promise<unknown> =>
	promise.then(
		() => undefined,
		(error: unknown) => error
	);
const roundTrip = (v: unknown) => JSON.parse(JSON.stringify(v));

const pools: AnalysisPool[] = [];
async function newPool(opts: { size: number; maxQueue: number; workerUrl?: URL }) {
	const pool = await createAnalysisPool({ ...opts, gtfsDir });
	pools.push(pool);
	return pool;
}
afterEach(async () => {
	await Promise.all(pools.splice(0).map((p) => p.close()));
});

describe('analysis pool', () => {
	test('returns the same result as the in-process analysis, with real Dates', async () => {
		const pool = await newPool({ size: 1, maxQueue: 2 });
		const result = await pool.analyze(gpx('mixed-trip'));
		const expected = analyzeGpx(gpx('mixed-trip'), await loadGtfsIndex(gtfsDir));
		expect(result.segments[0].startTime).toBeInstanceOf(Date);
		expect(roundTrip(result)).toEqual(roundTrip(expected));
	});

	test('rejects invalid GPX with InvalidGpxError', async () => {
		const pool = await newPool({ size: 1, maxQueue: 2 });
		expect(await failure(pool.analyze('<gpx></gpx>'))).toBeInstanceOf(InvalidGpxError);
	});

	test('rejects with PoolBusyError once the running slot and the queue are full', async () => {
		const pool = await newPool({ size: 1, maxQueue: 1 });
		const first = pool.analyze(gpx('large-15k'));
		const second = pool.analyze(gpx('walk'));
		const third = pool.analyze(gpx('walk'));
		const busy = await failure(third);
		expect(busy).toBeInstanceOf(PoolBusyError);
		expect((busy as PoolBusyError).retryAfterSeconds).toBeGreaterThan(0);
		expect((await first).segments.length).toBeGreaterThan(0);
		expect((await second).segments.length).toBeGreaterThan(0);
	});

	test('runs queued jobs after the running one completes', async () => {
		const pool = await newPool({ size: 1, maxQueue: 3 });
		const results = await Promise.all([pool.analyze(gpx('walk')), pool.analyze(gpx('car')), pool.analyze(gpx('bike'))]);
		expect(results.map((r) => r.segments[0].mode)).toEqual(['walk', 'car', 'bike']);
	});

	test('rejects after close()', async () => {
		const pool = await createAnalysisPool({ size: 1, maxQueue: 1, gtfsDir });
		await pool.close();
		expect(String(await failure(pool.analyze(gpx('walk'))))).toMatch(/ferm|closed/i);
	});

	test('replaces a crashed worker and serves the next call', async () => {
		const pool = await newPool({
			size: 1,
			maxQueue: 2,
			workerUrl: new URL('../helpers/crashing-worker.ts', import.meta.url)
		});
		expect(await failure(pool.analyze('crash'))).toBeInstanceOf(Error);
		const result = await pool.analyze(gpx('walk'));
		expect(result.segments.length).toBeGreaterThan(0);
	});
});
