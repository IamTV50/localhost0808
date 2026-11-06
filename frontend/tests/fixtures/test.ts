import { test as base, expect } from '@playwright/test';
import { ApiMock } from './api';
import { admin, type UserListItem } from './data';
import { type Claims, fakeToken, seedToken } from './session';

type Fixtures = {
	api: ApiMock;
	/** Starts the test signed in as `user` (an admin unless given): a token in storage and `/auth/me` answering with them. Resolves to that user, so the same row can answer `/api/users` too. */
	signIn: (user?: UserListItem, claims?: Claims) => Promise<UserListItem>;
};

export const test = base.extend<Fixtures>({
	// Automatic, so a test that mocks nothing still has every /api request caught and counted against it.
	api: [async ({ page }, use) => {
		const api = await ApiMock.attach(page);
		// Every load without a live token asks; with no cookie to trade, that is a 401. A test that wants a session back registers its own, which wins.
		api.fail('post', '/api/auth/refresh', 401, 'invalid or expired token');

		await use(api);

		expect(api.unmocked, 'requests the test did not mock').toEqual([]);
	}, { auto: true }],
	signIn: async ({ page, api }, use) => {
		await use(async (user = admin(), claims = {}) => {
			api.on('get', '/api/auth/me', 200, { id: user.id, username: user.username, role: user.role });
			await seedToken(page, fakeToken(claims));

			return user;
		});
	},
});

export { expect };
