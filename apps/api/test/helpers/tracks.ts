import type { GPSPoint, Segment, TransportMode } from '@uncar/shared';

export const T0 = Date.UTC(2024, 0, 15, 8, 0, 0);
const M_PER_DEG = 111_320;

/** 1 Hz track heading north at a constant speed (m/s). */
export function northTrack(opts: { speed: number; seconds: number; startSec?: number; lat?: number }): GPSPoint[] {
	const { speed, seconds, startSec = 0, lat = 47.4 } = opts;
	const points: GPSPoint[] = [];
	for (let i = 0; i <= seconds; i++) {
		points.push({
			lat: lat + (speed * i) / M_PER_DEG,
			lon: 0.68,
			time: new Date(T0 + (startSec + i) * 1000),
			distance: i === 0 ? 0 : speed,
			calculatedSpeed: speed
		});
	}
	return points;
}

export function makeSegment(
	id: number,
	mode: TransportMode,
	startSec: number,
	endSec: number,
	distanceMeters: number,
	confidence = 80
): Segment {
	const startTime = new Date(T0 + startSec * 1000);
	const endTime = new Date(T0 + endSec * 1000);
	const durationSeconds = (endSec - startSec) / 1;
	return {
		id,
		mode,
		confidence,
		points: [
			{ lat: 47.4, lon: 0.68, time: startTime },
			{ lat: 47.4, lon: 0.68, time: endTime }
		],
		startTime,
		endTime,
		distanceMeters,
		durationSeconds,
		avgSpeed: durationSeconds > 0 ? distanceMeters / durationSeconds : 0
	};
}
