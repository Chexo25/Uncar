import { z } from 'zod';
import { transportModeSchema, type Segment } from '@uncar/shared';

const pointSchema = z.object({
	lat: z.number().min(-90).max(90),
	lon: z.number().min(-180).max(180),
	time: z.coerce.date(),
	speed: z.number().nonnegative().optional(),
	distance: z.number().nonnegative().optional(),
	calculatedSpeed: z.number().nonnegative().optional()
});

const storedSegmentSchema = z.object({
	id: z.number().int().nonnegative(),
	mode: transportModeSchema,
	confidence: z.number().min(0).max(100),
	points: z.array(pointSchema).min(2),
	startTime: z.coerce.date(),
	endTime: z.coerce.date(),
	distanceMeters: z.number().nonnegative(),
	durationSeconds: z.number().nonnegative(),
	avgSpeed: z.number().nonnegative()
});

const storedSegmentsSchema = z.array(storedSegmentSchema).min(1);

/** Validates the `validated_segments` JSON column and revives its dates. */
export function parseStoredSegments(value: unknown): Segment[] {
	return storedSegmentsSchema.parse(value);
}

/** JSON-safe form of segments (ISO dates), as stored in the `validated_segments` column. */
export function serializeSegments(segments: Segment[]): unknown {
	return segments.map((segment) => ({
		...segment,
		startTime: segment.startTime.toISOString(),
		endTime: segment.endTime.toISOString(),
		points: segment.points.map((point) => ({ ...point, time: point.time.toISOString() }))
	}));
}
