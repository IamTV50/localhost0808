import type { NavItem } from './types';

/* The sidebar's list of pages. A new page is a route in main.tsx and a line here, nothing else. */
export const NAV_ITEMS: NavItem[] = [
	{ to: '/home', label: 'home' },
	{ to: '/protectedtest', label: 'protected test' },
];
