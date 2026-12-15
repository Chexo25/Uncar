import { describe, expect, test } from 'bun:test';
import ExcelJS from 'exceljs';
import type { Segment } from '@uncar/shared';
import { createLaboratoryWorkbook } from '../../src/modules/export/workbook';
import { sampleSegments } from '../helpers/segments';

async function reload(segmentsBySubmission: Array<{ userId: string; submissionId: string; segments: Segment[] }>) {
	const workbook = createLaboratoryWorkbook(segmentsBySubmission.map((s) => ({ ...s, createdAt: new Date() })));
	const buffer = await workbook.xlsx.writeBuffer();
	const loaded = new ExcelJS.Workbook();
	await loaded.xlsx.load(buffer);
	return loaded.getWorksheet('Feuil1')!;
}

const withTimes = (start: string, end: string): Segment => ({
	...sampleSegments[0],
	startTime: new Date(start),
	endTime: new Date(end),
	points: [
		{ lat: 47.39, lon: 0.68, time: new Date(start) },
		{ lat: 47.4, lon: 0.69, time: new Date(end) }
	]
});

describe('createLaboratoryWorkbook', () => {
	test('has the 12 expected headers', async () => {
		const sheet = await reload([{ userId: 'u', submissionId: 't', segments: sampleSegments }]);
		expect(Array.from({ length: 12 }, (_, i) => sheet.getCell(1, i + 1).value)).toEqual([
			'Ind_personne', 'Ind_deplacement', 'Date', 'Jour', 'Heure_dep', 'Heure_arr', 'Duree',
			'Mode', 'Dep_long', 'Dep_lat', 'Arr_long', 'Arr_lat'
		]);
	});

	test('writes one row per segment with ids, weekday, mode label, coordinates and Paris local time', async () => {
		const sheet = await reload([{ userId: 'person-id', submissionId: 'trip-id', segments: sampleSegments }]);
		expect(sheet.rowCount).toBe(3);
		expect(sheet.getCell('A2').value).toBe('person-id');
		expect(sheet.getCell('B2').value).toBe('trip-id');
		expect(sheet.getCell('D2').value).toBe('lundi');
		expect(sheet.getCell('H2').value).toBe('Voiture');
		expect(sheet.getCell('H3').value).toBe('Marche');
		expect(sheet.getCell('I2').value).toBe(0.68);
		expect(sheet.getCell('J2').value).toBe(47.39);
		expect(sheet.getCell('K2').value).toBe(0.69);
		expect(sheet.getCell('L2').value).toBe(47.4);
		expect((sheet.getCell('E2').value as Date).getUTCHours()).toBe(9);
	});

	test('converts to summer time after the March DST change and uses the local weekday', async () => {
		const sheet = await reload([
			{
				userId: 'u',
				submissionId: 't',
				segments: [
					withTimes('2024-03-30T23:30:00.000Z', '2024-03-31T00:10:00.000Z'),
					withTimes('2024-03-31T01:30:00.000Z', '2024-03-31T02:00:00.000Z')
				]
			}
		]);
		expect(sheet.getCell('D2').value).toBe('dimanche');
		expect((sheet.getCell('E2').value as Date).getUTCHours()).toBe(0);
		expect((sheet.getCell('E2').value as Date).getUTCMinutes()).toBe(30);
		expect((sheet.getCell('E3').value as Date).getUTCHours()).toBe(3);
	});

	test('an empty list still yields the header row', async () => {
		const sheet = await reload([]);
		expect(sheet.rowCount).toBe(1);
	});
});
