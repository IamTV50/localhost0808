export type LocalhostLinkProps = {
	/** Path to forward to the real localhost. The link text truncates it; the href does not. */
	path?: string;
	className?: string;
};

export type NavItem = {
	to: string;
	label: string;
};

export type HeaderProps = {
	navOpen: boolean;
	onToggleNav: () => void;
};

export type SidebarProps = {
	open: boolean;
	onClose: () => void;
};
