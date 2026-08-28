import { NavLink } from 'react-router';
import { ChevronLeft } from 'lucide-react';
import './BackButton.css';

type BackButtonProps = {
	to?: string;
	label?: string;
};

/** Square icon-only link pinned to the top-left corner of a page. */
function BackButton({ to = '/', label = 'back' }: BackButtonProps) {
	return (
		<NavLink className="back-button" to={to} aria-label={label}>
			<ChevronLeft size={15} strokeWidth={1.5} />
		</NavLink>
	);
}

export default BackButton;
