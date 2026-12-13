import type { Page, Request, Route } from '@playwright/test';
import type { paths } from '@/lib/apiSchema';

export type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';

type Operation<P extends keyof paths, M extends Method> = NonNullable<paths[P][M]>;

/** Every spec path that answers this method. */
export type PathFor<M extends Method> = {
	[P in keyof paths]: paths[P][M] extends { responses: unknown } ? P : never;
}[keyof paths];

type Responses<P extends keyof paths, M extends Method> = Operation<P, M> extends { responses: infer R } ? R : never;

/** The success statuses the spec declares for the operation; errors go through `fail`. */
export type SuccessStatus<P extends keyof paths, M extends Method> = Extract<keyof Responses<P, M>, 200 | 201 | 204>;

/** The error statuses the spec declares for the operation, and 500, which any route answers when something it does not catch is raised. */
export type ErrorStatus<P extends keyof paths, M extends Method> = Exclude<Extract<keyof Responses<P, M>, number>, SuccessStatus<P, M>> | 500;

export type ResponseBody<P extends keyof paths, M extends Method, S extends keyof Responses<P, M>> =
	Responses<P, M>[S] extends { content: { 'application/json': infer B } } ? B : undefined;

export type RequestBody<P extends keyof paths, M extends Method> =
	Operation<P, M> extends { requestBody?: { content: { 'application/json': infer B } } } ? B : undefined;

/** One request the page sent, as the mock saw it. */
export type Call<P extends keyof paths, M extends Method> = {
	/** The path's `{name}` segments, decoded. */
	params: Record<string, string>;
	query: URLSearchParams;
	/** Parsed json. Bytes, as a file part sends, are left to `request.postDataBuffer()`. */
	body: RequestBody<P, M>;
	request: Request;
};

/** Returned from a reply function to answer that one request with an error instead. */
export class Failure<S extends number = number> {
	readonly status: S;
	readonly detail: string;

	constructor(status: S, detail: string) {
		this.status = status;
		this.detail = detail;
	}
}

type Reply<P extends keyof paths, M extends Method, S extends keyof Responses<P, M>> =
	| ResponseBody<P, M, S>
	| ((call: Call<P, M>) => ResponseBody<P, M, S> | Failure<ErrorStatus<P, M>> | Promise<ResponseBody<P, M, S> | Failure<ErrorStatus<P, M>>>);

type Handler = {
	method: Method;
	template: string;
	pattern: RegExp;
	names: string[];
	answer: (call: Call<keyof paths, Method>) => Promise<{ status: number; body: unknown }>;
};

type Recorded = { method: Method; template: string; call: Call<keyof paths, Method> };

function compile(template: string): { pattern: RegExp; names: string[] } {
	const names: string[] = [];
	const source = template.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{(\w+)\\?\}/g, (_, name: string) => {
		names.push(name);

		return '([^/]+)';
	});

	return { pattern: new RegExp(`^${source}$`), names };
}

/**
 * The api as one test sees it. Paths, statuses and bodies are typed from the spec the backend generates, so a mock that no longer matches the real api fails `tsc` before it fails a test. The latest handler registered for a request wins, and a request nothing answers is recorded and fails the test.
 */
export class ApiMock {
	readonly unmocked: string[] = [];
	private readonly handlers: Handler[] = [];
	private readonly recorded: Recorded[] = [];
	private headers: () => Record<string, string> = () => ({});

	static async attach(page: Page): Promise<ApiMock> {
		const mock = new ApiMock();

		await page.route((url) => url.pathname.startsWith('/api/'), (route) => mock.handle(route));

		return mock;
	}

	/** Answers `method path` with a success the spec declares; a function reply sees the request and may return a `Failure`. */
	on<M extends Method, P extends PathFor<M>, S extends SuccessStatus<P, M>>(
		method: M,
		path: P,
		status: S,
		...reply: ResponseBody<P, M, S> extends undefined ? [reply?: Reply<P, M, S>] : [reply: Reply<P, M, S>]
	): this {
		const [answer] = reply;

		return this.add(method, path, async (call) => {
			const body = typeof answer === 'function'
				? await (answer as (call: Call<P, M>) => unknown)(call as Call<P, M>)
				: answer;

			if (body instanceof Failure) return { status: body.status, body: { detail: body.detail } };

			return { status, body };
		});
	}

	/** Answers `method path` with an error the spec declares for it, or a 500. The body is always `{detail}`, which for a 422 stands in for FastAPI's list. */
	fail<M extends Method, P extends PathFor<M>>(method: M, path: P, status: ErrorStatus<P, M>, detail: string): this {
		return this.add(method, path, async () => ({ status, body: { detail } }));
	}

	/** Headers every answer carries from now on, worked out per answer, the way the backend stamps `X-Session-Expires` on each one. */
	withHeaders(headers: () => Record<string, string>): this {
		this.headers = headers;

		return this;
	}

	/** Every request answered for `method path`, oldest first. */
	calls<M extends Method, P extends PathFor<M>>(method: M, path: P): Call<P, M>[] {
		return this.recorded
			.filter((one) => one.method === method && one.template === path)
			.map((one) => one.call as Call<P, M>);
	}

	private add(method: Method, template: string, answer: Handler['answer']): this {
		this.handlers.push({ method, template, ...compile(template), answer });

		return this;
	}

	private async handle(route: Route): Promise<void> {
		const request = route.request();
		const url = new URL(request.url());
		const method = request.method().toLowerCase() as Method;

		for (const handler of this.handlers.toReversed()) {
			if (handler.method !== method) continue;

			const match = handler.pattern.exec(url.pathname);

			if (match === null) continue;

			const params = Object.fromEntries(handler.names.map((name, index) => [name, decodeURIComponent(match[index + 1])]));
			const raw = request.headers()['content-type']?.startsWith('application/json') ? request.postData() : null;
			const call = { params, query: url.searchParams, body: raw === null ? undefined : JSON.parse(raw), request };

			this.recorded.push({ method, template: handler.template, call });

			const { status, body } = await handler.answer(call);

			const headers = this.headers();

			await route.fulfill(body === undefined
				? { status, headers }
				: { status, headers, contentType: 'application/json', body: JSON.stringify(body) });

			return;
		}

		this.unmocked.push(`${method.toUpperCase()} ${url.pathname}${url.search}`);
		await route.fulfill({ status: 501, contentType: 'application/json', body: JSON.stringify({ detail: 'not mocked' }) });
	}
}

/** A promise a reply can wait on, so a test can look at the page while a request is still in flight. */
export function deferred(): { promise: Promise<void>; release: () => void } {
	let release = () => {};
	const promise = new Promise<void>((resolve) => {
		release = resolve;
	});

	return { promise, release };
}
