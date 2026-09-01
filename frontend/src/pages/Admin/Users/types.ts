import type { UserSummary } from '../../../types';

export type UserPage = {
	items: UserSummary[];
	/** null means this page was the last one. */
	next_cursor: string | null;
};
