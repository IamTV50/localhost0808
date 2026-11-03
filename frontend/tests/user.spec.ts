import type { Page } from '@playwright/test';
import { type ApiMock, deferred, Failure } from './fixtures/api';
import { guest, id, page as listPage, type UserSummary } from './fixtures/data';
import { expect, test } from './fixtures/test';

const NEW_PASSWORD = 'correct1!horse';

function answerOwn(api: ApiMock, me: UserSummary) {
	api.on('get', '/api/users/{user_id}', 200, (call) => (call.params.user_id === me.id ? me : new Failure(404, 'user not found')));
}

function mockHome(api: ApiMock) {
	api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });
	api.on('get', '/api/health/db', 200, { status: 'ok' });
	api.on('get', '/api/notes', 200, listPage([]));
}

function fields(page: Page) {
	return {
		username: page.getByPlaceholder('username', { exact: true }),
		current: page.getByPlaceholder('current password'),
		password: page.getByPlaceholder('new password', { exact: true }),
		repeated: page.getByPlaceholder('repeat new password'),
		rename: page.getByRole('button', { name: 'save new username' }),
		change: page.getByRole('button', { name: 'change password' }),
	};
}

test('shows a spinner, then your account', async ({ page, api, signIn }) => {
	const me = guest();
	await signIn(me);
	const gate = deferred();
	api.on('get', '/api/users/{user_id}', 200, async () => {
		await gate.promise;

		return me;
	});

	await page.goto(`/user/${me.id}`);

	await expect(page.getByRole('main').locator('.animate-spinner')).toBeVisible();
	gate.release();
	await expect(page.getByRole('heading', { name: 'gus' })).toBeVisible();
	await expect(page.getByText('created 01-01-2026 12:00')).toBeVisible();
	await expect(fields(page).username).toHaveValue('gus');
	expect(api.calls('get', '/api/users/{user_id}').map((call) => call.params.user_id)).toEqual([me.id]);
});

test('somebody else\'s id reads as a 404, and cd / goes home', async ({ page, api, signIn }) => {
	const me = guest();
	await signIn(me);
	answerOwn(api, me);
	mockHome(api);

	await page.goto(`/user/${id()}`);

	await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
	await expect(page.getByText('there is no such user.')).toBeVisible();
	await expect(page.getByText('or there is, and it is not yours.')).toBeVisible();
	await page.getByRole('link', { name: 'cd /' }).click();

	await expect(page).toHaveURL('/home');
	await expect(page.getByRole('heading', { name: 'welcome, gus' })).toBeVisible();
});

test('an id that is not a uuid reads as a 404 too', async ({ page, api, signIn }) => {
	await signIn(guest());
	api.fail('get', '/api/users/{user_id}', 422, 'invalid request');

	await page.goto('/user/not-a-uuid');

	await expect(page.getByText('there is no such user.')).toBeVisible();
});

test('any other failure shows what the api said', async ({ page, api, signIn }) => {
	const me = guest();
	await signIn(me);
	api.fail('get', '/api/users/{user_id}', 503, 'database unreachable');

	await page.goto(`/user/${me.id}`);

	await expect(page.getByText('database unreachable')).toBeVisible();
	await expect(page.getByText('there is no such user.')).toBeHidden();
});

test('a username is checked before it can be saved', async ({ page, api, signIn }) => {
	const me = guest();
	await signIn(me);
	answerOwn(api, me);

	await page.goto(`/user/${me.id}`);

	const { username, rename } = fields(page);
	await expect(rename).toBeDisabled();

	await username.fill('ab');
	await expect(page.getByText('a username is at least 3 characters.')).toBeVisible();
	await expect(rename).toBeDisabled();

	await username.fill('no spaces!');
	await expect(page.getByText('letters, numbers, dot, dash and underscore only.')).toBeVisible();
	await expect(rename).toBeDisabled();

	await username.fill('  gus  ');
	await expect(rename).toBeDisabled();

	await username.fill('gus.new');
	await expect(rename).toBeEnabled();
});

test('a rename asks first, saves the trimmed name, and the session follows', async ({ page, api, signIn }) => {
	const me = guest();
	await signIn(me);
	answerOwn(api, me);
	mockHome(api);
	api.on('patch', '/api/users/{user_id}', 200, (call) => ({ ...me, username: call.body.username }));

	await page.goto(`/user/${me.id}`);

	const { username, rename } = fields(page);
	await username.fill('  gustav  ');
	await rename.click();

	const alert = page.getByRole('alertdialog');
	await expect(alert.getByRole('heading', { name: 'save new username' })).toBeVisible();
	await expect(alert).toContainText('gus becomes gustav.');
	await alert.getByRole('button', { name: 'save' }).click();

	await expect(page.getByText('username saved.')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'gustav' })).toBeVisible();
	await expect(rename).toBeDisabled();
	const patches = api.calls('patch', '/api/users/{user_id}');
	expect(patches.map((call) => call.params.user_id)).toEqual([me.id]);
	expect(patches.map((call) => call.body)).toEqual([{ username: 'gustav' }]);

	await page.getByRole('button', { name: 'open navigation' }).click();
	await page.getByRole('navigation').getByRole('link', { name: 'home', exact: true }).click();

	await expect(page.getByRole('heading', { name: 'welcome, gustav' })).toBeVisible();
	expect(api.calls('get', '/api/auth/me')).toHaveLength(1);
});

test('cancelling the rename sends nothing', async ({ page, api, signIn }) => {
	const me = guest();
	await signIn(me);
	answerOwn(api, me);

	await page.goto(`/user/${me.id}`);
	await fields(page).username.fill('gustav');
	await fields(page).rename.click();
	await page.getByRole('alertdialog').getByRole('button', { name: 'cancel' }).click();

	await expect(page.getByRole('alertdialog')).toBeHidden();
	await expect(page.getByRole('heading', { name: 'gus' })).toBeVisible();
	expect(api.calls('patch', '/api/users/{user_id}')).toHaveLength(0);
});

test('a refused rename says why beside the field', async ({ page, api, signIn }) => {
	const me = guest();
	await signIn(me);
	answerOwn(api, me);
	api.fail('patch', '/api/users/{user_id}', 409, 'username already taken');

	await page.goto(`/user/${me.id}`);
	await fields(page).username.fill('taken');
	await fields(page).rename.click();
	await page.getByRole('alertdialog').getByRole('button', { name: 'save' }).click();

	await expect(page.getByText('username already taken')).toBeVisible();
	await expect(page.getByRole('heading', { name: 'gus' })).toBeVisible();
});

test('a new password needs a number, a special character and a match', async ({ page, api, signIn }) => {
	const me = guest();
	await signIn(me);
	answerOwn(api, me);

	await page.goto(`/user/${me.id}`);

	const { current, password, repeated, change } = fields(page);
	await current.fill('old password');
	await expect(change).toBeDisabled();

	await password.fill('short');
	await expect(page.getByText('a password is at least 8 characters.')).toBeVisible();

	await password.fill('longenough');
	await expect(page.getByText('a password needs a number.')).toBeVisible();

	await password.fill('longenough1');
	await expect(page.getByText(/^a password needs one of /)).toBeVisible();

	await password.fill(NEW_PASSWORD);
	await expect(page.getByText(/^a password/)).toBeHidden();

	await repeated.fill(`${NEW_PASSWORD}x`);
	await expect(page.getByText('the two passwords are not the same.')).toBeVisible();
	await expect(change).toBeDisabled();

	await repeated.fill(NEW_PASSWORD);
	await expect(page.getByText('the two passwords are not the same.')).toBeHidden();
	await expect(change).toBeEnabled();

	await current.fill('short');
	await expect(change).toBeDisabled();
});

test('a password change asks first, sends both passwords, and clears the fields', async ({ page, api, signIn }) => {
	const me = guest();
	await signIn(me);
	answerOwn(api, me);
	api.on('patch', '/api/users/{user_id}/password', 204);

	await page.goto(`/user/${me.id}`);

	const { current, password, repeated, change } = fields(page);
	await current.fill('old password');
	await password.fill(NEW_PASSWORD);
	await repeated.fill(NEW_PASSWORD);
	await change.click();

	const alert = page.getByRole('alertdialog');
	await expect(alert.getByRole('heading', { name: 'change password' })).toBeVisible();
	await alert.getByRole('button', { name: 'confirm' }).click();

	await expect(page.getByText('password changed.')).toBeVisible();
	await expect(current).toHaveValue('');
	await expect(password).toHaveValue('');
	await expect(repeated).toHaveValue('');
	const changes = api.calls('patch', '/api/users/{user_id}/password');
	expect(changes.map((call) => call.params.user_id)).toEqual([me.id]);
	expect(changes.map((call) => call.body)).toEqual([{ current_password: 'old password', new_password: NEW_PASSWORD }]);
});

test('a refused password change keeps the fields and says why', async ({ page, api, signIn }) => {
	const me = guest();
	await signIn(me);
	answerOwn(api, me);
	api.fail('patch', '/api/users/{user_id}/password', 400, 'current password is wrong');

	await page.goto(`/user/${me.id}`);

	const { current, password, repeated, change } = fields(page);
	await current.fill('not my password');
	await password.fill(NEW_PASSWORD);
	await repeated.fill(NEW_PASSWORD);
	await change.click();
	await page.getByRole('alertdialog').getByRole('button', { name: 'confirm' }).click();

	await expect(page.getByText('current password is wrong')).toBeVisible();
	await expect(current).toHaveValue('not my password');
});
