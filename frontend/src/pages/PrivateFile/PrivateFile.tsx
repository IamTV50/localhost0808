import { useCallback, useState } from 'react';
import { NavLink, useParams } from 'react-router';

import DownloadButton from '@/components/DownloadButton/DownloadButton';
import FilePreview from '@/components/FilePreview/FilePreview';
import type { SharePreview } from '@/components/FilePreview/types';
import { Button } from '@/components/ui/button';
import { formatBytes, formatLeft } from '@/lib/format';
import { formatStamp } from '@/lib/utils';

/** What a private link opens. A page and not the raw file, because opening a link sends no bearer token. */
function PrivateFile() {
	// The route cannot match without it; the default is only what the types need.
	const { shareId = '' } = useParams();
	const [file, setFile] = useState<SharePreview | null>(null);
	const [gone, setGone] = useState(false);
	const [openedAt] = useState(() => Date.now());

	const handleGone = useCallback(() => setGone(true), []);

	// The api answers somebody else's file exactly as it answers a missing one, so this page cannot tell them apart either.
	if (gone) {
		return (
			<div className="flex h-full flex-col items-center justify-center p-6 text-center">
				<h1 className="mb-5 text-[clamp(2.75rem,12vw,4rem)] leading-none font-medium">404</h1>

				<p className="mb-[0.4rem] text-[clamp(1.125rem,5vw,1.375rem)] leading-[1.45]">there is no such file.</p>

				<p className="mb-10 text-body text-ink-muted">or it expired, or it is not yours.</p>

				<Button asChild size="wide">
					<NavLink to="/file-share">file share</NavLink>
				</Button>
			</div>
		);
	}

	return (
		<div className="mx-auto max-w-5xl px-6 pt-10 pb-6">
			{file !== null && (
				<div className="mb-6 flex items-center justify-between gap-4">
					<div className="min-w-0">
						<h1 className="text-body break-all text-ink">{file.filename}</h1>
						<p className="text-meta text-ink-muted">
							{file.mime_type ?? 'unknown type'}, {formatBytes(file.size_bytes)}, created {formatStamp(file.created_at)}, expires {formatLeft(file.expires_at, openedAt)}
						</p>
					</div>

					{file.previewable && <DownloadButton shareId={shareId} variant="outline" />}
				</div>
			)}

			<FilePreview shareId={shareId} onLoad={setFile} onGone={handleGone} />
		</div>
	);
}

export default PrivateFile;
