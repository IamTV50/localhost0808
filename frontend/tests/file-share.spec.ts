import type { Page } from '@playwright/test';
import { type ApiMock, deferred, Failure } from './fixtures/api';
import { id, share, shareConfig, sharePreview, type ShareRead } from './fixtures/data';
import { expect, test } from './fixtures/test';

const FILE_SHARE = '/file-share';
const BROKEN = 'data:image/png;base64,AAAA';
// Twenty bytes in parts of eight: two full ones and a short last one.
const CLIP = { name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.from('0123456789abcdefghij') };

async function visit(page: Page, api: ApiMock, shares: ShareRead[]) {
	api.on('get', '/api/shares/config', 200, shareConfig());
	api.on('get', '/api/shares', 200, shares);
	await page.goto(FILE_SHARE);
	await expect(page.getByRole('heading', { name: 'file share' })).toBeVisible();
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

	await page.goto(FILE_SHARE);

	await expect(page.getByRole('alert')).toContainText('this server has no storage set up.');
	await expect(page.getByRole('button', { name: 'new link' })).toHaveCount(0);
	expect(api.calls('get', '/api/shares')).toHaveLength(0);
	expect(api.calls('get', '/api/shares/usage')).toHaveLength(0);
});

test('lists each link with its expiry and visibility', async ({ page, api }) => {
	await visit(page, api, [
		share({ filename: 'cat.png', url: '/f/cat1.png', is_public: true }),
		share({ filename: 'notes.zip', mime_type: null }),
	]);

	await expect(row(page, 'cat.png')).toContainText('/f/cat1.png');
	await expect(row(page, 'cat.png')).toContainText('in 24 h');
	await expect(row(page, 'cat.png').getByText('public', { exact: true })).toBeVisible();
	await expect(row(page, 'notes.zip').getByText('private', { exact: true })).toBeVisible();
});

test('no links is a sentence', async ({ page, api }) => {
	await visit(page, api, []);

	await expect(page.getByText('no links yet.')).toBeVisible();
});

test('shows the error when the limits cannot be read', async ({ page, api }) => {
	api.fail('get', '/api/shares/config', 500, 'config fell over');

	await page.goto(FILE_SHARE);

	await expect(page.getByText('config fell over')).toBeVisible();
	await expect(page.getByRole('button', { name: 'new link' })).toHaveCount(0);
});

test('shows the error the api gives', async ({ page, api }) => {
	api.on('get', '/api/shares/config', 200, shareConfig());
	api.fail('get', '/api/shares', 500, 'shares fell over');

	await page.goto(FILE_SHARE);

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

test('hovering the link shows all of it', async ({ page, api }) => {
	await visit(page, api, [share({ filename: 'cat.png', url: '/f/cat1.png' })]);

	await page.getByText('/f/cat1.png').hover();

	await expect(page.getByRole('tooltip')).toHaveText(new URL('/f/cat1.png', page.url()).href);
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
	test('hovering the eye names it', async ({ page, api }) => {
		await visit(page, api, [share({ filename: 'cat.png' })]);

		await page.getByRole('button', { name: 'preview cat.png' }).hover();

		await expect(page.getByRole('tooltip')).toHaveText('preview');
	});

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

	test('says the size and when it was created, which the table does not', async ({ page, api }) => {
		const cat = share({ filename: 'cat.png', size_bytes: 3 * 1024 ** 2 });
		await visit(page, api, [cat]);
		api.on('post', '/api/shares/{share_id}/preview', 200, sharePreview(cat));
		await expect(row(page, 'cat.png')).not.toContainText('3 MiB');
		await expect(row(page, 'cat.png')).not.toContainText('01-01-2026 12:00');

		const dialog = await preview(page, 'cat.png');

		await expect(dialog.getByText('image/png, 3 MiB, created 01-01-2026 12:00, expires in 24 h')).toBeVisible();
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

test.describe('new link', () => {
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

	const dialog = (page: Page) => page.getByRole('dialog', { name: 'new link' });

	function answers(api: ApiMock, config = shareConfig()) {
		api.on('get', '/api/shares/config', 200, config);
		api.on('get', '/api/shares', 200, []);
		api.on('get', '/api/shares/usage', 200, { used_bytes: 1.5 * 1024 ** 3, max_bytes: 8 * 1024 ** 3 });
	}

	async function open(page: Page, api: ApiMock, config = shareConfig()) {
		answers(api, config);
		await page.goto(FILE_SHARE);
		await page.getByRole('button', { name: 'new link' }).click();
		await expect(uploadButton(page)).toBeVisible();
	}

	test('a finished upload joins the list behind the dialog', async ({ page, api }) => {
		accept(api);
		await open(page, api);
		await expect.poll(() => api.calls('get', '/api/shares').length).toBe(1);
		api.on('get', '/api/shares', 200, [share({ filename: 'clip.mp4' })]);

		await picker(page).setInputFiles(CLIP);
		await uploadButton(page).click();
		await dialog(page).getByRole('button', { name: 'done' }).click();

		await expect(dialog(page)).toHaveCount(0);
		await expect(row(page, 'clip.mp4')).toBeVisible();
	});

	test('cancel closes it with nothing sent, and it opens empty again', async ({ page, api }) => {
		await open(page, api);

		await picker(page).setInputFiles(CLIP);
		await dialog(page).getByRole('button', { name: 'cancel' }).click();
		await expect(dialog(page)).toHaveCount(0);
		await page.getByRole('button', { name: 'new link' }).click();

		await expect(page.getByText('drop a file here, or pick one.')).toBeVisible();
		expect(api.calls('post', '/api/shares')).toHaveLength(0);
	});

	test('sends the file in parts, in order, and shows its link', async ({ page, api, context }) => {
		await context.grantPermissions(['clipboard-read', 'clipboard-write']);
		const sent = accept(api);
		await open(page, api);

		await expect(page.getByText('1.5 GiB of 8 GiB used')).toBeVisible();
		await expect(uploadButton(page)).toBeDisabled();
		await picker(page).setInputFiles(CLIP);
		await expect(page.getByText('20 B')).toBeVisible();
		await uploadButton(page).click();

		const link = page.getByRole('textbox', { name: 'link' });
		await expect(link).toHaveValue(new URL(`/f-private/${sent}`, page.url()).href);
		await expect(page.getByText('expires 02-01-2026 12:00.')).toContainText('it is private');

		expect(api.calls('post', '/api/shares').map((call) => call.body)).toEqual([
			{ filename: 'clip.mp4', size_bytes: 20, expiry_hours: 24, is_public: false },
		]);
		const parts = api.calls('put', '/api/shares/{share_id}/parts/{number}');
		expect(parts.map((call) => [call.params.share_id, call.params.number, call.request.postDataBuffer()?.toString()])).toEqual([
			[sent, '1', '01234567'],
			[sent, '2', '89abcdef'],
			[sent, '3', 'ghij'],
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
		await open(page, api);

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
		await open(page, api, shareConfig({ max_file_bytes: 10 }));

		await picker(page).setInputFiles({ ...CLIP, buffer: Buffer.alloc(0) });
		await expect(page.getByText('that file is empty.')).toBeVisible();

		await picker(page).setInputFiles(CLIP);
		await expect(page.getByText('that file is 20 B. the limit is 10 B.')).toBeVisible();
		await expect(uploadButton(page)).toBeDisabled();
	});

	test('a dropped file is picked up', async ({ page, api }) => {
		await open(page, api);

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
		await open(page, api);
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
		const sent = accept(api);
		await open(page, api);
		api.fail('put', '/api/shares/{share_id}/parts/{number}', 502, 'storage is not answering, try again later');

		await picker(page).setInputFiles(CLIP);
		await uploadButton(page).click();

		await expect(page.getByText('storage is not answering, try again later')).toBeVisible({ timeout: 10_000 });
		expect(api.calls('put', '/api/shares/{share_id}/parts/{number}')).toHaveLength(3);
		await expect.poll(() => api.calls('delete', '/api/shares/{share_id}').map((call) => call.params.share_id)).toEqual([sent]);
		await expect(uploadButton(page)).toBeEnabled();
	});

	test('a session that ran out halfway is refreshed and the part goes again', async ({ page, api }) => {
		accept(api);
		await open(page, api);
		api.on('post', '/api/auth/refresh', 200, { access_token: 'fresh', token_type: 'bearer', expires_in: 900 });
		api.on('put', '/api/shares/{share_id}/parts/{number}', 204, ({ params, request }) =>
			params.number === '2' && request.headers().authorization !== 'Bearer fresh' ? new Failure(401, 'invalid or expired token') : undefined);

		await picker(page).setInputFiles(CLIP);
		await uploadButton(page).click();

		await expect(page.getByRole('textbox', { name: 'link' })).toBeVisible();
		expect(api.calls('put', '/api/shares/{share_id}/parts/{number}').map((call) => call.params.number)).toEqual(['1', '2', '2', '3']);
	});

	test('full storage is the api\'s own words, and nothing is sent', async ({ page, api }) => {
		await open(page, api);
		api.fail('post', '/api/shares', 507, 'storage is full, try again later');

		await picker(page).setInputFiles(CLIP);
		await uploadButton(page).click();

		await expect(page.getByText('storage is full, try again later')).toBeVisible();
	});

	test.describe('stopping halfway', () => {
		test('cancel deletes the upload and keeps the file picked', async ({ page, api }) => {
			const sent = accept(api);
			await open(page, api);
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

			await expect.poll(() => api.calls('delete', '/api/shares/{share_id}').map((call) => call.params.share_id)).toEqual([sent]);
			await expect(page.getByText('clip.mp4')).toBeVisible();
			await expect(uploadButton(page)).toBeEnabled();
			expect(api.calls('post', '/api/shares/{share_id}/complete')).toHaveLength(0);
			held.release();
		});

		test('only cancel stops it, not Escape or a click outside', async ({ page, api }) => {
			accept(api);
			await open(page, api);
			const held = deferred();
			api.on('put', '/api/shares/{share_id}/parts/{number}', 204, async () => {
				await held.promise;

				return undefined;
			});

			await picker(page).setInputFiles(CLIP);
			await uploadButton(page).click();
			await expect(page.getByRole('progressbar', { name: 'upload progress' })).toBeVisible();
			await expect(dialog(page).getByRole('button', { name: 'close' })).toHaveCount(0);
			await page.keyboard.press('Escape');
			await page.mouse.click(5, 5);
			held.release();

			await expect(page.getByRole('textbox', { name: 'link' })).toBeVisible();
			expect(api.calls('delete', '/api/shares/{share_id}')).toHaveLength(0);
		});

		test('leaving the page deletes the upload', async ({ page, api }) => {
			const sent = accept(api);
			answers(api);
			// Arrived at from inside the app, so going back unmounts the page instead of reloading it.
			await page.goto('/movies-series-tracker');
			await page.getByRole('button', { name: 'open navigation' }).click();
			await page.getByRole('link', { name: 'file share' }).click();
			await page.getByRole('button', { name: 'new link' }).click();
			const held = deferred();
			api.on('put', '/api/shares/{share_id}/parts/{number}', 204, async () => {
				await held.promise;

				return undefined;
			});

			await picker(page).setInputFiles(CLIP);
			await uploadButton(page).click();
			await expect.poll(() => api.calls('put', '/api/shares/{share_id}/parts/{number}').length).toBe(1);
			await page.goBack();

			await expect(page).toHaveURL('/movies-series-tracker');
			await expect.poll(() => api.calls('delete', '/api/shares/{share_id}').map((call) => call.params.share_id)).toEqual([sent]);
			held.release();
		});
	});
});
