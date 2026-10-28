// The limits backend/app/dto/fields.py states for a series, checked before anything is sent.
export const TITLE_MAX = 200;
export const COUNT_MIN = 1;
export const COUNT_MAX = 32767;

export const TITLE_TAKEN = 'already tracking that title';

/** Lowercased, as the api's unique index compares titles. */
export function titleKey(title: string): string {
	return title.trim().toLowerCase();
}

export function titleFault(title: string): string | null {
	if (title.trim().length === 0) return 'a title is needed';
	if (!/[\p{L}\p{N}]/u.test(title)) return 'title needs at least one letter or number';

	return null;
}

/** The count a field holds, or null while it holds nothing the api would take. */
export function readCount(value: string): number | null {
	if (!/^\d+$/.test(value)) return null;

	const count = Number(value);

	return count >= COUNT_MIN && count <= COUNT_MAX ? count : null;
}

export function clampCount(count: number): number {
	return Math.min(COUNT_MAX, Math.max(COUNT_MIN, count));
}
