import { useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { api, ApiError, unwrap } from '@/lib/api';
import type { DownloadButtonProps } from './types';

/** Asks for the url on the click and not before: it is only good for minutes, and a page can stay open for hours. */
function DownloadButton({ shareId, variant }: DownloadButtonProps) {
	const [asking, setAsking] = useState(false);

	async function download() {
		setAsking(true);

		try {
			const { url, filename } = await unwrap(api.POST('/api/shares/{share_id}/preview', { params: { path: { share_id: shareId } } }));
			const link = document.createElement('a');

			link.href = url;
			link.download = filename;
			link.click();
		} catch (cause: unknown) {
			toast.error(cause instanceof ApiError ? cause.message : 'something went wrong');
		} finally {
			setAsking(false);
		}
	}

	return <Button type="button" variant={variant} disabled={asking} onClick={() => void download()}>download</Button>;
}

export default DownloadButton;
