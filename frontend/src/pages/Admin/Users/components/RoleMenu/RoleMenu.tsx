import { Check, ChevronDown, Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { RoleMenuProps } from '../../types';

function RoleMenu({ user, roles, mine, changing, onChange }: RoleMenuProps) {
	const name = user.role.name.toLowerCase();

	if (mine) return <span className="text-ink-muted">{name}</span>;

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				{/* Pulled left by its own padding so the role reads in line with the column's heading. */}
				<Button
					className="-ml-2 h-[34px] gap-1 px-2"
					variant="ghost"
					type="button"
					disabled={changing || roles.length === 0}
					aria-label={`role of ${user.username}: ${name}`}
				>
					{name}
					{changing
						? <Loader2 className="animate-spinner" size={15} strokeWidth={1.5} />
						: <ChevronDown size={15} strokeWidth={1.5} />}
				</Button>
			</DropdownMenuTrigger>

			<DropdownMenuContent align="start">
				{roles.map((role) => (
					<DropdownMenuItem
						key={role.id}
						disabled={role.id === user.role.id}
						onSelect={() => onChange(role.id)}
					>
						{role.name.toLowerCase()}
						{role.id === user.role.id && <Check className="ml-auto" size={15} strokeWidth={1.5} />}
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

export default RoleMenu;
