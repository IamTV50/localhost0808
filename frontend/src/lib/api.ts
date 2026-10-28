import { clearToken, readToken } from './tokenStore';

export class ApiError extends Error {
	readonly status: number;

	constructor(status: number, detail: string) {
		super(detail);
		this.name = 'ApiError';
		this.status = status;
	}
}

type ApiRequest = {
	method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
	body?: unknown;
	auth?: boolean;
};

async function readDetail(response: Response): Promise<string> {
	try {
		const payload = await response.json() as { detail?: unknown };

		if (typeof payload.detail === 'string') return payload.detail;
		if (Array.isArray(payload.detail)) return 'invalid request';
	} catch {
		// not json
	}

	// The app's own 429 carries a detail; Cloudflare's edge answers with an html page, which still means the same thing.
	if (response.status === 429) return 'too many attempts, try again later';

	return response.statusText || `request failed (${response.status})`;
}

// Paths are relative: vite proxies /api in dev and both halves share an origin in production.
export async function apiFetch<T>(path: string, options: ApiRequest = {}): Promise<T> {
	const { method = 'GET', body, auth = false } = options;
	const headers: Record<string, string> = {};

	if (body !== undefined) headers['Content-Type'] = 'application/json';

	if (auth) {
		const token = readToken();
		if (token !== null) headers.Authorization = `Bearer ${token}`;
	}

	const response = await fetch(`/api${path}`, {
		method,
		headers,
		body: body === undefined ? undefined : JSON.stringify(body),
	});

	// The backend rejected it, so keeping it would leave the UI pretending to be signed in.
	if (response.status === 401) clearToken();

	if (!response.ok) throw new ApiError(response.status, await readDetail(response));

	// A 204 carries no body, so parsing it as json would throw on the delete that returns one.
	if (response.status === 204) return undefined as T;

	return await response.json() as T;
}
