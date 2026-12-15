import type { AnalysisResult, GPSPoint, TransportMode } from '@uncar/shared';
import type { GTFSMode, GtfsIndex } from '../gtfs/types';
import { classifyPointFeatures } from './classifier';
import { filterShapesInBBox, getNearbyGTFSType, matchPointsWithShapesFast } from './gtfsMatcher';
import { parseGpx } from './gpxParser';
import { applyLabelSmoother } from './labelSmoother';
import { reclassifySegment } from './motion';
import { computePointFeatures } from './pointMetrics';
import { buildSegments } from './segmenter';

const SAMPLING_THRESHOLD = 10_000;
const SAMPLING_STEP = 5;
const BBOX_MARGIN = 0.01;

function routeTypeToMode(routeType: number): GTFSMode {
	return routeType === 2 ? 'train' : 'bus_tram';
}

/**
 * Detects the transport mode of each part of a trace.
 * Ported unchanged from the former browser worker: long traces are sampled (every 5th point),
 * points are classified from local features and nearby GTFS stops/shapes, labels are smoothed,
 * then segments are built and bike/car segments are re-checked on their global speed.
 */
export function analyzeTrace(parsedPoints: GPSPoint[], gtfs: GtfsIndex): AnalysisResult {
	const step = parsedPoints.length > SAMPLING_THRESHOLD ? SAMPLING_STEP : 1;
	const sampledPoints = step > 1 ? parsedPoints.filter((_point, idx) => idx % step === 0) : parsedPoints;
	const sampledFeatures = computePointFeatures(sampledPoints);

	let minLat = Infinity;
	let maxLat = -Infinity;
	let minLon = Infinity;
	let maxLon = -Infinity;
	for (const p of sampledPoints) {
		if (p.lat < minLat) minLat = p.lat;
		if (p.lat > maxLat) maxLat = p.lat;
		if (p.lon < minLon) minLon = p.lon;
		if (p.lon > maxLon) maxLon = p.lon;
	}
	const bbox = {
		minLat: minLat - BBOX_MARGIN,
		maxLat: maxLat + BBOX_MARGIN,
		minLon: minLon - BBOX_MARGIN,
		maxLon: maxLon + BBOX_MARGIN
	};

	const activeFilbleuShapes = filterShapesInBBox(gtfs.filbleuShapes, bbox);
	const activeRemiShapes = filterShapesInBBox(gtfs.remiShapes, bbox);
	const filbleuMatches = matchPointsWithShapesFast(sampledPoints, activeFilbleuShapes, 3, 15);
	const remiMatches = matchPointsWithShapesFast(sampledPoints, activeRemiShapes, 3, 15);

	const sampledResults = sampledFeatures.map((features, idx) => {
		const nearbyStopType = getNearbyGTFSType(sampledPoints[idx], gtfs.stops, 30);

		let shapeType: GTFSMode | null = null;
		const matchedFilbleu = filbleuMatches[idx];
		const matchedRemi = remiMatches[idx];
		if (matchedFilbleu) {
			shapeType = routeTypeToMode(matchedFilbleu.routeType ?? 3);
		} else if (matchedRemi) {
			shapeType = routeTypeToMode(matchedRemi.routeType ?? 2);
		}

		return classifyPointFeatures(features, nearbyStopType, shapeType);
	});
	const sampledLabels = sampledResults.map((r) => r.mode);
	const sampledConfidences = sampledResults.map((r) => r.confidence);

	const windowSize = step > 1 ? 7 : 15;
	const smoothedSampledLabels = applyLabelSmoother(sampledLabels, windowSize);

	const rawLabels: TransportMode[] = [];
	const rawConfidences: number[] = [];
	for (let i = 0; i < parsedPoints.length; i++) {
		const sampledIdx = Math.min(Math.floor(i / step), smoothedSampledLabels.length - 1);
		rawLabels.push(smoothedSampledLabels[sampledIdx]);
		rawConfidences.push(sampledConfidences[sampledIdx]);
	}

	let totalDistanceMeters = 0;
	let maxSpeed = 0;
	for (const p of parsedPoints) {
		totalDistanceMeters += p.distance || 0;
		const kmh = (p.speed ?? p.calculatedSpeed ?? 0) * 3.6;
		if (kmh > maxSpeed) maxSpeed = kmh;
	}
	const durationSeconds =
		parsedPoints.length > 1
			? (parsedPoints[parsedPoints.length - 1].time.getTime() - parsedPoints[0].time.getTime()) / 1000
			: 0;

	const rawSegments = buildSegments(parsedPoints, rawLabels, rawConfidences);
	const segments = rawSegments.map((segment) => {
		const mode = reclassifySegment(segment);
		return mode === segment.mode ? segment : { ...segment, mode };
	});

	return { segments, totalDistanceMeters, durationSeconds, maxSpeed };
}

/** Parses GPX text then analyses it. @throws InvalidGpxError */
export function analyzeGpx(gpxText: string, gtfs: GtfsIndex): AnalysisResult {
	return analyzeTrace(parseGpx(gpxText), gtfs);
}
