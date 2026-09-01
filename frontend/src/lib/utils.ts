import { clsx } from 'clsx';
import type { ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs));
}

/* sv-SE is the shortest route to `2026-08-30 14:21`; the api sends utc and this renders it where the reader is. */
const stamp = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'short' });

export function formatStamp(iso: string): string {
	return stamp.format(new Date(iso));
}
