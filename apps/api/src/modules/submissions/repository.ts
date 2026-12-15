import { and, asc, desc, eq, isNotNull, ne } from 'drizzle-orm';
import type { Db } from '../../db/client';
import { gpxSubmissions } from '../../db/schema';
import type { WorkbookRow } from '../export/workbookService';

export interface NewSubmission {
	id: string;
	userId: string;
	storedFilename: string;
	storedPath: string;
	modifiedGpxPath: string;
	geoJsonPath: string;
	fileSizeBytes: number;
	validatedSegments: unknown;
}

export interface SubmissionFiles {
	storedPath: string;
	modifiedGpxPath: string | null;
	geoJsonPath: string | null;
}

export function createSubmissionsRepository(db: Db) {
	return {
		async insert(values: NewSubmission): Promise<{ id: string; createdAt: Date }> {
			const [row] = await db
				.insert(gpxSubmissions)
				.values(values)
				.returning({ id: gpxSubmissions.id, createdAt: gpxSubmissions.createdAt });
			return row;
		},

		async deleteById(id: string): Promise<void> {
			await db.delete(gpxSubmissions).where(eq(gpxSubmissions.id, id));
		},

		listByUser(userId: string) {
			return db
				.select({
					id: gpxSubmissions.id,
					fileSizeBytes: gpxSubmissions.fileSizeBytes,
					createdAt: gpxSubmissions.createdAt
				})
				.from(gpxSubmissions)
				.where(eq(gpxSubmissions.userId, userId))
				.orderBy(desc(gpxSubmissions.createdAt));
		},

		listFilesByUser(userId: string): Promise<SubmissionFiles[]> {
			return db
				.select({
					storedPath: gpxSubmissions.storedPath,
					modifiedGpxPath: gpxSubmissions.modifiedGpxPath,
					geoJsonPath: gpxSubmissions.geoJsonPath
				})
				.from(gpxSubmissions)
				.where(eq(gpxSubmissions.userId, userId));
		},

		listWorkbookRows(excludedUserId?: string): Promise<WorkbookRow[]> {
			const condition = excludedUserId
				? and(isNotNull(gpxSubmissions.validatedSegments), ne(gpxSubmissions.userId, excludedUserId))
				: isNotNull(gpxSubmissions.validatedSegments);
			return db
				.select({
					id: gpxSubmissions.id,
					userId: gpxSubmissions.userId,
					createdAt: gpxSubmissions.createdAt,
					validatedSegments: gpxSubmissions.validatedSegments
				})
				.from(gpxSubmissions)
				.where(condition)
				.orderBy(asc(gpxSubmissions.createdAt), asc(gpxSubmissions.id));
		}
	};
}

export type SubmissionsRepository = ReturnType<typeof createSubmissionsRepository>;
