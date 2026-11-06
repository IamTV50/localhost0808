import type { Page } from '@playwright/test';
import type { ApiMock } from './fixtures/api';
import { admin, guest, listPage, ROLES, stamp, user, type UserListItem } from './fixtures/data';
import { expect, test } from './fixtures/test';

const USERS = '/admin/users';
const PASSWORD = 'n3w-passw0rd!';

async function visit(page: Page, api: ApiMock, me: UserListItem, others: UserListItem[]) {
	api.on('get', '/api/users', 200, listPage([me, ...others]));
	api.on('get', '/api/roles', 200, [ROLES.admin, ROLES.guest]);
	await page.goto(USERS);
	await expect(page.getByRole('cell', { name: me.username, exact: true })).toBeVisible();
}

function row(page: Page, username: string) {
	return page.getByRole('row').filter({ has: page.getByRole('cell', { name: username, exact: true }) });
}

test('a guest is sent home and never sees the page', async ({ page, api, signIn }) => {
	await signIn(guest());
	api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });
	api.on('get', '/api/health/db', 200, { status: 'ok' });
	api.on('get', '/api/notes', 200, listPage([]));

	await page.goto(USERS);

	await expect(page).toHaveURL('/home');
	expect(api.calls('get', '/api/users')).toHaveLength(0);
});

test('lists username, lowercased role and date created', async ({ page, api, signIn }) => {
	const me = admin({ date_created: stamp(0) });
	await signIn(me);
	await visit(page, api, me, [guest({ date_created: stamp(30) })]);

	await expect(row(page, 'ada')).toContainText('admin');
	await expect(row(page, 'ada')).toContainText('01-01-2026 12:00');
	await expect(row(page, 'gus')).toContainText('guest');
	await expect(row(page, 'gus')).toContainText('01-01-2026 12:30');
});

test('a user with a live session wears an active badge', async ({ page, api, signIn }) => {
	const me = admin({ active: true });
	await signIn(me);
	await visit(page, api, me, [guest()]);

	await expect(row(page, 'ada').getByText('active', { exact: true })).toBeVisible();
	await expect(row(page, 'gus').getByText('active', { exact: true })).toHaveCount(0);
});

test('shows the error the api gives', async ({ page, api, signIn }) => {
	await signIn();
	api.fail('get', '/api/users', 500, 'users fell over');
	api.on('get', '/api/roles', 200, [ROLES.admin, ROLES.guest]);

	await page.goto(USERS);

	await expect(page.getByText('users fell over')).toBeVisible();
});

test('a failed roles request is a toast', async ({ page, api, signIn }) => {
	const me = admin();
	await signIn(me);
	api.on('get', '/api/users', 200, listPage([me]));
	api.fail('get', '/api/roles', 500, 'roles fell over');

	await page.goto(USERS);

	await expect(page.getByText('roles fell over')).toBeVisible();
});

test('pages forward and back, reusing the cursors it has walked', async ({ page, api, signIn }) => {
	const me = admin();
	await signIn(me);
	const first = [me, ...Array.from({ length: 19 }, (_, index) => user({ username: `first${index}` }))];
	const second = [user({ username: 'second0' }), user({ username: 'second1' })];

	api.on('get', '/api/users', 200, ({ query }) => (query.get('cursor') === 'c1' ? listPage(second) : listPage(first, 'c1')));
	api.on('get', '/api/roles', 200, [ROLES.admin, ROLES.guest]);

	await page.goto(USERS);
	const previous = page.getByRole('button', { name: 'previous page' });
	const next = page.getByRole('button', { name: 'next page' });

	await expect(page.getByText('1 - 20')).toBeVisible();
	await expect(previous).toBeDisabled();

	await next.click();
	await expect(page.getByText('21 - 22')).toBeVisible();
	await expect(row(page, 'second1')).toBeVisible();
	await expect(next).toBeDisabled();

	await previous.click();
	await expect(page.getByText('1 - 20')).toBeVisible();

	await next.click();
	await expect(page.getByText('21 - 22')).toBeVisible();

	expect(api.calls('get', '/api/users').map((call) => [call.query.get('limit'), call.query.get('cursor')])).toEqual([
		['20', null],
		['20', 'c1'],
		['20', null],
		['20', 'c1'],
	]);
});

test.describe('select and delete', () => {
	test('you cannot select yourself, and select all skips you', async ({ page, api, signIn }) => {
		const me = admin();
		await signIn(me);
		await visit(page, api, me, [user({ username: 'bob' }), user({ username: 'cat' })]);

		const deleteSelected = page.getByRole('button', { name: 'delete selected users' });
		await expect(page.getByRole('checkbox', { name: 'you cannot select yourself' })).toBeDisabled();
		await expect(deleteSelected).toBeDisabled();

		await page.getByRole('checkbox', { name: 'select every user on this page' }).click();

		await expect(page.getByRole('checkbox', { name: 'select bob' })).toBeChecked();
		await expect(page.getByRole('checkbox', { name: 'select cat' })).toBeChecked();
		await expect(page.getByRole('checkbox', { name: 'you cannot select yourself' })).not.toBeChecked();
		await expect(deleteSelected).toBeEnabled();

		await page.getByRole('checkbox', { name: 'select every user on this page' }).click();
		await expect(page.getByRole('checkbox', { name: 'select bob' })).not.toBeChecked();
		await expect(deleteSelected).toBeDisabled();
	});

	test('deletes the selection after asking, then starts again from the top', async ({ page, api, signIn }) => {
		const me = admin();
		await signIn(me);
		const bob = user({ username: 'bob' });
		const cat = user({ username: 'cat' });
		await visit(page, api, me, [bob, cat]);
		api.on('delete', '/api/users', 204);

		await page.getByRole('checkbox', { name: 'select bob' }).click();
		await page.getByRole('checkbox', { name: 'select cat' }).click();
		await page.getByRole('button', { name: 'delete selected users' }).click();

		const confirm = page.getByRole('alertdialog', { name: 'delete 2 selected users' });
		await expect(confirm).toContainText('are you sure you want to delete 2 selected users?');
		await confirm.getByRole('button', { name: 'delete' }).click();

		await expect(page.getByText('2 users deleted.')).toBeVisible();
		expect(api.calls('delete', '/api/users').map((call) => call.body)).toEqual([{ ids: [bob.id, cat.id] }]);
		await expect.poll(() => api.calls('get', '/api/users').length).toBe(2);
	});

	test('deletes one row from its menu, and not your own', async ({ page, api, signIn }) => {
		const me = admin();
		await signIn(me);
		const bob = user({ username: 'bob' });
		await visit(page, api, me, [bob]);
		api.on('delete', '/api/users', 204);

		await page.getByRole('button', { name: `more for ${me.username}` }).click();
		await expect(page.getByRole('menuitem', { name: 'delete' })).toBeDisabled();
		await page.keyboard.press('Escape');

		await page.getByRole('button', { name: 'more for bob' }).click();
		await page.getByRole('menuitem', { name: 'delete' }).click();

		const confirm = page.getByRole('alertdialog', { name: 'delete this user' });
		await expect(confirm).toContainText('bob goes for good, notes and all. there is no undo.');
		await confirm.getByRole('button', { name: 'delete' }).click();

		await expect(page.getByText('user deleted.')).toBeVisible();
		expect(api.calls('delete', '/api/users').map((call) => call.body)).toEqual([{ ids: [bob.id] }]);
	});

	test('cancelling sends nothing', async ({ page, api, signIn }) => {
		const me = admin();
		await signIn(me);
		await visit(page, api, me, [user({ username: 'bob' })]);

		await page.getByRole('checkbox', { name: 'select bob' }).click();
		await page.getByRole('button', { name: 'delete selected users' }).click();
		await page.getByRole('alertdialog').getByRole('button', { name: 'cancel' }).click();

		await expect(page.getByRole('alertdialog')).toBeHidden();
		await expect(page.getByRole('checkbox', { name: 'select bob' })).toBeChecked();
	});

	test('a failed delete is a toast', async ({ page, api, signIn }) => {
		const me = admin();
		await signIn(me);
		await visit(page, api, me, [user({ username: 'bob' })]);
		api.fail('delete', '/api/users', 500, 'delete refused');

		await page.getByRole('checkbox', { name: 'select bob' }).click();
		await page.getByRole('button', { name: 'delete selected users' }).click();
		await page.getByRole('alertdialog').getByRole('button', { name: 'delete' }).click();

		await expect(page.getByText('delete refused')).toBeVisible();
		await expect(row(page, 'bob')).toBeVisible();
	});
});

test.describe('add', () => {
	test('starts on guest, names what is wrong, and adds', async ({ page, api, signIn }) => {
		const me = admin();
		await signIn(me);
		await visit(page, api, me, []);
		api.on('post', '/api/users/register', 201, ({ body }) => ({ id: 'x', username: body.username, role: ROLES.guest }));

		await page.getByRole('button', { name: 'add user' }).click();
		const dialog = page.getByRole('dialog', { name: 'add user' });
		const save = dialog.getByRole('button', { name: 'add user' });

		await expect(dialog.getByRole('combobox', { name: 'role' })).toHaveText('guest');
		await expect(save).toBeDisabled();

		await dialog.getByPlaceholder('username').fill('no');
		await expect(dialog.getByText('a username is at least 3 characters.')).toBeVisible();
		await dialog.getByPlaceholder('username').fill('no way');
		await expect(dialog.getByText('letters, numbers, dot, dash and underscore only.')).toBeVisible();
		await dialog.getByPlaceholder('username').fill('dee');

		await dialog.getByPlaceholder('password').fill('password');
		await expect(dialog.getByText('a password needs a number.')).toBeVisible();
		await dialog.getByPlaceholder('password').fill(PASSWORD);
		await expect(save).toBeEnabled();

		await save.click();

		await expect(page.getByText('user added.')).toBeVisible();
		await expect(dialog).toBeHidden();
		expect(api.calls('post', '/api/users/register').map((call) => call.body)).toEqual([
			{ username: 'dee', password: PASSWORD, role_id: ROLES.guest.id },
		]);
		await expect.poll(() => api.calls('get', '/api/users').length).toBe(2);
	});

	test('sends the role picked', async ({ page, api, signIn }) => {
		const me = admin();
		await signIn(me);
		await visit(page, api, me, []);
		api.on('post', '/api/users/register', 201, ({ body }) => ({ id: 'x', username: body.username, role: ROLES.admin }));

		await page.getByRole('button', { name: 'add user' }).click();
		const dialog = page.getByRole('dialog', { name: 'add user' });
		await dialog.getByPlaceholder('username').fill('dee');
		await dialog.getByPlaceholder('password').fill(PASSWORD);
		await dialog.getByRole('combobox', { name: 'role' }).click();
		await page.getByRole('option', { name: 'admin' }).click();
		await dialog.getByRole('button', { name: 'add user' }).click();

		await expect(page.getByText('user added.')).toBeVisible();
		expect(api.calls('post', '/api/users/register')[0].body.role_id).toBe(ROLES.admin.id);
	});

	test('shows a refusal in the dialog', async ({ page, api, signIn }) => {
		const me = admin();
		await signIn(me);
		await visit(page, api, me, []);
		api.fail('post', '/api/users/register', 409, 'that username is taken');

		await page.getByRole('button', { name: 'add user' }).click();
		const dialog = page.getByRole('dialog', { name: 'add user' });
		await dialog.getByPlaceholder('username').fill('dee');
		await dialog.getByPlaceholder('password').fill(PASSWORD);
		await dialog.getByRole('button', { name: 'add user' }).click();

		await expect(dialog.getByText('that username is taken')).toBeVisible();
	});
});

test.describe('edit', () => {
	async function openEdit(page: Page, username: string) {
		await page.getByRole('button', { name: `more for ${username}` }).click();
		await page.getByRole('menuitem', { name: 'edit' }).click();

		return page.getByRole('dialog', { name: 'edit user' });
	}

	test('your own role is shown and not offered', async ({ page, api, signIn }) => {
		const me = admin();
		await signIn(me);
		await visit(page, api, me, []);

		const dialog = await openEdit(page, me.username);

		await expect(dialog.getByRole('combobox', { name: 'role' })).toBeDisabled();
		await expect(dialog.getByText('your own role is not yours to change.')).toBeVisible();
		await expect(dialog.getByRole('button', { name: 'save' })).toBeDisabled();
	});

	test('warns when the change lands on your own account', async ({ page, api, signIn }) => {
		const me = admin();
		await signIn(me);
		await visit(page, api, me, []);

		const dialog = await openEdit(page, me.username);
		await dialog.getByPlaceholder('new password, or leave it empty').fill(PASSWORD);
		await dialog.getByRole('button', { name: 'save' }).click();

		await expect(page.getByRole('alertdialog', { name: 'save changes' })).toContainText('this is your own account: you are changing your own password.');
	});

	test('sends username, role and password in that order', async ({ page, api, signIn }) => {
		const me = admin();
		await signIn(me);
		const bob = user({ username: 'bob', role: ROLES.guest });
		await visit(page, api, me, [bob]);

		const order: string[] = [];
		api.on('patch', '/api/users/{user_id}', 200, ({ body }) => {
			order.push('username');

			return { id: bob.id, username: body.username, role: bob.role };
		});
		api.on('patch', '/api/users/{user_id}/role', 200, () => {
			order.push('role');

			return { ...bob, username: 'robert', role: ROLES.admin };
		});
		api.on('patch', '/api/users/{user_id}/password/reset', 204, () => {
			order.push('password');
		});

		const dialog = await openEdit(page, 'bob');
		await dialog.getByPlaceholder('username').fill(' robert ');
		await dialog.getByRole('combobox', { name: 'role' }).click();
		await page.getByRole('option', { name: 'admin' }).click();
		await dialog.getByPlaceholder('new password, or leave it empty').fill(PASSWORD);
		await dialog.getByRole('button', { name: 'save' }).click();

		const confirm = page.getByRole('alertdialog', { name: 'save changes' });
		await expect(confirm).toContainText('bob becomes robert.');
		await expect(confirm).toContainText('the role guest becomes admin.');
		await expect(confirm).toContainText('the old password stops working');
		await expect(confirm).toContainText('every session signed in as them ends.');
		await expect(confirm).not.toContainText('your own account');
		await confirm.getByRole('button', { name: 'save' }).click();

		await expect(page.getByText('user saved.')).toBeVisible();
		await expect(dialog).toBeHidden();
		expect(order).toEqual(['username', 'role', 'password']);
		expect(api.calls('patch', '/api/users/{user_id}')[0].body).toEqual({ username: 'robert' });
		expect(api.calls('patch', '/api/users/{user_id}/role')[0].body).toEqual({ role_id: ROLES.admin.id });
		expect(api.calls('patch', '/api/users/{user_id}/password/reset')[0].body).toEqual({ new_password: PASSWORD });
		expect(api.calls('patch', '/api/users/{user_id}/password/reset')[0].params.user_id).toBe(bob.id);
		await expect(row(page, 'robert')).toContainText('admin');
	});

	test('stops at the first failure and keeps what already landed', async ({ page, api, signIn }) => {
		const me = admin();
		await signIn(me);
		const bob = user({ username: 'bob', role: ROLES.guest });
		await visit(page, api, me, [bob]);

		api.on('patch', '/api/users/{user_id}', 200, ({ body }) => ({ id: bob.id, username: body.username, role: bob.role }));
		api.fail('patch', '/api/users/{user_id}/role', 500, 'role refused');
		api.on('patch', '/api/users/{user_id}/password/reset', 204);

		const dialog = await openEdit(page, 'bob');
		await dialog.getByPlaceholder('username').fill('robert');
		await dialog.getByRole('combobox', { name: 'role' }).click();
		await page.getByRole('option', { name: 'admin' }).click();
		await dialog.getByPlaceholder('new password, or leave it empty').fill(PASSWORD);
		await dialog.getByRole('button', { name: 'save' }).click();
		await page.getByRole('alertdialog').getByRole('button', { name: 'save' }).click();

		await expect(dialog.getByText('role refused')).toBeVisible();
		expect(api.calls('patch', '/api/users/{user_id}')).toHaveLength(1);
		expect(api.calls('patch', '/api/users/{user_id}/role')).toHaveLength(1);
		expect(api.calls('patch', '/api/users/{user_id}/password/reset')).toHaveLength(0);

		await dialog.getByRole('button', { name: 'cancel' }).click();
		await expect(row(page, 'robert')).toContainText('guest');
	});

	test('revoke all sessions asks first, then clears their badge', async ({ page, api, signIn }) => {
		const me = admin({ active: true });
		await signIn(me);
		const bob = user({ username: 'bob', active: true });
		await visit(page, api, me, [bob]);
		api.on('delete', '/api/users/{user_id}/sessions', 204);

		await expect(row(page, 'bob').getByText('active', { exact: true })).toBeVisible();

		const dialog = await openEdit(page, 'bob');
		await dialog.getByRole('button', { name: 'revoke all sessions' }).click();

		const confirm = page.getByRole('alertdialog', { name: 'revoke all sessions' });
		await expect(confirm).toContainText('every session signed in as bob ends. they log in again.');
		await confirm.getByRole('button', { name: 'revoke' }).click();

		await expect(page.getByText('sessions revoked.')).toBeVisible();
		await dialog.getByRole('button', { name: 'cancel' }).click();
		await expect(row(page, 'bob').getByText('active', { exact: true })).toHaveCount(0);
		await expect(row(page, 'ada').getByText('active', { exact: true })).toBeVisible();
		expect(api.calls('delete', '/api/users/{user_id}/sessions').map((call) => [call.params.user_id, call.query.get('keep_current')])).toEqual([
			[bob.id, 'true'],
		]);
	});

	test('revoking your own sessions keeps this one', async ({ page, api, signIn }) => {
		const me = admin({ active: true });
		await signIn(me);
		await visit(page, api, me, []);
		api.on('delete', '/api/users/{user_id}/sessions', 204);

		const dialog = await openEdit(page, me.username);
		await dialog.getByRole('button', { name: 'revoke all sessions' }).click();

		const confirm = page.getByRole('alertdialog', { name: 'revoke all sessions' });
		await expect(confirm).toContainText('every other session of yours ends. this one stays.');
		await confirm.getByRole('button', { name: 'revoke' }).click();

		await expect(page.getByText('sessions revoked.')).toBeVisible();
		await expect(page).toHaveURL(USERS);
		await dialog.getByRole('button', { name: 'cancel' }).click();
		await expect(row(page, 'ada').getByText('active', { exact: true })).toBeVisible();
	});

	test('resetting your own password ends your session', async ({ page, api, signIn }) => {
		const me = admin();
		await signIn(me);
		await visit(page, api, me, []);
		api.on('patch', '/api/users/{user_id}/password/reset', 204);
		api.on('post', '/api/auth/logout', 204);

		const dialog = await openEdit(page, me.username);
		await dialog.getByPlaceholder('new password, or leave it empty').fill(PASSWORD);
		await dialog.getByRole('button', { name: 'save' }).click();

		const confirm = page.getByRole('alertdialog', { name: 'save changes' });
		await expect(confirm).toContainText('every session of yours ends, this one included.');
		await confirm.getByRole('button', { name: 'save' }).click();

		await expect(page).toHaveURL('/login');
		expect(api.calls('post', '/api/auth/logout')).toHaveLength(1);
	});
});
