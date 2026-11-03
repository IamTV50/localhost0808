import type { components } from '@/lib/apiSchema';

type Schemas = components['schemas'];

export type LocalhostLinkProps = {
	/** Path to forward to the real localhost. The link text truncates it; the href does not. */
	path?: string;
	className?: string;
};

export type NavItem = {
	to: string;
	label: string;
};

/** An entry that holds pages rather than being one: the sidebar draws it as an accordion. */
export type NavGroup = {
	label: string;
	children: NavItem[];
	/** Drawn only for an admin. The api is what refuses everyone else; this only spares them links that lead nowhere. */
	admin?: true;
	/** Starts open every time the drawer does. Without it a group starts closed unless it holds the page being read. */
	open?: true;
};

export type NavEntry = NavItem | NavGroup;

/** A row of the roles table. Code tells roles apart by `id` (see `auth/roles.ts`); `name` is only ever shown. */
export type Role = Schemas['RoleRead'];

export type UserSummary = Schemas['UserSummary'];

export type NoteSummary = Schemas['NoteSummary'];

export type NotePage = Schemas['NotePage'];

/** Router state a link to /notes may carry: the note to open on arrival. */
export type NotesLocationState = {
	open: NoteSummary;
};

export type VisitorAddress = Schemas['VisitorRead'];

export type HeaderProps = {
	navOpen: boolean;
	onToggleNav: () => void;
};

export type SidebarProps = {
	open: boolean;
	onClose: () => void;
};

export type Theme = 'light' | 'dark';

export type ThemeToggleProps = {
	className?: string;
};
