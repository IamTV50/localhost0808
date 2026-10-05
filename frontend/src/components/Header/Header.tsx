import { TextAlignJustify, X, ChevronDownIcon } from 'lucide-react';
import { Button } from '../ui/button';
import type { HeaderProps } from '../../types';
import { Breadcrumb, BreadcrumbEllipsis, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '../ui/breadcrumb';
import { useLocation } from 'react-router';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from '../ui/dropdown-menu';
import { DropdownMenuGroup } from 'radix-ui/dropdown-menu';

function Header({ navOpen, onToggleNav }: HeaderProps) {
	const location = useLocation();

	const pathAsArray = location.pathname.split('/').filter((path) => path !== '');

	return (
		<header className="flex min-h-[62px] shrink-0 items-center border-b border-line px-6 py-3">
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

			<Breadcrumb>
				<BreadcrumbList>
					{
						pathAsArray.length > 3 &&
							<>
								<BreadcrumbItem>
									<DropdownMenu>
										<DropdownMenuTrigger render={<Button className="flex items-center gap-1"/>} >
											<BreadcrumbEllipsis />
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
					{pathAsArray.slice(-3).map((path, index) => (
						<>
							<BreadcrumbItem key={index}>
								{index < pathAsArray.length - 1 ? <>
									<BreadcrumbLink href={`/${pathAsArray.slice(0, pathAsArray.length - (2 - index)).join('/')}`}>
										{path}
									</BreadcrumbLink>
								</>
								: <BreadcrumbPage>
									{path}
								</BreadcrumbPage>}
							</BreadcrumbItem>
							{index < pathAsArray.length - 1 && <BreadcrumbSeparator />}
						</>
					))}
				</BreadcrumbList>
			</Breadcrumb>
		</header>
	);
}

export default Header;
