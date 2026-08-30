import { ChevronLeft } from 'lucide-react';
import { NavLink } from 'react-router';
import { Button } from '../../../../components/ui/button';
import type { BackButtonProps } from '../../types';

function BackButton({ to = '/', label = 'back' }: BackButtonProps) {
	return (
		<Button asChild className="absolute top-6 left-6" variant="outline" size="icon">
			<NavLink to={to} aria-label={label}>
				<ChevronLeft size={15} strokeWidth={1.5} />
			</NavLink>
		</Button>
	);
}

export default BackButton;
