import { useEffect, useState } from 'react';
import { readClaims } from '@/auth/session';
import { useAuth } from '@/auth/useAuth';
import { apiFetch } from '@/lib/api';
import type { VisitorAddress } from '@/types';
import RecentNotes from './components/RecentNotes/RecentNotes';
import SessionLine from './components/SessionLine/SessionLine';
import type { DbState } from './types';

function Home() {
	const { user } = useAuth();
	const [claims] = useState(readClaims);
	const [ip, setIp] = useState('...');
	const [db, setDb] = useState<DbState>('checking');

	useEffect(() => {
		let cancelled = false;

		apiFetch<VisitorAddress>('/visitor')
			.then((visitor) => {
				if (!cancelled) setIp(visitor.ip);
			})
			.catch(() => {
				if (!cancelled) setIp('unknown');
			});

		// The api shares the vps with this page, so it being up goes without saying; the db lives on neon and can be down on its own.
		apiFetch<unknown>('/health/db')
			.then(() => {
				if (!cancelled) setDb('up');
			})
			.catch(() => {
				if (!cancelled) setDb('down');
			});

		return () => {
			cancelled = true;
		};
	}, []);

	// RequireAuth renders nothing until someone is signed in; this only narrows the type.
	if (user === null) return null;

	return (
		<div className="mx-auto flex max-w-2xl flex-col gap-8 px-6 pt-10 pb-6">
			<div className="flex flex-col text-body text-ink-muted">
				<h1 className="text-ink">welcome, {user.username}</h1>

				<p>role: {user.role.name}</p>

				<p>
					connected from <span className="font-medium text-ink">{ip}</span>, still not 127.0.0.1
				</p>

				{claims !== null && <SessionLine exp={claims.exp} />}

				<p>
					db: {db === 'checking' && '...'}
					{db === 'up' && <span className="text-success">up</span>}
					{db === 'down' && <span className="text-danger">down</span>}
				</p>
			</div>

			<RecentNotes />
		</div>
	);
}

export default Home;
