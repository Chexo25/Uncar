import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { db } from './db';
import * as schema from './db/schema';
import { gpxSubmissions } from './db/schema';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { unlink, rmdir } from 'node:fs/promises';
import path from 'node:path';
import { rebuildLaboratoryWorkbook } from './laboratory';

export const auth = betterAuth({
	database: drizzleAdapter(db, {
		provider: 'pg',
		schema
	}),
	secret: process.env.BETTER_AUTH_SECRET,
	baseURL: process.env.BETTER_AUTH_URL,
	advanced: {
		database: {
			generateId: () => randomUUID()
		}
	},

	emailAndPassword: {
		enabled: true,
		minPasswordLength: 8
	},

	// Champ RGPD personnalisé enregistré lors de l'inscription
	user: {
		additionalFields: {
			consentGivenAt: {
				type: 'date',
				required: true,
				input: false,
				defaultValue: () => new Date()
			}
		},
		deleteUser: {
			enabled: true
		}
	},

	// Hook RGPD : suppression physique des fichiers .gpx avant suppression en BDD
	databaseHooks: {
		user: {
			delete: {
				before: async (user) => {
					const userFiles = await db
						.select({
							storedPath: gpxSubmissions.storedPath,
							modifiedGpxPath: gpxSubmissions.modifiedGpxPath,
							geoJsonPath: gpxSubmissions.geoJsonPath
						})
						.from(gpxSubmissions)
						.where(eq(gpxSubmissions.userId, user.id));

					await rebuildLaboratoryWorkbook(user.id);

					try {
						for (const file of userFiles) {
							for (const filePath of [
								file.storedPath,
								file.modifiedGpxPath,
								file.geoJsonPath
							]) {
								if (!filePath) continue;

								try {
									await unlink(filePath);
								} catch (err: unknown) {
									if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
										throw new Error(
											`Impossible de supprimer le fichier de trajet ${filePath}.`,
											{ cause: err }
										);
									}
								}
							}
						}

						// Nettoyage du dossier dédié à l'utilisateur s'il est vide
						const uploadDir = process.env.UPLOAD_DIR || './storage/gpx';
						const userDir = path.resolve(uploadDir, user.id);
						try {
							await rmdir(userDir);
						} catch (err: unknown) {
							if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
								throw new Error(`Impossible de supprimer le dossier GPX ${userDir}.`, {
									cause: err
								});
							}
						}
					} catch (error) {
						try {
							await rebuildLaboratoryWorkbook();
						} catch (rebuildError) {
							throw new AggregateError(
								[error, rebuildError],
								'Impossible de restaurer le classeur après un échec de suppression.'
							);
						}
						throw error;
					}
				}
			}
		}
	}
});