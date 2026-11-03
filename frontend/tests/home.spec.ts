import type { ApiMock } from './fixtures/api';
import { deferred } from './fixtures/api';
import { admin, guest, note, page as listPage, stamp, summary } from './fixtures/data';
import { expect, test } from './fixtures/test';

function steady(api: ApiMock) {
	api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });
	api.on('get', '/api/health/db', 200, { status: 'ok' });
	api.on('get', '/api/notes', 200, listPage([]));
}

test('greets the signed-in user by name and role', async ({ page, api, signIn }) => {
	await signIn(guest({ username: 'gus' }));
	steady(api);

	await page.goto('/home');

	await expect(page.getByRole('heading', { name: 'welcome, gus' })).toBeVisible();
	await expect(page.getByText('role: GUEST')).toBeVisible();
});

test('shows the address the api reports', async ({ page, api, signIn }) => {
	await signIn();
	steady(api);

	await page.goto('/home');

	await expect(page.getByText('connected from 203.0.113.7, still not 127.0.0.1')).toBeVisible();
});

test('says unknown when the address cannot be read', async ({ page, api, signIn }) => {
	await signIn();
	steady(api);
	api.fail('get', '/api/visitor', 500, 'boom');

	await page.goto('/home');

	await expect(page.getByText('connected from unknown')).toBeVisible();
});

test('reports the database up', async ({ page, api, signIn }) => {
	await signIn();
	steady(api);

	await page.goto('/home');

	await expect(page.getByText('db: up')).toBeVisible();
});

test('reports the database down when its health check fails', async ({ page, api, signIn }) => {
	await signIn();
	steady(api);
	api.fail('get', '/api/health/db', 503, 'database unreachable');

	await page.goto('/home');

	await expect(page.getByText('db: down')).toBeVisible();
});

test.describe('session line', () => {
	const now = new Date('2026-06-01T12:00:00Z');
	const seconds = now.getTime() / 1000;

	test.beforeEach(async ({ page }) => {
		await page.clock.install({ time: now });
	});

	test('counts the minutes the token has left', async ({ page, api, signIn }) => {
		await signIn(admin(), { exp: seconds + 30 * 60 + 30 });
		steady(api);

		await page.goto('/home');

		await expect(page.getByText('session ends in 30 min')).toBeVisible();
	});

	test('says under a minute in the last one', async ({ page, api, signIn }) => {
		await signIn(admin(), { exp: seconds + 40 });
		steady(api);

		await page.goto('/home');

		await expect(page.getByText('session ends in under a minute')).toBeVisible();
	});

	test('says it has ended once the token runs out', async ({ page, api, signIn }) => {
		await signIn(admin(), { exp: seconds + 90 });
		steady(api);

		await page.goto('/home');
		await expect(page.getByText('session ends in 1 min')).toBeVisible();

		await page.clock.runFor(31_000);
		await expect(page.getByText('session ends in under a minute')).toBeVisible();

		await page.clock.runFor(60_000);
		await expect(page.getByText('session has ended')).toBeVisible();
	});
});

test.describe('recent notes', () => {
	test('lists the latest five', async ({ page, api, signIn }) => {
		await signIn();
		steady(api);
		const notes = [note({ title: 'groceries', date_last_updated: stamp(30) }), note({ title: 'ideas', date_last_updated: stamp(5) })];
		api.on('get', '/api/notes', 200, listPage(notes.map(summary)));

		await page.goto('/home');

		const recent = page.getByRole('main').getByRole('list');
		await expect(recent.getByRole('link')).toHaveCount(2);
		await expect(recent.getByRole('link', { name: 'groceries 01-01-2026 12:30' })).toBeVisible();
		await expect(recent.getByRole('link', { name: 'ideas 01-01-2026 12:05' })).toBeVisible();
		expect(api.calls('get', '/api/notes')[0].query.get('limit')).toBe('5');
	});

	test('spins until the list arrives', async ({ page, api, signIn }) => {
		await signIn();
		steady(api);
		const gate = deferred();
		api.on('get', '/api/notes', 200, async () => {
			await gate.promise;

			return listPage([]);
		});

		await page.goto('/home');

		await expect(page.getByText('no notes yet')).toHaveCount(0);
		gate.release();
		await expect(page.getByText('no notes yet')).toBeVisible();
	});

	test('says so when there are none', async ({ page, api, signIn }) => {
		await signIn();
		steady(api);

		await page.goto('/home');

		await expect(page.getByText('no notes yet')).toBeVisible();
	});

	test('shows the error when the list fails', async ({ page, api, signIn }) => {
		await signIn();
		steady(api);
		api.fail('get', '/api/notes', 500, 'database unreachable');

		await page.goto('/home');

		await expect(page.getByText('database unreachable')).toBeVisible();
	});

	test('a note opens on the notes page', async ({ page, api, signIn }) => {
		await signIn();
		steady(api);
		const groceries = note({ title: 'groceries', content: 'milk' });
		api.on('get', '/api/notes', 200, listPage([summary(groceries)]));
		api.on('get', '/api/notes/{note_id}', 200, groceries);

		await page.goto('/home');
		await page.getByRole('link', { name: /groceries/ }).click();

		await expect(page).toHaveURL('/notes');
		await expect(page.getByRole('dialog').getByRole('heading', { name: 'groceries' })).toBeVisible();
		await expect.poll(() => api.calls('get', '/api/notes/{note_id}').map((call) => call.params.note_id)).toEqual([groceries.id]);
	});
});
