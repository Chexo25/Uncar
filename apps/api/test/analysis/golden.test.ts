import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { analyzeGpx, analyzeTrace } from '../../src/modules/analysis/analyze';
import { InvalidGpxError, parseGpx } from '../../src/modules/analysis/gpxParser';
import { loadGtfsIndex } from '../../src/modules/gtfs/loader';

const fixtures = path.join(import.meta.dir, '..', 'fixtures');
const names = readdirSync(path.join(fixtures, 'gpx'))
	.filter((f) => f.endsWith('.gpx'))
	.map((f) => f.replace(/\.gpx$/, ''));
const gtfs = await loadGtfsIndex(path.join(fixtures, 'gtfs'));

const roundTrip = (value: unknown) => JSON.parse(JSON.stringify(value));

describe('analysis matches the legacy algorithm', () => {
	test('covers the expected fixtures including the sampled large trace', () => {
		expect(names).toContain('large-15k');
		expect(names).toContain('mixed-trip');
	});

	for (const name of names) {
		test(`golden: ${name}`, () => {
			const text = readFileSync(path.join(fixtures, 'gpx', `${name}.gpx`), 'utf-8');
			const expected = JSON.parse(readFileSync(path.join(fixtures, 'golden', `${name}.analysis.json`), 'utf-8'));
			expect(roundTrip(analyzeGpx(text, gtfs))).toEqual(expected);
		});
	}
});

describe('analyzeGpx', () => {
	test('rejects a GPX without timed points', () => {
		expect(() => analyzeGpx('<gpx></gpx>', gtfs)).toThrow(InvalidGpxError);
	});

	test('analyzeTrace of a single point yields no segments and zero metrics', () => {
		const text = `<gpx><trk><trkseg><trkpt lat="47" lon="0.6"><time>2024-01-15T08:00:00Z</time></trkpt></trkseg></trk></gpx>`;
		const result = analyzeTrace(parseGpx(text), gtfs);
		expect(result.segments).toEqual([]);
		expect(result.durationSeconds).toBe(0);
		expect(result.totalDistanceMeters).toBe(0);
	});

	test('handles a very large trace without exceeding the call stack (200k points)', () => {
		const start = Date.UTC(2024, 0, 15, 8);
		const pts = Array.from({ length: 200_000 }, (_, i) => ({
			lat: 47 + i * 1e-6,
			lon: 0.6,
			time: new Date(start + i * 1000),
			distance: i === 0 ? 0 : 0.11,
			calculatedSpeed: 0.11
		}));
		expect(() => analyzeTrace(pts, gtfs)).not.toThrow();
	});
});
