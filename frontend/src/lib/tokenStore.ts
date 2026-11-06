// The only file that names a storage API for the token, so moving it to memory later is an edit to this one and to auth/session.ts.
const TOKEN_KEY = 'l0808.token';

type Listener = () => void;

const listeners = new Set<Listener>();

export function readToken(): string | null {
	return sessionStorage.getItem(TOKEN_KEY);
}

export function writeToken(token: string): void {
	sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
	sessionStorage.removeItem(TOKEN_KEY);

	for (const listener of listeners) listener();
}

// A refused refresh clears the token from outside React; this is how the auth state gets to hear about it.
export function onTokenCleared(listener: Listener): () => void {
	listeners.add(listener);

	return () => {
		listeners.delete(listener);
	};
}
