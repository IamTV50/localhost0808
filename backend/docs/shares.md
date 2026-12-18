# File sharing

One file in, one temporary link out. A signed-in user uploads up to 500 MiB, picks how long it lasts and
whether the link is public. A public link is `/f/<public id>.<ext>`, which answers with the raw file: no page,
no login. A private one is `/f-private/<share id>`, a page that opens for the owner alone. The bytes sit encrypted in a private Cloudflare R2 bucket and always pass through this api. Why it is
built this way is
[ADR 12](../../docs/adr/0012-shared-files-are-encrypted-in-r2-and-pass-through-the-api.md).

## Where the code is

| file | what it holds |
| --- | --- |
| `app/services/shares/limits.py` | every limit, and nothing else |
| `app/services/shares/uploads.py` | start, parts, complete, the quota, the owner's list, delete |
| `app/services/shares/reads.py` | who may read a file and as what type, the preview token, the key derivation |
| `app/services/shares/cleanup.py` | what is due for deletion, and deleting it |
| `app/routes/shares.py` | `/api/shares` |
| `app/routes/files.py` | `/f/...`, mounted at the root and left out of the spec |
| `app/lib/storage/` | R2 through its S3 api; knows nothing about shares |
| `app/lifespan.py` | the storage client, and the daily sweep |
| `app/models/file_share.py` | the `file_shares` table |

## On and off

Sharing is on only when `R2_ENDPOINT_URL`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` and
`SHARE_MASTER_KEY` are all set. A blank one counts as missing, and one log line at startup names what is. While
it is off:

| | answer |
| --- | --- |
| `GET /api/shares/config` | 200 with `available: false`, which is how the page knows |
| every other `/api/shares` route | `503 file sharing is not available` |
| `/f/...` and `/content`, existing links included | the ordinary 404 |
| cleanup | does not run, so no row is dropped while its object cannot be deleted |

Setting the keys and restarting brings back every link that has not expired, if the master key is the same. A
`SHARE_MASTER_KEY` that is set but is not 32 bytes of base64, or an `R2_ENDPOINT_URL` that is not an https url,
refuses to start. Where the keys come from is step 6
of [From zero](../../docs/deployment.md#from-zero).

`AccessDenied` on every call, with a token that is right, usually means the wrong endpoint. A bucket made with a
jurisdiction answers only on its own, `https://<account id>.eu.r2.cloudflarestorage.com` for the EU.

## An upload

1. `POST /api/shares` runs cleanup, then takes a transaction-level advisory lock and adds up every row's size.
   Over `STORAGE_CAP_BYTES` for this `APP_ENV` is a `507`. Otherwise it opens an R2 multipart upload and
   inserts a `pending` row.
2. `PUT /api/shares/{share_id}/parts/{number}` takes raw bytes, exactly `part_size` of them except in the last
   part. Sending a part again replaces it. The type is read from part 1's first bytes (`utils/mime.py`), never
   from the name or from what the browser claims.
3. `POST /api/shares/{share_id}/complete` assembles the parts and checks the size R2 reports against what was
   announced. A mismatch deletes everything and answers `400`. The expiry counts from here, not from the start.
   Asking twice gives the same answer.

`DELETE /api/shares/{share_id}` also cancels an upload halfway. One that is simply abandoned is cleaned up after
`PENDING_UPLOAD_TTL`.

No database connection is held while a part is read or a file is streamed. `put_part` commits before it
reads the body, and the routes that stream take `BriefSessionDep`, whose session closes before the answer starts.
A slow 500 MiB download would otherwise hold a pooled connection, and keep Neon awake, for as long as it took.

## Reading one

| | who | what it needs |
| --- | --- | --- |
| `GET` and `HEAD /f/{public_id}[.{ext}]` | anybody | the share to be public |
| `GET /api/shares/{share_id}/content?token=` | its owner | a preview token |

Both need the share to be `ready`, not expired, and its owner to exist. Everything else is one identical 404, so
nobody can tell a private link from one that never was. The extension is ignored; it is there for fetchers that
guess the type by it.

**`/f-private/{share_id}` is a page of the frontend, not a route here.** Opening a link sends no bearer token, so
this api could not tell who is asking. The page sits behind the same login guard as the others, asks for a
preview as any signed-in request does, and shows its own 404 when the api has nothing for this user. That check
is the endpoint's: `/preview` answers only the owner. On `/f/`, a private file is the same 404 as any other.

`<img>` and `<video>` cannot send a bearer, so the owner's preview goes through a signed url.
`POST /api/shares/{share_id}/preview` gives one that can start a request for five minutes. Its token is in
[auth.md](auth.md#the-preview-token).

**Only the types `utils/mime.py` recognises are sent inline**: png, jpeg, gif, webp, avif, mp4, webm, mp3, m4a,
ogg, wav and pdf. Anything else goes out as `application/octet-stream` and a download, svg and html included.
These files come from the app's own origin, where a script in one could act as whoever opened it. `nosniff` keeps
the browser from deciding otherwise. `/f/` never gives away the original filename, and `/content` does.

Every answer is `no-store`, the 404 included, because Cloudflare caches by extension and would keep serving a
deleted file. There are no range requests, so skipping forward in a long video may not work.

## Cleanup

A read checks the expiry itself, so a link is dead the moment it lapses and cleanup only frees the space. It runs
before every new upload, after the owner's list is answered, at startup and once a day. It deletes the object
first and then the row, because the row is the only record that there is an object. One that R2 would not delete
keeps its row, still counts against the quota, and is tried again on the next run. The bucket's lifecycle rules
are the last resort.
