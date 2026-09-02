# 1. Hand-written sidebar nav instead of shadcn's sidebar

## Status

accepted

## Context and problem statement

The app is a playground whose pages are added and deleted constantly, so it needs a left nav that
is cheap to edit and a shell that every signed-in page renders inside. The frontend's standing rule
is to reach for a shadcn component before writing a control of our own, and shadcn ships a
`sidebar` component that covers this by name. Not using it here needs a reason on the record,
because "we preferred our own" is not one.

## Considered options

- shadcn `sidebar`
- shadcn `sheet`, used as a drawer
- a hand-written `<aside>` inside an app-shell layout route

## Decision outcome

A hand-written `<aside>` in `components/Sidebar/`, opened and closed by `components/AppShell/`.

shadcn's `sidebar` is a subsystem, not a component: a context provider, cookie-persisted state, a
keyboard shortcut, rail / inset / floating variants, an icon-collapsed mode, and a dependency on
`sheet`, `tooltip`, `separator`, `skeleton` and `input`. Most of what it brings is either unused
here or something the design skills make us delete — the rounding, the shadows, its own color
variables, the width animation. Its icon-collapsed mode also wants an icon per entry, and these
pages have names rather than icons. What is actually needed is a list of links, one open flag and
an overlay below a breakpoint, which is smaller than the diff that would strip the generated file —
and that diff would have to be re-applied every time the cli regenerated it.

`sheet` is the closer fit, since the nav does overlay the page at every width, and it was still
rejected. It renders through a portal at the document root, so sitting below the header — which is
what keeps the toggle visible and usable as the close button — would mean hard-coding the header's
height into the drawer's offset. Its slide-in animation is the main thing it adds over a positioned
element, and the design skills forbid that animation. And its modal semantics trap focus inside the
panel, which is wrong when the control that closes it is deliberately outside.

## Consequences

- The nav's behaviour is ours to maintain: Escape, the backdrop, and closing on navigation. It is
  not a modal — focus is not trapped and the page behind it is still reachable by keyboard, which
  is the price of keeping the toggle outside the panel.
- `src/nav.ts` is the single list of entries, so adding a page stays a route plus one line.
- This is not a licence to hand-write primitives. Button, input, dialog and the rest still come
  from shadcn; the exception is for an app layout, which shadcn's version happens to over-serve.
- Collapsible groups arrived with `/admin/users` and did not reopen this. An entry in `nav.ts` with
  `children` is drawn by shadcn's `accordion` inside the hand-written `<aside>` - one primitive
  taken from the catalogue, which is the standing rule rather than an exception to it, and none of
  the subsystem around it. Per-entry icons or a persisted collapsed rail are still the point to
  weigh the generated component again and supersede this record.
