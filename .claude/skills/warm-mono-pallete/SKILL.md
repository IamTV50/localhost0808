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

Cool slate, halfway between Discord's chat grey and Bearded Theme's Black & Diamond: darker than
the one, softer than the other, with a slight blue cast. The light theme stays warm paper; dark is a
deliberate second room, not the same paper turned over. Every surface, line and text step is that
midpoint, and so is each accent — blue is Discord's blurple mixed with Diamond's cyan, which lands on
a sky blue, and rust, danger and success are each theme's own hue averaged. The raw light accents go
muddy on dark, so none of them carry over.

```css
.dark, [data-theme="dark"] {
  --paper:        #212428;
  --paper-raised: #282b31;
  --paper-sunken: #32363e;

  --line:         #2f3239;
  --line-strong:  #3f434c;

  --ink:          #d6dce2;
  --ink-muted:    #88919c;
  --ink-faint:    #5e636f;

  --accent-blue:  #53aae6;
  --accent-rust:  #de7d2e;

  --danger:       #e95f50;
  --danger-hover: #f07c6f;

  --success:      #43c390;

  --fill:         #3c414a;
  --fill-ink:     var(--ink);
  --fill-line:    #4c515c;

  --scrim:        rgb(11 12 14 / 0.7);
}
```

Dark-mode notes: no token carries over unchanged. Dark is not the light theme inverted: a primary
control fills with `--fill`, which in light is `--ink` and in dark is a raised slate step labelled
with `--ink` and edged a step lighter, so nothing on the page becomes a bright block. Elevation still
comes from lighter surfaces, never from a light fill. The scrim dims in both themes; `--ink` at 40%
would wash a dark page out. Destructive fills need `--paper` as the label in light and `--paper` in
dark too — never `--ink` on `--danger`.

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
4. **Green means it worked, and only that.** `--success` colors a success toast: its border, icon and text. It may also color the word of a live status that reports something is up (`db: up`), with the down state in `--danger`: allowed, not required, and a status word left in the line's own grey is just as correct. When used, the color sits on that one word, never the line. It is never a button fill, a banner, a background, or a positive-sounding word in a sentence.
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
| status up / down (optional) | `--success` / `--danger` on the status word only, or no color at all |
| info or warning toast | neutral: `--line-strong` border, `--ink` text |
| dismiss / cancel dialog | the secondary action above — bordered, never a bare label |
| placeholder | `--ink-muted` |
| overlay behind a dialog or the nav | `--scrim` |
| disabled | `--ink-faint` on `--paper-sunken` |
| link / host | `--accent-blue` |
| port / count / numeric detail | `--accent-rust` |
