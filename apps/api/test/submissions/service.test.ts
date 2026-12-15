import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { InvalidOperationError, type AnalysisResult } from '@uncar/shared';
import { gpxSubmissions, user } from '../../src/db/schema';
import { parseStoredSegments } from '../../src/modules/export/storedSegments';
import { createStorage } from '../../src/modules/submissions/storage';
import { createSubmissionsRepository } from '../../src/modules/submissions/repository';
import { createSubmissionsService, SubmissionError } from '../../src/modules/submissions/service';
import { createTestDb, type TestDb } from '../helpers/test-db';
import { makeSegment } from '../helpers/tracks';

let testDb: TestDb;
beforeAll(async () => {
	testDb = await createTestDb();
});
afterAll(async () => {
	await testDb.drop();
});

let root: string;
let rebuilds: Array<string | undefined>;
let rebuildError: Error | null;
let analysis: AnalysisResult;

beforeEach(async () => {
	root = await mkdtemp(path.join(tmpdir(), 'sub-'));
	rebuilds = [];
	rebuildError = null;
	analysis = {
		segments: [
			makeSegment(1, 'walk', 0, 100, 100),
			makeSegment(2, 'car', 100, 200, 3000),
			makeSegment(3, 'bike', 200, 300, 400)
		],
		totalDistanceMeters: 3500,
		durationSeconds: 300,
		maxSpeed: 40
	};
});
afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

async function newUser(): Promise<string> {
	const id = crypto.randomUUID();
	await testDb.db.insert(user).values({ id, name: 'U', email: `${id}@example.com` });
	return id;
}

function build() {
	const storage = createStorage(root);
	const repo = createSubmissionsRepository(testDb.db);
	const service = createSubmissionsService({
		repo,
		storage,
		workbook: {
			rebuild: async (excluded) => {
				rebuilds.push(excluded);
				if (rebuildError) throw rebuildError;
			}
		},
		analyze: async () => analysis
	});
	return { storage, repo, service };
}

const gpxBytes = new TextEncoder().encode('<gpx><trk><trkseg><trkpt lat="1" lon="1"><time>2024-01-15T08:00:00Z</time></trkpt></trkseg></trk></gpx>');
const filesOf = async (userId: string) => readdir(path.join(root, userId)).catch(() => [] as string[]);

describe('submit', () => {
	test('replays operations, stores three files under relative keys and rebuilds the workbook once', async () => {
		const { service, repo } = build();
		const userId = await newUser();

		const { id } = await service.submit({
			userId,
			fileName: 'trip.gpx',
			fileBytes: gpxBytes,
			operations: [{ type: 'merge', segmentId: 1 }]
		});

		const [row] = await testDb.db.select().from(gpxSubmissions).where(eq(gpxSubmissions.id, id));
		expect(row.userId).toBe(userId);
		expect(row.storedPath).toBe(`${userId}/${id}-original.gpx`);
		expect(row.modifiedGpxPath).toBe(`${userId}/${id}-modified.gpx`);
		expect(row.geoJsonPath).toBe(`${userId}/${id}.geojson`);
		expect(row.fileSizeBytes).toBe(gpxBytes.byteLength);
		const stored = parseStoredSegments(row.validatedSegments);
		expect(stored.map((s) => [s.id, s.mode])).toEqual([[1, 'car'], [3, 'bike']]);
		expect((await filesOf(userId)).sort()).toEqual([`${id}-modified.gpx`, `${id}-original.gpx`, `${id}.geojson`].sort());
		expect(new Uint8Array(await readFile(path.join(root, row.storedPath)))).toEqual(gpxBytes);
		expect(rebuilds).toEqual([undefined]);
		expect(await repo.listByUser(userId)).toHaveLength(1);
	});

	test('an invalid operation stores nothing and does not rebuild', async () => {
		const { service } = build();
		const userId = await newUser();
		const error = await service
			.submit({ userId, fileName: 't.gpx', fileBytes: gpxBytes, operations: [{ type: 'delete', segmentId: 99 }] })
			.then(() => null, (e: Error) => e);
		expect(error).toBeInstanceOf(InvalidOperationError);
		expect(await filesOf(userId)).toEqual([]);
		expect(await testDb.db.select().from(gpxSubmissions).where(eq(gpxSubmissions.userId, userId))).toHaveLength(0);
		expect(rebuilds).toEqual([]);
	});

	test('deleting every segment is rejected with a 400 SubmissionError', async () => {
		const { service } = build();
		const userId = await newUser();
		const error = await service
			.submit({
				userId,
				fileName: 't.gpx',
				fileBytes: gpxBytes,
				operations: [1, 2, 3].map((segmentId) => ({ type: 'delete' as const, segmentId }))
			})
			.then(() => null, (e: Error) => e);
		expect(error).toBeInstanceOf(SubmissionError);
		expect((error as SubmissionError).status).toBe(400);
		expect(await filesOf(userId)).toEqual([]);
	});

	test('a database failure after the files were written removes them', async () => {
		const { service } = build();
		const unknownUser = crypto.randomUUID();
		const error = await service
			.submit({ userId: unknownUser, fileName: 't.gpx', fileBytes: gpxBytes, operations: [] })
			.then(() => null, (e: Error) => e);
		expect(error).toBeInstanceOf(Error);
		expect(await filesOf(unknownUser)).toEqual([]);
	});

	test('a workbook failure after the insert removes the row and the files', async () => {
		const { service } = build();
		const userId = await newUser();
		rebuildError = new Error('excel failed');
		const error = await service
			.submit({ userId, fileName: 't.gpx', fileBytes: gpxBytes, operations: [] })
			.then(() => null, (e: Error) => e);
		expect(error?.message).toBe('excel failed');
		expect(await testDb.db.select().from(gpxSubmissions).where(eq(gpxSubmissions.userId, userId))).toHaveLength(0);
		expect(await filesOf(userId)).toEqual([]);
	});

	test('two concurrent submissions both succeed with distinct ids', async () => {
		const { service } = build();
		const userId = await newUser();
		const [a, b] = await Promise.all([
			service.submit({ userId, fileName: 'a.gpx', fileBytes: gpxBytes, operations: [] }),
			service.submit({ userId, fileName: 'b.gpx', fileBytes: gpxBytes, operations: [] })
		]);
		expect(a.id).not.toBe(b.id);
		expect(await filesOf(userId)).toHaveLength(6);
	});
});

describe('list', () => {
	test('returns only the caller submissions, newest first', async () => {
		const { service } = build();
		const [u1, u2] = [await newUser(), await newUser()];
		const first = await service.submit({ userId: u1, fileName: 'a.gpx', fileBytes: gpxBytes, operations: [] });
		await service.submit({ userId: u2, fileName: 'b.gpx', fileBytes: gpxBytes, operations: [] });
		const second = await service.submit({ userId: u1, fileName: 'c.gpx', fileBytes: gpxBytes, operations: [] });
		const list = await service.list(u1);
		expect(list.map((s) => s.id)).toEqual([second.id, first.id]);
		expect(list[0]).toHaveProperty('fileSizeBytes');
		expect(list[0]).not.toHaveProperty('storedPath');
	});
});

describe('deleteAllForUser', () => {
	test('removes files and the user directory after rebuilding the workbook without the user', async () => {
		const { service } = build();
		const userId = await newUser();
		await service.submit({ userId, fileName: 't.gpx', fileBytes: gpxBytes, operations: [] });
		rebuilds = [];

		await service.deleteAllForUser(userId);

		expect(rebuilds).toEqual([userId]);
		await expect(stat(path.join(root, userId))).rejects.toThrow();
	});

	test('succeeds when files are already missing', async () => {
		const { service, storage } = build();
		const userId = await newUser();
		const { id } = await service.submit({ userId, fileName: 't.gpx', fileBytes: gpxBytes, operations: [] });
		await storage.remove(`${userId}/${id}-original.gpx`);
		await service.deleteAllForUser(userId);
		await expect(stat(path.join(root, userId))).rejects.toThrow();
	});

	test('restores the workbook and rethrows when a file cannot be removed', async () => {
		const storage = createStorage(root);
		const repo = createSubmissionsRepository(testDb.db);
		const failing = {
			...storage,
			remove: async () => {
				throw new Error('disk error');
			}
		};
		const service = createSubmissionsService({
			repo,
			storage: failing,
			workbook: { rebuild: async (excluded) => void rebuilds.push(excluded) },
			analyze: async () => analysis
		});
		const userId = await newUser();
		await service.submit({ userId, fileName: 't.gpx', fileBytes: gpxBytes, operations: [] });
		rebuilds = [];

		const error = await service.deleteAllForUser(userId).then(() => null, (e: Error) => e);

		expect(error?.message).toContain('Impossible de supprimer le fichier');
		expect((error?.cause as Error).message).toBe('disk error');
		expect(rebuilds).toEqual([userId, undefined]);
	});
});
