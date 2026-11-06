import { onTokenCleared } from './tokenStore';

// When the session ends, as the backend last said in `X-Session-Expires`. The access token's own `exp` is not it: that token is replaced long before the session ends, and only on a 401.
const SESSION_END_KEY = 'l0808.session-end';
const HEADER = 'X-Session-Expires';

type Listener = () => void;

const listeners = new Set<Listener>();

function notify(): void {
	for (const listener of listeners) listener();
}

/** Milliseconds since the epoch, or null when no answer has said yet. */
export function readSessionEnd(): number | null {
	const raw = sessionStorage.getItem(SESSION_END_KEY);
	const end = raw === null ? Number.NaN : Date.parse(raw);

	return Number.isNaN(end) ? null : end;
}

/** Keeps what an api answer says about the session's end, when it says anything. */
export function noteSessionEnd(response: Response): void {
	const announced = response.headers.get(HEADER);

	if (announced === null || announced === sessionStorage.getItem(SESSION_END_KEY)) return;

	sessionStorage.setItem(SESSION_END_KEY, announced);
	notify();
}

export function onSessionEndChanged(listener: Listener): () => void {
	listeners.add(listener);

	return () => {
		listeners.delete(listener);
	};
}

onTokenCleared(() => {
	sessionStorage.removeItem(SESSION_END_KEY);
	notify();
});
