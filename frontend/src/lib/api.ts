import createClient from 'openapi-fetch';
import type { paths } from './apiSchema';
import { noteSessionEnd } from './sessionEnd';
import { clearToken, readToken, writeToken } from './tokenStore';

export class ApiError extends Error {
	readonly status: number;

	constructor(status: number, detail: string) {
		super(detail);
		this.name = 'ApiError';
		this.status = status;
	}
}

// Refresh and logout go through a client with no retry around it, so the refresh call can never itself be refreshed.
const bare = createClient<paths>();

let refreshing: Promise<boolean> | null = null;

/** Trades the refresh cookie for a new access token. Requests that 401 together share one call; a refusal drops the token, a network failure leaves it. */
export function refreshSession(): Promise<boolean> {
	refreshing ??= bare.POST('/api/auth/refresh')
		.then(({ data, response }) => {
			noteSessionEnd(response);

			if (data === undefined) {
				clearToken();

				return false;
			}

			writeToken(data.access_token);

			return true;
		}, () => false)
		.finally(() => {
			refreshing = null;
		});

	return refreshing;
}

/** Clears the refresh cookie. Fire and forget: the token in this tab is dropped either way. */
export function logoutSession(): void {
	bare.POST('/api/auth/logout').catch(() => {});
}

async function authedFetch(request: Request): Promise<Response> {
	const response = await send(request);
	noteSessionEnd(response);

	return response;
}

async function send(request: Request): Promise<Response> {
	const sent = readToken();

	if (sent === null) return fetch(request);

	const retry = request.clone();
	request.headers.set('Authorization', `Bearer ${sent}`);

	const response = await fetch(request);

	if (response.status !== 401) return response;

	// Another request's refresh may already have replaced the token this one went out with.
	if (readToken() === sent && !(await refreshSession())) return response;

	const renewed = readToken();

	if (renewed === null) return response;

	retry.headers.set('Authorization', `Bearer ${renewed}`);

	const again = await fetch(retry);

	// A token this fresh is not expired, so the backend refuses the user, and another refresh would be refused too.
	if (again.status === 401) clearToken();

	return again;
}

// The spec's paths already start with /api, so the client stays relative: vite proxies /api in dev and both halves share an origin in production.
export const api = createClient<paths>({ fetch: authedFetch });

type PartOptions = {
	signal: AbortSignal;
	onProgress: (sentBytes: number) => void;
};

// XMLHttpRequest because fetch has no upload progress. The answer comes back as a Response, so the rest of this file reads it like any other.
function putBytes(url: string, body: Blob, { signal, onProgress }: PartOptions): Promise<Response> {
	return new Promise((resolve, reject) => {
		const request = new XMLHttpRequest();
		const token = readToken();
		const abort = () => request.abort();

		request.open('PUT', url);
		request.setRequestHeader('Content-Type', 'application/octet-stream');
		if (token !== null) request.setRequestHeader('Authorization', `Bearer ${token}`);

		request.upload.onprogress = (event) => onProgress(event.loaded);
		request.onload = () => resolve(new Response(request.status === 204 ? null : request.responseText, {
			status: request.status,
			statusText: request.statusText,
		}));
		request.onerror = () => reject(new TypeError('network error'));
		request.onabort = () => reject(new DOMException('aborted', 'AbortError'));
		request.onloadend = () => signal.removeEventListener('abort', abort);

		signal.throwIfAborted();
		signal.addEventListener('abort', abort);
		request.send(body);
	});
}

/** Sends one part of a file share, refreshing the session once if it has to. Throws `ApiError` like `unwrap` does. */
export async function uploadPart(shareId: string, number: number, body: Blob, options: PartOptions): Promise<void> {
	const url = `/api/shares/${shareId}/parts/${number}`;
	const sent = readToken();
	let response = await putBytes(url, body, options);

	if (response.status === 401 && (readToken() !== sent || await refreshSession())) {
		response = await putBytes(url, body, options);
	}

	if (!response.ok) throw new ApiError(response.status, describe(response, await response.json().catch(() => undefined)));
}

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
