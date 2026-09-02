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
};

export type NavEntry = NavItem | NavGroup;

/* Field names are the wire's, as everywhere else the api is read straight into state. */
export type UserSummary = {
	id: string;
	username: string;
	date_created: string;
};

export type HeaderProps = {
	navOpen: boolean;
	onToggleNav: () => void;
};

export type SidebarProps = {
	open: boolean;
	onClose: () => void;
};
