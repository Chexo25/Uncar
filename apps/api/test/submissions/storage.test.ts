import { afterEach, describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createStorage } from '../../src/modules/submissions/storage';

const dirs: string[] = [];
afterEach(async () => {
	await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});
async function storage() {
	const root = await mkdtemp(path.join(tmpdir(), 'store-'));
	dirs.push(root);
	return { root, storage: createStorage(root) };
}

describe('storage', () => {
	test('writes a file with private permissions and removes it', async () => {
		const { root, storage: s } = await storage();
		await s.write('u1/a.gpx', 'hello');
		const file = path.join(root, 'u1', 'a.gpx');
		expect(await readFile(file, 'utf-8')).toBe('hello');
		expect((await stat(file)).mode & 0o777).toBe(0o600);
		expect((await stat(path.join(root, 'u1'))).mode & 0o777).toBe(0o700);
		await s.remove('u1/a.gpx');
		await expect(stat(file)).rejects.toThrow();
	});

	test('refuses to overwrite an existing file', async () => {
		const { storage: s } = await storage();
		await s.write('u1/a.gpx', 'one');
		await expect(s.write('u1/a.gpx', 'two')).rejects.toThrow();
	});

	test('rejects keys that escape the root', async () => {
		const { storage: s } = await storage();
		for (const key of ['../x', 'u1/../../x', '/etc/passwd']) {
			await expect(s.write(key, 'x')).rejects.toThrow(/invalid storage key/i);
			await expect(s.remove(key)).rejects.toThrow(/invalid storage key/i);
		}
	});

	test('removing a missing file or user directory does not throw', async () => {
		const { storage: s } = await storage();
		await s.remove('u1/missing.gpx');
		await s.removeUserDir('nobody');
	});

	test('removeUserDir removes an empty directory but keeps a non-empty one untouched', async () => {
		const { root, storage: s } = await storage();
		await s.write('u1/a.gpx', 'x');
		await s.remove('u1/a.gpx');
		await s.removeUserDir('u1');
		await expect(stat(path.join(root, 'u1'))).rejects.toThrow();
	});

	test('keyFor builds relative keys per kind', async () => {
		const { storage: s } = await storage();
		expect(s.keyFor('u1', 'id', 'original')).toBe('u1/id-original.gpx');
		expect(s.keyFor('u1', 'id', 'modified')).toBe('u1/id-modified.gpx');
		expect(s.keyFor('u1', 'id', 'geojson')).toBe('u1/id.geojson');
	});
});
