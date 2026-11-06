import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, logoutSession, refreshSession, unwrap } from '@/lib/api';
import { clearToken, onTokenCleared, writeToken } from '@/lib/tokenStore';
import { AuthContext } from './AuthContext';
import { clearCachedUser, readCachedUser, readClaims, writeCachedUser } from './session';
import type { AuthProviderProps, AuthSession, AuthUser } from './types';

const ANON: AuthSession = { status: 'anon', user: null };
const LOADING: AuthSession = { status: 'loading', user: null };

// A live token and the identity it was answered with is a whole answer, so the first render gives it instead of asking again.
function initialSession(): AuthSession {
	const claims = readClaims();
	// No token, or a dead one, can still be traded for a live one through the cookie, so it waits rather than sending someone signed in to login.
	const user = claims === null ? null : readCachedUser(claims);

	return user === null ? LOADING : { status: 'authed', user };
}

// Null when the first render already had it right.
async function resumeSession(): Promise<AuthSession | null> {
	// Absent, past `exp` or malformed: the refresh cookie may still trade for a new one, which is what keeps a reload, and a new tab, signed in.
	if (readClaims() === null && !(await refreshSession())) return ANON;

	const claims = readClaims();

	if (claims === null) return ANON;

	if (readCachedUser(claims) !== null) return null;

	// A token in storage proves nothing; ask the backend who it thinks we are and believe that.
	const me = await unwrap(api.GET('/api/auth/me'));
	writeCachedUser(claims, me);

	return { status: 'authed', user: me };
}

function AuthProvider({ children }: AuthProviderProps) {
	const [session, setSession] = useState(initialSession);

	// Losing the token is the one way out of `authed`, whoever dropped it: logging out, or a refused refresh mid-session.
	useEffect(() => onTokenCleared(() => {
		clearCachedUser();
		setSession(ANON);
	}), []);

	useEffect(() => {
		let cancelled = false;

		resumeSession()
			.then((next) => {
				if (!cancelled && next !== null) setSession(next);
			})
			.catch(() => {
				// api.ts already dropped the token if the backend refused it; anything else is the network, and the token may still be good.
				if (!cancelled) setSession(ANON);
			});

		return () => {
			cancelled = true;
		};
	}, []);

	const login = useCallback(async (username: string, password: string, remember: boolean) => {
		const token = await unwrap(api.POST('/api/auth/login', { body: { username, password, remember } }));

		writeToken(token.access_token);

		const me = await unwrap(api.GET('/api/auth/me'));
		const claims = readClaims();

		if (claims !== null) writeCachedUser(claims, me);

		setSession({ status: 'authed', user: me });
	}, []);

	const logout = useCallback(() => {
		logoutSession();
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
