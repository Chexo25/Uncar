import { describe, expect, test } from 'bun:test';
import { eachCsvRecord, parseCsv } from '../../src/modules/gtfs/csv';

describe('parseCsv', () => {
	test('reads plain rows into objects keyed by header', () => {
		expect(parseCsv('a,b\n1,2\n3,4\n')).toEqual([
			{ a: '1', b: '2' },
			{ a: '3', b: '4' }
		]);
	});

	test('keeps commas inside quoted fields', () => {
		expect(parseCsv('id,name\n1,"Gare, Nord"\n')).toEqual([{ id: '1', name: 'Gare, Nord' }]);
	});

	test('unescapes doubled quotes', () => {
		expect(parseCsv('id,name\n1,"Rue ""Haute"""\n')).toEqual([{ id: '1', name: 'Rue "Haute"' }]);
	});

	test('handles CRLF line endings and a UTF-8 BOM', () => {
		expect(parseCsv('﻿a,b\r\n1,2\r\n')).toEqual([{ a: '1', b: '2' }]);
	});

	test('supports a newline inside a quoted field', () => {
		expect(parseCsv('a,b\n"x\ny",2\n')).toEqual([{ a: 'x\ny', b: '2' }]);
	});

	test('ignores blank lines and returns [] for a header-only or empty file', () => {
		expect(parseCsv('a,b\n\n1,2\n\n')).toEqual([{ a: '1', b: '2' }]);
		expect(parseCsv('a,b\n')).toEqual([]);
		expect(parseCsv('')).toEqual([]);
	});

	test('missing trailing fields become empty strings', () => {
		expect(parseCsv('a,b,c\n1,2\n')).toEqual([{ a: '1', b: '2', c: '' }]);
	});
});

describe('eachCsvRecord', () => {
	test('streams every record including the header without building objects', () => {
		const rows: string[][] = [];
		eachCsvRecord('a,b\n1,2', (fields) => rows.push(fields));
		expect(rows).toEqual([['a', 'b'], ['1', '2']]);
	});
});
