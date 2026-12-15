import type { Segment } from '@uncar/shared';

export const sampleSegments: Segment[] = [
	{
		id: 0,
		mode: 'car',
		confidence: 95,
		points: [
			{ lat: 47.39, lon: 0.68, time: new Date('2024-01-15T08:00:00.000Z') },
			{ lat: 47.4, lon: 0.69, time: new Date('2024-01-15T08:10:00.000Z') }
		],
		startTime: new Date('2024-01-15T08:00:00.000Z'),
		endTime: new Date('2024-01-15T08:10:00.000Z'),
		distanceMeters: 1200,
		durationSeconds: 600,
		avgSpeed: 2
	},
	{
		id: 1,
		mode: 'walk',
		confidence: 82,
		points: [
			{ lat: 47.4, lon: 0.69, time: new Date('2024-01-15T08:10:00.000Z') },
			{ lat: 47.41, lon: 0.7, time: new Date('2024-01-15T08:20:00.000Z') }
		],
		startTime: new Date('2024-01-15T08:10:00.000Z'),
		endTime: new Date('2024-01-15T08:20:00.000Z'),
		distanceMeters: 500,
		durationSeconds: 600,
		avgSpeed: 0.83
	}
];
