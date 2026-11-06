import { Fragment } from 'react';
import { House, TextAlignJustify, X, ChevronDownIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import ThemeToggle from '@/components/ThemeToggle/ThemeToggle';
import type { HeaderProps } from '@/types';
import { Breadcrumb, BreadcrumbEllipsis, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb';
import { Link, useLocation } from 'react-router';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { DropdownMenuGroup } from 'radix-ui/dropdown-menu';

function Header({ navOpen, onToggleNav }: HeaderProps) {
	const location = useLocation();

	const pathAsArray = location.pathname.split('/').filter((path) => path !== '');
	const atHome = location.pathname === '/home';

	return (
		<header className="flex min-h-[62px] shrink-0 items-center gap-4 border-b border-line px-6 py-3">
			<Button
				variant="outline"
				size="icon"
				type="button"
				onClick={onToggleNav}
				aria-label={navOpen ? 'close navigation' : 'open navigation'}
				aria-expanded={navOpen}
			>
				{navOpen
					? <X size={20} strokeWidth={1.5} />
					: <TextAlignJustify size={20} strokeWidth={1.5} />}
			</Button>

			<Button variant="outline" size="icon" asChild>
				<Link to="/home" aria-label="home">
					<House size={20} strokeWidth={1.5} />
				</Link>
			</Button>

			{!atHome && <Separator orientation="vertical" className="data-[orientation=vertical]:h-5" />}

			{!atHome && <Breadcrumb>
				<BreadcrumbList>
					{
						pathAsArray.length > 3 &&
							<>
								<BreadcrumbItem>
									<DropdownMenu>
										<DropdownMenuTrigger className="flex items-center gap-1 hover:text-foreground">
											<BreadcrumbEllipsis className="size-5" />
											<ChevronDownIcon className="size-3.5" />
										</DropdownMenuTrigger>
										<DropdownMenuContent align="start">
											<DropdownMenuGroup>
												{pathAsArray.slice(0, -3).map((path, index) => (
													<DropdownMenuItem key={index}>
														<BreadcrumbLink href={`/${pathAsArray.slice(0, index + 1).join('/')}`}>
															/{"../".repeat(index) + path}
														</BreadcrumbLink>
													</DropdownMenuItem>
												))}
											</DropdownMenuGroup>
										</DropdownMenuContent>
									</DropdownMenu>
								</BreadcrumbItem>
								<BreadcrumbSeparator />
							</>
							
					}
					{pathAsArray.map((path, index) => {
						if (index < pathAsArray.length - 3) return null;
						const isLast = index === pathAsArray.length - 1;
						return (
							<Fragment key={index}>
								<BreadcrumbItem>
									{isLast
										? <BreadcrumbPage>{path}</BreadcrumbPage>
										: (
											<BreadcrumbLink href={`/${pathAsArray.slice(0, index + 1).join('/')}`}>
												{path}
											</BreadcrumbLink>
										)}
								</BreadcrumbItem>
								{!isLast && <BreadcrumbSeparator />}
							</Fragment>
						);
					})}
				</BreadcrumbList>
			</Breadcrumb>}

			<ThemeToggle className="ml-auto" />
		</header>
	);
}

export default Header;
