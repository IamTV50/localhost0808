---
name: warm-mono-palette
description: Color and type tokens for the warm-paper monospace UI. Use whenever building or restyling any screen in this project — pages, forms, dialogs, empty states, error states. Pairs with the project's frontend-design skill, which owns layout and composition; this file owns color and type only.
---

# Warm mono palette

Warm paper, near-black ink, no pure white and no pure black. One weight of everything.
The interface is quiet by default; color appears only where it carries meaning.

## Tokens

```css
:root {
  /* surfaces */
  --paper:        #f4f3f0;  /* page background */
  --paper-raised: #eae8e3;  /* inputs, code, inline fills */
  --paper-sunken: #d5d3ce;  /* tracks, disabled fills, dots */

  /* lines */
  --line:         #dedcd7;  /* dividers, quiet borders */
  --line-strong:  #b0aea8;  /* input borders, interactive edges */

  /* text */
  --ink:          #1a1a1a;  /* body + headings + primary buttons */
  --ink-muted:    #8f8d88;  /* secondary copy, placeholders, meta */
  --ink-faint:    #b0aea8;  /* disabled text, timestamps */

  /* accents — details only, never surfaces */
  --accent-blue:  #534ab7;  /* hosts, links, focus rings */
  --accent-rust:  #993c1d;  /* ports, counters, numeric detail */

  /* destructive */
  --danger:       #b3271e;
  --danger-hover: #8f1e17;

  /* it worked */
  --success:      #3d6b35;

  /* the primary control: filled button, checked checkbox */
  --fill:         var(--ink);
  --fill-ink:     var(--paper);
  --fill-line:    var(--ink);

  /* behind a dialog or the open nav */
  --scrim:        rgb(26 26 26 / 0.4);

  --mono: "Roboto Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace;
}
```

## Dark tokens

Graphite, not charcoal — the background keeps a warm cast so it reads as the same product as the
paper theme. Accents are the same hues lifted in lightness; the raw light values go muddy on dark.

```css
.dark, [data-theme="dark"] {
  --paper:        #1f1f1d;
  --paper-raised: #2a2a27;
  --paper-sunken: #3d3c37;

  --line:         #35342f;
  --line-strong:  #4d4c46;

  --ink:          #e6e4df;
  --ink-muted:    #8f8d88;
  --ink-faint:    #6b6963;

  --accent-blue:  #8f86e8;
  --accent-rust:  #d1743f;

  --danger:       #e0685c;
  --danger-hover: #ef8478;

  --success:      #8fbf78;

  --fill:         #4a4943;
  --fill-ink:     var(--ink);
  --fill-line:    var(--line-strong);

  --scrim:        rgb(16 16 15 / 0.6);
}
```

Dark-mode notes: `--ink-muted` is shared across both themes and is the one token that carries over
unchanged. Dark is not the light theme inverted: a primary control fills with `--fill`, which in
light is `--ink` and in dark is a raised graphite step labelled with `--ink`, so nothing on the page
becomes a bright block. Elevation still comes from lighter surfaces, never from a light fill. The
scrim dims in both themes; `--ink` at 40% would wash a dark page out. Destructive fills need `--paper` as the label in light and `--paper` in dark
too — never `--ink` on `--danger`.

## Type

Roboto Mono everywhere — UI, body, numbers, headings. No second family.
Weights: 400 for everything, 500 only for a heading that must separate from body text.
Sizes: 30px display, 15px body, 13px controls, 11px meta. Line height 1.45 body, 1.9 meta.
Never uppercase-with-letterspacing for labels; monospace already reads as a label.

## Rules

1. **Mono greys carry the app.** A screen built only from `--paper`, `--line`, `--ink`, and `--ink-muted` is correct and finished. Adding color is the exception you justify.
2. **Blue and rust are punctuation, not palette.** Use them on a fragment inside a string — a hostname, a port, a count, a filename extension, a link. Never as a button fill, a banner, a background, or a whole line of text.
3. **Red means loss, failure, or a warning that must not be missed.** `--danger` is reserved for delete, remove, revoke, discard, close-without-saving, cancel-a-running-job; for something that went wrong (a field's error, a failed request, an error toast); and for the one line in a confirmation that warns the change lands on your own account. It never appears on a merely negative-sounding word.
   - Confirmed destructive action: `--danger` fill, `--paper` label.
   - Low-profile destructive action: `--danger` border and label, transparent fill. Still a box —
     see the ui skill's button rule; red never buys a button its way out of a border.
   - A "cancel" that only dismisses a dialog is not destructive — that one is the ordinary bordered
     secondary button.
4. **Green means it worked, and only that.** `--success` colors a success toast: its border, icon and text. It is never a button fill, a banner, a background, or a positive-sounding word in a sentence.
5. **Toasts take their color from the outcome.** Success is green, error or failure is red, and info and warnings stay neutral (`--line-strong` border, `--ink` text) unless the build instructions say otherwise for a particular one.
6. **Focus is blue.** `outline: 2px solid var(--accent-blue); outline-offset: 3px;` on `:focus-visible`, always visible, never removed.
7. **Corners are sharp.** `border-radius: 0`. Borders are 1px.
8. **Hover is opacity, not a new color.** `opacity: 0.85` on filled controls; `--line-strong` → `--ink` on bordered ones.
9. **No shadows, no gradients, no pure #fff or #000.**

## Semantic map

| Meaning | Token |
|---|---|
| primary action | `--fill` fill, `--fill-ink` label, `--fill-line` border |
| secondary action | `--line-strong` border, `--ink` label, no fill |
| destructive action | `--danger` |
| error, failure, own-account warning | `--danger` text |
| success toast | `--success` border, icon and text |
| info or warning toast | neutral: `--line-strong` border, `--ink` text |
| dismiss / cancel dialog | the secondary action above — bordered, never a bare label |
| placeholder | `--ink-muted` |
| overlay behind a dialog or the nav | `--scrim` |
| disabled | `--ink-faint` on `--paper-sunken` |
| link / host | `--accent-blue` |
| port / count / numeric detail | `--accent-rust` |
