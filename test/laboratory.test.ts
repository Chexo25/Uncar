import assert from 'node:assert/strict';
import { test } from 'node:test';
import ExcelJS from 'exceljs';
import {
	buildGeoJson,
	buildModifiedGpx,
	createLaboratoryWorkbook,
	parseSegmentsJson
} from '$lib/server/laboratory';
import type { Segment } from '$lib/types/gpx';

const segments: Segment[] = [
	{
		id: 0,
		mode: 'car',
		confidence: 95,
		points: [
			{ lat: 47.39, lon: 0.68, time: new Date('2024-01-15T08:00:00.000Z') },
			{ lat: 47.4, lon: 0.69, time: new Date('2024-01-15T08:10:00.000Z') }
		],
		startTime: new Date('2024-01-15T08:00:00.000Z'),
		endTime: new Date('2024-01-15T08:10:00.000Z'),
		distanceMeters: 1200,
		durationSeconds: 600,
		avgSpeed: 2
	},
	{
		id: 1,
		mode: 'walk',
		confidence: 82,
		points: [
			{ lat: 47.4, lon: 0.69, time: new Date('2024-01-15T08:10:00.000Z') },
			{ lat: 47.41, lon: 0.7, time: new Date('2024-01-15T08:20:00.000Z') }
		],
		startTime: new Date('2024-01-15T08:10:00.000Z'),
		endTime: new Date('2024-01-15T08:20:00.000Z'),
		distanceMeters: 500,
		durationSeconds: 600,
		avgSpeed: 0.83
	}
];

test('builds a corrected GPX and GeoJSON from edited segments', () => {
	const gpx = buildModifiedGpx('trajet & <1>.gpx', segments);
	assert.match(gpx, /trajet &amp; &lt;1&gt;\.gpx/);
	assert.equal((gpx.match(/<trk>/g) ?? []).length, 2);
	assert.match(gpx, /<uncar:mode>car<\/uncar:mode>/);

	const geoJson = JSON.parse(buildGeoJson('trajet.gpx', 'person-id', 'trip-id', segments));
	assert.equal(geoJson.features.length, 2);
	assert.deepEqual(geoJson.features[0].geometry.coordinates, [
		[0.68, 47.39],
		[0.69, 47.4]
	]);
	assert.equal(geoJson.features[0].properties.mode, 'car');
});

test('writes one workbook row per segment with the expected columns and local times', async () => {
	const workbook = createLaboratoryWorkbook([
		{ userId: 'person-id', submissionId: 'trip-id', createdAt: new Date(), segments }
	]);
	const buffer = await workbook.xlsx.writeBuffer();
	const loadedWorkbook = new ExcelJS.Workbook();
	await loadedWorkbook.xlsx.load(buffer);
	const worksheet = loadedWorkbook.getWorksheet('Feuil1');

	assert.ok(worksheet);
	assert.equal(worksheet.getRow(1).cellCount, 12);
	assert.deepEqual(
		Array.from({ length: 12 }, (_, index) => worksheet.getCell(1, index + 1).value),
		[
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
		]
	);
	assert.equal(worksheet.rowCount, 3);
	assert.equal(worksheet.getCell('A2').value, 'person-id');
	assert.equal(worksheet.getCell('B2').value, 'trip-id');
	assert.equal(worksheet.getCell('D2').value, 'lundi');
	assert.equal(worksheet.getCell('H2').value, 'Voiture');
	assert.equal(worksheet.getCell('I2').value, 0.68);
	assert.equal(worksheet.getCell('J2').value, 47.39);
	const startTime = worksheet.getCell('E2').value;
	assert.ok(startTime instanceof Date);
	assert.equal(startTime.getUTCHours(), 9);
	assert.equal(worksheet.getCell('H3').value, 'Marche');
});

test('rejects invalid corrected segments before storing them', () => {
	const invalidSegments = [
		{
			...segments[0],
			mode: 'plane'
		}
	];

	assert.throws(() => parseSegmentsJson(JSON.stringify(invalidSegments)), /mode.*invalide/i);
});
