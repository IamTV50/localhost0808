import { test as base, expect } from '@playwright/test';
import { ApiMock } from './api';
import { admin, type UserRead } from './data';
import { type Claims, fakeToken, seedToken } from './session';

type Fixtures = {
	api: ApiMock;
	/** Starts the test signed in as `user` (an admin unless given): a token in storage and `/auth/me` answering with them. Resolves to that user. */
	signIn: (user?: UserRead, claims?: Claims) => Promise<UserRead>;
};

export const test = base.extend<Fixtures>({
	// Automatic, so a test that mocks nothing still has every /api request caught and counted against it.
	api: [async ({ page }, use) => {
		const api = await ApiMock.attach(page);

		await use(api);

		expect(api.unmocked, 'requests the test did not mock').toEqual([]);
	}, { auto: true }],
	signIn: async ({ page, api }, use) => {
		await use(async (user = admin(), claims = {}) => {
			api.on('get', '/api/auth/me', 200, user);
			await seedToken(page, fakeToken(claims));

			return user;
		});
	},
});

export { expect };
