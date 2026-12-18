import type { components } from '@/lib/apiSchema';

type Schemas = components['schemas'];

/** The server's limits, and whether it has anywhere to store files at all. */
export type ShareConfig = Schemas['ShareConfig'];

export type Share = Schemas['ShareRead'];

export type ShareUsage = Schemas['ShareUsage'];

export type CopyButtonProps = {
	/** A path on this origin, as the api gives it. */
	path: string;
	/** Whose link it is, for the button's name. */
	label: string;
};

export type PreviewDialogProps = {
	share: Share;
	onClose: () => void;
	/** The api no longer has it, so the list on the page is out of date. */
	onGone: () => void;
};

export type TypeIconProps = {
	mimeType: string | null;
};

export type UploadDialogProps = {
	config: ShareConfig;
	onClose: () => void;
	/** There is a new link, so the list on the page is out of date. */
	onUploaded: () => void;
};

export type UploadOptions = {
	expiryHours: number;
	isPublic: boolean;
};

export type UploadHandlers = {
	signal: AbortSignal;
	onProgress: (sentBytes: number) => void;
};

/** A finished upload, as the dialog shows it. */
export type Uploaded = {
	filename: string;
	url: string;
	expiresAt: string;
	isPublic: boolean;
};
