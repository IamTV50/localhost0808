// The only file that names a storage API, so moving the token to memory later is an edit to these three.
const TOKEN_KEY = 'l0808.token';

export function readToken(): string | null {
	return sessionStorage.getItem(TOKEN_KEY);
}

export function writeToken(token: string): void {
	sessionStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
	sessionStorage.removeItem(TOKEN_KEY);
}
