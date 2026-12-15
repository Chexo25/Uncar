import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';

export const MAX_GPX_BYTES = 15 * 1024 * 1024;
/** Whole multipart body (file + fields), checked before anything is parsed. */
export const MAX_BODY_BYTES = 16 * 1024 * 1024;

export function badRequest(error = 'Requête invalide.'): never {
	return reject(400, error);
}

function reject(status: 400 | 413, error: string): never {
	throw new HTTPException(status, { res: Response.json({ error }, { status }) });
}

export interface GpxUpload {
	formData: FormData;
	fileName: string;
	bytes: Uint8Array;
}

/** Reads and checks the multipart `file` field: presence, size (max 15 MB) and `.gpx` extension. */
export async function readGpxUpload(c: Context): Promise<GpxUpload> {
	let formData: FormData;
	try {
		formData = await c.req.formData();
	} catch {
		return badRequest();
	}

	const file = formData.get('file');
	if (!(file instanceof File)) return badRequest('Aucun fichier GPX fourni.');
	if (file.size > MAX_GPX_BYTES) return reject(413, 'Fichier trop volumineux (max 15 Mo).');
	if (file.size === 0) return badRequest('Taille de fichier invalide (max 15 Mo).');
	if (!file.name.toLowerCase().endsWith('.gpx')) {
		return badRequest('Format invalide : seul le format .gpx est accepté.');
	}

	return { formData, fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) };
}
