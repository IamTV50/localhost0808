import { Copy } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { fullLink } from '@/lib/format';
import type { CopyButtonProps } from '../../types';

function CopyButton({ path, label }: CopyButtonProps) {
	async function copy() {
		try {
			await navigator.clipboard.writeText(fullLink(path));
			toast.success('link copied.');
		} catch {
			// Refused permission, or a page not served over https.
			toast.error('the browser would not copy it.');
		}
	}

	return (
		<Button variant="outline" size="icon" type="button" aria-label={`copy the link to ${label}`} onClick={() => void copy()}>
			<Copy size={16} strokeWidth={1.5} />
		</Button>
	);
}

export default CopyButton;
