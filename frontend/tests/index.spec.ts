import { deferred } from './fixtures/api';
import { expect, test } from './fixtures/test';

test('shows the visitor address the api reports', async ({ page, api }) => {
	api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });

	await page.goto('/');

	await expect(page.getByRole('heading', { name: 'did you mean localhost:8080?' })).toBeVisible();
	await expect(page.getByText('you are 203.0.113.7')).toBeVisible();
});

test('shows a placeholder until the address arrives', async ({ page, api }) => {
	const gate = deferred();
	api.on('get', '/api/visitor', 200, async () => {
		await gate.promise;

		return { ip: '203.0.113.7' };
	});

	await page.goto('/');

	await expect(page.getByText('you are ...')).toBeVisible();
	gate.release();
	await expect(page.getByText('you are 203.0.113.7')).toBeVisible();
});

test('says unknown when the address cannot be read', async ({ page, api }) => {
	api.fail('get', '/api/visitor', 500, 'boom');

	await page.goto('/');

	await expect(page.getByText('you are unknown')).toBeVisible();
});

test('log in goes to the login page', async ({ page, api }) => {
	api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });

	await page.goto('/');
	await page.getByRole('link', { name: 'log in' }).click();

	await expect(page).toHaveURL('/login');
});

test('links to the real localhost', async ({ page, api }) => {
	api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });

	await page.goto('/');

	await expect(page.getByRole('link', { name: 'localhost:8080' })).toHaveAttribute('href', 'http://localhost:8080/');
});

test('the theme switch flips the page and survives a reload', async ({ page, api }) => {
	api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });

	await page.goto('/');
	await page.getByRole('button', { name: 'switch to dark theme' }).click();

	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

	await page.reload();

	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await page.getByRole('button', { name: 'switch to light theme' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});
