import type { LocalhostLinkProps } from '../../types';
import './LocalhostLink.css';

/* The joke only works if the whole thing fits on one small line. */
const MAX_PATH = 10;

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
