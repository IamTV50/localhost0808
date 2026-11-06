import { deferred } from './fixtures/api';
import { admin, listPage } from './fixtures/data';
import { fakeToken } from './fixtures/session';
import { expect, test } from './fixtures/test';
import type { ApiMock } from './fixtures/api';
import type { Page } from '@playwright/test';

function form(page: Page) {
	return {
		username: page.getByPlaceholder('username'),
		password: page.getByPlaceholder('password'),
		submit: page.getByRole('button', { name: 'log in' }),
	};
}

function home(api: ApiMock) {
	api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });
	api.on('get', '/api/health/db', 200, { status: 'ok' });
	api.on('get', '/api/notes', 200, listPage([]));
}

function accepts(api: ApiMock, user = admin()) {
	api.on('post', '/api/auth/login', 200, { access_token: fakeToken(), token_type: 'bearer', expires_in: 900 });
	api.on('get', '/api/auth/me', 200, user);

	return user;
}

test('log in stays disabled until both fields are long enough', async ({ page }) => {
	await page.goto('/login');
	const { username, password, submit } = form(page);

	await expect(submit).toBeDisabled();

	await username.fill('ab');
	await password.fill('longenough');
	await expect(submit).toBeDisabled();

	await username.fill('abc');
	await password.fill('short');
	await expect(submit).toBeDisabled();

	await password.fill('12345678');
	await expect(submit).toBeEnabled();
});

test('the eye shows and hides the password', async ({ page }) => {
	await page.goto('/login');
	const { password } = form(page);

	await expect(password).toHaveAttribute('type', 'password');

	await page.getByRole('button', { name: 'show password' }).click();
	await expect(password).toHaveAttribute('type', 'text');
	await expect(page.getByRole('button', { name: 'hide password' })).toHaveAttribute('aria-pressed', 'true');

	await page.getByRole('button', { name: 'hide password' }).click();
	await expect(password).toHaveAttribute('type', 'password');
});

test('a good login lands on home', async ({ page, api }) => {
	const user = accepts(api);
	home(api);

	await page.goto('/login');
	const { username, password, submit } = form(page);
	await username.fill('ada');
	await password.fill('correct horse');
	await submit.click();

	await expect(page).toHaveURL('/home');
	await expect(page.getByText(`welcome, ${user.username}`)).toBeVisible();
	expect(api.calls('post', '/api/auth/login')[0].body).toEqual({ username: 'ada', password: 'correct horse', remember: false });
});

test('remember me asks for a thirty-day session', async ({ page, api }) => {
	accepts(api);
	home(api);

	await page.goto('/login');
	const { username, password, submit } = form(page);
	await username.fill('ada');
	await password.fill('correct horse');
	await page.getByLabel('remember me for 30 days').check();
	await submit.click();

	await expect(page).toHaveURL('/home');
	expect(api.calls('post', '/api/auth/login')[0].body).toEqual({ username: 'ada', password: 'correct horse', remember: true });
});

test('a login sent from a guarded page goes back to it', async ({ page, api }) => {
	accepts(api);
	home(api);

	await page.goto('/notes');
	await expect(page).toHaveURL('/login');

	const { username, password, submit } = form(page);
	await username.fill('ada');
	await password.fill('correct horse');
	await submit.click();

	await expect(page).toHaveURL('/notes');
});

test('the button spins while the login is in flight', async ({ page, api }) => {
	const gate = deferred();
	api.on('post', '/api/auth/login', 200, async () => {
		await gate.promise;

		return { access_token: fakeToken(), token_type: 'bearer', expires_in: 900 };
	});
	api.on('get', '/api/auth/me', 200, admin());
	home(api);

	await page.goto('/login');
	const { username, password } = form(page);
	await username.fill('ada');
	await password.fill('correct horse');
	await page.getByRole('button', { name: 'log in' }).click();

	await expect(page.getByRole('button', { name: 'log in' })).toHaveCount(0);
	await expect(username).toBeDisabled();
	await expect(password).toBeDisabled();

	gate.release();
	await expect(page).toHaveURL('/home');
});

test('wrong credentials clear the password and keep the username', async ({ page, api }) => {
	api.fail('post', '/api/auth/login', 401, 'invalid username or password');

	await page.goto('/login');
	const { username, password, submit } = form(page);
	await username.fill('ada');
	await password.fill('wrong password');
	await submit.click();

	await expect(page.getByText('invalid username or password')).toBeVisible();
	await expect(password).toHaveValue('');
	await expect(username).toHaveValue('ada');
});

test('too many attempts says so and keeps the password', async ({ page, api }) => {
	api.fail('post', '/api/auth/login', 429, 'too many attempts, try again later');

	await page.goto('/login');
	const { username, password, submit } = form(page);
	await username.fill('ada');
	await password.fill('correct horse');
	await submit.click();

	await expect(page.getByText('too many attempts, try again later')).toBeVisible();
	await expect(password).toHaveValue('correct horse');
});

test('a validation error reads as an invalid request', async ({ page }) => {
	// The fixture's fail() only sends a string detail; a 422 carries an array, so this one is answered by hand.
	await page.route('**/api/auth/login', (route) => route.fulfill({
		status: 422,
		json: { detail: [{ loc: ['body', 'username'], msg: 'field required', type: 'missing' }] },
	}));

	await page.goto('/login');
	const { username, password, submit } = form(page);
	await username.fill('ada');
	await password.fill('correct horse');
	await submit.click();

	await expect(page.getByText('invalid request')).toBeVisible();
});

test('an unreachable api reads as a server error', async ({ page }) => {
	await page.route('**/api/auth/login', (route) => route.abort());

	await page.goto('/login');
	const { username, password, submit } = form(page);
	await username.fill('ada');
	await password.fill('correct horse');
	await submit.click();

	await expect(page.getByText('server error')).toBeVisible();
});

test('a signed-in visitor is sent on to home', async ({ page, signIn, api }) => {
	await signIn();
	home(api);

	await page.goto('/login');

	await expect(page).toHaveURL('/home');
});

test('back goes to the index', async ({ page, api }) => {
	api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });

	await page.goto('/login');
	await page.getByRole('link', { name: 'back' }).click();

	await expect(page).toHaveURL('/');
});
