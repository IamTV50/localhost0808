import { User } from 'lucide-react';
import { useEffect } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router';
import { isAdmin } from '@/auth/roles';
import { useAuth } from '@/auth/useAuth';
import { NAV_ITEMS } from '@/nav';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { NavEntry, NavGroup, SidebarProps } from '@/types';

const ROW = 'flex h-[38px] shrink-0 items-center border-l-2 text-body transition-[color,border-color]';

function isGroup(entry: NavEntry): entry is NavGroup {
	return 'children' in entry;
}

function link(isActive: boolean, indented: boolean): string {
	return cn(
		ROW,
		indented ? 'px-[38px]' : 'px-[22px]',
		isActive ? 'border-ink bg-paper-raised text-ink' : 'border-transparent text-ink-muted hover:text-ink',
	);
}

function Sidebar({ open, onClose }: SidebarProps) {
	const { user, logout } = useAuth();
	const navigate = useNavigate();
	const { pathname } = useLocation();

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

	const entries = NAV_ITEMS.filter((entry) => !isGroup(entry) || !entry.admin || isAdmin(user));

	// The drawer mounts on opening, so a group holding the page being read is read afresh as open every time.
	const expanded = entries
		.filter(isGroup)
		.filter((group) => group.open === true || group.children.some((child) => pathname.startsWith(child.to)))
		.map((group) => group.label);

	return (
		<>
			<button
				className="absolute inset-0 z-10 bg-scrim"
				type="button"
				onClick={onClose}
				aria-label="close navigation"
				tabIndex={-1}
			/>

			<aside className="absolute inset-y-0 left-0 z-20 flex w-full flex-col bg-paper md:w-64 md:border-r md:border-line">
				<p className="px-6 pt-3 text-meta text-ink-muted">pages</p>

				<nav className="mt-1 flex flex-1 flex-col overflow-y-auto">
					<Accordion className="flex flex-col" type="multiple" defaultValue={expanded}>
						{entries.map((entry) => (isGroup(entry)
							? (
								<AccordionItem key={entry.label} value={entry.label}>
									<AccordionTrigger className={cn(ROW, 'border-transparent px-[22px]')}>
										{entry.label}
									</AccordionTrigger>

									<AccordionContent className="flex flex-col">
										{entry.children.map((child) => (
											<NavLink
												key={child.to}
												to={child.to}
												onClick={onClose}
												className={({ isActive }) => link(isActive, true)}
											>
												{child.label}
											</NavLink>
										))}
									</AccordionContent>
								</AccordionItem>
							)
							: (
								<NavLink
									key={entry.to}
									to={entry.to}
									onClick={onClose}
									className={({ isActive }) => link(isActive, false)}
								>
									{entry.label}
								</NavLink>
							)))}
					</Accordion>
				</nav>

				<div className="mx-6 mb-6 grid grid-cols-2 gap-3">
					{user !== null && (
						<Button variant="outline" asChild>
							<Link to={`/user/${user.id}`} onClick={onClose} aria-label="your account">
								<User size={16} strokeWidth={1.5} />
							</Link>
						</Button>
					)}

					{/* The palette hovers filled controls with opacity, not a new fill; logging out is worth the exception. */}
					<Button
						className="col-start-2 transition-[background-color,border-color] hover:border-danger hover:bg-danger hover:text-paper hover:opacity-100"
						type="button"
						onClick={handleLogout}
					>
						log out
					</Button>
				</div>
			</aside>
		</>
	);
}

export default Sidebar;
