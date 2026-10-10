import type { Role, UserSummary } from '@/types';

export type UserPage = {
	items: UserSummary[];
	/** null means this page was the last one. */
	next_cursor: string | null;
};

export type AddUserDialogProps = {
	open: boolean;
	saving: boolean;
	error: string | null;
	roles: Role[];
	onOpenChange: (open: boolean) => void;
	onSave: (username: string, password: string, roleId: number) => void;
};

/** What the edit dialog asks for; null leaves that field as it is. */
export type UserEdit = {
	username: string | null;
	password: string | null;
	roleId: number | null;
};

export type EditUserDialogProps = {
	user: UserSummary | null;
	/** Your own row: the role is shown and not offered, and the confirmation warns that the change lands on your own account. */
	mine: boolean;
	roles: Role[];
	open: boolean;
	saving: boolean;
	error: string | null;
	onOpenChange: (open: boolean) => void;
	onSave: (edit: UserEdit) => void;
};
