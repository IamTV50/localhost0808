import type { ReactNode } from 'react';
import type { Role } from '@/types';

export type AuthStatus = 'loading' | 'authed' | 'anon';

export type AuthUser = {
	id: string;
	username: string;
	role: Role;
};

export type TokenResponse = {
	access_token: string;
	token_type: string;
	expires_in: number;
};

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
	login: (username: string, password: string) => Promise<void>;
	logout: () => void;
	updateUser: (user: AuthUser) => void;
};

export type AuthProviderProps = {
	children: ReactNode;
};
