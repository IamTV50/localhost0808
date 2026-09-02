import { clsx } from 'clsx';
import type { ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/* Naming the type scale is what keeps it: tailwind-merge reads an unknown `text-*` as a color, so
   `text-control` and `text-ink-muted` looked like one group and whichever came last silently won. */
const twMerge = extendTailwindMerge({
	extend: {
		classGroups: {
			'font-size': [{ text: ['display', 'body', 'control', 'meta'] }],
		},
	},
});

export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs));
}

/* sv-SE is the shortest route to `2026-08-30 14:21`; the api sends utc and this renders it where the reader is. */
const stamp = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short' });

export function formatStamp(iso: string): string {
	return stamp.format(new Date(iso));
}
