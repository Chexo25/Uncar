import ExcelJS from 'exceljs';
import { and, asc, isNotNull, ne } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { db } from '$lib/server/db';
import { gpxSubmissions } from '$lib/server/db/schema';
import type { GPSPoint, Segment, TransportMode } from '$lib/types/gpx';

const MODE_LABELS: Record<TransportMode, string> = {
	walk: 'Marche',
	bike: 'Vélo',
	bus_tram: 'Bus / Tram',
	train: 'Train',
	car: 'Voiture'
};
const WORKBOOK_HEADERS = [
	'Ind_personne',
	'Ind_deplacement',
	'Date',
	'Jour',
	'Heure_dep',
	'Heure_arr',
	'Duree',
	'Mode',
	'Dep_long',
	'Dep_lat',
	'Arr_long',
	'Arr_lat'
];
const PARIS_DATE_TIME_FORMATTER = new Intl.DateTimeFormat('en-GB', {
	timeZone: 'Europe/Paris',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit',
	second: '2-digit',
	hourCycle: 'h23'
});
const PARIS_WEEKDAY_FORMATTER = new Intl.DateTimeFormat('fr-FR', {
	timeZone: 'Europe/Paris',
	weekday: 'long'
});

function isTransportMode(value: unknown): value is TransportMode {
	return (
		value === 'walk' ||
		value === 'bike' ||
		value === 'bus_tram' ||
		value === 'train' ||
		value === 'car'
	);
}

export interface LaboratorySubmission {
	userId: string;
	submissionId: string;
	createdAt: Date;
	segments: Segment[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseDate(value: unknown, label: string): Date {
	if (!(typeof value === 'string' || value instanceof Date)) {
		throw new Error(`${label} doit être une date valide.`);
	}

	const date = value instanceof Date ? new Date(value) : new Date(value);
	if (Number.isNaN(date.getTime())) {
		throw new Error(`${label} doit être une date valide.`);
	}

	return date;
}

function parseNumber(value: unknown, label: string, minimum = Number.NEGATIVE_INFINITY): number {
	if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum) {
		throw new Error(`${label} doit être un nombre valide.`);
	}

	return value;
}

function parsePoint(value: unknown, index: number): GPSPoint {
	if (!isRecord(value)) {
		throw new Error(`Le point ${index + 1} est invalide.`);
	}

	const lat = parseNumber(value.lat, `Latitude du point ${index + 1}`, -90);
	const lon = parseNumber(value.lon, `Longitude du point ${index + 1}`, -180);
	if (lat > 90 || lon > 180) {
		throw new Error(`Les coordonnées du point ${index + 1} sont invalides.`);
	}

	const point: GPSPoint = {
		lat,
		lon,
		time: parseDate(value.time, `Date du point ${index + 1}`)
	};

	for (const key of ['speed', 'distance', 'calculatedSpeed'] as const) {
		const optionalValue = value[key];
		if (optionalValue !== undefined) {
			point[key] = parseNumber(optionalValue, `${key} du point ${index + 1}`, 0);
		}
	}

	return point;
}

export function normalizeSegments(value: unknown): Segment[] {
	if (!Array.isArray(value) || value.length === 0) {
		throw new Error('Le trajet doit contenir au moins un segment.');
	}

	return value.map((item, index) => {
		if (!isRecord(item)) {
			throw new Error(`Le segment ${index + 1} est invalide.`);
		}

		if (!isTransportMode(item.mode)) {
			throw new Error(`Le mode du segment ${index + 1} est invalide.`);
		}
		if (!Array.isArray(item.points) || item.points.length < 2) {
			throw new Error(`Le segment ${index + 1} doit contenir au moins deux points GPS.`);
		}

		const startTime = parseDate(item.startTime, `Début du segment ${index + 1}`);
		const endTime = parseDate(item.endTime, `Fin du segment ${index + 1}`);
		if (endTime < startTime) {
			throw new Error(`Les dates du segment ${index + 1} sont incohérentes.`);
		}

		const id = parseNumber(item.id, `Identifiant du segment ${index + 1}`, 0);
		if (!Number.isSafeInteger(id)) {
			throw new Error(`L’identifiant du segment ${index + 1} doit être un entier.`);
		}

		const confidence = parseNumber(item.confidence, `Confiance du segment ${index + 1}`, 0);
		if (confidence > 100) {
			throw new Error(`La confiance du segment ${index + 1} doit être comprise entre 0 et 100.`);
		}

		return {
			id,
			mode: item.mode,
			confidence,
			points: item.points.map((point, pointIndex) => parsePoint(point, pointIndex)),
			startTime,
			endTime,
			distanceMeters: parseNumber(item.distanceMeters, `Distance du segment ${index + 1}`, 0),
			durationSeconds: parseNumber(item.durationSeconds, `Durée du segment ${index + 1}`, 0),
			avgSpeed: parseNumber(item.avgSpeed, `Vitesse du segment ${index + 1}`, 0)
		};
	});
}

export function parseSegmentsJson(raw: string): Segment[] {
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		throw new Error('Format JSON des segments invalide.');
	}

	return normalizeSegments(parsed);
}

export function serializeSegments(segments: Segment[]): unknown {
	return segments.map((segment) => ({
		...segment,
		startTime: segment.startTime.toISOString(),
		endTime: segment.endTime.toISOString(),
		points: segment.points.map((point) => ({
			...point,
			time: point.time.toISOString()
		}))
	}));
}

function escapeXml(value: string): string {
	return value
		.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&apos;');
}

export function buildModifiedGpx(fileName: string, segments: Segment[]): string {
	const tracks = segments
		.map((segment, index) => {
			const points = segment.points
				.map(
					(point) =>
						`<trkpt lat="${point.lat.toFixed(8)}" lon="${point.lon.toFixed(8)}"><time>${point.time.toISOString()}</time></trkpt>`
				)
				.join('');

			return `<trk><name>Segment ${index + 1} - ${MODE_LABELS[segment.mode]}</name><type>${segment.mode}</type><extensions><uncar:mode>${segment.mode}</uncar:mode><uncar:confidence>${segment.confidence}</uncar:confidence></extensions><trkseg>${points}</trkseg></trk>`;
		})
		.join('');

	return `<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="Uncar" xmlns="http://www.topografix.com/GPX/1/1" xmlns:uncar="https://github.com/Chexo25/Uncar/extensions/gpx/1"><metadata><name>${escapeXml(fileName)}</name></metadata>${tracks}</gpx>`;
}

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

function getParisDateParts(date: Date): Record<string, string> {
	return Object.fromEntries(
		PARIS_DATE_TIME_FORMATTER.formatToParts(date)
			.filter((part) => part.type !== 'literal')
			.map((part) => [part.type, part.value])
	);
}

function excelDateSerial(parts: Record<string, string>): number {
	const localMidnight = Date.UTC(
		Number(parts.year),
		Number(parts.month) - 1,
		Number(parts.day)
	);
	return localMidnight / 86_400_000 + 25_569;
}

function excelTimeFraction(parts: Record<string, string>): number {
	const seconds =
		Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second);
	return seconds / 86_400;
}

export function createLaboratoryWorkbook(
	submissions: LaboratorySubmission[]
): ExcelJS.Workbook {
	const workbook = new ExcelJS.Workbook();
	workbook.creator = 'Uncar';
	const worksheet = workbook.addWorksheet('Feuil1');
	worksheet.addRow(WORKBOOK_HEADERS);
	worksheet.getRow(1).font = { bold: true };
	worksheet.views = [{ state: 'frozen', ySplit: 1 }];
	worksheet.autoFilter = { from: 'A1', to: 'L1' };
	worksheet.columns = [
		{ width: 38 },
		{ width: 38 },
		{ width: 14 },
		{ width: 14 },
		{ width: 14 },
		{ width: 14 },
		{ width: 14 },
		{ width: 18 },
		{ width: 14 },
		{ width: 14 },
		{ width: 14 },
		{ width: 14 }
	];

	for (const submission of submissions) {
		for (const segment of submission.segments) {
			const firstPoint = segment.points[0];
			const lastPoint = segment.points[segment.points.length - 1];
			const startParts = getParisDateParts(segment.startTime);
			const endParts = getParisDateParts(segment.endTime);
			const row = worksheet.addRow([
				submission.userId,
				submission.submissionId,
				excelDateSerial(startParts),
				PARIS_WEEKDAY_FORMATTER.format(segment.startTime),
				excelTimeFraction(startParts),
				excelTimeFraction(endParts),
				segment.durationSeconds / 86_400,
				MODE_LABELS[segment.mode],
				firstPoint.lon,
				firstPoint.lat,
				lastPoint.lon,
				lastPoint.lat
			]);

			row.getCell(3).numFmt = 'dd/mm/yyyy';
			row.getCell(5).numFmt = 'hh:mm:ss';
			row.getCell(6).numFmt = 'hh:mm:ss';
			row.getCell(7).numFmt = '[h]:mm:ss';
		}
	}

	return workbook;
}

function getUploadRoot(): string {
	return path.resolve(process.env.UPLOAD_DIR || './storage/gpx');
}

async function writeAtomic(filePath: string, contents: Buffer): Promise<void> {
	await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
	const temporaryPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;

	try {
		await writeFile(temporaryPath, contents, { mode: 0o600 });
		await rename(temporaryPath, filePath);
	} catch (error) {
		try {
			await rm(temporaryPath, { force: true });
		} catch (cleanupError) {
			console.error('Impossible de supprimer le fichier Excel temporaire :', cleanupError);
		}
		throw error;
	}
}

async function writeLaboratoryWorkbook(excludedUserId?: string): Promise<void> {
	const condition = excludedUserId
		? and(isNotNull(gpxSubmissions.validatedSegments), ne(gpxSubmissions.userId, excludedUserId))
		: isNotNull(gpxSubmissions.validatedSegments);
	const rows = await db
		.select({
			id: gpxSubmissions.id,
			userId: gpxSubmissions.userId,
			createdAt: gpxSubmissions.createdAt,
			validatedSegments: gpxSubmissions.validatedSegments
		})
		.from(gpxSubmissions)
		.where(condition)
		.orderBy(asc(gpxSubmissions.createdAt), asc(gpxSubmissions.id));

	const workbook = createLaboratoryWorkbook(
		rows.map((row) => ({
			userId: row.userId,
			submissionId: row.id,
			createdAt: row.createdAt,
			segments: normalizeSegments(row.validatedSegments)
		}))
	);
	const buffer = await workbook.xlsx.writeBuffer();
	const workbookPath = path.join(getUploadRoot(), 'laboratory', 'Deplacements_EMC2.xlsx');
	await writeAtomic(workbookPath, Buffer.from(buffer));
}

let workbookQueue: Promise<void> = Promise.resolve();

export function rebuildLaboratoryWorkbook(excludedUserId?: string): Promise<void> {
	const task = workbookQueue.then(
		() => writeLaboratoryWorkbook(excludedUserId),
		() => writeLaboratoryWorkbook(excludedUserId)
	);
	workbookQueue = task.then(
		() => undefined,
		() => undefined
	);
	return task;
}
