import type { ReactNode } from 'react';
import type { components } from '@/lib/apiSchema';

export type AuthStatus = 'loading' | 'authed' | 'anon';

export type AuthUser = components['schemas']['UserRead'];

// The two claims the frontend reads: when to stop trusting the token, and which token a cache entry belongs to.
export type AuthClaims = {
	exp: number;
	jti: string;
};

export type CachedUser = {
	jti: string;
	user: AuthUser;
};

export type AuthSession = {
	status: AuthStatus;
	user: AuthUser | null;
};

export type AuthContextValue = AuthSession & {
	login: (username: string, password: string, remember: boolean) => Promise<void>;
	/** Ends this session on the server and drops it here. Also how a page lets go of a session the server has already ended, such as after a password change. */
	logout: () => void;
	updateUser: (user: AuthUser) => void;
};

export type AuthProviderProps = {
	children: ReactNode;
};
