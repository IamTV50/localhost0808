import { NavLink } from 'react-router';
import { ChevronLeft } from 'lucide-react';
import type { BackButtonProps } from '../../types';
import './BackButton.css';

function BackButton({ to = '/', label = 'back' }: BackButtonProps) {
	return (
		<NavLink className="back-button" to={to} aria-label={label}>
			<ChevronLeft size={15} strokeWidth={1.5} />
		</NavLink>
	);
}

export default BackButton;
