import type { Page } from '@playwright/test';
import { ApiMock, Failure } from '../fixtures/api.ts';
import { admin, guest, note, ROLES, series, session, share, shareConfig, stamp, summary, type NoteRead, type SeriesRead, type SessionRead, type ShareRead, type UserListItem } from '../fixtures/data.ts';
import { fakeToken, seedToken } from '../fixtures/session.ts';

const PASSWORD = 'password1!';
const PICTURE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="gray"/></svg>')}`;
const STORAGE_BYTES = 8 * 1024 ** 3;

/** The Playwright MCP's `--init-page`: every tab it opens gets this in-memory api, so an agent can click through the app with no backend and no database. Starts signed in as the admin `ada`; `gus` is a guest, and both log in with `password1!`. */
export default async function initPage({ page }: { page: Page }): Promise<void> {
	const api = await ApiMock.attach(page);
	// Every answer moves the session's end an hour on, as any request does to a session that is not remembered.
	api.withHeaders(() => ({ 'x-session-expires': new Date(Date.now() + 3_600_000).toISOString() }));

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
	const shares: ShareRead[] = [
		share({ filename: 'a-picture-with-a-rather-long-name.png', is_public: true, size_bytes: 3_400_000 }),
		share({ filename: 'backup.zip', mime_type: null, size_bytes: 48_000_000 }),
	];
	// Started and not completed yet. Set `available` to false here to see both pages without storage.
	const uploads = new Map<string, ShareRead>();
	const limits = shareConfig({ part_size_bytes: 1024 ** 2 });
	let clock = 10;

	const now = () => stamp(clock++);

	// Live sessions only: an ended one is dropped, since nothing here reads the audit trail. A token's `jti` is its session's id.
	type Live = { session: SessionRead; userId: string };
	const sessions: Live[] = [
		{ session: session({ date_created: stamp(0), date_last_used: stamp(9) }), userId: users[0].id },
		{ session: session({ user_agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1', ip: '198.51.100.4', remember: true, date_created: stamp(0), date_last_used: stamp(4), date_expires: stamp(43200) }), userId: users[0].id },
	];
	// The session the refresh cookie names. The real cookie is httpOnly, so the mock keeps it here instead.
	let cookie: string | null = sessions[0].session.id;

	const tokenFor = (live: Live) => fakeToken({ jti: live.session.id });
	const isActive = (userId: string) => sessions.some((one) => one.userId === userId);

	function start(user: UserListItem, remember: boolean, agent: string | undefined): Live {
		const at = now();
		const live = { session: session({ user_agent: agent ?? null, remember, date_created: at, date_last_used: at }), userId: user.id };
		sessions.push(live);
		cookie = live.session.id;

		return live;
	}

	function end(keep: (live: Live) => boolean) {
		sessions.splice(0, sessions.length, ...sessions.filter(keep));

		if (cookie !== null && !sessions.some((one) => one.session.id === cookie)) cookie = null;
	}

	function current(call: { request: { headers(): Record<string, string> } }): Live | undefined {
		const token = call.request.headers().authorization?.replace('Bearer ', '') ?? '';
		const payload = token.split('.')[1];
		const jti = payload === undefined ? undefined : JSON.parse(Buffer.from(payload, 'base64url').toString()).jti;

		return sessions.find((one) => one.session.id === jti);
	}

	function caller(call: Parameters<typeof current>[0]): UserListItem | Failure<401> {
		const live = current(call);

		return users.find((user) => user.id === live?.userId) ?? new Failure(401, 'invalid or expired token');
	}

	function asAdmin(call: Parameters<typeof caller>[0]): UserListItem | Failure<401 | 403> {
		const me = caller(call);

		if (me instanceof Failure || me.role.id === ROLES.admin.id) return me;

		return new Failure(403, 'admins only');
	}

	await seedToken(page, tokenFor(sessions[0]));

	api.on('get', '/api/visitor', 200, { ip: '203.0.113.7' });
	api.on('get', '/api/health', 200, { status: 'ok' });
	api.on('get', '/api/health/db', 200, { status: 'ok' });

	api.on('post', '/api/auth/login', 200, ({ body, request }) => {
		const user = users.find((one) => one.username === body.username);

		if (user === undefined || body.password !== PASSWORD) return new Failure(401, 'invalid username or password');

		return { access_token: tokenFor(start(user, body.remember ?? false, request.headers()['user-agent'])), token_type: 'bearer', expires_in: 900 };
	});
	api.on('post', '/api/auth/refresh', 200, () => {
		const live = sessions.find((one) => one.session.id === cookie);

		if (live === undefined) return new Failure(401, 'invalid or expired token');

		live.session.date_last_used = now();

		return { access_token: tokenFor(live), token_type: 'bearer', expires_in: 900 };
	});
	api.on('post', '/api/auth/logout', 204, () => {
		end((one) => one.session.id !== cookie);
		cookie = null;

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

		return me instanceof Failure ? me : { items: users.map((one) => ({ ...one, active: isActive(one.id) })), next_cursor: null };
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

		end((one) => one.userId !== me.id);

		return undefined;
	});
	api.on('patch', '/api/users/{user_id}/password/reset', 204, (call) => {
		const me = asAdmin(call);

		if (me instanceof Failure) return me;

		end((one) => one.userId !== call.params.user_id);

		return undefined;
	});

	api.on('get', '/api/users/{user_id}/sessions', 200, (call) => {
		const me = caller(call);
		const here = current(call);

		if (me instanceof Failure) return me;
		if (call.params.user_id !== me.id) return new Failure(404, 'user not found');

		return sessions
			.filter((one) => one.userId === me.id)
			.map((one) => ({ ...one.session, current: one.session.id === here?.session.id }))
			.toSorted((a, b) => b.date_last_used.localeCompare(a.date_last_used));
	});
	api.on('delete', '/api/users/{user_id}/sessions/{session_id}', 204, (call) => {
		const me = caller(call);

		if (me instanceof Failure) return me;
		if (call.params.user_id !== me.id) return new Failure(404, 'user not found');
		if (!sessions.some((one) => one.userId === me.id && one.session.id === call.params.session_id)) return new Failure(404, 'session not found');

		end((one) => one.session.id !== call.params.session_id);

		return undefined;
	});
	api.on('delete', '/api/users/{user_id}/sessions', 204, (call) => {
		const me = caller(call);
		const here = current(call);

		if (me instanceof Failure) return me;
		if (call.params.user_id !== me.id && me.role.id !== ROLES.admin.id) return new Failure(403, 'you can only change your own account');

		const spare = call.query.get('keep_current') === 'true' ? here?.session.id : undefined;
		end((one) => one.userId !== call.params.user_id || one.session.id === spare);

		return undefined;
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

	api.on('get', '/api/shares/config', 200, (call) => {
		const me = caller(call);

		return me instanceof Failure ? me : limits;
	});
	api.on('get', '/api/shares/usage', 200, (call) => {
		const me = caller(call);

		if (me instanceof Failure) return me;

		return { used_bytes: [...shares, ...uploads.values()].reduce((sum, one) => sum + one.size_bytes, 0), max_bytes: STORAGE_BYTES };
	});
	api.on('get', '/api/shares', 200, (call) => {
		const me = caller(call);

		return me instanceof Failure ? me : shares.toReversed();
	});
	api.on('post', '/api/shares', 201, (call) => {
		const me = caller(call);

		if (me instanceof Failure) return me;

		const { filename, size_bytes, expiry_hours = limits.expiry_default_hours, is_public = false } = call.body;
		const added = share({
			filename,
			size_bytes,
			is_public,
			mime_type: /\.(png|jpe?g|gif|webp)$/i.test(filename) ? 'image/png' : null,
			created_at: new Date().toISOString(),
			expires_at: new Date(Date.now() + expiry_hours * 3_600_000).toISOString(),
		});
		uploads.set(added.id, added);

		return { id: added.id, part_size: limits.part_size_bytes, part_count: Math.ceil(size_bytes / limits.part_size_bytes) };
	});
	api.on('put', '/api/shares/{share_id}/parts/{number}', 204, async (call) => {
		const me = caller(call);

		if (me instanceof Failure) return me;
		if (!uploads.has(call.params.share_id)) return new Failure(404, 'share not found');

		// Slow enough to see the bar move and to press cancel.
		await new Promise((resolve) => setTimeout(resolve, 300));

		return undefined;
	});
	api.on('post', '/api/shares/{share_id}/complete', 200, (call) => {
		const me = caller(call);
		const found = uploads.get(call.params.share_id);

		if (me instanceof Failure) return me;
		if (found === undefined) return new Failure(404, 'share not found');

		uploads.delete(found.id);
		shares.push(found);

		return { url: found.url, expires_at: found.expires_at };
	});
	api.on('post', '/api/shares/{share_id}/preview', 200, (call) => {
		const me = caller(call);
		const found = shares.find((one) => one.id === call.params.share_id);

		if (me instanceof Failure) return me;
		if (found === undefined) return new Failure(404, 'share not found');

		return { url: PICTURE, mime_type: found.mime_type, previewable: found.mime_type !== null };
	});
	api.on('delete', '/api/shares/{share_id}', 204, (call) => {
		const me = caller(call);
		const index = shares.findIndex((one) => one.id === call.params.share_id);

		if (me instanceof Failure) return me;
		if (!uploads.delete(call.params.share_id) && index === -1) return new Failure(404, 'share not found');
		if (index !== -1) shares.splice(index, 1);

		return undefined;
	});
}
