# Ended sessions are never pruned

A session that ends keeps its row: `is_expired` is set, `date_expired` says when, and `date_revoked` says
whether it was ended on purpose (ADR-0011, `backend/docs/auth.md`). Nothing ever deletes one, so
`sessions` gains a row per login, forever. Only deleting a user takes rows with them, through the cascade.

That is fine for now. A handful of users logging in a few times a day adds rows in the thousands a year.
The partial index the live checks use, `ix_sessions_user_id_live`, covers only rows still in play, so ended
rows cost disk and nothing on the request path. Keeping them was the point: they are the record of who
signed in, from where, and how each session ended. What is missing is a limit on how long that record is
worth keeping.

Paying it off means:

- **Choose the window.** 90 days is the suggestion: long enough to answer "was that me last month", short
  enough that the table stays small. Name it once, as `SESSION_RETENTION` in `app/services/sessions.py`.
- **Delete what is past it**, ended or not yet flagged:

  ```sql
  DELETE FROM sessions
  WHERE (is_expired AND date_expired < now() - interval '90 days')
     OR date_expires < now() - interval '90 days';
  ```

  The second line catches rows that lapsed but were never flagged, because no login or refresh swept after
  their deadline.
- **Schedule it with `pg_cron`**, nightly, e.g. `SELECT cron.schedule('prune-sessions', '0 3 * * *', $$...$$)`.
  Neon supports the extension, with caveats to settle before relying on it:
  - It is enabled per project, in the database named by `cron.database_name`.
  - A job only runs while the compute is awake. A branch that scales to zero skips the run, so check that
    `production` stays up at the scheduled hour, or pick an hour it is busy.
  - Schema only reaches `production` through a deploy (`CLAUDE.md`, The database). The extension and the
    schedule therefore belong in an alembic migration, which has to skip itself where `pg_cron` is not
    available: CI's smoke test runs plain Postgres from an empty database.
- **Or skip the extension** and run the same `DELETE` from the app, beside `sweep()` on login. It costs
  one statement per login, needs no scheduler and no extension, and runs on every branch the same way. It
  only prunes when somebody logs in, which for this table is often enough.
- A test for whichever runs it, and a line in `backend/docs/auth.md` saying how long ended sessions are
  kept. Then delete this file and the pointers to it in ADR-0011 and `auth.md`.
