import path from 'node:path';
import { eachCsvRecord } from './csv';
import type { GTFSMode, GTFSShape, GTFSShapePoint, GTFSStop, GtfsIndex } from './types';

type Network = 'filbleu' | 'remi';

async function readFile(dir: string, network: Network, name: string): Promise<string> {
	const file = path.join(dir, network, name);
	try {
		return await Bun.file(file).text();
	} catch (error) {
		throw new Error(`Cannot read GTFS file ${file}`, { cause: error });
	}
}

function headerIndex(header: string[], column: string): number {
	return header.findIndex((h) => h.trim() === column);
}

function stopType(network: Network, name: string, id: string): GTFSMode {
	if (network === 'remi' && (name.toLowerCase().includes('gare') || id.includes('SNCF'))) {
		return 'train';
	}
	return 'bus_tram';
}

function shapeRouteType(shapeId: string, network: Network): number {
	if (network === 'remi') {
		const lower = shapeId.toLowerCase();
		if (lower.includes('sncf') || lower.includes('ter') || lower.includes('train')) return 2;
	}
	return 3;
}

export function parseStops(text: string, network: Network): GTFSStop[] {
	const stops: GTFSStop[] = [];
	let header: string[] | null = null;
	let idIdx = -1;
	let nameIdx = -1;
	let latIdx = -1;
	let lonIdx = -1;
	let line = 0;

	eachCsvRecord(text, (fields) => {
		line++;
		if (!header) {
			header = fields;
			idIdx = headerIndex(header, 'stop_id');
			nameIdx = headerIndex(header, 'stop_name');
			latIdx = headerIndex(header, 'stop_lat');
			lonIdx = headerIndex(header, 'stop_lon');
			return;
		}
		if (latIdx === -1 || lonIdx === -1) return;
		const lat = parseFloat(fields[latIdx]);
		const lon = parseFloat(fields[lonIdx]);
		if (isNaN(lat) || isNaN(lon)) return;
		const id = (idIdx >= 0 ? fields[idIdx] : '')?.trim() ?? '';
		const name = (nameIdx >= 0 ? fields[nameIdx] : '')?.trim() ?? '';
		stops.push({
			id: id || `stop_${line - 1}`,
			name: name || 'Arrêt inconnu',
			lat,
			lon,
			type: stopType(network, name, id),
			network
		});
	});

	return stops;
}

export function parseShapes(text: string, network: Network): GTFSShape[] {
	const raw = new Map<string, GTFSShapePoint[]>();
	let header: string[] | null = null;
	let idIdx = -1;
	let latIdx = -1;
	let lonIdx = -1;
	let seqIdx = -1;

	eachCsvRecord(text, (fields) => {
		if (!header) {
			header = fields;
			idIdx = headerIndex(header, 'shape_id');
			latIdx = headerIndex(header, 'shape_pt_lat');
			lonIdx = headerIndex(header, 'shape_pt_lon');
			seqIdx = headerIndex(header, 'shape_pt_sequence');
			return;
		}
		if (idIdx === -1 || latIdx === -1 || lonIdx === -1) return;
		const shapeId = fields[idIdx]?.trim();
		const lat = parseFloat(fields[latIdx]);
		const lon = parseFloat(fields[lonIdx]);
		if (!shapeId || isNaN(lat) || isNaN(lon)) return;
		const sequence = seqIdx >= 0 ? parseInt(fields[seqIdx] || '0', 10) : 0;
		let points = raw.get(shapeId);
		if (!points) {
			points = [];
			raw.set(shapeId, points);
		}
		points.push({ shapeId, lat, lon, sequence });
	});

	const shapes: GTFSShape[] = [];
	for (const [id, points] of raw) {
		points.sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
		let minLat = Infinity;
		let maxLat = -Infinity;
		let minLon = Infinity;
		let maxLon = -Infinity;
		for (const p of points) {
			if (p.lat < minLat) minLat = p.lat;
			if (p.lat > maxLat) maxLat = p.lat;
			if (p.lon < minLon) minLon = p.lon;
			if (p.lon > maxLon) maxLon = p.lon;
		}
		shapes.push({
			id,
			points,
			bbox: { minLat, maxLat, minLon, maxLon },
			routeType: shapeRouteType(id, network)
		});
	}
	return shapes;
}

/**
 * Loads stops and shapes of both networks from `<dir>/{filbleu,remi}/{stops,shapes}.txt`.
 * Measured on the real dataset (2026-12): ~0.9 s load, ~705 MB RSS once loaded.
 * Every analysis worker holds its own copy.
 */
export async function loadGtfsIndex(dir: string): Promise<GtfsIndex> {
	const [filbleuStops, remiStops, filbleuShapes, remiShapes] = await Promise.all([
		readFile(dir, 'filbleu', 'stops.txt'),
		readFile(dir, 'remi', 'stops.txt'),
		readFile(dir, 'filbleu', 'shapes.txt'),
		readFile(dir, 'remi', 'shapes.txt')
	]);

	return {
		stops: [...parseStops(filbleuStops, 'filbleu'), ...parseStops(remiStops, 'remi')],
		filbleuShapes: parseShapes(filbleuShapes, 'filbleu'),
		remiShapes: parseShapes(remiShapes, 'remi')
	};
}
