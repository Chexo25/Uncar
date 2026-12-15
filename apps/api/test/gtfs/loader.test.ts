import { describe, expect, test } from 'bun:test';
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadGtfsIndex } from '../../src/modules/gtfs/loader';

const fixtureDir = path.join(import.meta.dir, '..', 'fixtures', 'gtfs');

async function tempGtfs(files: Record<string, string>): Promise<string> {
	const dir = await mkdtemp(path.join(tmpdir(), 'gtfs-'));
	for (const [rel, content] of Object.entries(files)) {
		await mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
		await writeFile(path.join(dir, rel), content);
	}
	return dir;
}

const EMPTY_SHAPES = 'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence\n';
const EMPTY_STOPS = 'stop_id,stop_name,stop_lat,stop_lon\n';

describe('loadGtfsIndex with fixtures', () => {
	test('loads stops of both networks with their types', async () => {
		const { stops } = await loadGtfsIndex(fixtureDir);
		expect(stops.filter((s) => s.network === 'filbleu').map((s) => s.type)).toEqual(['bus_tram', 'bus_tram']);
		const remi = stops.filter((s) => s.network === 'remi');
		expect(remi.find((s) => s.id === 'REMI:SNCF:1')?.type).toBe('train');
		expect(remi.find((s) => s.id === 'REMI:2')?.type).toBe('bus_tram');
	});

	test('loads shapes with route types and bounding boxes', async () => {
		const { filbleuShapes, remiShapes } = await loadGtfsIndex(fixtureDir);
		expect(filbleuShapes).toHaveLength(1);
		expect(filbleuShapes[0].routeType).toBe(3);
		expect(remiShapes[0].id).toBe('REMI37:SNCF:ter_1');
		expect(remiShapes[0].routeType).toBe(2);
		const { bbox, points } = filbleuShapes[0];
		expect(bbox.minLat).toBeLessThanOrEqual(bbox.maxLat);
		expect(points.every((p) => p.lat >= bbox.minLat && p.lat <= bbox.maxLat)).toBe(true);
	});
});

describe('loadGtfsIndex edge cases', () => {
	test('sorts shape points by sequence', async () => {
		const dir = await tempGtfs({
			'filbleu/stops.txt': EMPTY_STOPS,
			'remi/stops.txt': EMPTY_STOPS,
			'remi/shapes.txt': EMPTY_SHAPES,
			'filbleu/shapes.txt': `${EMPTY_SHAPES}"S",47.2,0.2,2\n"S",47.0,0.0,0\n"S",47.1,0.1,1\n`
		});
		const { filbleuShapes } = await loadGtfsIndex(dir);
		expect(filbleuShapes[0].points.map((p) => p.lat)).toEqual([47.0, 47.1, 47.2]);
		expect(filbleuShapes[0].bbox).toEqual({ minLat: 47.0, maxLat: 47.2, minLon: 0.0, maxLon: 0.2 });
	});

	test('skips rows with non numeric coordinates and keeps commas in stop names', async () => {
		const dir = await tempGtfs({
			'filbleu/stops.txt': `${EMPTY_STOPS}"A","Gare, Sud",47.1,0.1\n"B","Bad",abc,0.1\n`,
			'remi/stops.txt': EMPTY_STOPS,
			'filbleu/shapes.txt': EMPTY_SHAPES,
			'remi/shapes.txt': EMPTY_SHAPES
		});
		const { stops } = await loadGtfsIndex(dir);
		expect(stops).toHaveLength(1);
		expect(stops[0].name).toBe('Gare, Sud');
	});

	test('a remi stop named "Gare" is a train stop, a filbleu one is always bus_tram', async () => {
		const dir = await tempGtfs({
			'filbleu/stops.txt': `${EMPTY_STOPS}"F","Gare",47.1,0.1\n`,
			'remi/stops.txt': `${EMPTY_STOPS}"R","Gare de Blois",47.5,1.3\n`,
			'filbleu/shapes.txt': EMPTY_SHAPES,
			'remi/shapes.txt': EMPTY_SHAPES
		});
		const { stops } = await loadGtfsIndex(dir);
		expect(stops.find((s) => s.id === 'F')?.type).toBe('bus_tram');
		expect(stops.find((s) => s.id === 'R')?.type).toBe('train');
	});

	test('rejects with a clear error when a file is missing', async () => {
		const dir = await tempGtfs({ 'filbleu/stops.txt': EMPTY_STOPS });
		await expect(loadGtfsIndex(dir)).rejects.toThrow(/shapes\.txt|remi/);
		await expect(loadGtfsIndex(path.join(dir, 'nope'))).rejects.toThrow();
	});
});
