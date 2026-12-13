const UNITS = ['B', 'KiB', 'MiB', 'GiB'];

/** Binary units, spelled as such: the limits are round numbers in them, and `500 MB` would be a different number. */
export function formatBytes(bytes: number): string {
	let value = bytes;
	let unit = 0;

	while (value >= 1024 && unit < UNITS.length - 1) {
		value /= 1024;
		unit += 1;
	}

	return `${Number(value.toFixed(1))} ${UNITS[unit]}`;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** How long until `iso`: "in 5 h", or minutes once less than an hour is left. Rounded down, so it never promises time that is not there. */
export function formatLeft(iso: string, now: number): string {
	const left = Date.parse(iso) - now;

	if (left >= HOUR) return `in ${Math.floor(left / HOUR)} h`;
	if (left >= MINUTE) return `in ${Math.floor(left / MINUTE)} min`;

	return left > 0 ? 'in under a minute' : 'now';
}

/** The whole link. The api answers with a path, because it does not know the host it is reached at. */
export function fullLink(path: string): string {
	return new URL(path, window.location.origin).href;
}
