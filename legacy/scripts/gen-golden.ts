// Captures legacy behaviour. Run: bun scripts/gen-golden.ts <fixturesDir>
import { GlobalRegistrator } from '@happy-dom/global-registrator';
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

GlobalRegistrator.register();

// happy-dom rejects the escaped namespace selector `gpxtrx\:speed` that browsers accept.
// Fixtures carry no speed extension, so a browser returns null there: mimic that.
const originalQuerySelector = Element.prototype.querySelector;
Element.prototype.querySelector = function (selector: string) {
	try {
		return originalQuerySelector.call(this, selector);
	} catch {
		return null;
	}
};

const { parseGPX } = await import('../src/lib/parsers/gpxParser');
const { parseGTFSStops, parseGTFSShapes } = await import('../src/lib/parsers/gtfsParser');
const { analyzeTrace } = await import('../src/lib/workers/gpxWorker');

const fixtures = path.resolve(process.argv[2] ?? '../apps/api/test/fixtures');
const goldenDir = path.join(fixtures, 'golden');
mkdirSync(goldenDir, { recursive: true });

const read = (n: string, f: string) => readFileSync(path.join(fixtures, 'gtfs', n, f), 'utf-8');
const stops = [
	...parseGTFSStops(read('filbleu', 'stops.txt'), 'filbleu'),
	...parseGTFSStops(read('remi', 'stops.txt'), 'remi')
].map((s) => ({ id: s.id, name: s.name, lat: s.lat, lon: s.lon, type: s.type }));
const plainShapes = (m: Map<string, any>) =>
	Array.from(m.values()).map((s) => ({
		id: s.id,
		points: s.points.map((p: any) => ({ lat: p.lat, lon: p.lon })),
		bbox: { ...s.bbox },
		routeType: s.routeType
	}));
const filbleuShapes = plainShapes(parseGTFSShapes(read('filbleu', 'shapes.txt'), 'filbleu'));
const remiShapes = plainShapes(parseGTFSShapes(read('remi', 'shapes.txt'), 'remi'));

const iso = (_k: string, v: unknown) => v;
for (const file of readdirSync(path.join(fixtures, 'gpx')).filter((f) => f.endsWith('.gpx'))) {
	const name = file.replace(/\.gpx$/, '');
	const text = readFileSync(path.join(fixtures, 'gpx', file), 'utf-8');
	const points = parseGPX(text);
	// Same plain conversion as the page before posting to the worker.
	const plainPoints = points.map((p) => ({
		lat: p.lat, lon: p.lon, time: p.time.toISOString(),
		speed: p.speed, calculatedSpeed: p.calculatedSpeed, distance: p.distance
	}));
	const analysis = analyzeTrace({ parsedPoints: plainPoints, gtfsStops: stops as any, filbleuShapes: filbleuShapes as any, remiShapes: remiShapes as any });
	writeFileSync(path.join(goldenDir, `${name}.points.json`), JSON.stringify(points, iso));
	writeFileSync(path.join(goldenDir, `${name}.analysis.json`), JSON.stringify(analysis, iso));
	const modes = analysis.segments.map((s: any) => s.mode);
	console.log(name.padEnd(22), String(points.length).padStart(6), 'pts', analysis.segments.length, 'segs', modes.join(','));
	if (analysis.segments.length < 1) throw new Error(`${name}: no segments`);
	if (name === 'mixed-trip' && (analysis.segments.length < 3 || new Set(modes).size < 2)) {
		throw new Error('mixed-trip must yield >= 3 segments with differing modes');
	}
}
GlobalRegistrator.unregister();
