---
name: boxy-minimal-ui
description: Structural and component rules for this project's boxy, zero-radius interface — which library to reach for, how to strip default rounding and shadows, icon usage, spacing, and states. Use whenever building or editing any UI in this project. Owns shape, structure, and component choice; the warm-mono-palette skill owns color and type.
---

# Boxy minimal UI

Everything is a rectangle. Depth is expressed with 1px lines, never with shadow or blur.
The interface should look like a well-set terminal window, not a card-based dashboard.

## Stack

**Tailwind v4 + shadcn/ui (New York style) + lucide-react.** That's the default combination.

Why this and not the alternatives:

- **shadcn** copies component source into the repo, so rounding and shadows can be removed at the
  token level and stay removed. A library that ships compiled CSS fights you on every corner.
  Use the New York style — it's the current default and already the tighter of the two.
- **lucide-react** is shadcn's built-in icon set, drawn on a 24px grid with square caps and a
  1.5–2px stroke. It matches monospace text weight better than filled or rounded sets.
- **PrimeReact** only for data-heavy widgets shadcn genuinely lacks — DataTable with virtual
  scrolling, TreeTable, complex Calendar/Scheduler. When used, run it **unstyled** with the Tailwind
  pass-through config so it inherits the tokens below. Never pull in a PrimeReact theme CSS file.
  Do not mix it in for buttons, inputs, dialogs, or anything shadcn already covers.

## Radius

```css
/* src/index.css — shadcn reads --radius for every component */
:root { --radius: 0px; }
```

`--radius: 0` is the project default and applies to buttons, inputs, cards, dialogs, popovers,
badges, checkboxes, avatars, everything. Do **not** add a rounded corner anywhere on your own
judgment. If a feature needs rounding, the build instructions will say so explicitly — only then,
and only on the element named.

The one shape exception is genuinely circular controls where a square would misread — a radio
input, a loading spinner. Those stay round.

## Borders, depth, elevation

- Borders are `1px solid var(--line)` for quiet separation, `var(--line-strong)` for anything
  interactive or containing input.
- **No `box-shadow`.** Strip shadcn's `shadow-sm` / `shadow-md` from card, dialog, popover, dropdown,
  and select. Floating surfaces sit on `--paper-raised` with a `--line-strong` border instead.
- No gradients, no blur, no glass. An overlay is `--scrim`, flat.
- Adjacent items in a list share one border rather than each carrying their own — collapse it, or
  use a single divider between rows.

## Icons

- lucide-react only, `strokeWidth={1.5}`, size 16 inside buttons and inputs, 20 standalone, 15 in
  tight controls. Never mix sizes within one control group.
- Icons are `currentColor` — they inherit the token their text uses, including `--danger`.
- Icon-only buttons are square: equal width and height, no radius, `aria-label` required.
- Use the plain geometric member of a family: `x` to close, `chevron-left` to go back,
  `trash-2` to delete, `plus` to add, `check` to confirm, `search`, `settings`, `loader-2` spinning.
  Skip decorative icons — sparkles, rockets, anything expressive.
- One icon per control maximum, and never an icon in place of a word the user needs to read.

## Buttons

**A button keeps its box.** There are three shapes and the choice between them is not a matter of
taste:

- **Filled — the default.** `--fill` fill, `--fill-ink` label, 1px `--fill-line` border. This is what a button looks
  like unless something says otherwise: the submit, the confirming action of a dialog, the primary
  control of a page.
- **Bordered — the low-profile one.** Transparent fill, 1px `--line-strong` border, `--ink` label.
  For a secondary choice standing next to a filled one — cancel, dismiss, discard, "keep editing".
- **Borderless — only when the instruction explicitly asks for it.** A control with no fill *and* no
  border is a deviation, not a quieter option to reach for. Do not choose it to calm a screen down,
  to play down a destructive action, or because two bordered buttons side by side look heavy. Two
  bordered buttons side by side are correct.

The one standing exception is an icon-only control living *inside* another control — a reveal toggle
inside a password field — where a border would draw a box inside a box.

Destructive buttons use the same three shapes and none of them drops the border: `--danger` fill
with a `--paper` label for the confirmed action, `--danger` border and label for the low-profile one.

## Navigation

The header row reads left to right: the drawer toggle, an icon-only `house` link to `/home`, a 1px
vertical divider, then the breadcrumbs. On `/home` itself the divider and breadcrumbs are gone, since
the house already names that page.

The nav drawer is a flat list of one-line entries, 38px tall, each carrying a 2px left border that
is transparent until the entry is the page being read. An entry is body text, 15px, not the 13px
the palette skill gives controls: the drawer is a page of destinations to read, not a row of things
to press.

A group of pages — pages under one path, like `/admin/*` — is a shadcn `accordion` inside that list,
not a second drawer and not a flyout:

- The group's label sits on an ordinary entry row and is **not a link**. A group whose only purpose
  is to hold one page is still a group; do not promote the child into the top level to avoid it.
- A single `chevron-down` sits at the **right end** of the row, rotated `-90deg` while closed so it
  reads as a right arrow, and back to 0 when open. It is the only thing that moves: no sliding
  panel, no height animation, no second icon.
- The pages inside indent by one step — 22px becomes 38px — and are ordinary nav entries in every
  other way, left border and active state included.
- A group holding the page currently open starts open. Any other group starts closed, unless the
  build instructions name it as one that always starts open.

The foot of the drawer is where the session lives: the account page and logging out, side by side,
equal width, the account one an icon-only `user` button on the left. Neither is centered — a pair
of buttons is its own row, and widening the drawer is the right answer if a third ever joins them.

## Spacing and layout

- 4px base scale: `1 / 2 / 3 / 4 / 6 / 8 / 12 / 16` Tailwind steps. Nothing in between.
- Controls are 38px tall (`h-[38px]`), padded `11px 13px`. Icon buttons 34px square.
- Content sits on a max width — `max-w-sm` for auth and single-purpose forms, `max-w-5xl` for
  application views. Never full-bleed text.
- Grids and tables align to a hard column edge; no centered floating cards inside a page.
- Forms stack with `gap-3`, and the primary action gets `mt-3` extra to separate it from the fields.

## States

- **Hover:** filled controls go `opacity-85`; bordered controls move `--line-strong` → `--ink`.
  Never change background color on hover.
- **Focus:** `focus-visible:outline-2 focus-visible:outline-offset-[3px]` in `--accent-blue`, on
  every interactive element. Do not replace it with a ring utility that rounds.
- **Disabled:** `--ink-faint` text on `--paper-sunken`, `cursor-not-allowed`, no opacity trick.
- **Loading:** swap the label for a spinning `loader-2` at the same size; hold the control's width
  so nothing reflows.
- **Destructive:** see the palette skill. Confirmation dialogs are square and sit on the ordinary
  dialog surface — the red is carried by the button, never by a tinted panel — and the confirm
  button carries the actual verb ("Delete project"), never "OK". That confirm button is the filled
  `--danger` one, beside a bordered cancel: by the time the question is asked the user has already
  chosen the loss, so the answer is the dialog's primary action, not a low-profile one.
- **Empty:** one line of `--ink-muted` text stating what goes here, plus one action. No illustration.

## Motion

`120ms ease` on opacity and border-color. Nothing else animates — no slide-ins, no scale, no
staggered reveals. Respect `prefers-reduced-motion: reduce` by disabling all transitions.
