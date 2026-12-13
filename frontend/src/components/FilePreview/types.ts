import type { components } from '@/lib/apiSchema';

export type SharePreview = components['schemas']['SharePreview'];

export type FilePreviewProps = {
	shareId: string;
	onLoad?: (preview: SharePreview) => void;
	/** The api has no such share for this user: it never was, expired, was deleted or is somebody else's. */
	onGone?: () => void;
};
