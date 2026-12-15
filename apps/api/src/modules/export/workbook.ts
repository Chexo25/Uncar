import ExcelJS from 'exceljs';
import type { Segment } from '@uncar/shared';
import { MODE_LABELS } from './labels';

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

export interface LaboratorySubmission {
	userId: string;
	submissionId: string;
	createdAt: Date;
	segments: Segment[];
}

function getParisDateParts(date: Date): Record<string, string> {
	return Object.fromEntries(
		PARIS_DATE_TIME_FORMATTER.formatToParts(date)
			.filter((part) => part.type !== 'literal')
			.map((part) => [part.type, part.value])
	);
}

function excelDateSerial(parts: Record<string, string>): number {
	const localMidnight = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day));
	return localMidnight / 86_400_000 + 25_569;
}

function excelTimeFraction(parts: Record<string, string>): number {
	const seconds = Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second);
	return seconds / 86_400;
}

/** One row per segment, 12 columns, dates and times in `Europe/Paris` local time. */
export function createLaboratoryWorkbook(submissions: LaboratorySubmission[]): ExcelJS.Workbook {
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
