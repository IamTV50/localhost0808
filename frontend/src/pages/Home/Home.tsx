import { useEffect, useState } from 'react';
import { NavLink } from 'react-router';
import LocalhostLink from '../../components/LocalhostLink/LocalhostLink';
import { apiFetch } from '../../lib/api';
import type { VisitorAddress } from './types';
import './Home.css';

function Home() {
	const [ip, setIp] = useState('...');

	useEffect(() => {
		let cancelled = false;

		apiFetch<VisitorAddress>('/visitor')
			.then((visitor) => {
				if (!cancelled) setIp(visitor.ip);
			})
			.catch(() => {
				if (!cancelled) setIp('unknown');
			});

		return () => {
			cancelled = true;
		};
	}, []);

	return (
		<main className="home">
			<h1 className="home-url">
				Did you mean <span className="home-host">localhost</span><span className="home-port">:8080</span>?
			</h1>

			<p className="home-sub">you're not local anymore</p>

			<NavLink className="home-login" to="/login">log in</NavLink>

			<p className="home-meta">
				you are <span className="home-ip">{ip}</span> &nbsp;·&nbsp; that is not 127.0.0.1
			</p>

			<LocalhostLink />
		</main>
	);
}

export default Home;
