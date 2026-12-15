import type { GPSPoint } from '@uncar/shared';

/**
 * Median filter on the calculated speed of GPS points, to smooth noise and outliers.
 * @param windowSize Size of the median window (odd number).
 */
export function applyMedianFilter(points: GPSPoint[], windowSize: number = 5): GPSPoint[] {
	if (points.length < windowSize) return points;

	const half = Math.floor(windowSize / 2);

	return points.map((pt, i) => {
		if (i < half || i >= points.length - half) {
			return pt;
		}

		const windowSpeeds: number[] = [];
		for (let j = i - half; j <= i + half; j++) {
			windowSpeeds.push(points[j].calculatedSpeed || 0);
		}

		windowSpeeds.sort((a, b) => a - b);
		return { ...pt, calculatedSpeed: windowSpeeds[half] };
	});
}
