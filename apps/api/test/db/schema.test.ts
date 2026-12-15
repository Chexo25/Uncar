import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { runMigrations } from '../../src/db/migrate';
import { gpxSubmissions, user } from '../../src/db/schema';
import { createTestDb, type TestDb } from '../helpers/test-db';

let testDb: TestDb;

beforeAll(async () => {
	testDb = await createTestDb();
});
afterAll(async () => {
	await testDb.drop();
});

describe('database schema', () => {
	test('deleting a user cascades to its submissions', async () => {
		const { db } = testDb;
		const userId = crypto.randomUUID();
		await db.insert(user).values({ id: userId, name: 'A', email: 'a@example.com' });
		await db.insert(gpxSubmissions).values({
			userId,
			storedFilename: 'x-original.gpx',
			storedPath: `${userId}/x-original.gpx`,
			fileSizeBytes: 10
		});

		await db.delete(user).where(eq(user.id, userId));

		expect(await db.select().from(gpxSubmissions)).toHaveLength(0);
	});

	test('running migrations twice is a no-op', async () => {
		await runMigrations(testDb.db);
		await runMigrations(testDb.db);
	});

	test('user email is unique', async () => {
		const { db } = testDb;
		await db.insert(user).values({ id: crypto.randomUUID(), name: 'B', email: 'b@example.com' });
		const duplicate = async () =>
			await db.insert(user).values({ id: crypto.randomUUID(), name: 'C', email: 'b@example.com' });
		await expect(duplicate()).rejects.toThrow();
	});
});
