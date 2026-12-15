import { describe, expect, test } from 'bun:test';
import type { GPSPoint } from '@uncar/shared';
import {
	filterShapesInBBox,
	getMatchingGTFSShape,
	getNearbyGTFSType,
	matchPointsWithShapesFast
} from '../../src/modules/analysis/gtfsMatcher';
import type { GTFSShape, GTFSStop } from '../../src/modules/gtfs/types';

const point = (lat: number, lon: number): GPSPoint => ({ lat, lon, time: new Date(0) });
const stop = (lat: number, lon: number, type: GTFSStop['type']): GTFSStop => ({
	id: 's',
	name: 's',
	lat,
	lon,
	type,
	network: 'filbleu'
});
const shape = (id: string, pts: Array<[number, number]>): GTFSShape => {
	const lats = pts.map((p) => p[0]);
	const lons = pts.map((p) => p[1]);
	return {
		id,
		points: pts.map(([lat, lon]) => ({ lat, lon })),
		bbox: { minLat: Math.min(...lats), maxLat: Math.max(...lats), minLon: Math.min(...lons), maxLon: Math.max(...lons) },
		routeType: 3
	};
};

describe('getNearbyGTFSType', () => {
	test('returns the stop type within the radius and null beyond', () => {
		const stops = [stop(47.4, 0.7, 'train')];
		expect(getNearbyGTFSType(point(47.40005, 0.7), stops, 30)).toBe('train');
		expect(getNearbyGTFSType(point(47.401, 0.7), stops, 30)).toBeNull();
		expect(getNearbyGTFSType(point(47.4, 0.7), [], 30)).toBeNull();
	});
});

describe('filterShapesInBBox', () => {
	test('keeps only intersecting shapes (array and map input)', () => {
		const near = shape('near', [[47.4, 0.7], [47.41, 0.71]]);
		const far = shape('far', [[10, 10], [10.1, 10.1]]);
		const bbox = { minLat: 47.39, maxLat: 47.42, minLon: 0.69, maxLon: 0.72 };
		expect(filterShapesInBBox([near, far], bbox).map((s) => s.id)).toEqual(['near']);
		expect(filterShapesInBBox(new Map([['near', near], ['far', far]]), bbox).map((s) => s.id)).toEqual(['near']);
	});
});

describe('getMatchingGTFSShape', () => {
	const line = shape('line', [[47.4, 0.7], [47.401, 0.7], [47.402, 0.7], [47.403, 0.7]]);

	test('matches a point within 15 m of a sampled shape point', () => {
		expect(getMatchingGTFSShape(point(47.40005, 0.7), [line], 15)?.id).toBe('line');
	});

	test('does not match a point 100 m away', () => {
		expect(getMatchingGTFSShape(point(47.4, 0.7015), [line], 15)).toBeNull();
	});
});

describe('matchPointsWithShapesFast', () => {
	test('applies the match of every step-th point to its whole block', () => {
		const line = shape('line', [[47.4, 0.7], [47.4005, 0.7]]);
		const points = [
			...Array.from({ length: 5 }, () => point(47.4, 0.7)),
			...Array.from({ length: 2 }, () => point(48, 1))
		];
		const result = matchPointsWithShapesFast(points, [line], 5, 15);
		expect(result.map((r) => r?.id ?? null)).toEqual(['line', 'line', 'line', 'line', 'line', null, null]);
	});
});
