import { describe, expect, test } from 'bun:test';
import { analysisResponseSchema, editOperationSchema, editOperationsSchema, transportModeSchema } from '../src/schemas';

describe('schemas', () => {
	test('rejects unknown operation type', () => {
		expect(editOperationSchema.safeParse({ type: 'explode', segmentId: 1 }).success).toBe(false);
	});

	test('rejects a mode outside the enum', () => {
		expect(transportModeSchema.safeParse('plane').success).toBe(false);
		expect(editOperationSchema.safeParse({ type: 'setMode', segmentId: 1, mode: 'plane' }).success).toBe(false);
	});

	test('rejects negative or fractional segment ids', () => {
		expect(editOperationSchema.safeParse({ type: 'delete', segmentId: -1 }).success).toBe(false);
		expect(editOperationSchema.safeParse({ type: 'delete', segmentId: 1.5 }).success).toBe(false);
	});

	test('accepts 500 operations and rejects 501', () => {
		const op = { type: 'delete', segmentId: 0 };
		expect(editOperationsSchema.safeParse(Array(500).fill(op)).success).toBe(true);
		expect(editOperationsSchema.safeParse(Array(501).fill(op)).success).toBe(false);
	});

	test('analysis response coerces ISO strings to Date', () => {
		const parsed = analysisResponseSchema.parse({
			segments: [
				{
					id: 0,
					mode: 'walk',
					confidence: 80,
					startTime: '2024-01-15T08:00:00.000Z',
					endTime: '2024-01-15T08:10:00.000Z',
					distanceMeters: 800,
					durationSeconds: 600,
					avgSpeed: 1.3
				}
			],
			totalDistanceMeters: 800,
			durationSeconds: 600,
			maxSpeed: 6
		});
		expect(parsed.segments[0].startTime).toBeInstanceOf(Date);
	});
});
