// Deterministic synthetic fixtures for characterization tests.
// Run: bun scripts/gen-fixtures.ts <outputDir>
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const out = path.resolve(process.argv[2] ?? '../apps/api/test/fixtures');
const gpxDir = path.join(out, 'gpx');
const gtfsDir = path.join(out, 'gtfs');

function rng(seed: number) {
	let a = seed >>> 0;
	return () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

interface Pt {
	lat: number;
	lon: number;
	t: number; // epoch ms
	noTime?: boolean;
}

const M_PER_DEG_LAT = 111_320;
const START = Date.UTC(2024, 0, 15, 8, 0, 0);

// Straight leg from (lat,lon) heading `bearingDeg` at `speed` m/s for `seconds`, 1 Hz.
function leg(
	rand: () => number,
	start: { lat: number; lon: number; t: number },
	bearingDeg: number,
	speed: number,
	seconds: number,
	noiseM = 0.15
): Pt[] {
	const pts: Pt[] = [];
	const rad = (bearingDeg * Math.PI) / 180;
	for (let i = 1; i <= seconds; i++) {
		const d = speed * i;
		const north = Math.cos(rad) * d + (rand() - 0.5) * 2 * noiseM;
		const east = Math.sin(rad) * d + (rand() - 0.5) * 2 * noiseM;
		const lat = start.lat + north / M_PER_DEG_LAT;
		const lon = start.lon + east / (M_PER_DEG_LAT * Math.cos((start.lat * Math.PI) / 180));
		pts.push({ lat, lon, t: start.t + i * 1000 });
	}
	return pts;
}

function writeGpx(name: string, pts: Pt[]) {
	const body = pts
		.map(
			(p) =>
				`<trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}">` +
				(p.noTime ? '' : `<time>${new Date(p.t).toISOString()}</time>`) +
				`</trkpt>`
		)
		.join('\n');
	writeFileSync(
		path.join(gpxDir, `${name}.gpx`),
		`<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="fixture" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${name}</name><trkseg>\n${body}\n</trkseg></trk></gpx>\n`
	);
}

mkdirSync(gpxDir, { recursive: true });
mkdirSync(path.join(gtfsDir, 'filbleu'), { recursive: true });
mkdirSync(path.join(gtfsDir, 'remi'), { recursive: true });

const ORIGIN = { lat: 47.39, lon: 0.68 };

// --- GTFS fixtures ---------------------------------------------------------
// Filbleu bus shape: straight line from ORIGIN-east for ~3.5 km (bearing 90).
const BUS_START = { lat: 47.4, lon: 0.7 };
const busShape = leg(rng(1), { ...BUS_START, t: 0 }, 90, 10, 360, 0);
const trainStart = { lat: 47.5, lon: 0.6 };
const trainShape = leg(rng(2), { ...trainStart, t: 0 }, 45, 30, 300, 0);

const q = (v: string) => `"${v}"`;
function shapesCsv(id: string, pts: Pt[], start: { lat: number; lon: number }) {
	const rows = [`shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence`];
	const all = [{ lat: start.lat, lon: start.lon }, ...pts];
	all.forEach((p, i) => {
		if (i % 5 === 0 || i === all.length - 1) rows.push(`${q(id)},${p.lat.toFixed(6)},${p.lon.toFixed(6)},${i}`);
	});
	return rows.join('\n') + '\n';
}
writeFileSync(path.join(gtfsDir, 'filbleu', 'shapes.txt'), shapesCsv('FIL:shape:1', busShape, BUS_START));
writeFileSync(path.join(gtfsDir, 'remi', 'shapes.txt'), shapesCsv('REMI37:SNCF:ter_1', trainShape, trainStart));
writeFileSync(
	path.join(gtfsDir, 'filbleu', 'stops.txt'),
	[
		'stop_id,stop_name,stop_lat,stop_lon',
		`${q('FIL:1')},${q('Jean Jaures')},${BUS_START.lat},${BUS_START.lon}`,
		`${q('FIL:2')},${q('Place Anatole France')},${busShape.at(-1)!.lat.toFixed(6)},${busShape.at(-1)!.lon.toFixed(6)}`
	].join('\n') + '\n'
);
writeFileSync(
	path.join(gtfsDir, 'remi', 'stops.txt'),
	[
		'stop_id,stop_name,stop_lat,stop_lon',
		`${q('REMI:SNCF:1')},${q('Gare de Tours')},${trainStart.lat},${trainStart.lon}`,
		`${q('REMI:2')},${q('Mairie')},47.7,0.9`
	].join('\n') + '\n'
);

// --- GPX fixtures ----------------------------------------------------------
writeGpx('walk', [{ ...ORIGIN, t: START }, ...leg(rng(10), { ...ORIGIN, t: START }, 30, 1.4, 600)]);
writeGpx('bike', [{ ...ORIGIN, t: START }, ...leg(rng(11), { ...ORIGIN, t: START }, 120, 5, 600)]);
writeGpx('car', [{ ...ORIGIN, t: START }, ...leg(rng(12), { ...ORIGIN, t: START }, 200, 20, 600)]);

// Bus: follow the filbleu shape at 10 m/s (360 s), tiny noise.
writeGpx('bus-on-shape', [
	{ ...BUS_START, t: START },
	...leg(rng(13), { ...BUS_START, t: START }, 90, 10, 360, 0.3)
]);
writeGpx('train-remi', [
	{ ...trainStart, t: START },
	...leg(rng(14), { ...trainStart, t: START }, 45, 30, 300, 0.3)
]);

// Mixed: walk 300 s -> wait at the bus stop 60 s -> bus 360 s -> walk 300 s.
{
	const r = rng(15);
	const pts: Pt[] = [];
	const walkStart = { lat: BUS_START.lat - 0.0035, lon: BUS_START.lon, t: START };
	const w1 = leg(r, walkStart, 0, 1.4, 300);
	pts.push({ ...walkStart }, ...w1);
	const atStop = { lat: BUS_START.lat, lon: BUS_START.lon, t: w1.at(-1)!.t };
	const wait = leg(r, atStop, 0, 0, 60, 1);
	pts.push(...wait);
	const busBegin = { lat: BUS_START.lat, lon: BUS_START.lon, t: wait.at(-1)!.t };
	const bus = leg(r, busBegin, 90, 10, 360, 0.3);
	pts.push(...bus);
	const w2 = leg(r, { lat: bus.at(-1)!.lat, lon: bus.at(-1)!.lon, t: bus.at(-1)!.t }, 90, 1.4, 300);
	pts.push(...w2);
	writeGpx('mixed-trip', pts);
}

// No-time: a walk where every 4th point lacks <time>.
{
	const pts = [{ ...ORIGIN, t: START }, ...leg(rng(16), { ...ORIGIN, t: START }, 60, 1.4, 400)];
	writeGpx('no-time', pts.map((p, i) => (i % 4 === 3 ? { ...p, noTime: true } : p)));
}

// Large: > 10 000 points (exercises step = 5 sampling): 4000 s walk, 6000 s car, 5000 s bike.
{
	const r = rng(17);
	const pts: Pt[] = [{ ...ORIGIN, t: START }];
	for (const [bearing, speed, secs] of [
		[45, 1.4, 4000],
		[100, 20, 6000],
		[180, 5, 5000]
	] as const) {
		const last = pts.at(-1)!;
		pts.push(...leg(r, last, bearing, speed, secs));
	}
	writeGpx('large-15k', pts);
}

// Duplicate timestamps: every 10th point repeats the previous timestamp.
{
	const pts = [{ ...ORIGIN, t: START }, ...leg(rng(18), { ...ORIGIN, t: START }, 80, 5, 300)];
	writeGpx('duplicate-timestamps', pts.map((p, i, a) => (i > 0 && i % 10 === 0 ? { ...p, t: a[i - 1].t } : p)));
}

console.log('fixtures written to', out);
