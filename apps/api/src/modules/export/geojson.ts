import type { Segment } from '@uncar/shared';

export function buildGeoJson(
	fileName: string,
	userId: string,
	submissionId: string,
	segments: Segment[]
): string {
	const geoJson = {
		type: 'FeatureCollection',
		properties: { fileName, participantId: userId, submissionId },
		features: segments.map((segment, index) => ({
			type: 'Feature',
			properties: {
				segmentIndex: index,
				id: segment.id,
				mode: segment.mode,
				confidence: segment.confidence,
				startTime: segment.startTime.toISOString(),
				endTime: segment.endTime.toISOString(),
				distanceMeters: segment.distanceMeters,
				durationSeconds: segment.durationSeconds,
				avgSpeed: segment.avgSpeed
			},
			geometry: {
				type: 'LineString',
				coordinates: segment.points.map((point) => [point.lon, point.lat])
			}
		}))
	};

	return JSON.stringify(geoJson, null, 2);
}
