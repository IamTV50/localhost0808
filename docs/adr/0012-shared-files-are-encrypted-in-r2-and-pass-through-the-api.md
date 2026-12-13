# 12. Shared files are encrypted in R2 and pass through the api

## Status

accepted

## Context and problem statement

Some AI APIs take media only as an `https://` url, so a signed-in user needs to turn a file of up to 500 MiB
into a link for a day or so (issue #81). The box has no disk to spare, and nothing on it holds state. The files
therefore live in Cloudflare R2, on a free tier that bills what goes over it.

Four questions follow. Who can read the stored bytes? How does a 500 MiB file get past Cloudflare's 100 MB
limit on a request body? How is the space of a dead file given back, with Neon suspending an idle database and
its pooler in between? And what happens on a deployment that has no bucket?

## Considered options

1. For the stored bytes: **plain objects in a private bucket**, **SSE-C with a key per file**, or **encryption
   in the browser with the key in the url's `#` fragment**.
2. For the upload: **parts through the api**, or **presigned urls from the browser straight to R2**.
3. For keeping two cleanups apart: **an advisory lock for the whole run**, or **a row lock per file**.
4. For missing keys: **refuse to start**, as for `DATABASE_URL`, or **start without the feature**.

## Decision outcome

**SSE-C, with a derived key per file.** Each file's key is `HKDF-SHA256(SHARE_MASTER_KEY, "file-share:<id>")`,
worked out on every call and stored nowhere. A leaked bucket or R2 token holds no readable file, and a leaked
database holds no key. A key in the fragment was rejected because the services that fetch these links run no
JavaScript and never send a fragment.

**Parts of 32 MiB through the api.** Presigned urls would spare the box the traffic, but the browser would have
to send the encryption key itself, and the bucket would need CORS.

**One locked row per transaction**, `SELECT ... FOR UPDATE SKIP LOCKED`. An advisory lock held for a whole run
belongs to a database session, and behind Neon's PgBouncer in transaction mode the next statement may run on
another one. A row lock lives inside one transaction, so the pooler does not matter, and it also keeps cleanup
away from a file that is just being completed or deleted. The quota check does use an advisory lock, the kind
that ends with its transaction.

**Start without the feature.** A missing key costs file sharing and not the site. A master key that is set but
malformed still refuses to start, because that is a typo and not an absence.

## Consequences

- Whoever has the server's `.env` can read every file. That is the boundary, and it is the same one the
  database already has.
- Losing or changing `SHARE_MASTER_KEY` makes every stored file unreadable. They expire within 72 hours anyway,
  so there is no key rotation.
- Every byte crosses the box twice. Parts are held in memory whole, so at most four are read at once, and a
  download holds one R2 connection for as long as its reader takes.
- Expiry is checked on every read, and cleanup only frees space. It runs when the feature is used and once a
  day, because a frequent timer would keep Neon awake. R2's own lifecycle rules catch whatever it misses.
- A private link is a page of the frontend, `/f-private/<id>`, and not a raw url. Serving the file itself to its
  owner would need a cookie on that path, and the refresh cookie is kept to `/api/auth` on purpose (ADR-0011).
- `owner_id` is `ON DELETE SET NULL`, where every other table here cascades. The row is the only record that an
  object exists, so it has to outlive its owner until cleanup has deleted the object.
- The mocked tests (ADR-0010) run none of the locking. It was checked by hand against a throwaway Postgres and
  an S3 server, which is the debt `docs/code_debt/tests-need-a-database-branch.md` already records.
