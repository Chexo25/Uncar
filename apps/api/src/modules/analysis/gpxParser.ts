import { XMLParser } from 'fast-xml-parser';
import type { GPSPoint } from '@uncar/shared';
import { applyMedianFilter } from './cleaner';
import { haversineDistance } from './geo';

export class InvalidGpxError extends Error {
	constructor(message = 'Le fichier ne semble pas être un tracé GPX valide.') {
		super(message);
		this.name = 'InvalidGpxError';
	}
}

const ARRAY_TAGS = new Set(['trk', 'trkseg', 'trkpt']);

const parser = new XMLParser({
	ignoreAttributes: false,
	attributeNamePrefix: '@_',
	removeNSPrefix: true,
	parseTagValue: false,
	parseAttributeValue: false,
	isArray: (name) => ARRAY_TAGS.has(name)
});

type XmlNode = string | { [key: string]: unknown } | undefined;

function isObject(value: unknown): value is { [key: string]: unknown } {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Text of the first descendant named `name`, in document order (like `querySelector`). */
function findText(node: unknown, name: string): string | undefined {
	if (Array.isArray(node)) {
		for (const item of node) {
			const found = findText(item, name);
			if (found !== undefined) return found;
		}
		return undefined;
	}
	if (!isObject(node)) return undefined;

	for (const [key, value] of Object.entries(node)) {
		if (key.startsWith('@_') || key === '#text') continue;
		if (key === name) {
			const own = Array.isArray(value) ? value[0] : value;
			const text = isObject(own) ? (own['#text'] as string | undefined) : (own as string | undefined);
			if (text !== undefined) return text;
		}
		const nested = findText(value, name);
		if (nested !== undefined) return nested;
	}
	return undefined;
}

function collectTrackPoints(root: unknown): XmlNode[] {
	const gpx = isObject(root) ? root['gpx'] : undefined;
	if (!isObject(gpx)) return [];
	const points: XmlNode[] = [];
	for (const trk of (gpx['trk'] as unknown[] | undefined) ?? []) {
		if (!isObject(trk)) continue;
		for (const seg of (trk['trkseg'] as unknown[] | undefined) ?? []) {
			if (!isObject(seg)) continue;
			points.push(...((seg['trkpt'] as XmlNode[] | undefined) ?? []));
		}
	}
	return points;
}

/**
 * Parses GPX text into GPS points with distance and speed between consecutive points,
 * then applies the median filter. Points without a valid `<time>` are skipped.
 * @throws InvalidGpxError when no timed track point can be read.
 */
export function parseGpx(content: string): GPSPoint[] {
	let root: unknown;
	try {
		root = parser.parse(content);
	} catch {
		throw new InvalidGpxError();
	}

	const points: GPSPoint[] = [];

	for (const node of collectTrackPoints(root)) {
		const attrs = isObject(node) ? node : {};
		const lat = parseFloat((attrs['@_lat'] as string | undefined) || '0');
		const lon = parseFloat((attrs['@_lon'] as string | undefined) || '0');

		const timeText = findText(node, 'time');
		if (!timeText) continue;
		const currentTime = new Date(timeText);
		if (Number.isNaN(currentTime.getTime())) continue;

		const point: GPSPoint = { lat, lon, time: currentTime };

		const speedText = findText(node, 'speed');
		if (speedText) {
			const speed = parseFloat(speedText);
			if (!isNaN(speed)) point.speed = speed;
		}

		const previous = points[points.length - 1];
		if (previous) {
			const dist = haversineDistance(previous.lat, previous.lon, lat, lon);
			point.distance = dist;
			const timeDiff = (currentTime.getTime() - previous.time.getTime()) / 1000;
			point.calculatedSpeed = timeDiff > 0 ? dist / timeDiff : 0;
		} else {
			point.distance = 0;
			point.calculatedSpeed = 0;
		}

		points.push(point);
	}

	if (points.length === 0) throw new InvalidGpxError();

	return applyMedianFilter(points, 5);
}
