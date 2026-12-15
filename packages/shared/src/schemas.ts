import { z } from 'zod';

export const transportModeSchema = z.enum(['walk', 'bike', 'car', 'bus_tram', 'train']);

const segmentId = z.number().int().nonnegative();

export const editOperationSchema = z.discriminatedUnion('type', [
	z.object({ type: z.literal('setMode'), segmentId, mode: transportModeSchema }),
	z.object({ type: z.literal('merge'), segmentId }),
	z.object({ type: z.literal('delete'), segmentId })
]);

export const editOperationsSchema = z.array(editOperationSchema).max(500);

export type EditOperation = z.infer<typeof editOperationSchema>;

export const segmentSummarySchema = z.object({
	id: segmentId,
	mode: transportModeSchema,
	confidence: z.number().min(0).max(100),
	startTime: z.coerce.date(),
	endTime: z.coerce.date(),
	distanceMeters: z.number().nonnegative(),
	durationSeconds: z.number().nonnegative(),
	avgSpeed: z.number().nonnegative()
});

export const analysisResponseSchema = z.object({
	segments: z.array(segmentSummarySchema),
	totalDistanceMeters: z.number().nonnegative(),
	durationSeconds: z.number().nonnegative(),
	maxSpeed: z.number().nonnegative()
});

export const signUpConsentSchema = z.object({ consent: z.literal(true) });
