import { admin, share, shareConfig, sharePreview } from './fixtures/data';
import { expect, test } from './fixtures/test';
import { fakeToken } from './fixtures/session';

test('shows the owner the file, with its name, size and dates', async ({ page, api, signIn }) => {
	await signIn();
	const cat = share({ filename: 'cat.png' });
	api.on('post', '/api/shares/{share_id}/preview', 200, sharePreview(cat));

	await page.goto(cat.url);

	await expect(page.getByRole('heading', { name: 'cat.png' })).toBeVisible();
	await expect(page.getByText('image/png, 2 KiB, created 01-01-2026 12:00, expires in 24 h')).toBeVisible();
	await expect(page.getByRole('img', { name: 'cat.png' })).toBeVisible();
	expect(api.calls('post', '/api/shares/{share_id}/preview').map((call) => call.params.share_id)).toEqual([cat.id]);
});

test('a signed-out visitor logs in and lands back on the file', async ({ page, api }) => {
	const me = admin();
	const cat = share({ filename: 'cat.png' });
	api.on('post', '/api/auth/login', 200, { access_token: fakeToken(), token_type: 'bearer', expires_in: 900 });
	api.on('get', '/api/auth/me', 200, { id: me.id, username: me.username, role: me.role });
	api.on('post', '/api/shares/{share_id}/preview', 200, sharePreview(cat));

	await page.goto(cat.url);
	await expect(page).toHaveURL('/login');
	expect(api.calls('post', '/api/shares/{share_id}/preview')).toHaveLength(0);

	await page.getByPlaceholder('username').fill('ada');
	await page.getByPlaceholder('password').fill('password1!');
	await page.getByRole('button', { name: 'log in' }).click();

	await expect(page).toHaveURL(cat.url);
	await expect(page.getByRole('img', { name: 'cat.png' })).toBeVisible();
});

for (const [name, status] of [['expired, deleted or somebody else\'s', 404], ['not an id at all', 422]] as const) {
	test(`a file that is ${name} reads as a 404`, async ({ page, api, signIn }) => {
		await signIn();
		api.fail('post', '/api/shares/{share_id}/preview', status, 'share not found');

		await page.goto('/f-private/whatever');

		await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
		await expect(page.getByText('or it expired, or it is not yours.')).toBeVisible();
	});
}

test('a server with no storage says so', async ({ page, api, signIn }) => {
	await signIn();
	api.fail('post', '/api/shares/{share_id}/preview', 503, 'file sharing is not available');

	await page.goto(share().url);

	await expect(page.getByText('file sharing is not available')).toBeVisible();
});

test('download asks for a fresh url', async ({ page, api, signIn }) => {
	await signIn();
	const cat = share({ filename: 'cat.png' });
	api.on('post', '/api/shares/{share_id}/preview', 200, sharePreview(cat));
	await page.goto(cat.url);

	const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'download' }).click()]);

	expect(download.suggestedFilename()).toBe('cat.png');
	expect(api.calls('post', '/api/shares/{share_id}/preview')).toHaveLength(2);
});

test('/f-private on its own is the file share page', async ({ page, api, signIn }) => {
	await signIn();
	api.on('get', '/api/shares/config', 200, shareConfig());
	api.on('get', '/api/shares', 200, []);

	await page.goto('/f-private');

	await expect(page).toHaveURL('/file-share');
});
