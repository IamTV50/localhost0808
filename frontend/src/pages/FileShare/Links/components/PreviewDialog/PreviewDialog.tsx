import { Loader2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { api, ApiError, unwrap } from '@/lib/api';
import { cn } from '@/lib/utils';
import CopyButton from '@/pages/FileShare/components/CopyButton/CopyButton';
import { message } from '@/pages/FileShare/config';
import { formatBytes, formatLeft } from '@/pages/FileShare/format';
import type { PreviewDialogProps, SharePreview } from '../../types';

const GONE = 'this link has expired or was deleted.';
const MEDIA = 'max-h-[70vh] max-w-full object-contain';

/** Mounted once per opening, so every opening asks for a fresh url: the last one is only good for minutes. */
function PreviewDialog({ share, onClose, onGone }: PreviewDialogProps) {
	const [preview, setPreview] = useState<SharePreview | null>(null);
	const [ready, setReady] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [openedAt] = useState(() => Date.now());

	const ask = useCallback(
		() => unwrap(api.POST('/api/shares/{share_id}/preview', { params: { path: { share_id: share.id } } })),
		[share.id],
	);

	const fail = useCallback((cause: unknown) => {
		if (cause instanceof ApiError && cause.status === 404) {
			setError(GONE);
			onGone();
		} else {
			setError(message(cause));
		}
	}, [onGone]);

	useEffect(() => {
		let cancelled = false;

		ask()
			.then((found) => !cancelled && setPreview(found))
			.catch((cause: unknown) => !cancelled && fail(cause));

		return () => {
			cancelled = true;
		};
	}, [ask, fail]);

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
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="sm:max-w-3xl">
				<DialogHeader className="pr-10">
					<DialogTitle className="leading-[1.45] break-all">{share.filename}</DialogTitle>
					<DialogDescription>
						{share.mime_type ?? 'unknown type'}, {formatBytes(share.size_bytes)}, expires {formatLeft(share.expires_at, openedAt)}
					</DialogDescription>
				</DialogHeader>

				<div className="relative flex min-h-40 items-center justify-center border border-line bg-paper">
					{waiting && (
						<Loader2 className="absolute animate-spinner text-ink-muted" size={20} strokeWidth={1.5} aria-label="loading" />
					)}

					{error !== null && <p className="p-4 text-control text-danger">{error}</p>}

					{shown && mime.startsWith('image/') && (
						<img {...media} alt={share.filename} onLoad={() => setReady(true)} />
					)}

					{shown && mime.startsWith('video/') && (
						<video {...media} controls preload="metadata" onLoadedMetadata={() => setReady(true)} />
					)}

					{shown && mime.startsWith('audio/') && (
						<audio {...media} className={cn('m-4 w-full', !ready && 'invisible')} controls onLoadedMetadata={() => setReady(true)} />
					)}

					{shown && mime === 'application/pdf' && (
						<iframe className="h-[70vh] w-full" src={preview.url} title={share.filename} onLoad={() => setReady(true)} />
					)}

					{preview !== null && !preview.previewable && error === null && (
						<div className="flex flex-col items-center gap-3 p-4">
							<p className="text-control text-ink-muted">no preview for this file type.</p>

							<Button asChild>
								<a href={preview.url} download={share.filename}>download</a>
							</Button>
						</div>
					)}
				</div>

				{error !== GONE && (
					<DialogFooter className="flex-row items-center justify-end">
						{share.is_public && (
							<Button variant="outline" asChild>
								<a href={share.url} target="_blank" rel="noreferrer">open in new tab</a>
							</Button>
						)}

						<CopyButton path={share.url} label={share.filename} />
					</DialogFooter>
				)}
			</DialogContent>
		</Dialog>
	);
}

export default PreviewDialog;
