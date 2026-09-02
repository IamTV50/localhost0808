import type { UserSummary } from '../../types';

/** What one answer from the api left behind, and which id in the url it answers for. */
export type LoadedUser = {
	userId: string;
	user: UserSummary | null;
	error: string | null;
};
