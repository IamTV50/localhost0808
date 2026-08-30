import { cn } from '../../lib/utils';
import type { LocalhostLinkProps } from '../../types';

/* The joke only works if the whole thing fits on one small line. */
const MAX_PATH = 10;

function LocalhostLink({ path = '/', className }: LocalhostLinkProps) {
	const shown = path === '/'
		? ''
		: path.length > MAX_PATH ? `${path.slice(0, MAX_PATH)}…` : path;

	return (
		<p className={cn('text-meta break-words text-ink-muted', className)}>
			or visit the real <a
				className="text-accent-blue underline underline-offset-2 transition-opacity hover:opacity-85"
				href={`http://localhost:8080${path}`}
			>localhost:8080{shown}</a>
		</p>
	);
}

export default LocalhostLink;
