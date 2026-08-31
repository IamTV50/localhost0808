# 2. Notes render markdown on the client, with raw html left off

## Status

accepted

## Context and problem statement

A note is a block of text a user writes and the app renders back to them. That leaves two questions
the code cannot answer on its own: what the text *is*, and who turns it into html.

The second one matters more than it looks. Rendering text a user supplied is the standard way an
application acquires an xss hole, and the notes preview does exactly that. A reviewer reading the
diff sees user content going into a renderer with no sanitizer anywhere near it, which is either a
bug or a decision, and nothing in the diff says which.

## Considered options

- plain text only, rendered in a `<pre>`
- markdown parsed on the client, raw html disabled
- markdown parsed on the client with `rehype-raw`, then cleaned with `rehype-sanitize`
- markdown converted to html on the server and stored or returned as html

## Decision outcome

Markdown, parsed in the browser by `react-markdown` with `remark-gfm`, and raw html left off.

The database stores exactly the characters the user typed. Nothing is parsed on the way in or the
way out, `content` is the source of truth, and the backend never handles html at all -- which is
what keeps the api ignorant of what a note *means* and leaves the format free to change without a
migration.

Raw html stays off because `react-markdown` skips it by default: an `<img onerror>` or a `<script>`
in a note comes out as text, and the url transform it applies to links and images drops
`javascript:` and other non-http schemes. **`rehype-sanitize` is deliberately absent, and that is
not an oversight** -- it exists to clean html that `rehype-raw` let through, and `rehype-raw` is not
installed. Adding either one without the other is the mistake to avoid: `rehype-raw` alone opens the
hole, `rehype-sanitize` alone guards a door nobody opened.

Server-side rendering was rejected for the opposite reason. It would put html in the database or in
the api, which means the sanitizer becomes load-bearing, a bad release poisons stored rows rather
than one render, and re-rendering old notes under a fixed parser is a data migration.

## Consequences

- Notes are markdown everywhere, forever, unless this record is superseded. The write tab is a
  plain textarea and the preview is the only interpreter.
- Turning on raw html is not a config change; it is a decision that supersedes this ADR and needs a
  sanitizer in the same commit.
- Parsing is the client's cost, and it grows with the note. `NotePreview` parses only when the
  preview tab is opened, and only the first 200 000 characters -- a five million character note
  would otherwise lock the tab up on every render.
- The rendered html is markup this app does not write, so it cannot be styled with utilities.
  `pages/Notes/Notes.css` is the stylesheet that reaches it, and the one page stylesheet in the
  frontend.
