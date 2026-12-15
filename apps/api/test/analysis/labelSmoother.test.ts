import { describe, expect, test } from 'bun:test';
import type { TransportMode } from '@uncar/shared';
import { applyLabelSmoother } from '../../src/modules/analysis/labelSmoother';

const rep = (mode: TransportMode, n: number): TransportMode[] => Array(n).fill(mode);

describe('applyLabelSmoother', () => {
	test('returns the input when shorter than the window', () => {
		const labels = ['car', 'bike'] as TransportMode[];
		expect(applyLabelSmoother(labels, 5)).toBe(labels);
	});

	test('replaces an isolated outlier by the surrounding mode', () => {
		const labels = [...rep('car', 7), 'bike' as const, ...rep('car', 7)];
		expect(applyLabelSmoother(labels, 5)).toEqual(rep('car', 15));
	});

	test('keeps walk when at least 35% of the window is walk', () => {
		const labels: TransportMode[] = ['bike', 'walk', 'bike', 'walk', 'bike'];
		expect(applyLabelSmoother(labels, 5)[1]).toBe('walk');
	});

	test('does not switch from car to bus_tram unless bus_tram holds 70% of the window', () => {
		const labels = [...rep('car', 5), ...rep('bus_tram', 5)];
		const out = applyLabelSmoother(labels, 5);
		expect(out[5]).toBe('car');
		expect(out[9]).toBe('bus_tram');
	});

	test('output has the same length', () => {
		expect(applyLabelSmoother(rep('walk', 40), 15)).toHaveLength(40);
	});
});
