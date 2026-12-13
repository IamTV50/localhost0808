import { api, ApiError, unwrap, uploadPart } from '@/lib/api';
import type { UploadHandlers, UploadOptions, Uploaded } from './types';

const TRIES = 3;
const RETRY_DELAY_MS = 1000;

/** Worth another go: the line dropped, or the server tripped. A 4xx would only say the same thing again. */
function isPassing(error: unknown): boolean {
	return error instanceof ApiError ? error.status >= 500 : !(error instanceof DOMException);
}

async function persist<T>(signal: AbortSignal, attempt: () => Promise<T>): Promise<T> {
	for (let tried = 1; ; tried += 1) {
		signal.throwIfAborted();

		try {
			return await attempt();
		} catch (error: unknown) {
			if (tried === TRIES || signal.aborted || !isPassing(error)) throw error;

			await new Promise((resolve) => window.setTimeout(resolve, RETRY_DELAY_MS * tried));
		}
	}
}

/** Uploads the file part by part and resolves to its link. Whatever stops it halfway, a cancel included, also deletes what had arrived, so it stops counting against the storage. */
export async function send(file: File, { expiryHours, isPublic }: UploadOptions, { signal, onProgress }: UploadHandlers): Promise<Uploaded> {
	const { id, part_size: partSize, part_count: partCount } = await unwrap(api.POST('/api/shares', {
		body: { filename: file.name, size_bytes: file.size, expiry_hours: expiryHours, is_public: isPublic },
	}));

	try {
		for (let index = 0; index < partCount; index += 1) {
			const start = index * partSize;
			const part = file.slice(start, start + partSize);

			await persist(signal, () => uploadPart(id, index + 1, part, {
				signal,
				// The browser counts what it put on the wire, which can pass the part's own size.
				onProgress: (sent) => onProgress(start + Math.min(sent, part.size)),
			}));
			onProgress(start + part.size);
		}

		const done = await persist(signal, () => unwrap(api.POST('/api/shares/{share_id}/complete', {
			params: { path: { share_id: id } },
		})));

		signal.throwIfAborted();

		return { filename: file.name, url: done.url, expiresAt: done.expires_at, isPublic };
	} catch (error: unknown) {
		api.DELETE('/api/shares/{share_id}', { params: { path: { share_id: id } } }).catch(() => {});

		throw error;
	}
}
