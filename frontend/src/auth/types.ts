import type { ReactNode } from 'react';

export type AuthStatus = 'loading' | 'authed' | 'anon';

export type AuthUser = {
	id: string;
	username: string;
};

export type TokenResponse = {
	access_token: string;
	token_type: string;
	expires_in: number;
};

export type AuthContextValue = {
	status: AuthStatus;
	user: AuthUser | null;
	login: (username: string, password: string) => Promise<void>;
	logout: () => void;
};

export type AuthProviderProps = {
	children: ReactNode;
};
