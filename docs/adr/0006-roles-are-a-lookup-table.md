# 6. Roles are a lookup table with a smallint id, and code names them by id

## Status

accepted

## Context and problem statement

Users need a role, starting with `ADMIN` and `GUEST`. More roles are expected, and so are renames of the
ones that exist. The usual Postgres shapes make one of those two operations expensive, so the choice
decides what adding or renaming a role costs for as long as the table exists.

## Considered options

1. **A Postgres enum type** on `users.role`.
2. **A `roles` table keyed by its name**, with `users.role` a text foreign key to it.
3. **A `roles` table with a `smallint` identity id** and a unique name, with `users.role_id` a foreign
   key to the id.

## Decision outcome

Option 3.

Option 1 was ruled out from experience on other projects. Postgres can add a value to an enum but
cannot remove one, `ALTER TYPE ... ADD VALUE` cannot be used in the transaction that adds it, and
autogenerate does not track enum values at all. Every change to the set becomes a hand-written migration
fighting the type. With a table, adding a role is one `INSERT` migration.

Option 2 avoids the join and makes the default a plain `'GUEST'`. But the name is then copied into every
user row, so a rename rewrites all of them through `ON UPDATE CASCADE`, and every constant in code that
spells the old name breaks. With option 3 the name exists in exactly one row. A rename is one `UPDATE`,
and the code does not notice it.

The id is a `smallint` rather than a uuid because nothing about a role id needs to be unguessable.
Access depends on which role a user holds, and the only endpoint listing roles is admin-only. A small
integer keeps the foreign key two bytes wide.

### Code names roles by id

`RoleId` in `backend/app/models/role.py` and `ROLE_ID` in `frontend/src/auth/roles.ts` map `ADMIN` to 1
and `GUEST` to 2. That only holds because the ids are the same on every database. Production, main and
the agents' branch each start the `roles` table empty, and the seed migration inserts both rows in one
statement in a fixed order, so a fresh identity hands out 1 and 2 the same way everywhere. A role
inserted by hand on one branch would take an id the others do not have, so roles are added, renamed and
removed only by migration, as `backend/docs/auth.md` says.

`users` reads its role through a `lazy="joined"` relationship. An async session cannot lazy-load, so an
eager join is the price of carrying the name. On a two-row table it costs effectively nothing.

## Consequences

- Adding a role is a migration with one `INSERT`. If code needs to tell it apart, its id is also added
  to the two constants maps.
- Renaming a role is a migration with one `UPDATE`, and no code changes.
- A role still held by any user cannot be deleted, because the foreign key's default `RESTRICT` refuses
  it. Its users have to move first, in the same migration.
- Inserting a role by hand on one branch silently breaks the constants on that branch. Nothing detects
  that automatically.
