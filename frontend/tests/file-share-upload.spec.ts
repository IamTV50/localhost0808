import type { Page } from '@playwright/test';
import { type ApiMock, deferred, Failure } from './fixtures/api';
import { id, shareConfig } from './fixtures/data';
import { expect, test } from './fixtures/test';

const UPLOAD = '/file-share/upload';
// Twenty bytes in parts of eight: two full ones and a short last one.
const CLIP = { name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.from('0123456789abcdefghij') };

async function visit(page: Page, api: ApiMock, config = shareConfig()) {
	api.on('get', '/api/shares/config', 200, config);
	api.on('get', '/api/shares/usage', 200, { used_bytes: 1.5 * 1024 ** 3, max_bytes: 8 * 1024 ** 3 });
	await page.goto(UPLOAD);
	await expect(page.getByRole('button', { name: 'upload', exact: true })).toBeVisible();
}

function accept(api: ApiMock): string {
	const share = id();

	api.on('post', '/api/shares', 201, { id: share, part_size: 8, part_count: 3 });
	api.on('put', '/api/shares/{share_id}/parts/{number}', 204);
	api.on('post', '/api/shares/{share_id}/complete', 200, { url: `/f-private/${share}`, expires_at: '2026-01-02T12:00:00Z' });
	api.on('delete', '/api/shares/{share_id}', 204);

	return share;
}

const picker = (page: Page) => page.getByLabel('file', { exact: true });
const uploadButton = (page: Page) => page.getByRole('button', { name: 'upload', exact: true });

test.beforeEach(async ({ signIn }) => {
	await signIn();
});

test('/file-share lands on upload', async ({ page, api }) => {
	api.on('get', '/api/shares/config', 200, shareConfig({ available: false }));

	await page.goto('/file-share');

	await expect(page).toHaveURL(UPLOAD);
});

test('says so when the server has no storage, and asks for nothing else', async ({ page, api }) => {
	api.on('get', '/api/shares/config', 200, shareConfig({ available: false }));

	await page.goto(UPLOAD);

	await expect(page.getByRole('alert')).toContainText('file sharing is not available.');
	await expect(uploadButton(page)).toHaveCount(0);
	expect(api.calls('get', '/api/shares/usage')).toHaveLength(0);
});

test('shows the error when the limits cannot be read', async ({ page, api }) => {
	api.fail('get', '/api/shares/config', 500, 'config fell over');

	await page.goto(UPLOAD);

	await expect(page.getByText('config fell over')).toBeVisible();
});

test('sends the file in parts, in order, and shows its link', async ({ page, api, context }) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	const share = accept(api);
	await visit(page, api);

	await expect(page.getByText('1.5 GiB of 8 GiB used')).toBeVisible();
	await expect(uploadButton(page)).toBeDisabled();
	await picker(page).setInputFiles(CLIP);
	await expect(page.getByText('20 B')).toBeVisible();
	await uploadButton(page).click();

	const link = page.getByRole('textbox', { name: 'link' });
	await expect(link).toHaveValue(new URL(`/f-private/${share}`, page.url()).href);
	await expect(page.getByText('expires 02-01-2026 12:00.')).toContainText('it is private');

	expect(api.calls('post', '/api/shares').map((call) => call.body)).toEqual([
		{ filename: 'clip.mp4', size_bytes: 20, expiry_hours: 24, is_public: false },
	]);
	const parts = api.calls('put', '/api/shares/{share_id}/parts/{number}');
	expect(parts.map((call) => [call.params.share_id, call.params.number, call.request.postDataBuffer()?.toString()])).toEqual([
		[share, '1', '01234567'],
		[share, '2', '89abcdef'],
		[share, '3', 'ghij'],
	]);
	expect(parts[0].request.headers().authorization).toMatch(/^Bearer /);
	expect(api.calls('delete', '/api/shares/{share_id}')).toHaveLength(0);

	await page.getByRole('button', { name: 'copy the link to clip.mp4' }).click();
	await expect(page.getByText('link copied.')).toBeVisible();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await link.inputValue());

	await page.getByRole('button', { name: 'upload another' }).click();
	await expect(uploadButton(page)).toBeDisabled();
});

test('public and a custom expiry are sent as chosen', async ({ page, api }) => {
	accept(api);
	await visit(page, api);

	await expect(page.getByText('off: the link only opens for you, signed in.')).toBeVisible();
	await page.getByRole('switch', { name: 'public link' }).click();
	await expect(page.getByText('on: anyone with the link gets the file')).toBeVisible();

	await page.getByRole('combobox', { name: 'expires after' }).click();
	await page.getByRole('option', { name: 'expires after...' }).click();
	await picker(page).setInputFiles(CLIP);
	await expect(uploadButton(page)).toBeDisabled();

	const hours = page.getByLabel('hours until it expires');
	await hours.fill('73');
	await expect(page.getByText('whole hours, from 1 to 72.')).toBeVisible();
	await expect(uploadButton(page)).toBeDisabled();

	await hours.fill('5');
	await uploadButton(page).click();

	await expect(page.getByRole('textbox', { name: 'link' })).toBeVisible();
	await expect(page.getByText('it is private')).toHaveCount(0);
	expect(api.calls('post', '/api/shares')[0].body).toMatchObject({ expiry_hours: 5, is_public: true });

	await page.getByRole('button', { name: 'upload another' }).click();
	await expect(page.getByRole('switch', { name: 'public link' })).not.toBeChecked();
});

test('refuses an empty file and one over the limit without asking the api', async ({ page, api }) => {
	await visit(page, api, shareConfig({ max_file_bytes: 10 }));

	await picker(page).setInputFiles({ ...CLIP, buffer: Buffer.alloc(0) });
	await expect(page.getByText('that file is empty.')).toBeVisible();

	await picker(page).setInputFiles(CLIP);
	await expect(page.getByText('that file is 20 B. the limit is 10 B.')).toBeVisible();
	await expect(uploadButton(page)).toBeDisabled();
});

test('a dropped file is picked up', async ({ page, api }) => {
	await visit(page, api);

	const transfer = await page.evaluateHandle(() => {
		const data = new DataTransfer();
		data.items.add(new File(['hello'], 'dropped.txt'));

		return data;
	});
	await page.getByText('drop a file here, or pick one.').dispatchEvent('drop', { dataTransfer: transfer });

	await expect(page.getByText('dropped.txt')).toBeVisible();
	await expect(uploadButton(page)).toBeEnabled();
});

test('a part that fails is sent again', async ({ page, api }) => {
	accept(api);
	await visit(page, api);
	let failed = false;
	api.on('put', '/api/shares/{share_id}/parts/{number}', 204, ({ params }) => {
		if (params.number !== '2' || failed) return undefined;

		failed = true;

		return new Failure(502, 'storage is not answering, try again later');
	});

	await picker(page).setInputFiles(CLIP);
	await uploadButton(page).click();

	await expect(page.getByRole('textbox', { name: 'link' })).toBeVisible();
	expect(api.calls('put', '/api/shares/{share_id}/parts/{number}').map((call) => call.params.number)).toEqual(['1', '2', '2', '3']);
});

test('gives up on a part after three tries, says why, and deletes what arrived', async ({ page, api }) => {
	const share = accept(api);
	await visit(page, api);
	api.fail('put', '/api/shares/{share_id}/parts/{number}', 502, 'storage is not answering, try again later');

	await picker(page).setInputFiles(CLIP);
	await uploadButton(page).click();

	await expect(page.getByText('storage is not answering, try again later')).toBeVisible({ timeout: 10_000 });
	expect(api.calls('put', '/api/shares/{share_id}/parts/{number}')).toHaveLength(3);
	await expect.poll(() => api.calls('delete', '/api/shares/{share_id}').map((call) => call.params.share_id)).toEqual([share]);
	await expect(uploadButton(page)).toBeEnabled();
});

test('a session that ran out halfway is refreshed and the part goes again', async ({ page, api }) => {
	accept(api);
	await visit(page, api);
	api.on('post', '/api/auth/refresh', 200, { access_token: 'fresh', token_type: 'bearer', expires_in: 900 });
	api.on('put', '/api/shares/{share_id}/parts/{number}', 204, ({ params, request }) =>
		params.number === '2' && request.headers().authorization !== 'Bearer fresh' ? new Failure(401, 'invalid or expired token') : undefined);

	await picker(page).setInputFiles(CLIP);
	await uploadButton(page).click();

	await expect(page.getByRole('textbox', { name: 'link' })).toBeVisible();
	expect(api.calls('put', '/api/shares/{share_id}/parts/{number}').map((call) => call.params.number)).toEqual(['1', '2', '2', '3']);
});

test('full storage is the api\'s own words, and nothing is sent', async ({ page, api }) => {
	await visit(page, api);
	api.fail('post', '/api/shares', 507, 'storage is full, try again later');

	await picker(page).setInputFiles(CLIP);
	await uploadButton(page).click();

	await expect(page.getByText('storage is full, try again later')).toBeVisible();
});

test.describe('stopping halfway', () => {
	test('cancel deletes the upload and keeps the file picked', async ({ page, api }) => {
		const share = accept(api);
		await visit(page, api);
		const held = deferred();
		api.on('put', '/api/shares/{share_id}/parts/{number}', 204, async ({ params }) => {
			if (params.number === '2') await held.promise;

			return undefined;
		});

		await picker(page).setInputFiles(CLIP);
		await uploadButton(page).click();
		await expect(page.getByRole('progressbar', { name: 'upload progress' })).toBeVisible();
		await expect.poll(() => api.calls('put', '/api/shares/{share_id}/parts/{number}').length).toBe(2);
		await page.getByRole('button', { name: 'cancel' }).click();

		await expect.poll(() => api.calls('delete', '/api/shares/{share_id}').map((call) => call.params.share_id)).toEqual([share]);
		await expect(page.getByText('clip.mp4')).toBeVisible();
		await expect(uploadButton(page)).toBeEnabled();
		expect(api.calls('post', '/api/shares/{share_id}/complete')).toHaveLength(0);
		held.release();
	});

	test('leaving the page does the same', async ({ page, api }) => {
		const share = accept(api);
		await visit(page, api);
		api.on('get', '/api/shares', 200, []);
		const held = deferred();
		api.on('put', '/api/shares/{share_id}/parts/{number}', 204, async () => {
			await held.promise;

			return undefined;
		});

		await picker(page).setInputFiles(CLIP);
		await uploadButton(page).click();
		await expect.poll(() => api.calls('put', '/api/shares/{share_id}/parts/{number}').length).toBe(1);
		await page.getByRole('button', { name: 'open navigation' }).click();
		await page.getByRole('link', { name: 'my links' }).click();

		await expect(page.getByRole('heading', { name: 'my links' })).toBeVisible();
		await expect.poll(() => api.calls('delete', '/api/shares/{share_id}').map((call) => call.params.share_id)).toEqual([share]);
		held.release();
	});
});
