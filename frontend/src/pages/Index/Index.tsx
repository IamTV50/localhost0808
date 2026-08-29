import { useEffect, useState } from 'react';
import { NavLink } from 'react-router';
import LocalhostLink from '../../components/LocalhostLink/LocalhostLink';
import { apiFetch } from '../../lib/api';
import type { VisitorAddress } from './types';
import './Index.css';

function Index() {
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
		<main className="index">
			<h1 className="index-url">
				Did you mean <span className="index-host">localhost</span><span className="index-port">:8080</span>?
			</h1>

			<p className="index-sub">you're not local anymore</p>

			<NavLink className="index-login" to="/login">log in</NavLink>

			<p className="index-meta">
				you are <span className="index-ip">{ip}</span> &nbsp;·&nbsp; that is not 127.0.0.1
			</p>

			<LocalhostLink />
		</main>
	);
}

export default Index;
