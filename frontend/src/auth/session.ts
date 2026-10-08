import { readToken } from '@/lib/tokenStore';
import type { AuthClaims, AuthUser, CachedUser } from './types';

// The identity behind a token cannot change while that token lives, so asking again on every page load buys nothing.
// The cost is the backend's one early exit: `/auth/me` is what kills a deleted user's token before `exp`, and a
// cached name outlives the row until the next real call 401s.
const USER_KEY = 'l0808.me';

function parse<T>(raw: string): T | null {
	try {
		return JSON.parse(raw) as T;
	} catch {
		return null;
	}
}

function decodePayload(token: string): unknown {
	const segment = token.split('.')[1];

	if (segment === undefined) return null;

	try {
		// atob returns one character per byte, so anything non-ascii comes back mangled without the decoder.
		const bytes = Uint8Array.from(
			atob(segment.replace(/-/g, '+').replace(/_/g, '/')),
			(character) => character.charCodeAt(0),
		);

		return parse(new TextDecoder().decode(bytes));
	} catch {
		return null;
	}
}

// The signature is never checked here. The backend stays the only verifier; this only skips a request it would refuse.
export function readClaims(): AuthClaims | null {
	const token = readToken();

	if (token === null) return null;

	const payload = decodePayload(token) as Partial<AuthClaims> | null;

	if (payload === null || typeof payload !== 'object') return null;

	const { exp, jti } = payload;

	if (typeof exp !== 'number' || typeof jti !== 'string') return null;

	if (exp * 1000 <= Date.now()) return null;

	return { exp, jti };
}

export function readCachedUser(claims: AuthClaims): AuthUser | null {
	const raw = sessionStorage.getItem(USER_KEY);

	if (raw === null) return null;

	const cached = parse<CachedUser>(raw);

	// An entry belongs to the one token that filled it; a different token must never read it, valid or not. One written before roles existed has no role and is asked for again.
	if (
		cached === null
		|| cached.jti !== claims.jti
		|| typeof cached.user?.username !== 'string'
		|| typeof cached.user.role?.id !== 'number'
	) {
		sessionStorage.removeItem(USER_KEY);

		return null;
	}

	return cached.user;
}

export function writeCachedUser(claims: AuthClaims, user: AuthUser): void {
	const entry: CachedUser = { jti: claims.jti, user };

	sessionStorage.setItem(USER_KEY, JSON.stringify(entry));
}

export function clearCachedUser(): void {
	sessionStorage.removeItem(USER_KEY);
}
