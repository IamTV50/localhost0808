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

export type EditUserDialogProps = {
	user: UserSummary | null;
	/** Your own row: the confirmation warns that the change lands on your own account. */
	mine: boolean;
	open: boolean;
	saving: boolean;
	error: string | null;
	onOpenChange: (open: boolean) => void;
	/** null leaves that field as it is. */
	onSave: (username: string | null, password: string | null) => void;
};

export type RoleMenuProps = {
	user: UserSummary;
	roles: Role[];
	/** Your own row: the api refuses changing your own role, so it is shown and not offered. */
	mine: boolean;
	changing: boolean;
	onChange: (roleId: number) => void;
};
