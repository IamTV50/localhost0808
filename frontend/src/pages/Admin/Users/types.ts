import type { UserSummary } from '../../../types';

export type UserPage = {
	items: UserSummary[];
	/** null means this page was the last one. */
	next_cursor: string | null;
};

export type AddUserDialogProps = {
	open: boolean;
	saving: boolean;
	error: string | null;
	onOpenChange: (open: boolean) => void;
	onSave: (username: string, password: string) => void;
};
