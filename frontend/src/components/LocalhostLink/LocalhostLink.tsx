import './LocalhostLink.css';

/* The joke only works if the whole thing fits on one small line. */
const MAX_PATH = 10;

type LocalhostLinkProps = {
	/** Path to forward to the real localhost. The link text truncates it; the href does not. */
	path?: string;
};

function LocalhostLink({ path = '/' }: LocalhostLinkProps) {
	const shown = path === '/'
		? ''
		: path.length > MAX_PATH ? `${path.slice(0, MAX_PATH)}…` : path;

	return (
		<p className="localhost-link">
			or visit the real <a href={`http://localhost:8080${path}`}>localhost:8080{shown}</a>
		</p>
	);
}

export default LocalhostLink;
