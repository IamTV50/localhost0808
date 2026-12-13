import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import DownloadButton from '@/components/DownloadButton/DownloadButton';
import { api, ApiError, unwrap } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { FilePreviewProps, SharePreview } from './types';

const MEDIA = 'max-h-[70vh] max-w-full object-contain';

/** A file of the signed-in user's, public or not. It asks for a fresh url once per mount, because the last one is only good for minutes. */
function FilePreview({ shareId, onLoad, onGone }: FilePreviewProps) {
	const [preview, setPreview] = useState<SharePreview | null>(null);
	const [ready, setReady] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const ask = useCallback(
		() => unwrap(api.POST('/api/shares/{share_id}/preview', { params: { path: { share_id: shareId } } })),
		[shareId],
	);

	const fail = useCallback((cause: unknown) => {
		// A 422 is an id that is not a uuid at all, which is as missing as any other.
		if (cause instanceof ApiError && (cause.status === 404 || cause.status === 422)) {
			setError('this link has expired or was deleted.');
			onGone?.();
		} else {
			setError(cause instanceof ApiError ? cause.message : 'something went wrong');
		}
	}, [onGone]);

	useEffect(() => {
		let cancelled = false;

		ask()
			.then((found) => {
				if (cancelled) return;

				setPreview(found);
				onLoad?.(found);
			})
			.catch((cause: unknown) => !cancelled && fail(cause));

		return () => {
			cancelled = true;
		};
	}, [ask, fail, onLoad]);

	// The element only says that it failed. Asking again tells a link that died from a file the browser cannot play.
	function handleMediaError() {
		ask()
			.then(() => setError('the browser cannot show this file.'))
			.catch(fail);
	}

	const url = preview?.url;

	// The ref owns `src`, because a media element taken off the page keeps downloading until it is collected. Taking its source away is what stops it.
	const attach = useCallback((element: HTMLMediaElement | HTMLImageElement | null) => {
		if (element === null || url === undefined) return;

		element.src = url;

		return () => {
			element.removeAttribute('src');

			if (element instanceof HTMLMediaElement) element.load();
		};
	}, [url]);

	const mime = preview?.mime_type ?? '';
	const shown = preview !== null && preview.previewable && error === null;
	const waiting = error === null && (preview === null || (preview.previewable && !ready));
	const media = { ref: attach, className: cn(MEDIA, !ready && 'invisible'), onError: handleMediaError };

	return (
		<div className="relative flex min-h-40 items-center justify-center border border-line bg-paper">
			{waiting && (
				<Loader2 className="absolute animate-spinner text-ink-muted" size={20} strokeWidth={1.5} aria-label="loading" />
			)}

			{error !== null && <p className="p-4 text-control text-danger">{error}</p>}

			{shown && mime.startsWith('image/') && (
				<img {...media} alt={preview.filename} onLoad={() => setReady(true)} />
			)}

			{shown && mime.startsWith('video/') && (
				<video {...media} controls preload="metadata" onLoadedMetadata={() => setReady(true)} />
			)}

			{shown && mime.startsWith('audio/') && (
				<audio {...media} className={cn('m-4 w-full', !ready && 'invisible')} controls onLoadedMetadata={() => setReady(true)} />
			)}

			{shown && mime === 'application/pdf' && (
				<iframe className="h-[70vh] w-full" src={preview.url} title={preview.filename} onLoad={() => setReady(true)} />
			)}

			{preview !== null && !preview.previewable && error === null && (
				<div className="flex flex-col items-center gap-3 p-4">
					<p className="text-control text-ink-muted">no preview for this file type.</p>

					<DownloadButton shareId={shareId} />
				</div>
			)}
		</div>
	);
}

export default FilePreview;
