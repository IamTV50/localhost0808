import { toast } from 'sonner';

import { fullLink } from '@/lib/format';

/** Puts the whole link on the clipboard. `path` is as the api gives it. */
export async function copyLink(path: string): Promise<void> {
	try {
		await navigator.clipboard.writeText(fullLink(path));
		toast.success('link copied.');
	} catch {
		// Refused permission, or a page not served over https.
		toast.error('the browser would not copy it.');
	}
}
