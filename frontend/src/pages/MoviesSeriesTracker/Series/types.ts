import type { components } from '@/lib/apiSchema';

type Schemas = components['schemas'];

export type Series = Schemas['SeriesRead'];

export type SeriesPage = Schemas['SeriesPage'];

/** The api takes null as "leave it"; the page only ever sends a value. */
export type SeriesChanges = { [Key in keyof Schemas['SeriesUpdate']]?: NonNullable<Schemas['SeriesUpdate'][Key]> };

export type CountStepperProps = {
	label: string;
	/** A string, so the field can sit empty while a number is being typed over. */
	value: string;
	disabled?: boolean;
	onChange: (value: string) => void;
	onBlur?: () => void;
};

/** Every loaded row's id by `titleKey`. Only what is loaded, so the api's 409 still catches the rest. */
export type TrackedTitles = Map<string, string>;

export type AddSeriesDialogProps = {
	tracked: TrackedTitles;
	open: boolean;
	saving: boolean;
	error: string | null;
	onOpenChange: (open: boolean) => void;
	onSave: (title: string, season: number, episode: number) => void;
};

export type EditSeriesDialogProps = {
	series: Series | null;
	tracked: TrackedTitles;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	/** Sends the change and resolves with the row the api saved; rejects with its error. */
	onPatch: (changes: SeriesChanges) => Promise<Series>;
	onDelete: () => Promise<void>;
};
