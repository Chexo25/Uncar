import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createLaboratoryWorkbook } from './workbook';
import { parseStoredSegments } from './storedSegments';

export interface WorkbookRow {
	id: string;
	userId: string;
	createdAt: Date;
	validatedSegments: unknown;
}

export interface WorkbookServiceDeps {
	listRows(excludedUserId?: string): Promise<WorkbookRow[]>;
	uploadRoot: string;
}

export interface WorkbookService {
	rebuild(excludedUserId?: string): Promise<void>;
}

export const WORKBOOK_RELATIVE_PATH = path.join('laboratory', 'Deplacements_EMC2.xlsx');

async function writeAtomic(filePath: string, contents: Buffer): Promise<void> {
	await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
	const temporaryPath = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
	try {
		await writeFile(temporaryPath, contents, { mode: 0o600 });
		await rename(temporaryPath, filePath);
	} catch (error) {
		await rm(temporaryPath, { force: true }).catch((cleanupError) =>
			console.error('Impossible de supprimer le fichier Excel temporaire :', cleanupError)
		);
		throw error;
	}
}

/**
 * Regenerates the shared Excel workbook from all stored submissions.
 * Rebuilds are serialised in-process: a rebuild started after another one always sees its data.
 */
export function createWorkbookService(deps: WorkbookServiceDeps): WorkbookService {
	const workbookPath = path.join(path.resolve(deps.uploadRoot), WORKBOOK_RELATIVE_PATH);
	let queue: Promise<void> = Promise.resolve();

	async function write(excludedUserId?: string): Promise<void> {
		const rows = await deps.listRows(excludedUserId);
		const workbook = createLaboratoryWorkbook(
			rows.map((row) => ({
				userId: row.userId,
				submissionId: row.id,
				createdAt: row.createdAt,
				segments: parseStoredSegments(row.validatedSegments)
			}))
		);
		const buffer = await workbook.xlsx.writeBuffer();
		await writeAtomic(workbookPath, Buffer.from(buffer));
	}

	return {
		rebuild(excludedUserId) {
			const task = queue.then(
				() => write(excludedUserId),
				() => write(excludedUserId)
			);
			queue = task.then(
				() => undefined,
				() => undefined
			);
			return task;
		}
	};
}
