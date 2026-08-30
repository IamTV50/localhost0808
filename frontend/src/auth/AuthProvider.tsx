import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api';
import { clearToken, onTokenCleared, readToken, writeToken } from '../lib/tokenStore';
import { AuthContext } from './AuthContext';
import type { AuthProviderProps, AuthStatus, AuthUser, TokenResponse } from './types';

function AuthProvider({ children }: AuthProviderProps) {
	// No token means nothing to check, so the first render can say so instead of correcting itself.
	const [status, setStatus] = useState<AuthStatus>(
		() => readToken() === null ? 'anon' : 'loading',
	);
	const [user, setUser] = useState<AuthUser | null>(null);

	// Losing the token is the one way out of `authed`, whoever dropped it: logging out, or a 401 mid-session.
	useEffect(() => onTokenCleared(() => {
		setUser(null);
		setStatus('anon');
	}), []);

	useEffect(() => {
		if (readToken() === null) return;

		let cancelled = false;

		// A token in storage proves nothing; ask the backend who it thinks we are and believe that.
		apiFetch<AuthUser>('/auth/me', { auth: true })
			.then((me) => {
				if (cancelled) return;

				setUser(me);
				setStatus('authed');
			})
			.catch(() => {
				clearToken();
			});

		return () => {
			cancelled = true;
		};
	}, []);

	const login = useCallback(async (username: string, password: string) => {
		const token = await apiFetch<TokenResponse>('/auth/login', {
			method: 'POST',
			body: { username, password },
		});

		writeToken(token.access_token);

		const me = await apiFetch<AuthUser>('/auth/me', { auth: true });

		setUser(me);
		setStatus('authed');
	}, []);

	const logout = useCallback(() => {
		clearToken();
	}, []);

	const value = useMemo(
		() => ({ status, user, login, logout }),
		[status, user, login, logout],
	);

	return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export default AuthProvider;
