import type { components } from '@/lib/apiSchema';
import type { UserSummary } from '@/types';

export type SessionRead = components['schemas']['SessionRead'];

/** What one answer from the api left behind, and which id in the url it answers for. */
export type LoadedUser = {
	userId: string;
	user: UserSummary | null;
	error: string | null;
	/** The api answered 404 or 422: no such account, or not yours, which it does not tell apart. */
	missing: boolean;
};

export type ActiveSessionsProps = {
	userId: string;
};

/** The sessions one answer from the api listed, and which id in the url it answers for. */
export type LoadedSessions = {
	userId: string;
	sessions: SessionRead[];
	error: string | null;
};

/** Every other session, or every session including the one asking. */
export type RevokeScope = 'others' | 'all';
