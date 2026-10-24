import { useEffect, useState } from 'react';
import { NavLink } from 'react-router';
import LocalhostLink from '@/components/LocalhostLink/LocalhostLink';
import ThemeToggle from '@/components/ThemeToggle/ThemeToggle';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/api';
import type { VisitorAddress } from './types';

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
		<main className="relative flex h-full flex-col items-center justify-center p-6 text-center [&>*]:max-w-[34rem]">
			<ThemeToggle className="absolute top-6 right-6" />

			<h1 className="mb-[0.4rem] text-[clamp(1.25rem,6vw,1.875rem)] leading-[1.45] font-normal break-words">
				did you mean <span className="text-accent-blue">localhost</span><span className="text-accent-rust">:8080</span>?
			</h1>

			<p className="mb-10 text-body text-ink-muted">you're not local anymore</p>

			<Button asChild size="wide">
				<NavLink to="/login">log in</NavLink>
			</Button>

			<p className="mt-14 text-meta text-ink-muted">
				you are <span>{ip}</span> &nbsp;·&nbsp; that is not 127.0.0.1
			</p>

			<LocalhostLink />
		</main>
	);
}

export default Index;
