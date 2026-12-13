import type { Share } from '../types';

export type PreviewDialogProps = {
	share: Share;
	onClose: () => void;
	/** The api no longer has it, so the list on the page is out of date. */
	onGone: () => void;
};

export type TypeIconProps = {
	mimeType: string | null;
};
