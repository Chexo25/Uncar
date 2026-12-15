/**
 * Streams the records of an RFC 4180 CSV text (quoted fields, embedded commas and newlines,
 * doubled quotes, CRLF, BOM). Blank lines are skipped. No intermediate objects are built, which
 * matters for the 100 MB+ GTFS shape files.
 */
export function eachCsvRecord(text: string, onRecord: (fields: string[]) => void): void {
	let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
	const n = text.length;
	let fields: string[] = [];
	let field = '';
	let inQuotes = false;
	let recordHasContent = false;

	const endRecord = () => {
		if (recordHasContent || fields.length > 0) {
			fields.push(field);
			onRecord(fields);
		}
		fields = [];
		field = '';
		recordHasContent = false;
	};

	while (i < n) {
		const ch = text[i];
		if (inQuotes) {
			if (ch === '"') {
				if (text[i + 1] === '"') {
					field += '"';
					i += 2;
					continue;
				}
				inQuotes = false;
			} else {
				field += ch;
			}
			i++;
			continue;
		}

		if (ch === '"') {
			inQuotes = true;
			recordHasContent = true;
		} else if (ch === ',') {
			fields.push(field);
			field = '';
			recordHasContent = true;
		} else if (ch === '\n' || ch === '\r') {
			if (ch === '\r' && text[i + 1] === '\n') i++;
			endRecord();
		} else {
			field += ch;
			recordHasContent = true;
		}
		i++;
	}
	endRecord();
}

/** Parses a CSV text into objects keyed by the header row. */
export function parseCsv(text: string): Record<string, string>[] {
	const rows: Record<string, string>[] = [];
	let header: string[] | null = null;
	eachCsvRecord(text, (fields) => {
		if (!header) {
			header = fields.map((h) => h.trim());
			return;
		}
		const row: Record<string, string> = {};
		header.forEach((name, index) => {
			row[name] = fields[index] ?? '';
		});
		rows.push(row);
	});
	return rows;
}
