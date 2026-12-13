import type { NavEntry } from './types';

/* The sidebar's list of pages. A new page is a route in main.tsx and a line here, nothing else. */
export const NAV_ITEMS: NavEntry[] = [
	{ to: '/home', label: 'home' },
	{ label: 'admin', admin: true, open: true, children: [{ to: '/admin/users', label: 'users' }] },
	{ to: '/notes', label: 'notes' },
	{ label: 'movies/series tracker', children: [{ to: '/movies-series-tracker/series', label: 'series' }] },
	{
		label: 'file share',
		children: [
			{ to: '/file-share/upload', label: 'upload' },
			{ to: '/file-share/links', label: 'my links' },
		],
	},
];
