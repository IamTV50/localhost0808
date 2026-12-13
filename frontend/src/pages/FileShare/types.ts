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
