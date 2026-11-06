import type { Page } from '@playwright/test';
import { type ApiMock, deferred, Failure } from './fixtures/api';
import { note, listPage, stamp, summary } from './fixtures/data';
import { expect, test } from './fixtures/test';

function cards(page: Page) {
	return page.getByRole('main').getByRole('button', { name: /created/ });
}

function listCalls(api: ApiMock) {
	return api.calls('get', '/api/notes').filter((call) => call.query.get('limit') === '25');
}

function mockHome(api: ApiMock) {
	api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });
	api.on('get', '/api/health/db', 200, { status: 'ok' });
}

async function navigate(page: Page, label: string) {
	await page.getByRole('button', { name: 'open navigation' }).click();
	await page.getByRole('navigation').getByRole('link', { name: label, exact: true }).click();
}

test.beforeEach(async ({ signIn }) => {
	await signIn();
});

test('shows a spinner, then the notes newest first', async ({ page, api }) => {
	const gate = deferred();
	const oldest = note({ title: 'oldest', date_last_updated: stamp(1) });
	const newest = note({ title: 'newest', date_last_updated: stamp(3) });
	const middle = note({ title: 'middle', date_last_updated: stamp(2) });
	api.on('get', '/api/notes', 200, async () => {
		await gate.promise;

		return listPage([oldest, newest, middle].map(summary));
	});

	await page.goto('/notes');

	await expect(page.getByRole('main').locator('.animate-spinner')).toBeVisible();
	gate.release();
	await expect(cards(page)).toHaveText([/^newest/, /^middle/, /^oldest/]);
	expect(listCalls(api)).toHaveLength(1);
});

test('says when there are no notes', async ({ page, api }) => {
	api.on('get', '/api/notes', 200, listPage([]));

	await page.goto('/notes');

	await expect(page.getByText('no notes yet.')).toBeVisible();
});

test('shows the error the api answers with', async ({ page, api }) => {
	api.fail('get', '/api/notes', 500, 'database unreachable');

	await page.goto('/notes');

	await expect(page.getByText('database unreachable')).toBeVisible();
	await expect(page.getByText('no notes yet.')).toBeHidden();
});

test('loads the next page once the end of the list scrolls into view', async ({ page, api }) => {
	const first = Array.from({ length: 25 }, (_, index) => summary(note({ title: `first ${index}`, date_last_updated: stamp(100 - index) })));
	const second = [summary(note({ title: 'from page two', date_last_updated: stamp(0) }))];
	api.on('get', '/api/notes', 200, (call) => (call.query.get('cursor') === 'c1' ? listPage(second) : listPage(first, 'c1')));

	await page.goto('/notes');

	await expect(cards(page)).toHaveCount(25);
	expect(listCalls(api)).toHaveLength(1);

	await page.getByRole('main').evaluate((main) => main.scrollTo(0, main.scrollHeight));

	await expect(page.getByRole('button', { name: /^from page two/ })).toBeVisible();
	await expect(cards(page)).toHaveCount(26);
	expect(listCalls(api).map((call) => call.query.get('cursor'))).toEqual([null, 'c1']);
});

test('a page that fails to load can be asked for again', async ({ page, api }) => {
	let attempts = 0;
	api.on('get', '/api/notes', 200, (call) => {
		if (call.query.get('cursor') === null) return listPage([summary(note({ title: 'first' }))], 'c1');

		attempts += 1;

		return attempts === 1 ? new Failure(500, 'could not page') : listPage([summary(note({ title: 'second' }))]);
	});

	await page.goto('/notes');

	await expect(page.getByText('could not page')).toBeVisible();
	await page.getByRole('button', { name: 'try again' }).click();

	await expect(page.getByRole('button', { name: /^second/ })).toBeVisible();
	await expect(page.getByText('could not page')).toBeHidden();
	await expect(page.getByRole('button', { name: 'try again' })).toBeHidden();
});

test('a new note opens on the write tab, saves to the top of the list, and stays open as that note', async ({ page, api }) => {
	const older = note({ title: 'older', date_last_updated: stamp(1) });
	const created = note({ title: 'fresh', content: 'body', date_last_updated: stamp(9) });
	api.on('get', '/api/notes', 200, listPage([summary(older)]));
	api.on('post', '/api/notes', 201, created);

	await page.goto('/notes');
	await page.getByRole('button', { name: 'new note' }).click();

	const dialog = page.getByRole('dialog');
	await expect(dialog.getByRole('tab', { name: 'write' })).toHaveAttribute('aria-selected', 'true');
	await dialog.getByLabel('note title').fill('  fresh  ');
	await dialog.getByLabel('note content').fill('body');
	await expect(dialog.getByText('4 / 5 000 000')).toBeVisible();
	await dialog.getByRole('button', { name: 'save' }).click();

	await expect(dialog.getByRole('button', { name: 'delete note' })).toBeVisible();
	await expect(dialog.getByLabel('note title')).toHaveValue('fresh');
	await expect(dialog.getByRole('button', { name: 'save' })).toBeDisabled();
	expect(api.calls('post', '/api/notes').map((call) => call.body)).toEqual([{ title: 'fresh', content: 'body' }]);

	await dialog.getByRole('button', { name: 'close' }).click();
	await expect(dialog).toBeHidden();
	await expect(page.getByRole('alertdialog')).toBeHidden();
	await expect(cards(page)).toHaveText([/^fresh/, /^older/]);
});

test('a second save patches the note the first one created', async ({ page, api }) => {
	const created = note({ title: 'fresh', content: 'body' });
	api.on('get', '/api/notes', 200, listPage([]));
	api.on('post', '/api/notes', 201, created);
	api.on('patch', '/api/notes/{note_id}', 200, (call) => ({ ...created, content: call.body.content ?? created.content }));

	await page.goto('/notes');
	await page.getByRole('button', { name: 'new note' }).click();

	const dialog = page.getByRole('dialog');
	const save = dialog.getByRole('button', { name: 'save' });
	await dialog.getByLabel('note title').fill('fresh');
	await dialog.getByLabel('note content').fill('body');
	await save.click();
	await expect(save).toBeDisabled();

	await dialog.getByLabel('note content').fill('body, again');
	await save.click();
	await expect(save).toBeDisabled();

	expect(api.calls('post', '/api/notes')).toHaveLength(1);
	const patches = api.calls('patch', '/api/notes/{note_id}');
	expect(patches.map((call) => call.params.note_id)).toEqual([created.id]);
	expect(patches.map((call) => call.body)).toEqual([{ title: 'fresh', content: 'body, again' }]);
});

test('closing a new note with nothing in it asks nothing', async ({ page, api }) => {
	api.on('get', '/api/notes', 200, listPage([]));

	await page.goto('/notes');
	await page.getByRole('button', { name: 'new note' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'close' }).click();

	await expect(page.getByRole('dialog')).toBeHidden();
	await expect(page.getByRole('alertdialog')).toBeHidden();
});

test('save waits for a title with a letter or digit in it', async ({ page, api }) => {
	api.on('get', '/api/notes', 200, listPage([]));

	await page.goto('/notes');
	await page.getByRole('button', { name: 'new note' }).click();

	const dialog = page.getByRole('dialog');
	const save = dialog.getByRole('button', { name: 'save' });
	await expect(save).toBeDisabled();
	await dialog.getByLabel('note title').fill('!!! ---');
	await expect(save).toBeDisabled();
	await dialog.getByLabel('note title').fill('!!! a');
	await expect(save).toBeEnabled();
});

test('save waits for content within five million characters', async ({ page, api }) => {
	api.on('get', '/api/notes', 200, listPage([]));

	await page.goto('/notes');
	await page.getByRole('button', { name: 'new note' }).click();

	const dialog = page.getByRole('dialog');
	await dialog.getByLabel('note title').fill('big');
	await dialog.getByLabel('note content').evaluate((element: HTMLTextAreaElement, length) => {
		Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(element, 'a'.repeat(length));
		element.dispatchEvent(new Event('input', { bubbles: true }));
	}, 5_000_001);

	await expect(dialog.getByText('5 000 001 / 5 000 000')).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'save' })).toBeDisabled();
});

test('an existing note opens on its preview and saves its edits without closing', async ({ page, api }) => {
	const existing = note({ title: 'kept', content: '# hello\n\nworld', date_last_updated: stamp(1) });
	api.on('get', '/api/notes', 200, listPage([summary(existing)]));
	api.on('get', '/api/notes/{note_id}', 200, existing);
	api.on('patch', '/api/notes/{note_id}', 200, (call) => ({
		...existing,
		title: call.body.title ?? existing.title,
		content: call.body.content ?? existing.content,
		date_last_updated: stamp(5),
	}));

	await page.goto('/notes');
	await page.getByRole('button', { name: /^kept/ }).click();

	const dialog = page.getByRole('dialog');
	await expect(dialog.getByRole('tab', { name: 'preview' })).toHaveAttribute('aria-selected', 'true');
	await expect(dialog.getByRole('heading', { name: 'hello' })).toBeVisible();
	await expect(dialog.getByLabel('note title')).toHaveValue('kept');

	await dialog.getByRole('tab', { name: 'write' }).click();
	await dialog.getByLabel('note content').fill('# changed');
	await dialog.getByLabel('note title').fill('renamed');
	await dialog.getByRole('button', { name: 'save' }).click();

	await expect(dialog.getByRole('button', { name: 'save' })).toBeDisabled();
	await expect(dialog.getByLabel('note content')).toHaveValue('# changed');
	const patches = api.calls('patch', '/api/notes/{note_id}');
	expect(patches.map((call) => call.params.note_id)).toEqual([existing.id]);
	expect(patches.map((call) => call.body)).toEqual([{ title: 'renamed', content: '# changed' }]);

	await dialog.getByRole('button', { name: 'close' }).click();
	await expect(dialog).toBeHidden();
	await expect(page.getByRole('alertdialog')).toBeHidden();
	await expect(cards(page)).toHaveText([/^renamed/]);
});

test('save stays off until something changes, and an edit undone turns it off again', async ({ page, api }) => {
	const existing = note({ title: 'kept', content: 'body' });
	api.on('get', '/api/notes', 200, listPage([summary(existing)]));
	api.on('get', '/api/notes/{note_id}', 200, existing);

	await page.goto('/notes');
	await page.getByRole('button', { name: /^kept/ }).click();

	const dialog = page.getByRole('dialog');
	const save = dialog.getByRole('button', { name: 'save' });
	await expect(save).toBeDisabled();

	await dialog.getByLabel('note title').fill('kept!');
	await expect(save).toBeEnabled();
	await dialog.getByLabel('note title').fill('kept');
	await expect(save).toBeDisabled();

	await dialog.getByRole('tab', { name: 'write' }).click();
	await dialog.getByLabel('note content').fill('bode');
	await expect(save).toBeEnabled();
	await dialog.getByLabel('note content').fill('body');
	await expect(save).toBeDisabled();

	await dialog.getByRole('button', { name: 'close' }).click();
	await expect(dialog).toBeHidden();
	await expect(page.getByRole('alertdialog')).toBeHidden();
});

test('a failed save stays in the dialog and says why', async ({ page, api }) => {
	const existing = note({ title: 'kept' });
	api.on('get', '/api/notes', 200, listPage([summary(existing)]));
	api.on('get', '/api/notes/{note_id}', 200, existing);
	api.fail('patch', '/api/notes/{note_id}', 413, 'note is larger than 10MB');

	await page.goto('/notes');
	await page.getByRole('button', { name: /^kept/ }).click();
	await page.getByRole('dialog').getByLabel('note title').fill('kept again');
	await page.getByRole('dialog').getByRole('button', { name: 'save' }).click();

	await expect(page.getByRole('dialog').getByText('note is larger than 10MB')).toBeVisible();
});

test('closing an edited note asks first, and keep editing keeps the edit', async ({ page, api }) => {
	const existing = note({ title: 'kept' });
	api.on('get', '/api/notes', 200, listPage([summary(existing)]));
	api.on('get', '/api/notes/{note_id}', 200, existing);

	await page.goto('/notes');
	await page.getByRole('button', { name: /^kept/ }).click();

	const dialog = page.getByRole('dialog');
	await dialog.getByLabel('note title').fill('half done');
	await dialog.getByRole('button', { name: 'close' }).click();

	const alert = page.getByRole('alertdialog');
	await expect(alert.getByRole('heading', { name: 'unsaved changes' })).toBeVisible();
	await alert.getByRole('button', { name: 'keep editing' }).click();

	await expect(alert).toBeHidden();
	await expect(dialog.getByLabel('note title')).toHaveValue('half done');
});

test('discarding an edit closes without sending it', async ({ page, api }) => {
	const existing = note({ title: 'kept' });
	api.on('get', '/api/notes', 200, listPage([summary(existing)]));
	api.on('get', '/api/notes/{note_id}', 200, existing);

	await page.goto('/notes');
	await page.getByRole('button', { name: /^kept/ }).click();
	await page.getByRole('dialog').getByLabel('note title').fill('half done');
	await page.keyboard.press('Escape');
	await page.getByRole('alertdialog').getByRole('button', { name: 'discard changes' }).click();

	await expect(page.getByRole('dialog')).toBeHidden();
	await expect(cards(page)).toHaveText([/^kept/]);
	expect(api.calls('patch', '/api/notes/{note_id}')).toHaveLength(0);
});

test('save from the unsaved-changes question sends the edit', async ({ page, api }) => {
	const existing = note({ title: 'kept' });
	api.on('get', '/api/notes', 200, listPage([summary(existing)]));
	api.on('get', '/api/notes/{note_id}', 200, existing);
	api.on('patch', '/api/notes/{note_id}', 200, { ...existing, title: 'finished', date_last_updated: stamp(5) });

	await page.goto('/notes');
	await page.getByRole('button', { name: /^kept/ }).click();
	await page.getByRole('dialog').getByLabel('note title').fill('finished');
	await page.getByRole('dialog').getByRole('button', { name: 'close' }).click();
	await page.getByRole('alertdialog').getByRole('button', { name: 'save' }).click();

	await expect(page.getByRole('dialog')).toBeHidden();
	expect(api.calls('patch', '/api/notes/{note_id}').map((call) => call.body)).toEqual([{ title: 'finished', content: existing.content }]);
	await expect(cards(page)).toHaveText([/^finished/]);
});

test('deleting a note asks first, then removes it', async ({ page, api }) => {
	const doomed = note({ title: 'doomed', date_last_updated: stamp(2) });
	const other = note({ title: 'other', date_last_updated: stamp(1) });
	api.on('get', '/api/notes', 200, listPage([doomed, other].map(summary)));
	api.on('get', '/api/notes/{note_id}', 200, doomed);
	api.on('delete', '/api/notes/{note_id}', 204);

	await page.goto('/notes');
	await page.getByRole('button', { name: /^doomed/ }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'delete note' }).click();

	const alert = page.getByRole('alertdialog');
	await expect(alert.getByRole('heading', { name: 'delete this note' })).toBeVisible();
	await expect(alert).toContainText('doomed goes for good. there is no undo.');
	await alert.getByRole('button', { name: 'delete note' }).click();

	await expect(page.getByRole('dialog')).toBeHidden();
	await expect(cards(page)).toHaveText([/^other/]);
	expect(api.calls('delete', '/api/notes/{note_id}').map((call) => call.params.note_id)).toEqual([doomed.id]);
});

test('cancelling a delete keeps the note', async ({ page, api }) => {
	const kept = note({ title: 'kept' });
	api.on('get', '/api/notes', 200, listPage([summary(kept)]));
	api.on('get', '/api/notes/{note_id}', 200, kept);

	await page.goto('/notes');
	await page.getByRole('button', { name: /^kept/ }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'delete note' }).click();
	await page.getByRole('alertdialog').getByRole('button', { name: 'cancel' }).click();

	await expect(page.getByRole('alertdialog')).toBeHidden();
	await expect(page.getByRole('dialog')).toBeVisible();
	expect(api.calls('delete', '/api/notes/{note_id}')).toHaveLength(0);
});

test('leaving and coming back asks for nothing again', async ({ page, api }) => {
	const existing = note({ title: 'cached' });
	mockHome(api);
	api.on('get', '/api/notes', 200, (call) => (call.query.get('limit') === '5' ? listPage([]) : listPage([summary(existing)])));
	api.on('get', '/api/notes/{note_id}', 200, existing);

	await page.goto('/notes');
	await page.getByRole('button', { name: /^cached/ }).click();
	await expect(page.getByRole('dialog').getByLabel('note title')).toHaveValue('cached');
	await page.getByRole('dialog').getByRole('button', { name: 'close' }).click();

	await navigate(page, 'home');
	await expect(page.getByRole('heading', { name: /^welcome/ })).toBeVisible();
	await navigate(page, 'notes');
	await page.getByRole('button', { name: /^cached/ }).click();

	await expect(page.getByRole('dialog').getByLabel('note title')).toHaveValue('cached');
	expect(listCalls(api)).toHaveLength(1);
	expect(api.calls('get', '/api/notes/{note_id}')).toHaveLength(1);
});

test('a recent note on home opens straight into its dialog, once', async ({ page, api }) => {
	const recent = note({ title: 'from home', content: 'opened from home' });
	mockHome(api);
	api.on('get', '/api/notes', 200, listPage([summary(recent)]));
	api.on('get', '/api/notes/{note_id}', 200, recent);

	await page.goto('/home');
	await page.getByRole('link', { name: /^from home/ }).click();

	await expect(page).toHaveURL('/notes');
	await expect(page.getByRole('dialog').getByRole('tabpanel').getByText('opened from home')).toBeVisible();

	await page.reload();

	await expect(cards(page)).toHaveText([/^from home/]);
	await expect(page.getByRole('dialog')).toBeHidden();
});
