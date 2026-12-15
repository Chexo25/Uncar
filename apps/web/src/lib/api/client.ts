import {
	analysisResponseSchema,
	type AnalysisSummary,
	type EditOperation
} from '@uncar/shared';

export class ApiError extends Error {
	constructor(
		public readonly status: number,
		message: string,
		public readonly retryAfterSeconds?: number
	) {
		super(message);
		this.name = 'ApiError';
	}
}

export interface SubmissionListItem {
	id: string;
	fileSizeBytes: number;
	createdAt: string;
}

const GENERIC_ERROR = 'Une erreur est survenue. Réessayez plus tard.';
const NETWORK_ERROR = 'Impossible de joindre le serveur. Vérifiez votre connexion.';

async function toApiError(response: Response): Promise<ApiError> {
	let message = GENERIC_ERROR;
	try {
		const body = (await response.json()) as { error?: unknown };
		if (typeof body.error === 'string') message = body.error;
	} catch {
		// non JSON body (proxy error page): keep the generic message
	}
	const retryAfter = Number(response.headers.get('Retry-After'));
	return new ApiError(response.status, message, Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined);
}

export function createApiClient(fetchFn: typeof fetch = fetch) {
	async function request(url: string, init: RequestInit): Promise<Response> {
		let response: Response;
		try {
			response = await fetchFn(url, init);
		} catch {
			throw new ApiError(0, NETWORK_ERROR);
		}
		if (!response.ok) throw await toApiError(response);
		return response;
	}

	return {
		async analyze(file: File): Promise<AnalysisSummary> {
			const form = new FormData();
			form.set('file', file, file.name);
			const response = await request('/api/analyses', { method: 'POST', body: form });
			return analysisResponseSchema.parse(await response.json());
		},

		async submit(file: File, operations: EditOperation[]): Promise<{ submissionId: string }> {
			const form = new FormData();
			form.set('file', file, file.name);
			form.set('operations', JSON.stringify(operations));
			const response = await request('/api/submissions', { method: 'POST', body: form });
			const body = (await response.json()) as { submissionId: string };
			return { submissionId: body.submissionId };
		},

		async listSubmissions(): Promise<SubmissionListItem[]> {
			const response = await request('/api/submissions', { method: 'GET' });
			return ((await response.json()) as { submissions: SubmissionListItem[] }).submissions;
		}
	};
}

export type ApiClient = ReturnType<typeof createApiClient>;
