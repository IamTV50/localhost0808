import { useCallback, useState } from 'react';

import FilePreview from '@/components/FilePreview/FilePreview';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatBytes, formatLeft } from '@/lib/format';
import { formatStamp } from '@/lib/utils';
import type { PreviewDialogProps } from '../../types';
import CopyButton from '../CopyButton/CopyButton';

function PreviewDialog({ share, onClose, onGone }: PreviewDialogProps) {
	const [gone, setGone] = useState(false);
	const [openedAt] = useState(() => Date.now());

	const handleGone = useCallback(() => {
		setGone(true);
		onGone();
	}, [onGone]);

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="sm:max-w-3xl">
				<DialogHeader className="pr-10">
					<DialogTitle className="leading-[1.45] break-all">{share.filename}</DialogTitle>
					<DialogDescription>
						{share.mime_type ?? 'unknown type'}, {formatBytes(share.size_bytes)}, created {formatStamp(share.created_at)}, expires {formatLeft(share.expires_at, openedAt)}
					</DialogDescription>
				</DialogHeader>

				<FilePreview shareId={share.id} onGone={handleGone} />

				{!gone && (
					<DialogFooter className="flex-row items-center justify-end">
						<Button variant="outline" asChild>
							<a href={share.url} target="_blank" rel="noreferrer">open in new tab</a>
						</Button>

						<CopyButton path={share.url} label={share.filename} />
					</DialogFooter>
				)}
			</DialogContent>
		</Dialog>
	);
}

export default PreviewDialog;
