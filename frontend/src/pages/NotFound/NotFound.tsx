import { NavLink, useLocation } from 'react-router';
import LocalhostLink from '@/components/LocalhostLink/LocalhostLink';
import ThemeToggle from '@/components/ThemeToggle/ThemeToggle';
import { Button } from '@/components/ui/button';

/* Scanners ask for very long paths; keep the line from wrapping forever. */
function truncate(path: string) {
	return path.length > 42 ? `${path.slice(0, 42)}…` : path;
}

function NotFound() {
	const { pathname } = useLocation();

	return (
		<main className="relative flex h-full flex-col items-center justify-center p-6 text-center [&>*]:max-w-[34rem]">
			<ThemeToggle className="absolute top-6 right-6" />

			<h1 className="mb-5 text-[clamp(2.75rem,12vw,4rem)] leading-none font-medium">404</h1>

			<p className="mb-[0.4rem] text-[clamp(1.125rem,5vw,1.375rem)] leading-[1.45] break-words">
				there is no <span className="text-accent-rust">{truncate(pathname)}</span>
			</p>

			<p className="mb-10 text-body text-ink-muted">the domain is a typo. the path is on you.</p>

			<Button asChild size="wide">
				<NavLink to="/home">cd /</NavLink>
			</Button>

			<LocalhostLink className="mt-14" path={pathname} />
		</main>
	);
}

export default NotFound;
