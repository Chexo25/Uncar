import { describe, expect, test } from 'bun:test';
import type { GPSPoint, TransportMode } from '@uncar/shared';
import {
	buildSegments,
	createSegment,
	mergeContiguousSameMode,
	mergeShortSegments
} from '../../src/modules/analysis/segmenter';
import { makeSegment, northTrack, T0 } from '../helpers/tracks';

describe('createSegment', () => {
	test('computes duration, distance (first point excluded) and average confidence', () => {
		const points = northTrack({ speed: 2, seconds: 10 });
		const segment = createSegment(7, points, 'walk', [10, 20, 30]);
		expect(segment.id).toBe(7);
		expect(segment.durationSeconds).toBe(10);
		expect(segment.distanceMeters).toBe(20);
		expect(segment.avgSpeed).toBe(2);
		expect(segment.confidence).toBe(20);
	});

	test('defaults confidence to 50 without confidences', () => {
		expect(createSegment(1, northTrack({ speed: 2, seconds: 3 }), 'walk').confidence).toBe(50);
	});
});

describe('mergeContiguousSameMode', () => {
	test('merges same-mode segments with a gap of at most 180 s', () => {
		const merged = mergeContiguousSameMode([
			makeSegment(1, 'car', 0, 100, 1000, 80),
			makeSegment(2, 'car', 160, 300, 2000, 60)
		]);
		expect(merged).toHaveLength(1);
		expect(merged[0].distanceMeters).toBe(3000);
		expect(merged[0].confidence).toBe(70);
		expect(merged[0].durationSeconds).toBe(300);
	});

	test('keeps segments apart when the gap is above 180 s or modes differ', () => {
		expect(
			mergeContiguousSameMode([makeSegment(1, 'car', 0, 100, 1), makeSegment(2, 'car', 400, 500, 1)])
		).toHaveLength(2);
		expect(
			mergeContiguousSameMode([makeSegment(1, 'car', 0, 100, 1), makeSegment(2, 'walk', 100, 200, 1)])
		).toHaveLength(2);
	});
});

describe('mergeShortSegments', () => {
	test('absorbs bike->car transitions with a gap under 60 s into the longer segment mode', () => {
		const result = mergeShortSegments([
			makeSegment(1, 'bike', 0, 100, 500),
			makeSegment(2, 'car', 130, 400, 5000)
		]);
		expect(result).toHaveLength(1);
		expect(result[0].mode).toBe('car');
	});

	test('does not absorb walk->bus_tram (no threshold defined)', () => {
		const result = mergeShortSegments([
			makeSegment(1, 'walk', 0, 100, 100),
			makeSegment(2, 'bus_tram', 110, 400, 3000)
		]);
		expect(result).toHaveLength(2);
	});
});

describe('buildSegments', () => {
	test('returns [] for empty input or mismatched labels', () => {
		expect(buildSegments([], [], [])).toEqual([]);
		expect(buildSegments(northTrack({ speed: 1, seconds: 5 }), ['walk'], [])).toEqual([]);
	});

	test('splits a walk then a car trip into two segments with ids starting at 1', () => {
		const walk = northTrack({ speed: 1.4, seconds: 300 });
		const lastLat = walk.at(-1)!.lat;
		const car = northTrack({ speed: 20, seconds: 300, startSec: 301, lat: lastLat });
		const points: GPSPoint[] = [...walk, ...car];
		const labels: TransportMode[] = [...walk.map(() => 'walk' as const), ...car.map(() => 'car' as const)];
		const confidences = points.map(() => 85);

		const segments = buildSegments(points, labels, confidences);

		expect(segments.map((s) => s.mode)).toEqual(['walk', 'car']);
		expect(segments.map((s) => s.id)).toEqual([1, 2]);
		expect(segments[0].startTime.getTime()).toBe(T0);
	});

	test('drops segments shorter than 30 seconds', () => {
		const points = northTrack({ speed: 20, seconds: 20 });
		const segments = buildSegments(points, points.map(() => 'car' as const), points.map(() => 85));
		expect(segments).toEqual([]);
	});

	test('drops walk segments that barely move', () => {
		const points = northTrack({ speed: 0.1, seconds: 300 });
		expect(buildSegments(points, points.map(() => 'walk' as const), points.map(() => 85))).toEqual([]);
	});
});
