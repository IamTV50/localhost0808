export type UploadOptions = {
	expiryHours: number;
	isPublic: boolean;
};

export type UploadHandlers = {
	signal: AbortSignal;
	onProgress: (sentBytes: number) => void;
};

/** A finished upload, as the page shows it. */
export type Uploaded = {
	filename: string;
	url: string;
	expiresAt: string;
	isPublic: boolean;
};
