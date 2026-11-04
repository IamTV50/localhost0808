import { expect, test } from './fixtures/test';

test('names the missing path', async ({ page }) => {
	await page.goto('/nowhere');

	await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
	await expect(page.getByText('there is no /nowhere')).toBeVisible();
});

test('cuts a long path at 42 characters', async ({ page }) => {
	const path = `/${'a'.repeat(60)}`;

	await page.goto(path);

	await expect(page.getByText(`there is no ${path.slice(0, 42)}…`)).toBeVisible();
	await expect(page.getByRole('link', { name: `localhost:8080${path.slice(0, 10)}…` })).toHaveAttribute('href', `http://localhost:8080${path}`);
});

test('cd / goes back to the index', async ({ page, api }) => {
	api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });

	await page.goto('/nowhere');
	await page.getByRole('link', { name: 'cd /' }).click();

	await expect(page).toHaveURL('/');
	await expect(page.getByText('you are 203.0.113.7')).toBeVisible();
});
