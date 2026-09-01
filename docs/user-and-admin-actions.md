# User and admin actions still to build

A to-do list, not a decision record. The account page (`/user/:userId`) and the users table
(`/admin/users`) are drawn and wired to nothing: every button confirms and then raises a toast
saying the feature is not implemented. This file is what each of them owes, so the next commits on
this branch have something to work from.

Delete a section the moment its commit lands. A list that outlives the work it describes is worse
than no list — the same rule `CLAUDE.md` puts on ADRs.

There are still no roles. Everything below is reachable by any signed-in user, and "admin" is a
group in the nav and nothing more. The day roles arrive, every rule here is re-read.

## Change a username

`PATCH /api/users/{user_id}` taking `{ username }`, answering `UserRead`.

- `409` when the name is taken — catch the `IntegrityError` the way `services/users.create` already
  does rather than pre-checking, since two renames both pass a `SELECT` and only the unique index
  settles it.
- `403` when `user_id` is not the caller. Without roles, nobody may rename anybody else.
- The frontend already validates length and the `^[A-Za-z0-9_.-]+$` pattern; the DTO stays the
  authority.
- The signed-in user is cached against the token's `jti` in `frontend/src/auth/session.ts`. A
  successful rename has to write that cache, or the drawer keeps showing the old name until the
  token expires.

## Change a password

`PATCH /api/users/{user_id}/password` taking `{ current_password, new_password }`, answering `204`.

- The current password is required and verified with `utils/password.verify_password`, even for
  your own account: the token proves the session, not the person holding the laptop.
- `403` when `user_id` is not the caller, as above.
- The token is stateless and nothing revokes it (`backend/docs/auth.md`), so a password change does
  **not** end sessions opened with the old one — they run until `exp`. Either say so in the
  confirmation copy, or add revocation first and note it here.
- The account page asks for the new password twice; only one of them goes over the wire.

## Add a user

`POST /api/users/register` already exists and already does this. What is missing is the wiring in
`pages/Admin/Users/components/AddUserDialog/`:

- send the two fields, show the `409` on a taken username inside the dialog rather than as a toast,
  and hold the dialog open when it comes back.
- the new row belongs at the top of the first page, which is where `date_created DESC` puts it. The
  table is showing one cursor page, so the honest cheap answer is to jump back to the first page and
  refetch rather than splice the row into whatever page is open.

## Delete users

`DELETE /api/users` taking `{ ids: [...] }`, answering `204`. One endpoint for one row and for a
selection: the table's row menu is a selection of one.

- **`400` when the caller's own id is among the ids.** A user may not delete themselves, and this is
  the rule that has to live in the API. The table disables the checkbox on your own row, but that is
  a courtesy — a request built by hand does not go through the table.
- `400` on an id that does not exist, so a half-applied delete cannot happen: check the set first,
  then delete.
- Notes go with the user through the `ondelete="CASCADE"` already on `notes.user_id`.
- The last remaining user is a separate question: an empty `users` table has no way back in
  (`backend/docs/auth.md`), so deleting the final account locks everyone out. Either refuse it with
  a `400` or accept it deliberately and say so here.

## User details

The row menu's `details` toasts today. Decide what it opens before building it: `/user/:userId`
already exists and shows exactly what the API returns for one user, so the likeliest answer is that
`details` is a link again and the menu item is not a feature of its own.
