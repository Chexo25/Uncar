import { describe, expect, test } from 'bun:test';
import { parseStoredSegments, serializeSegments } from '../../src/modules/export/storedSegments';
import { sampleSegments } from '../helpers/segments';

describe('stored segments', () => {
	test('serialize then parse round-trips with real Dates', () => {
		const stored = JSON.parse(JSON.stringify(serializeSegments(sampleSegments)));
		const parsed = parseStoredSegments(stored);
		expect(parsed).toEqual(sampleSegments);
		expect(parsed[0].points[0].time).toBeInstanceOf(Date);
	});

	test('rejects an unknown mode, an empty list and a segment with a single point', () => {
		const base = JSON.parse(JSON.stringify(serializeSegments(sampleSegments)));
		expect(() => parseStoredSegments([{ ...base[0], mode: 'plane' }])).toThrow();
		expect(() => parseStoredSegments([])).toThrow();
		expect(() => parseStoredSegments([{ ...base[0], points: [base[0].points[0]] }])).toThrow();
		expect(() => parseStoredSegments(null)).toThrow();
	});
});
