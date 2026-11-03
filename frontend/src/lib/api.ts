import createClient, { type Middleware } from 'openapi-fetch';
import type { paths } from './apiSchema';
import { clearToken, readToken } from './tokenStore';

export class ApiError extends Error {
	readonly status: number;

	constructor(status: number, detail: string) {
		super(detail);
		this.name = 'ApiError';
		this.status = status;
	}
}

const session: Middleware = {
	onRequest({ request }) {
		const token = readToken();
		if (token !== null) request.headers.set('Authorization', `Bearer ${token}`);

		return request;
	},
	onResponse({ response }) {
		// The backend rejected it, so keeping it would leave the UI pretending to be signed in.
		if (response.status === 401) clearToken();
	},
};

// The spec's paths already start with /api, so the client stays relative: vite proxies /api in dev and both halves share an origin in production.
export const api = createClient<paths>();
api.use(session);

function describe(response: Response, error: unknown): string {
	const detail = typeof error === 'object' && error !== null && 'detail' in error ? error.detail : undefined;

	if (typeof detail === 'string') return detail;
	if (Array.isArray(detail)) return 'invalid request';
	if (response.status === 429) return 'too many attempts, try again later';

	return response.statusText || `request failed (${response.status})`;
}

type Answer<T> = { data?: T; error?: unknown; response: Response };

/** Awaits an `api` call and hands back its body, or throws `ApiError`, so a caller reads one value and catches one error. A 204 resolves to undefined. */
export async function unwrap<T>(call: Promise<Answer<T>>): Promise<T> {
	const { data, error, response } = await call;

	if (!response.ok) throw new ApiError(response.status, describe(response, error));

	return data as T;
}
