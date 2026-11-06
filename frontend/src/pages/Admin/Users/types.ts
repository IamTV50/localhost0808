import type { components } from '@/lib/apiSchema';
import type { Role } from '@/types';

/** A row of the users list: a summary, and whether the user has a live session. */
export type UserListItem = components['schemas']['UserListItem'];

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
	user: UserListItem | null;
	/** Your own row: the role is shown and not offered, and the confirmation warns that the change lands on your own account. */
	mine: boolean;
	roles: Role[];
	open: boolean;
	saving: boolean;
	error: string | null;
	onOpenChange: (open: boolean) => void;
	onSave: (edit: UserEdit) => void;
	/** Ends the user's sessions, all but the one asking when the user is you. */
	onRevokeSessions: () => void;
};
