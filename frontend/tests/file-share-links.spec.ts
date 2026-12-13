import type { Page } from '@playwright/test';
import { type ApiMock, deferred } from './fixtures/api';
import { share, shareConfig, sharePreview, type ShareRead } from './fixtures/data';
import { expect, test } from './fixtures/test';

const LINKS = '/file-share/links';
const BROKEN = 'data:image/png;base64,AAAA';

async function visit(page: Page, api: ApiMock, shares: ShareRead[]) {
	api.on('get', '/api/shares/config', 200, shareConfig());
	api.on('get', '/api/shares', 200, shares);
	await page.goto(LINKS);
	await expect(page.getByRole('heading', { name: 'my links' })).toBeVisible();
}

const row = (page: Page, filename: string) => page.getByRole('row').filter({ hasText: filename });

async function preview(page: Page, filename: string) {
	await page.getByRole('button', { name: `preview ${filename}` }).click();
	const dialog = page.getByRole('dialog', { name: filename });
	await expect(dialog).toBeVisible();

	return dialog;
}

test.beforeEach(async ({ signIn }) => {
	await signIn();
});

test('says so when the server has no storage, and asks for nothing else', async ({ page, api }) => {
	api.on('get', '/api/shares/config', 200, shareConfig({ available: false }));

	await page.goto(LINKS);

	await expect(page.getByRole('alert')).toContainText('this server has no storage set up.');
	await expect(page.getByRole('link', { name: 'new link' })).toHaveCount(0);
	expect(api.calls('get', '/api/shares')).toHaveLength(0);
});

test('lists each link with its size, expiry and visibility', async ({ page, api }) => {
	await visit(page, api, [
		share({ filename: 'cat.png', url: '/f/cat1.png', is_public: true, size_bytes: 3 * 1024 ** 2 }),
		share({ filename: 'notes.zip', mime_type: null }),
	]);

	await expect(row(page, 'cat.png')).toContainText('/f/cat1.png');
	await expect(row(page, 'cat.png')).toContainText('01-01-2026 12:00');
	await expect(row(page, 'cat.png')).toContainText('in 24 h');
	await expect(row(page, 'cat.png')).toContainText('3 MiB');
	await expect(row(page, 'cat.png').getByText('public', { exact: true })).toBeVisible();
	await expect(row(page, 'notes.zip').getByText('private', { exact: true })).toBeVisible();
});

test('no links is a sentence', async ({ page, api }) => {
	await visit(page, api, []);

	await expect(page.getByText('no links yet.')).toBeVisible();
});

test('new link goes to the upload page', async ({ page, api }) => {
	await visit(page, api, []);
	api.on('get', '/api/shares/usage', 200, { used_bytes: 0, max_bytes: 1024 });

	await page.getByRole('link', { name: 'new link' }).click();

	await expect(page).toHaveURL('/file-share/upload');
	await expect(page.getByRole('heading', { name: 'upload' })).toBeVisible();
});

test('shows the error the api gives', async ({ page, api }) => {
	api.on('get', '/api/shares/config', 200, shareConfig());
	api.fail('get', '/api/shares', 500, 'shares fell over');

	await page.goto(LINKS);

	await expect(page.getByText('shares fell over')).toBeVisible();
});

test('a link that runs out leaves the list on its own', async ({ page, api }) => {
	await page.clock.install();
	await visit(page, api, [
		share({ filename: 'brief.png', expires_at: new Date(Date.now() + 120_000).toISOString() }),
		share({ filename: 'lasting.png' }),
	]);
	await expect(row(page, 'brief.png')).toBeVisible();

	await page.clock.fastForward(180_000);

	await expect(row(page, 'brief.png')).toHaveCount(0);
	await expect(row(page, 'lasting.png')).toBeVisible();
});

test('copies the whole link', async ({ page, api, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await visit(page, api, [share({ filename: 'cat.png', url: '/f/cat1.png' })]);

	await page.getByRole('button', { name: 'copy the link to cat.png' }).click();

	await expect(page.getByText('link copied.')).toBeVisible();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(new URL('/f/cat1.png', page.url()).href);
});

test.describe('delete', () => {
	test('asks first, and cancel keeps the link', async ({ page, api }) => {
		await visit(page, api, [share({ filename: 'cat.png' })]);

		await page.getByRole('button', { name: 'delete cat.png' }).click();
		await page.getByRole('alertdialog').getByRole('button', { name: 'cancel' }).click();

		await expect(page.getByRole('alertdialog')).toHaveCount(0);
		await expect(row(page, 'cat.png')).toBeVisible();
		expect(api.calls('delete', '/api/shares/{share_id}')).toHaveLength(0);
	});

	test('takes the row away once the api has', async ({ page, api }) => {
		const gone = share({ filename: 'cat.png' });
		await visit(page, api, [gone, share({ filename: 'dog.png' })]);
		api.on('delete', '/api/shares/{share_id}', 204);

		await page.getByRole('button', { name: 'delete cat.png' }).click();
		await page.getByRole('alertdialog').getByRole('button', { name: 'delete' }).click();

		await expect(row(page, 'cat.png')).toHaveCount(0);
		await expect(row(page, 'dog.png')).toBeVisible();
		await expect(page.getByText('link deleted.')).toBeVisible();
		expect(api.calls('delete', '/api/shares/{share_id}').map((call) => call.params.share_id)).toEqual([gone.id]);
	});

	test('a failure is a toast and the row stays', async ({ page, api }) => {
		await visit(page, api, [share({ filename: 'cat.png' })]);
		api.fail('delete', '/api/shares/{share_id}', 502, 'storage is not answering, try again later');

		await page.getByRole('button', { name: 'delete cat.png' }).click();
		await page.getByRole('alertdialog').getByRole('button', { name: 'delete' }).click();

		await expect(page.getByText('storage is not answering, try again later')).toBeVisible();
		await expect(row(page, 'cat.png')).toBeVisible();
	});
});

test.describe('preview', () => {
	test('spins until the image is in, and asks for a fresh url per opening', async ({ page, api }) => {
		const cat = share({ filename: 'cat.png', is_public: true, url: '/f/cat1.png' });
		await visit(page, api, [cat]);
		const held = deferred();
		api.on('post', '/api/shares/{share_id}/preview', 200, async () => {
			await held.promise;

			return sharePreview(cat);
		});

		const dialog = await preview(page, 'cat.png');
		await expect(dialog.getByLabel('loading')).toBeVisible();
		held.release();
		await expect(dialog.getByRole('img', { name: 'cat.png' })).toBeVisible();
		await expect(dialog.getByLabel('loading')).toHaveCount(0);
		await expect(dialog.getByRole('link', { name: 'open in new tab' })).toHaveAttribute('href', '/f/cat1.png');

		await page.keyboard.press('Escape');
		await expect(dialog).toHaveCount(0);
		await preview(page, 'cat.png');
		await expect.poll(() => api.calls('post', '/api/shares/{share_id}/preview').length).toBe(2);
	});

	test('closing takes the source away from what was playing', async ({ page, api }) => {
		const clip = share({ filename: 'clip.mp4', mime_type: 'video/mp4' });
		await visit(page, api, [clip]);
		// Never answers, so the video is still loading when the dialog closes.
		await page.route('**/api/shares/*/content*', () => {});
		api.on('post', '/api/shares/{share_id}/preview', 200, sharePreview(clip, { url: `/api/shares/${clip.id}/content?token=t` }));

		const dialog = await preview(page, 'clip.mp4');
		await expect(dialog.locator('video')).toHaveAttribute('src', /\/content\?token=t$/);
		const video = await dialog.locator('video').elementHandle();
		await page.keyboard.press('Escape');

		await expect(dialog).toHaveCount(0);
		expect(await video?.evaluate((element) => element.hasAttribute('src'))).toBe(false);
	});

	test('a type with no preview offers a download', async ({ page, api }) => {
		const notes = share({ filename: 'notes.zip', mime_type: null });
		await visit(page, api, [notes]);
		api.on('post', '/api/shares/{share_id}/preview', 200, sharePreview(notes, { url: 'data:application/octet-stream,hello' }));

		const dialog = await preview(page, 'notes.zip');

		await expect(dialog.getByText('no preview for this file type.')).toBeVisible();
		await expect(dialog.getByRole('link', { name: 'open in new tab' })).toHaveAttribute('href', `/f-private/${notes.id}`);

		const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: 'download' }).click()]);
		expect(download.suggestedFilename()).toBe('notes.zip');
		// The url only lasts minutes, so the click asks for its own.
		expect(api.calls('post', '/api/shares/{share_id}/preview')).toHaveLength(2);
	});

	test('a link that died since says so and reloads the list', async ({ page, api }) => {
		await visit(page, api, [share({ filename: 'cat.png' })]);
		await expect(row(page, 'cat.png')).toBeVisible();
		api.fail('post', '/api/shares/{share_id}/preview', 404, 'share not found');
		api.on('get', '/api/shares', 200, []);

		const dialog = await preview(page, 'cat.png');

		await expect(dialog.getByText('this link has expired or was deleted.')).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(page.getByText('no links yet.')).toBeVisible();
	});

	test('a file the browser cannot show is told apart from a dead link', async ({ page, api }) => {
		const cat = share({ filename: 'cat.png' });
		await visit(page, api, [cat]);
		api.on('post', '/api/shares/{share_id}/preview', 200, sharePreview(cat, { url: BROKEN }));

		const dialog = await preview(page, 'cat.png');

		await expect(dialog.getByText('the browser cannot show this file.')).toBeVisible();
	});
});
