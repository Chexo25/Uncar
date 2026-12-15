import { mkdir, rmdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

export type FileKind = 'original' | 'modified' | 'geojson';

export interface Storage {
	write(key: string, data: Uint8Array | string): Promise<void>;
	remove(key: string): Promise<void>;
	removeUserDir(userId: string): Promise<void>;
	keyFor(userId: string, submissionId: string, kind: FileKind): string;
}

const SUFFIX: Record<FileKind, string> = {
	original: '-original.gpx',
	modified: '-modified.gpx',
	geojson: '.geojson'
};

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';

/** Private file storage under `root`. Keys are relative paths such as `<userId>/<uuid>-original.gpx`. */
export function createStorage(root: string): Storage {
	const base = path.resolve(root);

	function resolve(key: string): string {
		const full = path.resolve(base, key);
		if (path.isAbsolute(key) || !full.startsWith(base + path.sep)) {
			throw new Error(`Invalid storage key: ${key}`);
		}
		return full;
	}

	return {
		async write(key, data) {
			const file = resolve(key);
			await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
			await writeFile(file, data, { mode: 0o600, flag: 'wx' });
		},

		async remove(key) {
			try {
				await unlink(resolve(key));
			} catch (error) {
				if (!isMissing(error)) throw error;
			}
		},

		async removeUserDir(userId) {
			try {
				await rmdir(resolve(userId));
			} catch (error) {
				if (!isMissing(error)) throw error;
			}
		},

		keyFor(userId, submissionId, kind) {
			return `${userId}/${submissionId}${SUFFIX[kind]}`;
		}
	};
}
