import type { components } from '@/lib/apiSchema';
import { ROLE_ID } from '../../src/auth/roles.ts';

type Schemas = components['schemas'];

export type UserRead = Schemas['UserRead'];
export type UserSummary = Schemas['UserSummary'];
/** A row of the users list: a summary plus whether the user has a live session. */
export type UserListItem = Schemas['UserListItem'];
export type NoteSummary = Schemas['NoteSummary'];
export type NoteRead = Schemas['NoteRead'];
export type SeriesRead = Schemas['SeriesRead'];
export type SessionRead = Schemas['SessionRead'];
export type ShareConfig = Schemas['ShareConfig'];
export type ShareRead = Schemas['ShareRead'];
export type SharePreview = Schemas['SharePreview'];

export const ROLES = {
	admin: { id: ROLE_ID.ADMIN, name: 'ADMIN' },
	guest: { id: ROLE_ID.GUEST, name: 'GUEST' },
} satisfies Record<string, Schemas['RoleRead']>;

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

let sequence = 0;

/** A fresh uuid-shaped id, unique within the worker. */
export function id(): string {
	sequence += 1;

	return `00000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`;
}

/** An iso stamp `minutes` after a fixed moment, so ordering by date is easy to set up and to read. */
export function stamp(minutes = 0): string {
	return new Date(Date.UTC(2026, 0, 1, 12, minutes)).toISOString();
}

export function user(overrides: Partial<UserListItem> = {}): UserListItem {
	return { id: id(), username: `user${sequence}`, role: ROLES.guest, date_created: stamp(), active: false, ...overrides };
}

export function admin(overrides: Partial<UserListItem> = {}): UserListItem {
	return user({ username: 'ada', role: ROLES.admin, ...overrides });
}

export function guest(overrides: Partial<UserListItem> = {}): UserListItem {
	return user({ username: 'gus', role: ROLES.guest, ...overrides });
}

export function note(overrides: Partial<NoteRead> = {}): NoteRead {
	return {
		id: id(),
		title: `note ${sequence}`,
		content: `# note ${sequence}`,
		favorite: false,
		date_created: stamp(),
		date_last_updated: stamp(),
		...overrides,
	};
}

export function summary({ id, title, favorite, date_created, date_last_updated }: NoteRead): NoteSummary {
	return { id, title, favorite, date_created, date_last_updated };
}

export function series(overrides: Partial<SeriesRead> = {}): SeriesRead {
	return {
		id: id(),
		title: `series ${sequence}`,
		season: 1,
		episode: 1,
		bookmarked: false,
		completed: false,
		date_created: stamp(),
		date_last_updated: stamp(),
		...overrides,
	};
}

export function session(overrides: Partial<SessionRead> = {}): SessionRead {
	return {
		id: id(),
		user_agent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0',
		ip: '203.0.113.7',
		remember: false,
		date_created: stamp(),
		date_last_used: stamp(5),
		date_expires: stamp(720),
		current: false,
		...overrides,
	};
}

/** Expires tomorrow by the real clock, unlike the fixed stamps elsewhere: the page drops a link that has run out. */
export function share(overrides: Partial<ShareRead> = {}): ShareRead {
	const shareId = id();

	return {
		id: shareId,
		filename: `file${sequence}.png`,
		url: overrides.is_public === true ? `/f/public${sequence}.png` : `/f-private/${shareId}`,
		is_public: false,
		size_bytes: 2048,
		mime_type: 'image/png',
		created_at: stamp(),
		expires_at: new Date(Date.now() + 24 * 3_600_000 + 60_000).toISOString(),
		...overrides,
	};
}

/** What the api answers for a preview of `of`. `url` defaults to a one-pixel png, so nothing is fetched. */
export function sharePreview(of: ShareRead, overrides: Partial<SharePreview> = {}): SharePreview {
	const { filename, size_bytes, mime_type, created_at, expires_at } = of;

	return { url: PIXEL, filename, size_bytes, mime_type, previewable: mime_type !== null, created_at, expires_at, ...overrides };
}

/** The limits the backend ships with, part size aside: small, so a test file of a few bytes still goes up in several parts. */
export function shareConfig(overrides: Partial<ShareConfig> = {}): ShareConfig {
	return {
		available: true,
		max_file_bytes: 500 * 1024 * 1024,
		part_size_bytes: 8,
		expiry_default_hours: 24,
		expiry_presets_hours: [24, 48],
		expiry_max_hours: 72,
		...overrides,
	};
}

/** One page of a cursor-paged list; a null cursor is the last page. */
export function listPage<T>(items: T[], next_cursor: string | null = null): { items: T[]; next_cursor: string | null } {
	return { items, next_cursor };
}
