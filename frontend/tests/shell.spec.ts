import type { Page } from '@playwright/test';
import type { ApiMock } from './fixtures/api';
import { admin, guest, page as listPage } from './fixtures/data';
import { readToken } from './fixtures/session';
import { expect, test } from './fixtures/test';

function home(api: ApiMock) {
	api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });
	api.on('get', '/api/health/db', 200, { status: 'ok' });
	api.on('get', '/api/notes', 200, listPage([]));
}

function toggle(page: Page) {
	return page.getByRole('banner').getByRole('button', { name: /navigation/ });
}

function drawer(page: Page) {
	return page.getByRole('complementary');
}

test.describe('guards', () => {
	test('a visitor with no session is sent to login', async ({ page }) => {
		await page.goto('/home');

		await expect(page).toHaveURL('/login');
	});

	test('an expired token counts as no session', async ({ page, signIn }) => {
		await signIn(undefined, { exp: Math.floor(Date.now() / 1000) - 60 });

		await page.goto('/home');

		await expect(page).toHaveURL('/login');
	});

	test('a guest is kept out of the admin pages', async ({ page, api, signIn }) => {
		await signIn(guest());
		home(api);

		await page.goto('/admin/users');

		await expect(page).toHaveURL('/home');
	});

	test('/user and /admin are redirects to home', async ({ page, api, signIn }) => {
		await signIn();
		home(api);

		await page.goto('/user');
		await expect(page).toHaveURL('/home');

		await page.goto('/admin');
		await expect(page).toHaveURL('/home');
	});

	test('a 401 from any request signs out', async ({ page, api, signIn }) => {
		await signIn();
		api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });
		api.on('get', '/api/health/db', 200, { status: 'ok' });
		api.fail('get', '/api/notes', 401, 'invalid or expired token');

		await page.goto('/home');

		await expect(page).toHaveURL('/login');
		expect(await readToken(page)).toBeNull();
	});
});

test.describe('nav drawer', () => {
	test.beforeEach(async ({ page, api, signIn }) => {
		await signIn();
		home(api);
		await page.goto('/home');
		await expect(page.getByText('welcome, ada')).toBeVisible();
	});

	test('the toggle opens and closes it', async ({ page }) => {
		await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
		await expect(drawer(page)).toHaveCount(0);

		await toggle(page).click();
		await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
		await expect(drawer(page)).toBeVisible();

		await toggle(page).click();
		await expect(drawer(page)).toHaveCount(0);
	});

	test('escape closes it', async ({ page }) => {
		await toggle(page).click();
		await expect(drawer(page)).toBeVisible();

		await page.keyboard.press('Escape');

		await expect(drawer(page)).toHaveCount(0);
	});

	test('clicking beside it closes it', async ({ page }) => {
		const viewport = page.viewportSize();
		test.skip(viewport !== null && viewport.width < 768, 'below 768px the drawer covers the whole row, so there is nothing beside it');

		await toggle(page).click();
		await expect(drawer(page)).toBeVisible();

		await page.mouse.click(viewport!.width - 20, viewport!.height - 20);

		await expect(drawer(page)).toHaveCount(0);
	});

	test('picking an entry goes there and closes it', async ({ page }) => {
		await toggle(page).click();
		await drawer(page).getByRole('link', { name: 'notes' }).click();

		await expect(page).toHaveURL('/notes');
		await expect(drawer(page)).toHaveCount(0);
	});

	test('an admin sees the admin group, open', async ({ page }) => {
		await toggle(page).click();

		await expect(drawer(page).getByRole('button', { name: 'admin' })).toBeVisible();
		await expect(drawer(page).getByRole('link', { name: 'users' })).toBeVisible();
	});

	test('the series group opens to show its page', async ({ page }) => {
		await toggle(page).click();
		await expect(drawer(page).getByRole('link', { name: 'series' })).toBeHidden();

		await drawer(page).getByRole('button', { name: 'movies/series tracker' }).click();

		await expect(drawer(page).getByRole('link', { name: 'series' })).toBeVisible();
	});
});

test('a guest sees no admin group', async ({ page, api, signIn }) => {
	await signIn(guest());
	home(api);

	await page.goto('/home');
	await toggle(page).click();

	await expect(drawer(page).getByRole('link', { name: 'home' })).toBeVisible();
	await expect(drawer(page).getByRole('button', { name: 'admin' })).toHaveCount(0);
});

test('your account is your own user page', async ({ page, api, signIn }) => {
	const me = admin();
	await signIn(me);
	home(api);
	api.on('get', '/api/users/{user_id}', 200, me);

	await page.goto('/home');
	await toggle(page).click();
	await drawer(page).getByRole('link', { name: 'your account' }).click();

	await expect(page).toHaveURL(`/user/${me.id}`);
	await expect.poll(() => api.calls('get', '/api/users/{user_id}').map((call) => call.params.user_id)).toEqual([me.id]);
});

test('log out drops the session', async ({ page, api, signIn }) => {
	await signIn();
	home(api);

	await page.goto('/home');
	await toggle(page).click();
	await drawer(page).getByRole('button', { name: 'log out' }).click();

	await expect.poll(() => readToken(page)).toBeNull();

	await page.goto('/home');
	await expect(page).toHaveURL('/login');
});

test('log out goes to the index', async ({ page, api, signIn }) => {
	test.fail(true, 'it lands on /login: RequireAuth redirects on the cleared session before the sidebar navigates to /');
	await signIn();
	home(api);
	api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });

	await page.goto('/home');
	await toggle(page).click();
	await drawer(page).getByRole('button', { name: 'log out' }).click();

	await expect(page).toHaveURL('/', { timeout: 2000 });
});
