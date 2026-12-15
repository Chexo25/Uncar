import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { GPSPoint } from '@uncar/shared';
import { InvalidGpxError, parseGpx } from '../../src/modules/analysis/gpxParser';

const fixtures = path.join(import.meta.dir, '..', 'fixtures');
const names = readdirSync(path.join(fixtures, 'gpx'))
	.filter((f) => f.endsWith('.gpx'))
	.map((f) => f.replace(/\.gpx$/, ''));

function golden(name: string): GPSPoint[] {
	const raw = JSON.parse(readFileSync(path.join(fixtures, 'golden', `${name}.points.json`), 'utf-8'));
	return raw.map((p: GPSPoint & { time: string }) => ({ ...p, time: new Date(p.time) }));
}

const wrap = (body: string, ns = '') =>
	`<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"${ns}>${body}</gpx>`;

describe('parseGpx parity with legacy DOM parser', () => {
	test('fixtures list is not empty', () => {
		expect(names.length).toBeGreaterThanOrEqual(9);
	});
	for (const name of names) {
		test(`matches golden points for ${name}`, () => {
			const text = readFileSync(path.join(fixtures, 'gpx', `${name}.gpx`), 'utf-8');
			expect(parseGpx(text)).toEqual(golden(name));
		});
	}
});

describe('parseGpx behaviour', () => {
	test('rejects empty, malformed and point-less documents', () => {
		for (const text of ['', 'not xml at all', '<gpx><trk><trkseg></trkseg></trk></gpx>', '<gpx><unclosed']) {
			expect(() => parseGpx(text)).toThrow(InvalidGpxError);
		}
	});

	test('rejects a GPX whose points have no time', () => {
		const text = wrap('<trk><trkseg><trkpt lat="1" lon="2"></trkpt><trkpt lat="1.1" lon="2"/></trkseg></trk>');
		expect(() => parseGpx(text)).toThrow(InvalidGpxError);
	});

	test('skips untimed points but keeps the others', () => {
		const text = wrap(
			'<trk><trkseg><trkpt lat="47" lon="0.6"><time>2024-01-15T08:00:00Z</time></trkpt><trkpt lat="47.1" lon="0.6"/><trkpt lat="47.2" lon="0.6"><time>2024-01-15T08:00:10Z</time></trkpt></trkseg></trk>'
		);
		expect(parseGpx(text).map((p) => p.lat)).toEqual([47, 47.2]);
	});

	test('reads a namespaced speed extension into speed', () => {
		const text = wrap(
			'<trk><trkseg><trkpt lat="47" lon="0.6"><time>2024-01-15T08:00:00Z</time><extensions><gpxtrx:speed>3.5</gpxtrx:speed></extensions></trkpt></trkseg></trk>',
			' xmlns:gpxtrx="http://example.com/gpxtrx"'
		);
		expect(parseGpx(text)[0].speed).toBe(3.5);
	});

	test('flattens several tracks and segments in document order', () => {
		const pt = (lat: number, sec: number) =>
			`<trkpt lat="${lat}" lon="0.6"><time>2024-01-15T08:00:${String(sec).padStart(2, '0')}Z</time></trkpt>`;
		const text = wrap(
			`<trk><trkseg>${pt(1, 0)}${pt(2, 1)}</trkseg><trkseg>${pt(3, 2)}</trkseg></trk><trk><trkseg>${pt(4, 3)}</trkseg></trk>`
		);
		expect(parseGpx(text).map((p) => p.lat)).toEqual([1, 2, 3, 4]);
	});

	test('computes distance and calculatedSpeed between consecutive points', () => {
		const text = wrap(
			'<trk><trkseg><trkpt lat="47" lon="0.6"><time>2024-01-15T08:00:00Z</time></trkpt><trkpt lat="47.001" lon="0.6"><time>2024-01-15T08:00:10Z</time></trkpt></trkseg></trk>'
		);
		const [a, b] = parseGpx(text);
		expect(a.distance).toBe(0);
		expect(b.distance).toBeCloseTo(111.19, 1);
		expect(b.calculatedSpeed).toBeCloseTo(11.119, 2);
	});

	test('an invalid time value is skipped rather than producing an Invalid Date', () => {
		const text = wrap(
			'<trk><trkseg><trkpt lat="47" lon="0.6"><time>nope</time></trkpt><trkpt lat="47.1" lon="0.6"><time>2024-01-15T08:00:00Z</time></trkpt></trkseg></trk>'
		);
		expect(parseGpx(text)).toHaveLength(1);
	});
});
