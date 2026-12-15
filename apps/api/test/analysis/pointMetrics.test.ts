import { describe, expect, test } from 'bun:test';
import { computePointFeatures } from '../../src/modules/analysis/pointMetrics';
import { calculateBearing } from '../../src/modules/analysis/physicMetrics';
import { northTrack } from '../helpers/tracks';

describe('computePointFeatures', () => {
	test('constant 10 m/s heading north gives 36 km/h and no bearing change', () => {
		const features = computePointFeatures(northTrack({ speed: 10, seconds: 20 }));
		const middle = features[10];
		expect(middle.localAvgSpeed).toBeCloseTo(36, 5);
		expect(middle.localMaxSpeed).toBeCloseTo(36, 5);
		expect(middle.localMaxAcceleration).toBe(0);
		expect(middle.localAvgBearingChange).toBeCloseTo(0, 5);
	});

	test('returns one feature per point and handles a single point', () => {
		const points = northTrack({ speed: 1, seconds: 0 });
		expect(computePointFeatures(points)).toHaveLength(1);
		expect(computePointFeatures(points)[0].localAvgSpeed).toBe(1 * 3.6);
		expect(computePointFeatures([])).toEqual([]);
	});

	test('a speed jump produces a positive acceleration', () => {
		const slow = northTrack({ speed: 1, seconds: 5 });
		const fast = northTrack({ speed: 11, seconds: 5, startSec: 6 });
		const features = computePointFeatures([...slow, ...fast]);
		expect(Math.max(...features.map((f) => f.localMaxAcceleration))).toBeCloseTo(10, 5);
	});
});

describe('calculateBearing', () => {
	test('north is 0, east is 90, south is 180', () => {
		const o = { lat: 47, lon: 1, time: new Date() };
		expect(calculateBearing(o, { ...o, lat: 48 })).toBeCloseTo(0, 5);
		expect(calculateBearing(o, { ...o, lon: 2 })).toBeCloseTo(90, 0);
		expect(calculateBearing(o, { ...o, lat: 46 })).toBeCloseTo(180, 5);
	});
});
