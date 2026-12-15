import { describe, expect, test } from 'bun:test';
import type { Segment, TransportMode } from '@uncar/shared';
import { reclassifySegment, windowedSpeeds } from '../../src/modules/analysis/motion';
import { makeSegment, northTrack } from '../helpers/tracks';

function segmentAt(mode: TransportMode, speed: number): Segment {
	const points = northTrack({ speed, seconds: 60 });
	return { ...makeSegment(1, mode, 0, 60, speed * 60), points };
}

describe('windowedSpeeds', () => {
	test('constant speed track returns that speed', () => {
		const speeds = windowedSpeeds(northTrack({ speed: 10, seconds: 60 }), 20);
		expect(speeds[30]).toBeCloseTo(10, 1);
	});

	test('fewer than 2 points yields zeros', () => {
		expect(windowedSpeeds(northTrack({ speed: 10, seconds: 0 }))).toEqual([0]);
	});
});

describe('reclassifySegment', () => {
	test('bike at 72 km/h becomes car', () => {
		expect(reclassifySegment(segmentAt('bike', 20))).toBe('car');
	});

	test('car at 29 km/h becomes bike', () => {
		expect(reclassifySegment(segmentAt('car', 8))).toBe('bike');
	});

	test('speeds between 40 and 50 km/h keep the current mode', () => {
		expect(reclassifySegment(segmentAt('bike', 12))).toBe('bike');
		expect(reclassifySegment(segmentAt('car', 12))).toBe('car');
	});

	test('other modes are untouched', () => {
		for (const mode of ['walk', 'bus_tram', 'train'] as const) {
			expect(reclassifySegment(segmentAt(mode, 20))).toBe(mode);
		}
	});
});
