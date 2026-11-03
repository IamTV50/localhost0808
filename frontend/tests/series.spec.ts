import type { Page } from '@playwright/test';
import { type ApiMock, deferred, Failure } from './fixtures/api';
import { listPage, series, stamp, type SeriesRead } from './fixtures/data';
import { expect, test } from './fixtures/test';

const SERIES = '/movies-series-tracker/series';

function rowNames(page: Page): Promise<(string | null)[]> {
	return page.getByRole('row', { name: /^open / }).evaluateAll((rows) => rows.map((row) => row.getAttribute('aria-label')));
}

function editDialog(page: Page) {
	return page.getByRole('dialog');
}

test.describe('list', () => {
	test('says so when there is nothing tracked', async ({ page, api, signIn }) => {
		await signIn();
		api.on('get', '/api/series', 200, listPage([]));

		await page.goto(SERIES);

		await expect(page.getByText('no series yet.')).toBeVisible();
	});

	test('shows the error the api gives', async ({ page, api, signIn }) => {
		await signIn();
		api.fail('get', '/api/series', 500, 'the list fell over');

		await page.goto(SERIES);

		await expect(page.getByText('the list fell over')).toBeVisible();
	});

	test('shows title, position and the completed mark', async ({ page, api, signIn }) => {
		await signIn();
		api.on('get', '/api/series', 200, listPage([series({ title: 'dark', season: 2, episode: 5, completed: true })]));

		await page.goto(SERIES);

		const row = page.getByRole('row', { name: 'open dark' });
		await expect(row).toContainText('S2E5');
		await expect(row.getByText('completed')).toBeVisible();
	});

	test('puts bookmarked rows first, then the most recently updated', async ({ page, api, signIn }) => {
		await signIn();
		api.on('get', '/api/series', 200, listPage([
			series({ title: 'old', date_last_updated: stamp(1) }),
			series({ title: 'new', date_last_updated: stamp(9) }),
			series({ title: 'kept', bookmarked: true, date_last_updated: stamp(0) }),
		]));

		await page.goto(SERIES);

		await expect(page.getByRole('row', { name: 'open old' })).toBeVisible();
		expect(await rowNames(page)).toEqual(['open kept', 'open new', 'open old']);
	});

	test('loads the next page on scroll and drops a row it already holds', async ({ page, api, signIn }) => {
		await signIn();
		const first = Array.from({ length: 25 }, (_, index) => series({ title: `first ${index}`, date_last_updated: stamp(100 - index) }));
		const later = series({ title: 'later', date_last_updated: stamp(0) });

		api.on('get', '/api/series', 200, ({ query }) => (query.get('cursor') === 'c1'
			? listPage([first[24], later])
			: listPage(first, 'c1')));

		await page.goto(SERIES);
		await expect(page.getByRole('row', { name: 'open first 0' })).toBeVisible();

		await page.locator('main').evaluate((main) => main.scrollTo(0, main.scrollHeight));

		await expect(page.getByRole('row', { name: 'open later' })).toBeVisible();
		await expect(page.getByRole('row', { name: 'open first 24' })).toHaveCount(1);
		expect(api.calls('get', '/api/series').map((call) => call.query.get('cursor'))).toEqual([null, 'c1']);
	});

	test('offers to try a failed page again', async ({ page, api, signIn }) => {
		await signIn();
		const first = Array.from({ length: 25 }, (_, index) => series({ title: `first ${index}` }));
		let attempts = 0;

		api.on('get', '/api/series', 200, ({ query }) => {
			if (query.get('cursor') !== 'c1') return listPage(first, 'c1');

			attempts += 1;

			return attempts === 1 ? new Failure(500, 'page two fell over') : listPage([series({ title: 'later' })]);
		});

		await page.goto(SERIES);
		await expect(page.getByRole('row', { name: 'open first 0' })).toBeVisible();
		await page.locator('main').evaluate((main) => main.scrollTo(0, main.scrollHeight));

		await expect(page.getByText('page two fell over')).toBeVisible();
		await page.getByRole('button', { name: 'try again' }).click();

		await expect(page.getByRole('row', { name: 'open later' })).toBeVisible();
		await expect(page.getByText('page two fell over')).toBeHidden();
	});
});

test.describe('search', () => {
	test('asks once the typing stops', async ({ page, api, signIn }) => {
		await signIn();
		api.on('get', '/api/series', 200, ({ query }) => (query.get('q') === 'dark'
			? listPage([series({ title: 'dark' })])
			: listPage([series({ title: 'dark' }), series({ title: 'lost' })])));

		await page.goto(SERIES);
		await expect(page.getByRole('row', { name: 'open lost' })).toBeVisible();

		await page.getByRole('textbox', { name: 'search series' }).pressSequentially('dark', { delay: 30 });

		await expect(page.getByRole('row', { name: 'open lost' })).toBeHidden();
		await expect(page.getByRole('row', { name: 'open dark' })).toBeVisible();
		expect(api.calls('get', '/api/series').map((call) => call.query.get('q'))).toEqual([null, 'dark']);
	});

	test('says nothing matches', async ({ page, api, signIn }) => {
		await signIn();
		api.on('get', '/api/series', 200, ({ query }) => (query.get('q') === null ? listPage([series({ title: 'dark' })]) : listPage([])));

		await page.goto(SERIES);
		await page.getByRole('textbox', { name: 'search series' }).fill('zzz');

		await expect(page.getByText('nothing matches.')).toBeVisible();
	});

	test('drops an answer that arrives for an older query', async ({ page, api, signIn }) => {
		await signIn();
		const gate = deferred();

		api.on('get', '/api/series', 200, async ({ query }) => {
			const q = query.get('q');

			if (q === 'd') {
				await gate.promise;

				return listPage([series({ title: 'stale' })]);
			}

			return q === 'da' ? listPage([series({ title: 'fresh' })]) : listPage([series({ title: 'start' })]);
		});

		await page.goto(SERIES);
		await expect(page.getByRole('row', { name: 'open start' })).toBeVisible();

		const search = page.getByRole('textbox', { name: 'search series' });
		await search.fill('d');
		await expect.poll(() => api.calls('get', '/api/series').length).toBe(2);
		await search.fill('da');
		await expect(page.getByRole('row', { name: 'open fresh' })).toBeVisible();

		const stale = page.waitForResponse((response) => new URL(response.url()).searchParams.get('q') === 'd');
		gate.release();
		await stale;

		await expect(page.getByRole('row', { name: 'open fresh' })).toBeVisible();
		await expect(page.getByRole('row', { name: 'open stale' })).toHaveCount(0);
	});
});

test.describe('bookmark', () => {
	test('toggles from the row without opening it', async ({ page, api, signIn }) => {
		await signIn();
		const top = series({ title: 'top', date_last_updated: stamp(9) });
		const low = series({ title: 'low', date_last_updated: stamp(1) });

		api.on('get', '/api/series', 200, listPage([top, low]));
		api.on('patch', '/api/series/{series_id}', 200, { ...low, bookmarked: true });

		await page.goto(SERIES);
		await page.getByRole('button', { name: 'bookmark low' }).click();

		const toggled = page.getByRole('button', { name: 'unbookmark low' });
		await expect(toggled).toHaveAttribute('aria-pressed', 'true');
		await expect(page.getByRole('dialog')).toHaveCount(0);
		expect(await rowNames(page)).toEqual(['open low', 'open top']);

		const [call] = api.calls('patch', '/api/series/{series_id}');
		expect(call.params.series_id).toBe(low.id);
		expect(call.body).toEqual({ bookmarked: true });
	});

	test('says why in a toast when it fails', async ({ page, api, signIn }) => {
		await signIn();
		api.on('get', '/api/series', 200, listPage([series({ title: 'dark' })]));
		api.fail('patch', '/api/series/{series_id}', 500, 'bookmark refused');

		await page.goto(SERIES);
		await page.getByRole('button', { name: 'bookmark dark' }).click();

		await expect(page.getByText('bookmark refused')).toBeVisible();
		await expect(page.getByRole('button', { name: 'bookmark dark' })).toHaveAttribute('aria-pressed', 'false');
	});
});

test.describe('add', () => {
	async function openAdd(page: Page) {
		await page.getByRole('button', { name: 'add series' }).click();

		return page.getByRole('dialog', { name: 'add series' });
	}

	test('names what is wrong with the title', async ({ page, api, signIn }) => {
		await signIn();
		api.on('get', '/api/series', 200, listPage([series({ title: 'Dark' })]));

		await page.goto(SERIES);
		const dialog = await openAdd(page);
		const title = dialog.getByPlaceholder('title');
		const save = dialog.getByRole('button', { name: 'add series' });

		await expect(save).toBeDisabled();

		await title.fill('   ');
		await expect(dialog.getByText('a title is needed')).toBeVisible();

		await title.fill('!!!');
		await expect(dialog.getByText('title needs at least one letter or number')).toBeVisible();

		await title.fill(' dark ');
		await expect(dialog.getByText('already tracking that title')).toBeVisible();
		await expect(save).toBeDisabled();

		await title.fill('lost');
		await expect(save).toBeEnabled();
	});

	test('steps season and episode and keeps them to digits', async ({ page, api, signIn }) => {
		await signIn();
		api.on('get', '/api/series', 200, listPage([]));

		await page.goto(SERIES);
		const dialog = await openAdd(page);
		const season = dialog.getByLabel('season', { exact: true });
		const episode = dialog.getByLabel('episode', { exact: true });

		await expect(dialog.getByRole('button', { name: 'season down' })).toBeDisabled();
		await dialog.getByRole('button', { name: 'season up' }).click();
		await expect(season).toHaveValue('2');

		await episode.fill('');
		await episode.pressSequentially('1a2');
		await expect(episode).toHaveValue('12');
	});

	test('enter in the title adds it', async ({ page, api, signIn }) => {
		await signIn();
		api.on('get', '/api/series', 200, listPage([]));
		api.on('post', '/api/series', 201, ({ body }) => series({ ...body }));

		await page.goto(SERIES);
		const dialog = await openAdd(page);
		await dialog.getByRole('button', { name: 'episode up' }).click();
		await dialog.getByPlaceholder('title').fill('  severance ');
		await dialog.getByPlaceholder('title').press('Enter');

		await expect(page.getByText('series added.')).toBeVisible();
		await expect(dialog).toBeHidden();
		await expect(page.getByRole('row', { name: 'open severance' })).toContainText('S1E2');
		expect(api.calls('post', '/api/series').map((call) => call.body)).toEqual([{ title: 'severance', season: 1, episode: 2 }]);
	});

	test('shows a refusal beside the title', async ({ page, api, signIn }) => {
		await signIn();
		api.on('get', '/api/series', 200, listPage([]));
		api.fail('post', '/api/series', 409, 'already tracking that title');

		await page.goto(SERIES);
		const dialog = await openAdd(page);
		await dialog.getByPlaceholder('title').fill('dark');
		await dialog.getByRole('button', { name: 'add series' }).click();

		await expect(dialog.getByText('already tracking that title')).toBeVisible();
		await expect(dialog).toBeVisible();
	});
});

test.describe('edit', () => {
	async function openRow(page: Page, api: ApiMock, row: SeriesRead) {
		api.on('get', '/api/series', 200, listPage([row]));
		await page.goto(SERIES);
		await page.getByRole('row', { name: `open ${row.title}` }).click();

		return editDialog(page);
	}

	test('opens from the keyboard too', async ({ page, api, signIn }) => {
		await signIn();
		api.on('get', '/api/series', 200, listPage([series({ title: 'dark' })]));

		await page.goto(SERIES);
		await page.getByRole('row', { name: 'open dark' }).press('Enter');

		await expect(editDialog(page).getByRole('heading', { name: 'dark' })).toBeVisible();
	});

	test('saves season and episode once the clicking stops', async ({ page, api, signIn }) => {
		await page.clock.install();
		await signIn();
		const row = series({ title: 'dark' });
		api.on('patch', '/api/series/{series_id}', 200, ({ body }) => ({ ...row, season: body.season ?? row.season, episode: body.episode ?? row.episode }));

		const dialog = await openRow(page, api, row);
		await dialog.getByRole('button', { name: 'episode up' }).click();
		await dialog.getByRole('button', { name: 'episode up' }).click();
		await page.clock.runFor(400);
		expect(api.calls('patch', '/api/series/{series_id}')).toHaveLength(0);

		await page.clock.runFor(200);

		await expect.poll(() => api.calls('patch', '/api/series/{series_id}').map((call) => call.body)).toEqual([{ season: 1, episode: 3 }]);
		await expect(page.getByRole('row', { name: 'open dark', includeHidden: true })).toContainText('S1E3');
	});

	test('closing sends what is still waiting', async ({ page, api, signIn }) => {
		await page.clock.install();
		await signIn();
		const row = series({ title: 'dark' });
		api.on('patch', '/api/series/{series_id}', 200, ({ body }) => ({ ...row, season: body.season ?? row.season, episode: body.episode ?? row.episode }));

		const dialog = await openRow(page, api, row);
		await dialog.getByRole('button', { name: 'season up' }).click();
		await dialog.getByRole('button', { name: 'done' }).click();

		await expect.poll(() => api.calls('patch', '/api/series/{series_id}').map((call) => call.body)).toEqual([{ season: 2, episode: 1 }]);
		await expect(dialog).toBeHidden();
	});

	test('puts the counts back when the save fails', async ({ page, api, signIn }) => {
		await page.clock.install();
		await signIn();
		api.fail('patch', '/api/series/{series_id}', 500, 'save refused');

		const dialog = await openRow(page, api, series({ title: 'dark', episode: 4 }));
		await dialog.getByRole('button', { name: 'episode up' }).click();
		await expect(dialog.getByLabel('episode', { exact: true })).toHaveValue('5');
		await page.clock.runFor(600);

		await expect(page.getByText('save refused')).toBeVisible();
		await expect(dialog.getByLabel('episode', { exact: true })).toHaveValue('4');
	});

	test('an emptied count falls back to the saved one', async ({ page, api, signIn }) => {
		await page.clock.install();
		await signIn();

		const dialog = await openRow(page, api, series({ title: 'dark', season: 3 }));
		const season = dialog.getByLabel('season', { exact: true });
		await season.fill('');
		await season.blur();

		await expect(season).toHaveValue('3');
	});

	test('renames after asking', async ({ page, api, signIn }) => {
		await signIn();
		const row = series({ title: 'dark' });
		api.on('patch', '/api/series/{series_id}', 200, ({ body }) => ({ ...row, title: body.title ?? row.title }));

		const dialog = await openRow(page, api, row);
		await dialog.getByLabel('title', { exact: true }).fill(' dark matter ');
		await dialog.getByRole('button', { name: 'rename' }).click();

		const confirm = page.getByRole('alertdialog', { name: 'rename series' });
		await expect(confirm).toContainText('dark becomes dark matter.');
		await confirm.getByRole('button', { name: 'rename' }).click();

		await expect(dialog.getByRole('heading', { name: 'dark matter' })).toBeVisible();
		await expect(page.getByRole('row', { name: 'open dark matter', includeHidden: true })).toBeAttached();
		expect(api.calls('patch', '/api/series/{series_id}').map((call) => call.body)).toEqual([{ title: 'dark matter' }]);
	});

	test('a rename onto a tracked title is refused before it is sent', async ({ page, api, signIn }) => {
		await signIn();
		const row = series({ title: 'dark' });
		api.on('get', '/api/series', 200, listPage([row, series({ title: 'lost' })]));

		await page.goto(SERIES);
		await page.getByRole('row', { name: 'open dark' }).click();
		const dialog = editDialog(page);
		await dialog.getByLabel('title', { exact: true }).fill('LOST');

		await expect(dialog.getByText('already tracking that title')).toBeVisible();
		await expect(dialog.getByRole('button', { name: 'rename' })).toBeDisabled();
	});

	test('marks completed after asking', async ({ page, api, signIn }) => {
		await signIn();
		const row = series({ title: 'dark' });
		api.on('patch', '/api/series/{series_id}', 200, ({ body }) => ({ ...row, completed: body.completed ?? row.completed }));

		const dialog = await openRow(page, api, row);
		await dialog.getByRole('checkbox', { name: 'completed' }).click();

		const confirm = page.getByRole('alertdialog', { name: 'mark completed' });
		await expect(confirm).toContainText('dark is done.');
		await confirm.getByRole('button', { name: 'mark completed' }).click();

		await expect(dialog.getByRole('checkbox', { name: 'completed' })).toBeChecked();
		expect(api.calls('patch', '/api/series/{series_id}').map((call) => call.body)).toEqual([{ completed: true }]);
	});

	test('cancelling the completed question changes nothing', async ({ page, api, signIn }) => {
		await signIn();

		const dialog = await openRow(page, api, series({ title: 'dark', completed: true }));
		await dialog.getByRole('checkbox', { name: 'completed' }).click();

		const confirm = page.getByRole('alertdialog', { name: 'mark not completed' });
		await confirm.getByRole('button', { name: 'cancel' }).click();

		await expect(confirm).toBeHidden();
		await expect(dialog.getByRole('checkbox', { name: 'completed' })).toBeChecked();
	});

	test('deletes after asking', async ({ page, api, signIn }) => {
		await signIn();
		const row = series({ title: 'dark' });
		api.on('delete', '/api/series/{series_id}', 204);

		const dialog = await openRow(page, api, row);
		await dialog.getByRole('button', { name: 'delete' }).click();

		const confirm = page.getByRole('alertdialog', { name: 'delete this series' });
		await expect(confirm).toContainText('dark goes for good. there is no undo.');
		await confirm.getByRole('button', { name: 'delete series' }).click();

		await expect(page.getByText('series deleted.')).toBeVisible();
		await expect(page.getByRole('row', { name: 'open dark' })).toHaveCount(0);
		expect(api.calls('delete', '/api/series/{series_id}').map((call) => call.params.series_id)).toEqual([row.id]);
	});

	test('a failed delete says why in the dialog', async ({ page, api, signIn }) => {
		await signIn();
		api.fail('delete', '/api/series/{series_id}', 500, 'delete refused');

		const dialog = await openRow(page, api, series({ title: 'dark' }));
		await dialog.getByRole('button', { name: 'delete' }).click();
		await page.getByRole('alertdialog').getByRole('button', { name: 'delete series' }).click();

		await expect(dialog.getByText('delete refused')).toBeVisible();
	});
});
