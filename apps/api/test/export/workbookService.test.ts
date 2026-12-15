import { afterEach, describe, expect, test } from 'bun:test';
import ExcelJS from 'exceljs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createWorkbookService } from '../../src/modules/export/workbookService';
import { serializeSegments } from '../../src/modules/export/storedSegments';
import { sampleSegments } from '../helpers/segments';

const dirs: string[] = [];
afterEach(async () => {
	await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

const row = (id: string, userId: string) => ({
	id,
	userId,
	createdAt: new Date('2024-01-15T09:00:00Z'),
	validatedSegments: JSON.parse(JSON.stringify(serializeSegments(sampleSegments)))
});

async function readRows(root: string): Promise<number> {
	const workbook = new ExcelJS.Workbook();
	await workbook.xlsx.readFile(path.join(root, 'laboratory', 'Deplacements_EMC2.xlsx'));
	return workbook.getWorksheet('Feuil1')!.rowCount - 1;
}

async function root() {
	const dir = await mkdtemp(path.join(tmpdir(), 'wb-'));
	dirs.push(dir);
	return dir;
}

describe('workbook service', () => {
	test('writes the workbook with one row per segment', async () => {
		const uploadRoot = await root();
		const service = createWorkbookService({ uploadRoot, listRows: async () => [row('s1', 'u1')] });
		await service.rebuild();
		expect(await readRows(uploadRoot)).toBe(2);
	});

	test('two concurrent rebuilds both resolve and the file holds the final state', async () => {
		const uploadRoot = await root();
		const store = [row('s1', 'u1')];
		const service = createWorkbookService({
			uploadRoot,
			listRows: async () => {
				const snapshot = [...store];
				await new Promise((r) => setTimeout(r, 20));
				return snapshot;
			}
		});
		const first = service.rebuild();
		store.push(row('s2', 'u2'));
		const second = service.rebuild();
		await Promise.all([first, second]);
		expect(await readRows(uploadRoot)).toBe(4);
	});

	test('a failing rebuild rejects but does not block the next one', async () => {
		const uploadRoot = await root();
		let fail = true;
		const service = createWorkbookService({
			uploadRoot,
			listRows: async () => {
				if (fail) throw new Error('db down');
				return [row('s1', 'u1')];
			}
		});
		const outcome = await service.rebuild().then(() => 'ok', (e: Error) => e.message);
		expect(outcome).toBe('db down');
		fail = false;
		await service.rebuild();
		expect(await readRows(uploadRoot)).toBe(2);
	});

	test('passes the excluded user id to the row source and leaves no temp file behind', async () => {
		const uploadRoot = await root();
		const seen: Array<string | undefined> = [];
		const service = createWorkbookService({
			uploadRoot,
			listRows: async (excluded) => {
				seen.push(excluded);
				return [];
			}
		});
		await service.rebuild('u9');
		expect(seen).toEqual(['u9']);
		expect(await readdir(path.join(uploadRoot, 'laboratory'))).toEqual(['Deplacements_EMC2.xlsx']);
	});
});
