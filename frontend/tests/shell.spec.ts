import type { Locator, Page } from '@playwright/test';
import { type ApiMock, Failure } from './fixtures/api';
import { admin, guest, listPage, note, ROLES } from './fixtures/data';
import { fakeToken, readToken } from './fixtures/session';
import { expect, test } from './fixtures/test';

function home(api: ApiMock) {
	api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });
	api.on('get', '/api/health/db', 200, { status: 'ok' });
	api.on('get', '/api/notes', 200, listPage([]));
}

const RENEWED = fakeToken({ jti: 'renewed' });

function renews(api: ApiMock) {
	api.on('post', '/api/auth/refresh', 200, { access_token: RENEWED, token_type: 'bearer', expires_in: 900 });
}

/** Whether a request carried the renewed token: a reply refuses any other, the way the backend refuses one past `exp`. */
function renewed(call: { request: { headers(): Record<string, string> } }): boolean {
	return call.request.headers().authorization === `Bearer ${RENEWED}`;
}

const EXPIRED = new Failure(401, 'invalid or expired token');

function toggle(page: Page) {
	return page.getByRole('banner').getByRole('button', { name: /navigation/ });
}

function drawer(page: Page) {
	return page.getByRole('complementary');
}

test.describe('guards', () => {
	test('a visitor with no session is sent to login', async ({ page, api }) => {
		await page.goto('/home');

		await expect(page).toHaveURL('/login');
		expect(api.calls('post', '/api/auth/refresh')).toHaveLength(1);
	});

	test('a new tab with no token signs in from the cookie', async ({ page, api }) => {
		renews(api);
		api.on('get', '/api/auth/me', 200, admin());
		home(api);

		await page.goto('/home');

		await expect(page.getByText('welcome, ada')).toBeVisible();
		expect(await readToken(page)).toBe(RENEWED);
		expect(api.calls('post', '/api/auth/refresh')).toHaveLength(1);
	});

	test('an expired token the refresh refuses is no session', async ({ page, api, signIn }) => {
		await signIn(undefined, { exp: Math.floor(Date.now() / 1000) - 60 });
		api.fail('post', '/api/auth/refresh', 401, 'invalid or expired token');

		await page.goto('/home');

		await expect(page).toHaveURL('/login');
		expect(await readToken(page)).toBeNull();
	});

	test('an expired token is renewed on load, so a reload stays signed in', async ({ page, api, signIn }) => {
		await signIn(undefined, { exp: Math.floor(Date.now() / 1000) - 60 });
		renews(api);
		home(api);

		await page.goto('/home');

		await expect(page.getByText('welcome, ada')).toBeVisible();
		expect(await readToken(page)).toBe(RENEWED);
		expect(api.calls('post', '/api/auth/refresh')).toHaveLength(1);
		expect(api.calls('get', '/api/auth/me').map((call) => call.request.headers().authorization)).toEqual([`Bearer ${RENEWED}`]);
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

	test('a 401 the refresh cannot fix signs out', async ({ page, api, signIn }) => {
		await signIn();
		api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });
		api.on('get', '/api/health/db', 200, { status: 'ok' });
		api.fail('get', '/api/notes', 401, 'invalid or expired token');
		api.fail('post', '/api/auth/refresh', 401, 'invalid or expired token');

		await page.goto('/home');

		await expect(page).toHaveURL('/login');
		expect(await readToken(page)).toBeNull();
		expect(api.calls('post', '/api/auth/refresh')).toHaveLength(1);
		expect(api.calls('get', '/api/notes')).toHaveLength(1);
	});

	test('a 401 is refreshed once and the request sent again', async ({ page, api, signIn }) => {
		const exp = Math.floor(Date.now() / 1000) + 3600;
		await signIn(undefined, { exp });
		home(api);
		renews(api);
		api.on('get', '/api/notes', 200, (call) => renewed(call) ? listPage([]) : EXPIRED);

		await page.goto('/home');

		await expect(page.getByText('welcome, ada')).toBeVisible();
		await expect.poll(() => api.calls('get', '/api/notes').map((call) => call.request.headers().authorization)).toEqual([
			`Bearer ${fakeToken({ exp })}`,
			`Bearer ${RENEWED}`,
		]);
		expect(api.calls('post', '/api/auth/refresh')).toHaveLength(1);
		expect(await readToken(page)).toBe(RENEWED);
		await expect(page).toHaveURL('/home');
	});

	test('requests that 401 together share one refresh', async ({ page, api, signIn }) => {
		await signIn();
		renews(api);
		api.on('get', '/api/users', 200, (call) => renewed(call) ? listPage([admin()]) : EXPIRED);
		api.on('get', '/api/roles', 200, (call) => renewed(call) ? [ROLES.admin, ROLES.guest] : EXPIRED);

		await page.goto('/admin/users');

		await expect(page.getByRole('cell', { name: 'ada', exact: true })).toBeVisible();
		await expect.poll(() => api.calls('get', '/api/roles')).toHaveLength(2);
		expect(api.calls('get', '/api/users')).toHaveLength(2);
		expect(api.calls('post', '/api/auth/refresh')).toHaveLength(1);
	});

	test('a request body is sent again whole after a refresh', async ({ page, api, signIn }) => {
		await signIn();
		renews(api);
		api.on('get', '/api/notes', 200, listPage([]));
		api.on('post', '/api/notes', 201, (call) => renewed(call) ? note({ title: 'fresh', content: 'body' }) : EXPIRED);

		await page.goto('/notes');
		await page.getByRole('button', { name: 'new note' }).click();
		const dialog = page.getByRole('dialog');
		await dialog.getByLabel('note title').fill('fresh');
		await dialog.getByLabel('note content').fill('body');
		await dialog.getByRole('button', { name: 'save' }).click();

		await expect.poll(() => api.calls('post', '/api/notes').map((call) => call.body)).toEqual([
			{ title: 'fresh', content: 'body' },
			{ title: 'fresh', content: 'body' },
		]);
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

test.describe('header', () => {
	function banner(page: Page) {
		return page.getByRole('banner');
	}

	test('the home button goes home from any page', async ({ page, api, signIn }) => {
		await signIn();
		home(api);

		await page.goto('/notes');
		await expect(banner(page).getByRole('navigation', { name: 'breadcrumb' })).toContainText('notes');
		await banner(page).getByRole('link', { name: 'home' }).click();

		await expect(page).toHaveURL('/home');
		await expect(page.getByText('welcome, ada')).toBeVisible();
	});

	test('on home the breadcrumb and its divider are gone', async ({ page, api, signIn }) => {
		await signIn();
		home(api);

		await page.goto('/home');
		await expect(banner(page).getByRole('link', { name: 'home' })).toBeVisible();
		await expect(banner(page).getByRole('navigation', { name: 'breadcrumb' })).toHaveCount(0);
		await expect(banner(page).locator('[data-slot="separator"]')).toHaveCount(0);

		await page.goto('/notes');
		await expect(banner(page).locator('[data-slot="separator"]')).toHaveCount(1);
	});
});

test('below 400px a dialog holds its width and its overlay scrolls instead', async ({ page, api, signIn }) => {
	await signIn();
	api.on('get', '/api/notes', 200, listPage([]));
	await page.setViewportSize({ width: 360, height: 700 });

	await page.goto('/notes');
	await page.getByRole('button', { name: 'new note' }).click();
	const dialog = page.getByRole('dialog');
	await expectHeld(dialog);

	await dialog.getByLabel('note title').fill('half done');
	await dialog.getByRole('button', { name: 'close' }).click();
	await expectHeld(page.getByRole('alertdialog'));
});

async function expectHeld(opened: Locator) {
	await expect(opened).toBeVisible();
	const box = await opened.boundingBox();
	expect(box?.width).toBeGreaterThanOrEqual(368);
	expect(box?.x).toBeGreaterThanOrEqual(0);
}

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
	api.on('get', '/api/users/{user_id}/sessions', 200, []);

	await page.goto('/home');
	await toggle(page).click();
	await drawer(page).getByRole('link', { name: 'your account' }).click();

	await expect(page).toHaveURL(`/user/${me.id}`);
	await expect.poll(() => api.calls('get', '/api/users/{user_id}').map((call) => call.params.user_id)).toEqual([me.id]);
});

test('log out drops the session and clears the refresh cookie', async ({ page, api, signIn }) => {
	await signIn();
	home(api);
	api.on('post', '/api/auth/logout', 204);

	await page.goto('/home');
	await toggle(page).click();
	await drawer(page).getByRole('button', { name: 'log out' }).click();

	await expect.poll(() => readToken(page)).toBeNull();
	await expect.poll(() => api.calls('post', '/api/auth/logout')).toHaveLength(1);

	await page.goto('/home');
	await expect(page).toHaveURL('/login');
});

test('log out goes to the index', async ({ page, api, signIn }) => {
	test.fail(true, 'it lands on /login: RequireAuth redirects on the cleared session before the sidebar navigates to /');
	await signIn();
	home(api);
	api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });
	api.on('post', '/api/auth/logout', 204);

	await page.goto('/home');
	await toggle(page).click();
	await drawer(page).getByRole('button', { name: 'log out' }).click();

	await expect(page).toHaveURL('/', { timeout: 2000 });
});
