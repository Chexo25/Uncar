import { describe, expect, test } from 'bun:test';
import { applyOperation, applyOperations, InvalidOperationError } from '../src/operations';
import type { GPSPoint, Segment } from '../src/types';

const pt = (sec: number): GPSPoint => ({ lat: 47, lon: 0.6, time: new Date(Date.UTC(2024, 0, 15, 8, 0, sec)) });

function seg(id: number, mode: Segment['mode'], startSec: number, endSec: number, distance: number): Segment {
	return {
		id,
		mode,
		confidence: 70,
		points: [pt(startSec), pt(endSec)],
		startTime: pt(startSec).time,
		endTime: pt(endSec).time,
		distanceMeters: distance,
		durationSeconds: endSec - startSec,
		avgSpeed: distance / (endSec - startSec)
	};
}

const base = (): Segment[] => [seg(0, 'walk', 0, 100, 100), seg(1, 'car', 100, 200, 300), seg(2, 'bike', 200, 300, 50)];

describe('applyOperation', () => {
	test('setMode sets mode and confidence 100', () => {
		const [first] = applyOperation(base(), { type: 'setMode', segmentId: 0, mode: 'train' });
		expect(first.mode).toBe('train');
		expect(first.confidence).toBe(100);
	});

	test('merge keeps first id/start, second end, longer-distance mode, sums distance', () => {
		const result = applyOperation(base(), { type: 'merge', segmentId: 0 });
		expect(result).toHaveLength(2);
		const merged = result[0];
		expect(merged.id).toBe(0);
		expect(merged.mode).toBe('car');
		expect(merged.confidence).toBe(100);
		expect(merged.startTime).toEqual(pt(0).time);
		expect(merged.endTime).toEqual(pt(200).time);
		expect(merged.distanceMeters).toBe(400);
		expect(merged.durationSeconds).toBe(200);
		expect(merged.avgSpeed).toBe(2);
		expect(merged.points).toHaveLength(4);
		expect(result[1].id).toBe(2);
	});

	test('merge distance tie keeps the first mode', () => {
		const segments = [seg(0, 'walk', 0, 10, 100), seg(1, 'car', 10, 20, 100)];
		expect(applyOperation(segments, { type: 'merge', segmentId: 0 })[0].mode).toBe('walk');
	});

	test('merge duration is at least 1 second', () => {
		const segments = [seg(0, 'walk', 5, 5, 10), seg(1, 'walk', 5, 5, 10)];
		const merged = applyOperation(segments, { type: 'merge', segmentId: 0 })[0];
		expect(merged.durationSeconds).toBe(1);
		expect(merged.avgSpeed).toBe(20);
	});

	test('merge works on summaries without points', () => {
		const summaries = base().map(({ points: _p, ...rest }) => rest);
		const merged = applyOperation(summaries, { type: 'merge', segmentId: 1 })[1];
		expect('points' in merged).toBe(false);
		expect(merged.distanceMeters).toBe(350);
	});

	test('merge on the last segment throws', () => {
		expect(() => applyOperation(base(), { type: 'merge', segmentId: 2 })).toThrow(InvalidOperationError);
	});

	test('unknown segment id throws for every operation type', () => {
		for (const op of [
			{ type: 'setMode', segmentId: 99, mode: 'walk' },
			{ type: 'merge', segmentId: 99 },
			{ type: 'delete', segmentId: 99 }
		] as const) {
			expect(() => applyOperation(base(), op)).toThrow(InvalidOperationError);
		}
	});

	test('delete removes the segment', () => {
		expect(applyOperation(base(), { type: 'delete', segmentId: 1 }).map((s) => s.id)).toEqual([0, 2]);
	});

	test('does not mutate its input', () => {
		const input = base();
		const snapshot = structuredClone(input);
		applyOperation(input, { type: 'merge', segmentId: 0 });
		applyOperation(input, { type: 'setMode', segmentId: 1, mode: 'bike' });
		applyOperation(input, { type: 'delete', segmentId: 2 });
		expect(input).toEqual(snapshot);
	});
});

describe('applyOperations', () => {
	test('replays sequentially: ids refer to the state after previous operations', () => {
		const result = applyOperations(base(), [
			{ type: 'merge', segmentId: 0 },
			{ type: 'delete', segmentId: 0 }
		]);
		expect(result.map((s) => s.id)).toEqual([2]);
	});

	test('a delete of an id removed by an earlier merge throws', () => {
		expect(() =>
			applyOperations(base(), [
				{ type: 'merge', segmentId: 0 },
				{ type: 'delete', segmentId: 1 }
			])
		).toThrow(InvalidOperationError);
	});

	test('empty operation list returns an equal copy', () => {
		expect(applyOperations(base(), [])).toEqual(base());
	});
});
