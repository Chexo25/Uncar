import { applyOperations, type AnalysisResult, type EditOperation } from '@uncar/shared';
import { buildGeoJson } from '../export/geojson';
import { buildModifiedGpx } from '../export/gpx';
import { serializeSegments } from '../export/storedSegments';
import type { SubmissionsRepository } from './repository';
import type { Storage } from './storage';

export class SubmissionError extends Error {
	readonly status = 400;
	constructor(message: string) {
		super(message);
		this.name = 'SubmissionError';
	}
}

export interface SubmissionsServiceDeps {
	repo: SubmissionsRepository;
	storage: Storage;
	workbook: { rebuild(excludedUserId?: string): Promise<void> };
	analyze: (gpxText: string) => Promise<AnalysisResult>;
}

export interface SubmitInput {
	userId: string;
	fileName: string;
	fileBytes: Uint8Array;
	operations: EditOperation[];
}

export function createSubmissionsService(deps: SubmissionsServiceDeps) {
	const { repo, storage, workbook, analyze } = deps;

	return {
		/**
		 * Re-analyses the uploaded GPX, replays the user's edit operations on the result and stores
		 * the original file, the corrected GPX and the GeoJSON. The client never supplies segments.
		 */
		async submit(input: SubmitInput): Promise<{ id: string; createdAt: Date }> {
			const analysis = await analyze(new TextDecoder().decode(input.fileBytes));
			const segments = applyOperations(analysis.segments, input.operations);
			if (segments.length === 0) {
				throw new SubmissionError('Le trajet doit contenir au moins un segment.');
			}

			const id = crypto.randomUUID();
			const originalKey = storage.keyFor(input.userId, id, 'original');
			const modifiedKey = storage.keyFor(input.userId, id, 'modified');
			const geoJsonKey = storage.keyFor(input.userId, id, 'geojson');
			let inserted = false;

			try {
				await storage.write(originalKey, input.fileBytes);
				await storage.write(modifiedKey, buildModifiedGpx(input.fileName, segments));
				await storage.write(geoJsonKey, buildGeoJson(input.fileName, input.userId, id, segments));

				const row = await repo.insert({
					id,
					userId: input.userId,
					storedFilename: `${id}-original.gpx`,
					storedPath: originalKey,
					modifiedGpxPath: modifiedKey,
					geoJsonPath: geoJsonKey,
					fileSizeBytes: input.fileBytes.byteLength,
					validatedSegments: serializeSegments(segments)
				});
				inserted = true;

				await workbook.rebuild();
				return row;
			} catch (error) {
				const cleanupErrors: unknown[] = [];
				if (inserted) {
					await repo.deleteById(id).catch((e) => cleanupErrors.push(e));
				}
				for (const key of [originalKey, modifiedKey, geoJsonKey]) {
					await storage.remove(key).catch((e) => cleanupErrors.push(e));
				}
				if (inserted) {
					await workbook.rebuild().catch((e) => cleanupErrors.push(e));
				}
				if (cleanupErrors.length > 0) console.error('Cleanup after a failed submission:', cleanupErrors);
				throw error;
			}
		},

		list(userId: string) {
			return repo.listByUser(userId);
		},

		/**
		 * Removes every stored file of a user. The workbook is rebuilt without the user first and
		 * restored if a file cannot be removed.
		 */
		async deleteAllForUser(userId: string): Promise<void> {
			const files = await repo.listFilesByUser(userId);
			await workbook.rebuild(userId);

			try {
				for (const file of files) {
					for (const key of [file.storedPath, file.modifiedGpxPath, file.geoJsonPath]) {
						if (!key) continue;
						try {
							await storage.remove(key);
						} catch (cause) {
							throw new Error(`Impossible de supprimer le fichier de trajet ${key}.`, { cause });
						}
					}
				}
				await storage.removeUserDir(userId);
			} catch (error) {
				try {
					await workbook.rebuild();
				} catch (rebuildError) {
					throw new AggregateError(
						[error, rebuildError],
						'Impossible de restaurer le classeur après un échec de suppression.'
					);
				}
				throw error;
			}
		}
	};
}

export type SubmissionsService = ReturnType<typeof createSubmissionsService>;
