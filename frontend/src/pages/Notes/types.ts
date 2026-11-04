import type { components } from '@/lib/apiSchema';
import type { NoteSummary } from '@/types';

export type Note = components['schemas']['NoteRead'];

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
