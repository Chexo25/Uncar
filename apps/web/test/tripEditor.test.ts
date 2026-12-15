import { describe, expect, test } from 'bun:test';
import { applyOperations, type SegmentSummary } from '@uncar/shared';
import { applyEdit, canUndo, createTrip, undo } from '../src/lib/trip/tripEditor';

const seg = (id: number, mode: SegmentSummary['mode'], start: number, end: number, distance: number): SegmentSummary => ({
	id,
	mode,
	confidence: 70,
	startTime: new Date(Date.UTC(2024, 0, 15, 8, 0, start)),
	endTime: new Date(Date.UTC(2024, 0, 15, 8, 0, end)),
	distanceMeters: distance,
	durationSeconds: end - start,
	avgSpeed: distance / (end - start)
});

const initial = () => [seg(1, 'walk', 0, 100, 100), seg(2, 'car', 100, 200, 3000), seg(3, 'bike', 200, 300, 400)];

describe('tripEditor', () => {
	test('starts with no operations and nothing to undo', () => {
		const trip = createTrip(initial());
		expect(trip.operations).toEqual([]);
		expect(canUndo(trip)).toBe(false);
	});

	test('a sequence of edits equals applyOperations and records the operations', () => {
		const ops = [
			{ type: 'setMode', segmentId: 1, mode: 'bike' },
			{ type: 'merge', segmentId: 1 },
			{ type: 'delete', segmentId: 3 }
		] as const;
		let trip = createTrip(initial());
		for (const op of ops) trip = applyEdit(trip, op);
		expect(trip.segments).toEqual(applyOperations(initial(), [...ops]));
		expect(trip.operations).toEqual([...ops]);
		expect(canUndo(trip)).toBe(true);
	});

	test('undo restores the segments and drops the last operation', () => {
		let trip = createTrip(initial());
		trip = applyEdit(trip, { type: 'delete', segmentId: 2 });
		trip = applyEdit(trip, { type: 'setMode', segmentId: 1, mode: 'train' });
		trip = undo(trip);
		expect(trip.operations).toEqual([{ type: 'delete', segmentId: 2 }]);
		expect(trip.segments.map((s) => s.id)).toEqual([1, 3]);
		expect(trip.segments[0].mode).toBe('walk');
		trip = undo(trip);
		expect(trip.segments).toEqual(initial());
		expect(trip.operations).toEqual([]);
		expect(canUndo(trip)).toBe(false);
	});

	test('undo with an empty history is a no-op', () => {
		const trip = createTrip(initial());
		expect(undo(trip)).toBe(trip);
	});

	test('setMode to the current mode is ignored: no operation, no history entry', () => {
		const trip = createTrip(initial());
		const next = applyEdit(trip, { type: 'setMode', segmentId: 1, mode: 'walk' });
		expect(next).toBe(trip);
	});

	test('an invalid edit throws and leaves the previous state usable', () => {
		const trip = createTrip(initial());
		expect(() => applyEdit(trip, { type: 'delete', segmentId: 99 })).toThrow();
		expect(trip.segments).toEqual(initial());
	});

	test('does not mutate the state it receives', () => {
		const trip = createTrip(initial());
		const snapshot = structuredClone(trip);
		applyEdit(trip, { type: 'merge', segmentId: 1 });
		expect(trip).toEqual(snapshot);
	});
});
