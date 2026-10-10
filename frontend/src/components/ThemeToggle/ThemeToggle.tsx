import { useState } from 'react';
import { Lightbulb, LightbulbOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { currentTheme, setTheme } from '@/lib/theme';
import type { ThemeToggleProps } from '@/types';

function ThemeToggle({ className }: ThemeToggleProps) {
	const [theme, setThemeState] = useState(currentTheme);

	const dark = theme === 'dark';

	function handleToggle() {
		const next = dark ? 'light' : 'dark';

		setTheme(next);
		setThemeState(next);
	}

	return (
		<Button
			className={className}
			variant="outline"
			size="icon"
			type="button"
			onClick={handleToggle}
			aria-label={dark ? 'switch to light theme' : 'switch to dark theme'}
		>
			{dark
				? <LightbulbOff size={20} strokeWidth={1.5} />
				: <Lightbulb size={20} strokeWidth={1.5} />}
		</Button>
	);
}

export default ThemeToggle;
