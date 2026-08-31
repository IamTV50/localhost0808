/* Field names are the wire's, as everywhere else the api is read straight into state. */
export type NoteSummary = {
	id: string;
	title: string;
	date_created: string;
	date_last_updated: string;
	favorite: boolean;
};

export type Note = NoteSummary & {
	content: string;
};

export type NotePage = {
	items: NoteSummary[];
	/** null means this page was the last one. */
	next_cursor: string | null;
};

export type NoteCardProps = {
	note: NoteSummary;
	busy: boolean;
	onOpen: (note: NoteSummary) => void;
};

export type NoteDialogProps = {
	open: boolean;
	/** null while creating; the fetched note while editing. */
	note: Note | null;
	saving: boolean;
	deleting: boolean;
	error: string | null;
	onOpenChange: (open: boolean) => void;
	onSave: (title: string, content: string) => void;
	onDelete: () => void;
};

export type NotePreviewProps = {
	markdown: string;
};
