import { useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router';
import { useAuth } from '../../auth/useAuth';
import { NAV_ITEMS } from '../../nav';
import { Button } from '../ui/button';
import { cn } from '../../lib/utils';
import type { SidebarProps } from '../../types';

function Sidebar({ open, onClose }: SidebarProps) {
	const { logout } = useAuth();
	const navigate = useNavigate();

	useEffect(() => {
		if (!open) return;

		function handleKey(event: KeyboardEvent) {
			if (event.key === 'Escape') onClose();
		}

		window.addEventListener('keydown', handleKey);

		return () => window.removeEventListener('keydown', handleKey);
	}, [open, onClose]);

	if (!open) return null;

	function handleLogout() {
		logout();
		void navigate('/', { replace: true });
	}

	return (
		<>
			<button
				className="absolute inset-0 z-10 bg-ink/40"
				type="button"
				onClick={onClose}
				aria-label="close navigation"
				tabIndex={-1}
			/>

			<aside className="absolute inset-y-0 left-0 z-20 flex w-full flex-col bg-paper md:w-64 md:border-r md:border-line">
				<p className="px-6 pt-3 text-meta text-ink-muted">pages</p>

				<nav className="mt-1 flex flex-1 flex-col overflow-y-auto">
					{NAV_ITEMS.map((item) => (
						<NavLink
							key={item.to}
							to={item.to}
							onClick={onClose}
							className={({ isActive }) => cn(
								'flex h-[38px] shrink-0 items-center border-l-2 px-[22px] text-control transition-[color,border-color]',
								isActive
									? 'border-ink bg-paper-raised text-ink'
									: 'border-transparent text-ink-muted hover:text-ink',
							)}
						>
							{item.label}
						</NavLink>
					))}
				</nav>

				{/* The palette hovers filled controls with opacity, not a new fill; logging out is worth the exception. */}
				<Button
					className="mb-6 self-center transition-[background-color,border-color] hover:border-danger hover:bg-danger hover:opacity-100"
					type="button"
					onClick={handleLogout}
				>
					log out
				</Button>
			</aside>
		</>
	);
}

export default Sidebar;
