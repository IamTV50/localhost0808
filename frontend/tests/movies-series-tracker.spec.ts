import { page as listPage } from './fixtures/data';
import { expect, test } from './fixtures/test';

test.beforeEach(async ({ signIn }) => {
	await signIn();
});

test('movies are not there yet, and the page says so', async ({ page }) => {
	await page.goto('/movies-series-tracker');

	await expect(page.getByRole('heading', { name: 'movies and series tracker' })).toBeVisible();
	await page.getByRole('button', { name: 'movies' }).click();

	await expect(page.getByText('movies are coming soon.')).toBeVisible();
});

test('series goes to the series list', async ({ page, api }) => {
	api.on('get', '/api/series', 200, listPage([]));

	await page.goto('/movies-series-tracker');
	await page.getByRole('main').getByRole('link', { name: 'series' }).click();

	await expect(page).toHaveURL('/movies-series-tracker/series');
	await expect(page.getByText('no series yet.')).toBeVisible();
});
