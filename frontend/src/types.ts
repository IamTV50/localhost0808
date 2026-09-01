export type LocalhostLinkProps = {
	/** Path to forward to the real localhost. The link text truncates it; the href does not. */
	path?: string;
	className?: string;
};

export type NavItem = {
	to: string;
	label: string;
};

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
