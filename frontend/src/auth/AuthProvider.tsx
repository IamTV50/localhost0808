import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api';
import { clearToken, onTokenCleared, readToken, writeToken } from '../lib/tokenStore';
import { AuthContext } from './AuthContext';
import { clearCachedUser, readCachedUser, readClaims, writeCachedUser } from './session';
import type { AuthProviderProps, AuthSession, AuthUser, TokenResponse } from './types';

const ANON: AuthSession = { status: 'anon', user: null };

// A live token and the identity it was answered with is a whole answer, so the first render gives it instead of asking again.
function initialSession(): AuthSession {
	const claims = readClaims();

	if (claims === null) return ANON;

	const user = readCachedUser(claims);

	return user === null ? { status: 'loading', user: null } : { status: 'authed', user };
}

function AuthProvider({ children }: AuthProviderProps) {
	const [session, setSession] = useState(initialSession);

	// Losing the token is the one way out of `authed`, whoever dropped it: logging out, or a 401 mid-session.
	useEffect(() => onTokenCleared(() => {
		clearCachedUser();
		setSession(ANON);
	}), []);

	useEffect(() => {
		const claims = readClaims();

		if (claims === null) {
			// Absent, malformed or past `exp`: the backend would refuse it, so drop it here rather than spend a request finding out.
			if (readToken() !== null) clearToken();

			return;
		}

		if (readCachedUser(claims) !== null) return;

		let cancelled = false;

		// A token in storage proves nothing; ask the backend who it thinks we are and believe that.
		apiFetch<AuthUser>('/auth/me', { auth: true })
			.then((me) => {
				writeCachedUser(claims, me);

				if (!cancelled) setSession({ status: 'authed', user: me });
			})
			.catch(() => {
				// api.ts already dropped the token if the backend refused it; anything else is the network, and the token may still be good.
				if (!cancelled) setSession(ANON);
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
		const claims = readClaims();

		if (claims !== null) writeCachedUser(claims, me);

		setSession({ status: 'authed', user: me });
	}, []);

	const logout = useCallback(() => {
		clearToken();
	}, []);

	// Renaming yourself does not change the token, so nothing would ask again: the cache the /auth/me answer filled is written here or the drawer shows the old name until `exp`.
	const updateUser = useCallback((user: AuthUser) => {
		const claims = readClaims();

		if (claims !== null) writeCachedUser(claims, user);

		setSession({ status: 'authed', user });
	}, []);

	const value = useMemo(
		() => ({ ...session, login, logout, updateUser }),
		[session, login, logout, updateUser],
	);

	return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export default AuthProvider;
