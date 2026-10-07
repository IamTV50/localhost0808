import { useState } from 'react';
import { Outlet } from 'react-router';
import Header from '@/components/Header/Header';
import Sidebar from '@/components/Sidebar/Sidebar';
import { Toaster } from '@/components/ui/sonner';
import { TooltipProvider } from '@/components/ui/tooltip';

function AppShell() {
	const [navOpen, setNavOpen] = useState(false);

	return (
		<TooltipProvider>
			<div className="flex h-full flex-col">
				<Header navOpen={navOpen} onToggleNav={() => setNavOpen((open) => !open)} />

				{/* The nav is positioned against this row, so it covers the page and nothing but the page. */}
				<div className="relative min-h-0 flex-1">
					<Sidebar open={navOpen} onClose={() => setNavOpen(false)} />

					<main className="h-full overflow-y-auto">
						<Outlet />
					</main>
				</div>

				<Toaster />
			</div>
		</TooltipProvider>
	);
}

export default AppShell;
