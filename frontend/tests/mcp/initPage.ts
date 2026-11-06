import type { Page } from '@playwright/test';
import { ApiMock, Failure } from '../fixtures/api.ts';
import { admin, guest, note, ROLES, series, stamp, summary, type NoteRead, type SeriesRead, type UserListItem } from '../fixtures/data.ts';
import { fakeToken, seedToken } from '../fixtures/session.ts';

const PASSWORD = 'password1!';

/** The Playwright MCP's `--init-page`: every tab it opens gets this in-memory api, so an agent can click through the app with no backend and no database. Starts signed in as the admin `ada`; `gus` is a guest, and both log in with `password1!`. */
export default async function initPage({ page }: { page: Page }): Promise<void> {
	const api = await ApiMock.attach(page);

	const users: UserListItem[] = [admin(), guest()];
	const notes: NoteRead[] = [
		note({ title: 'groceries', content: '- milk\n- bread', date_last_updated: stamp(2) }),
		note({ title: 'readme', content: '# readme\n\nsome **markdown**.', favorite: true, date_last_updated: stamp(1) }),
	];
	const tracked: SeriesRead[] = [
		series({ title: 'the expanse', season: 3, episode: 4, bookmarked: true, date_last_updated: stamp(3) }),
		series({ title: 'severance', season: 2, episode: 1, date_last_updated: stamp(2) }),
		series({ title: 'dark', season: 3, episode: 8, completed: true, date_last_updated: stamp(1) }),
	];
	let clock = 10;
	// Who the refresh cookie belongs to. The real one is httpOnly, so the mock keeps it here instead.
	let signedIn: UserListItem | null = users[0];

	const now = () => stamp(clock++);
	const tokenFor = (user: UserListItem) => fakeToken({ jti: user.id });

	function caller(call: { request: { headers(): Record<string, string> } }): UserListItem | Failure<401> {
		const token = call.request.headers().authorization?.replace('Bearer ', '') ?? '';
		const payload = token.split('.')[1];
		const jti = payload === undefined ? undefined : JSON.parse(Buffer.from(payload, 'base64url').toString()).jti;

		return users.find((user) => user.id === jti) ?? new Failure(401, 'invalid or expired token');
	}

	function asAdmin(call: Parameters<typeof caller>[0]): UserListItem | Failure<401 | 403> {
		const me = caller(call);

		if (me instanceof Failure || me.role.id === ROLES.admin.id) return me;

		return new Failure(403, 'admins only');
	}

	await seedToken(page, tokenFor(users[0]));

	api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });
	api.on('get', '/api/health', 200, { status: 'ok' });
	api.on('get', '/api/health/db', 200, { status: 'ok' });

	api.on('post', '/api/auth/login', 200, ({ body }) => {
		const user = users.find((one) => one.username === body.username);

		if (user === undefined || body.password !== PASSWORD) return new Failure(401, 'invalid username or password');

		signedIn = user;

		return { access_token: tokenFor(user), token_type: 'bearer', expires_in: 900 };
	});
	api.on('post', '/api/auth/refresh', 200, () => {
		if (signedIn === null) return new Failure(401, 'invalid or expired token');

		return { access_token: tokenFor(signedIn), token_type: 'bearer', expires_in: 900 };
	});
	api.on('post', '/api/auth/logout', 204, () => {
		signedIn = null;

		return undefined;
	});
	api.on('get', '/api/auth/me', 200, (call) => {
		const me = caller(call);

		return me instanceof Failure ? me : { id: me.id, username: me.username, role: me.role };
	});

	api.on('get', '/api/roles', 200, (call) => {
		const me = asAdmin(call);

		return me instanceof Failure ? me : Object.values(ROLES);
	});
	api.on('get', '/api/users', 200, (call) => {
		const me = asAdmin(call);

		return me instanceof Failure ? me : { items: users, next_cursor: null };
	});
	api.on('post', '/api/users/register', 201, (call) => {
		const me = asAdmin(call);

		if (me instanceof Failure) return me;
		if (users.some((one) => one.username === call.body.username)) return new Failure(409, 'username already taken');

		const role = Object.values(ROLES).find((one) => one.id === call.body.role_id) ?? ROLES.guest;
		const added = { id: crypto.randomUUID(), username: call.body.username, role, date_created: now(), active: false };
		users.push(added);

		return { id: added.id, username: added.username, role };
	});
	api.on('delete', '/api/users', 204, (call) => {
		const me = asAdmin(call);

		if (me instanceof Failure) return me;
		if (call.body.ids.includes(me.id)) return new Failure(400, 'you cannot delete yourself');

		users.splice(0, users.length, ...users.filter((one) => !call.body.ids.includes(one.id)));

		return undefined;
	});
	api.on('get', '/api/users/{user_id}', 200, (call) => {
		const me = caller(call);

		if (me instanceof Failure) return me;

		return call.params.user_id === me.id ? me : new Failure(404, 'user not found');
	});
	api.on('patch', '/api/users/{user_id}', 200, (call) => {
		const me = caller(call);

		if (me instanceof Failure) return me;
		if (call.params.user_id !== me.id && me.role.id !== ROLES.admin.id) return new Failure(403, 'you can only change your own account');

		const user = users.find((one) => one.id === call.params.user_id);

		if (user === undefined) return new Failure(404, 'user not found');
		if (users.some((one) => one.username === call.body.username && one.id !== user.id)) return new Failure(409, 'username already taken');

		user.username = call.body.username;

		return { id: user.id, username: user.username, role: user.role };
	});
	api.on('patch', '/api/users/{user_id}/role', 200, (call) => {
		const me = asAdmin(call);

		if (me instanceof Failure) return me;
		if (call.params.user_id === me.id) return new Failure(400, 'you cannot change your own role');

		const user = users.find((one) => one.id === call.params.user_id);
		const role = Object.values(ROLES).find((one) => one.id === call.body.role_id);

		if (user === undefined) return new Failure(404, 'user not found');
		if (role === undefined) return new Failure(400, 'unknown role');

		user.role = role;

		return user;
	});
	api.on('patch', '/api/users/{user_id}/password', 204, (call) => {
		const me = caller(call);

		if (me instanceof Failure) return me;
		if (call.params.user_id !== me.id) return new Failure(403, 'you can only change your own account');
		if (call.body.current_password !== PASSWORD) return new Failure(400, 'current password is wrong');

		return undefined;
	});
	api.on('patch', '/api/users/{user_id}/password/reset', 204, (call) => {
		const me = asAdmin(call);

		return me instanceof Failure ? me : undefined;
	});

	api.on('get', '/api/notes', 200, (call) => {
		const me = caller(call);

		if (me instanceof Failure) return me;

		const items = notes.toSorted((a, b) => b.date_last_updated.localeCompare(a.date_last_updated)).map(summary);

		return { items: items.slice(0, Number(call.query.get('limit') ?? items.length)), next_cursor: null };
	});
	api.on('post', '/api/notes', 201, (call) => {
		const me = caller(call);

		if (me instanceof Failure) return me;

		const added = note({ title: call.body.title, content: call.body.content, date_created: now(), date_last_updated: now() });
		notes.push(added);

		return added;
	});
	api.on('get', '/api/notes/{note_id}', 200, (call) => {
		const me = caller(call);

		if (me instanceof Failure) return me;

		return notes.find((one) => one.id === call.params.note_id) ?? new Failure(404, 'note not found');
	});
	api.on('patch', '/api/notes/{note_id}', 200, (call) => {
		const me = caller(call);
		const found = notes.find((one) => one.id === call.params.note_id);

		if (me instanceof Failure) return me;
		if (found === undefined) return new Failure(404, 'note not found');

		Object.assign(found, { ...call.body, date_last_updated: now() });

		return found;
	});
	api.on('delete', '/api/notes/{note_id}', 204, (call) => {
		const me = caller(call);
		const index = notes.findIndex((one) => one.id === call.params.note_id);

		if (me instanceof Failure) return me;
		if (index === -1) return new Failure(404, 'note not found');

		notes.splice(index, 1);

		return undefined;
	});

	api.on('get', '/api/series', 200, (call) => {
		const me = caller(call);

		if (me instanceof Failure) return me;

		const query = call.query.get('q')?.toLowerCase() ?? '';
		const items = tracked
			.filter((one) => one.title.toLowerCase().includes(query))
			.toSorted((a, b) => Number(b.bookmarked) - Number(a.bookmarked) || b.date_last_updated.localeCompare(a.date_last_updated));

		return { items, next_cursor: null };
	});
	api.on('post', '/api/series', 201, (call) => {
		const me = caller(call);

		if (me instanceof Failure) return me;
		if (tracked.some((one) => one.title.toLowerCase() === call.body.title.toLowerCase())) return new Failure(409, 'already tracking that title');

		const added = series({ title: call.body.title, season: call.body.season, episode: call.body.episode, date_created: now(), date_last_updated: now() });
		tracked.push(added);

		return added;
	});
	api.on('get', '/api/series/{series_id}', 200, (call) => {
		const me = caller(call);

		if (me instanceof Failure) return me;

		return tracked.find((one) => one.id === call.params.series_id) ?? new Failure(404, 'series not found');
	});
	api.on('patch', '/api/series/{series_id}', 200, (call) => {
		const me = caller(call);
		const found = tracked.find((one) => one.id === call.params.series_id);

		if (me instanceof Failure) return me;
		if (found === undefined) return new Failure(404, 'series not found');

		const changes = Object.fromEntries(Object.entries(call.body).filter(([, value]) => value !== null));
		Object.assign(found, { ...changes, date_last_updated: now() });

		return found;
	});
	api.on('delete', '/api/series/{series_id}', 204, (call) => {
		const me = caller(call);
		const index = tracked.findIndex((one) => one.id === call.params.series_id);

		if (me instanceof Failure) return me;
		if (index === -1) return new Failure(404, 'series not found');

		tracked.splice(index, 1);

		return undefined;
	});
}
