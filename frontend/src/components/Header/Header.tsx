import { TextAlignJustify } from 'lucide-react';
import { Button } from '../ui/button';
import type { HeaderProps } from '../../types';

function Header({ navOpen, onToggleNav }: HeaderProps) {
	return (
		<header className="flex min-h-[62px] shrink-0 items-center border-b border-line px-6 py-3">
			<Button
				className="aria-expanded:border-ink"
				variant="outline"
				size="icon"
				type="button"
				onClick={onToggleNav}
				aria-label={navOpen ? 'close navigation' : 'open navigation'}
				aria-expanded={navOpen}
			>
				<TextAlignJustify size={20} strokeWidth={1.5} />
			</Button>
		</header>
	);
}

export default Header;
