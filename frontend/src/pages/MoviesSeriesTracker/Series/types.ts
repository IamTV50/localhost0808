/* Field names are the wire's, as everywhere else the api is read straight into state. */
export type Series = {
	id: string;
	title: string;
	season: number;
	episode: number;
	bookmarked: boolean;
	completed: boolean;
	date_created: string;
	date_last_updated: string;
};

export type SeriesPage = {
	items: Series[];
	/** null means this page was the last one. */
	next_cursor: string | null;
};

export type SeriesChanges = Partial<Pick<Series, 'title' | 'season' | 'episode' | 'bookmarked' | 'completed'>>;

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
