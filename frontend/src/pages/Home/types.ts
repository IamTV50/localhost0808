export type DbState = 'checking' | 'up' | 'down';

export type SessionLineProps = {
	/** The token's `exp` claim, in seconds. */
	exp: number;
};
