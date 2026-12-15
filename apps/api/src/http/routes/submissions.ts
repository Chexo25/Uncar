import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { editOperationsSchema } from '@uncar/shared';
import type { SubmissionsService } from '../../modules/submissions/service';
import { rateLimit } from '../middleware/rateLimit';
import type { SessionVariables } from '../middleware/session';
import type { RateLimitStore } from '../rateLimitStore';
import { badRequest, MAX_BODY_BYTES, readGpxUpload } from '../uploads';

export interface SubmissionsRouteDeps {
	submissions: SubmissionsService;
	store: RateLimitStore;
	limits: { submitPerHour: number; listPerMinute: number };
	requireSession: MiddlewareHandler;
}

function parseOperations(raw: FormDataEntryValue | null) {
	if (raw === null) return [];
	if (typeof raw !== 'string') return badRequest();
	let json: unknown;
	try {
		json = JSON.parse(raw);
	} catch {
		return badRequest();
	}
	return editOperationsSchema.parse(json);
}

export function submissionsRoutes(deps: SubmissionsRouteDeps) {
	const userKey = (c: { get(key: 'user'): { id: string } }) => c.get('user').id;
	const routes = new Hono<{ Variables: SessionVariables }>();

	routes.post(
		'/',
		bodyLimit({
			maxSize: MAX_BODY_BYTES,
			onError: (c) => c.json({ error: 'Fichier trop volumineux (max 15 Mo).' }, 413)
		}),
		deps.requireSession,
		rateLimit({ store: deps.store, name: 'submissions-hour', windowMs: 3_600_000, max: deps.limits.submitPerHour, key: userKey }),
		async (c) => {
			const upload = await readGpxUpload(c);
			// Only the file and the edit operations are read: any `segments` field is ignored.
			const operations = parseOperations(upload.formData.get('operations'));
			const created = await deps.submissions.submit({
				userId: c.get('user').id,
				fileName: upload.fileName,
				fileBytes: upload.bytes,
				operations
			});
			return c.json({ success: true, submissionId: created.id, createdAt: created.createdAt }, 201);
		}
	);

	routes.get(
		'/',
		deps.requireSession,
		rateLimit({ store: deps.store, name: 'submissions-list', windowMs: 60_000, max: deps.limits.listPerMinute, key: userKey }),
		async (c) => c.json({ submissions: await deps.submissions.list(c.get('user').id) })
	);

	return routes;
}
