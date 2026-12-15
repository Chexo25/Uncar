import { describe, expect, test } from 'bun:test';
import { classifyPointFeatures } from '../../src/modules/analysis/classifier';

const f = (avg: number, max: number, heading = 0) => ({
	localAvgSpeed: avg,
	localMaxSpeed: max,
	localMaxAcceleration: 0,
	localAvgBearingChange: heading
});

describe('classifyPointFeatures', () => {
	test.each([
		['standing still', f(0.5, 1), null, null, 'walk', 10],
		['walking pace', f(5, 8), null, null, 'walk', 85],
		['cycling pace', f(15, 30), null, null, 'bike', 75],
		['bus on a bus shape near a stop', f(30, 40), 'bus_tram', 'bus_tram', 'bus_tram', 90],
		['fast on a bus shape (max > 55)', f(30, 60), null, 'bus_tram', 'car', 90],
		['train speed on a train shape', f(30, 40), null, 'train', 'train', 75],
		['car on straight road', f(30, 40, 5), null, null, 'car', 75],
		['car very fast with turns', f(30, 62, 20), null, null, 'car', 95],
		['car fast with turns', f(30, 50, 20), null, null, 'car', 85],
		['ambiguous falls back to bike', f(30, 40, 20), null, null, 'bike', 60]
	] as const)('%s', (_label, features, nearby, shape, mode, confidence) => {
		expect(classifyPointFeatures(features, nearby, shape)).toEqual({ mode, confidence });
	});
});
