import type { AuthUser } from './types';

// Mirrors `RoleId` in backend/app/models/role.py: the ids the seed migration hands out, which a rename leaves alone.
export const ROLE_ID = {
	ADMIN: 1,
	GUEST: 2,
} as const;

export function isAdmin(user: AuthUser | null): boolean {
	return user?.role.id === ROLE_ID.ADMIN;
}
