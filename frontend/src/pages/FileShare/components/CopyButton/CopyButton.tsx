import { Copy } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { copyLink } from '../../copy';
import type { CopyButtonProps } from '../../types';

function CopyButton({ path, label }: CopyButtonProps) {
	return (
		<Button variant="outline" size="icon" type="button" aria-label={`copy the link to ${label}`} onClick={() => void copyLink(path)}>
			<Copy size={16} strokeWidth={1.5} />
		</Button>
	);
}

export default CopyButton;
