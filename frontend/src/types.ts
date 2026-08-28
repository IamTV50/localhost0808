/* Types used by more than one page, or by a component in src/components/. */

export type LocalhostLinkProps = {
	/** Path to forward to the real localhost. The link text truncates it; the href does not. */
	path?: string;
};
