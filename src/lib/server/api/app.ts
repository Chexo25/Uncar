import { Hono } from 'hono';
import { auth } from '$lib/server/auth';
import { db } from '$lib/server/db';
import { gpxSubmissions } from '$lib/server/db/schema';
import { eq, desc } from 'drizzle-orm';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Segment } from '$lib/types/gpx';
import {
	buildGeoJson,
	buildModifiedGpx,
	parseSegmentsJson,
	rebuildLaboratoryWorkbook,
	serializeSegments
} from '$lib/server/laboratory';

export const app = new Hono().basePath('/api');

// 1. Santé du backend
app.get('/health', (c) => {
	return c.json({ status: 'ok', service: 'uncar-backend' });
});

// 2. Routes d'authentification BetterAuth
app.on(['POST', 'GET'], '/auth/*', (c) => {
	return auth.handler(c.req.raw);
});

// 3. Dépôt sécurisé d'un fichier GPX et des segments corrigés
app.post('/submissions', async (c) => {
	// Vérification de la session utilisateur
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	if (!session?.user) {
		return c.json({ error: 'Non authentifié. Veuillez vous connecter.' }, 401);
	}

	const formData = await c.req.formData();
	const file = formData.get('file');
	const segmentsRaw = formData.get('segments');

	if (!file || !(file instanceof File)) {
		return c.json({ error: 'Aucun fichier GPX fourni.' }, 400);
	}

	// Contrôles de sécurité sur le fichier
	const MAX_SIZE_BYTES = 15 * 1024 * 1024; // 15 Mo max
	if (file.size === 0 || file.size > MAX_SIZE_BYTES) {
		return c.json({ error: 'Taille de fichier invalide (max 15 Mo).' }, 400);
	}

	if (!file.name.toLowerCase().endsWith('.gpx')) {
		return c.json({ error: 'Format invalide : seul le format .gpx est accepté.' }, 400);
	}

	const fileContent = await file.text();
	if (!fileContent.includes('<gpx') || !fileContent.includes('<trkpt')) {
		return c.json({ error: 'Le fichier ne semble pas être un tracé GPX valide.' }, 400);
	}

	if (typeof segmentsRaw !== 'string' || segmentsRaw.length === 0) {
		return c.json({ error: 'Les segments corrigés sont requis.' }, 400);
	}

	let segments: Segment[];
	try {
		segments = parseSegmentsJson(segmentsRaw);
	} catch (error) {
		return c.json(
			{ error: error instanceof Error ? error.message : 'Les segments sont invalides.' },
			400
		);
	}

	// Le GPX original et ses exports restent dans le dossier privé du participant.
	const baseUploadDir = path.resolve(process.env.UPLOAD_DIR || './storage/gpx');
	const userDir = path.join(baseUploadDir, session.user.id);

	const fileUuid = crypto.randomUUID();
	const storedFilename = `${fileUuid}-original.gpx`;
	const storedPath = path.join(userDir, storedFilename);
	const modifiedGpxPath = path.join(userDir, `${fileUuid}-modified.gpx`);
	const geoJsonPath = path.join(userDir, `${fileUuid}.geojson`);
	const fileBytes = Buffer.from(await file.arrayBuffer());
	const modifiedGpx = buildModifiedGpx(file.name, segments);
	const geoJson = buildGeoJson(file.name, session.user.id, fileUuid, segments);
	let inserted = false;

	try {
		await mkdir(userDir, { recursive: true, mode: 0o700 });
		await writeFile(storedPath, fileBytes, { mode: 0o600, flag: 'wx' });
		await writeFile(modifiedGpxPath, modifiedGpx, {
			encoding: 'utf-8',
			mode: 0o600,
			flag: 'wx'
		});
		await writeFile(geoJsonPath, geoJson, { encoding: 'utf-8', mode: 0o600, flag: 'wx' });

		const [submission] = await db
			.insert(gpxSubmissions)
			.values({
				id: fileUuid,
				userId: session.user.id,
				storedFilename,
				storedPath,
				modifiedGpxPath,
				geoJsonPath,
				fileSizeBytes: file.size,
				validatedSegments: serializeSegments(segments)
			})
			.returning({
				id: gpxSubmissions.id,
				createdAt: gpxSubmissions.createdAt
			});
		inserted = true;

		await rebuildLaboratoryWorkbook();

		return c.json(
			{
				success: true,
				submissionId: submission.id,
				createdAt: submission.createdAt
			},
			201
		);
	} catch (error) {
		const cleanupErrors: unknown[] = [];
		if (inserted) {
			try {
				await db.delete(gpxSubmissions).where(eq(gpxSubmissions.id, fileUuid));
			} catch (cleanupError) {
				cleanupErrors.push(cleanupError);
			}
		}

		for (const filePath of [storedPath, modifiedGpxPath, geoJsonPath]) {
			try {
				await unlink(filePath);
			} catch (cleanupError) {
				if ((cleanupError as NodeJS.ErrnoException).code !== 'ENOENT') {
					cleanupErrors.push(cleanupError);
				}
			}
		}

		console.error('Erreur lors de l’enregistrement du trajet :', error, cleanupErrors);
		return c.json({ error: 'Impossible d’enregistrer le trajet au laboratoire.' }, 500);
	}
});

// 4. Liste des dépôts de l'utilisateur connecté (transparence RGPD)
app.get('/submissions', async (c) => {
	const session = await auth.api.getSession({ headers: c.req.raw.headers });
	if (!session?.user) {
		return c.json({ error: 'Non authentifié.' }, 401);
	}

	const list = await db
		.select({
			id: gpxSubmissions.id,
			fileSizeBytes: gpxSubmissions.fileSizeBytes,
			createdAt: gpxSubmissions.createdAt
		})
		.from(gpxSubmissions)
		.where(eq(gpxSubmissions.userId, session.user.id))
		.orderBy(desc(gpxSubmissions.createdAt));

	return c.json({ submissions: list });
});