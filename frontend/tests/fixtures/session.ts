import type { Page } from '@playwright/test';

const TOKEN_KEY = 'l0808.token';
const SEEDED_KEY = 'e2e.seeded';

export type Claims = {
	/** Seconds since the epoch; an hour from now unless given. */
	exp?: number;
	jti?: string;
};

function encode(value: object): string {
	return Buffer.from(JSON.stringify(value)).toString('base64url');
}

/** A token the frontend accepts: it reads `exp` and `jti` and never checks the signature, which only the backend can. */
export function fakeToken({ exp = Math.floor(Date.now() / 1000) + 3600, jti = 'e2e-token' }: Claims = {}): string {
	return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: 'e2e', exp, jti })}.signature`;
}

/** Puts a token in sessionStorage before the app loads. Once per tab, so a reload or a logout inside the test is not undone by the next navigation. */
export async function seedToken(page: Page, token: string): Promise<void> {
	await page.addInitScript(({ tokenKey, seededKey, value }) => {
		if (sessionStorage.getItem(seededKey) !== null) return;

		sessionStorage.setItem(seededKey, '1');
		sessionStorage.setItem(tokenKey, value);
	}, { tokenKey: TOKEN_KEY, seededKey: SEEDED_KEY, value: token });
}

export async function readToken(page: Page): Promise<string | null> {
	return page.evaluate((key) => sessionStorage.getItem(key), TOKEN_KEY);
}
