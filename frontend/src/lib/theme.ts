import type { Theme } from '@/types';

// index.html reads this same key before the bundle loads, so the first paint is already the right theme.
const THEME_KEY = 'l0808.theme';

export function currentTheme(): Theme {
	return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function setTheme(theme: Theme): void {
	document.documentElement.dataset.theme = theme;

	try {
		localStorage.setItem(THEME_KEY, theme);
	} catch {
		// Storage can be refused (private windows, blocked site data); the switch still holds for this page load.
	}
}
