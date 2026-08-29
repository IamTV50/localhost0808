import { NavLink, useLocation } from 'react-router';
import LocalhostLink from '../../components/LocalhostLink/LocalhostLink';
import './NotFound.css';

/* Scanners ask for very long paths; keep the line from wrapping forever. */
function truncate(path: string) {
	return path.length > 42 ? `${path.slice(0, 42)}…` : path;
}

function NotFound() {
	const { pathname } = useLocation();

	return (
		<main className="not-found">
			<h1 className="not-found-code">404</h1>

			<p className="not-found-line">
				there is no <span className="not-found-path">{truncate(pathname)}</span>
			</p>

			<p className="not-found-sub">the domain is a typo. the path is on you.</p>

			<NavLink className="not-found-home" to="/home">cd /</NavLink>

			<LocalhostLink path={pathname} />
		</main>
	);
}

export default NotFound;
