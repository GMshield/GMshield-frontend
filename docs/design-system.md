# Design system: tokens and themes

The design tokens (`src/app/styles/tokens.css`), the themes built on them, the rules components follow when they use
them, and the contrast test that guards them.

## Tokens and roles

There are two themes, dark (the default) and light. `src/app/styles/tokens.css` turns DESIGN.md into CSS custom properties. Primitives keep the
sampled values under DESIGN.md's names (`--dark-canvas`, `--light-accent`, ...). Each theme maps
them to the same roles under `:root[data-theme='dark' | 'light']`:
`--color-canvas`, `--color-surface`, `--color-text`, `--color-text-muted`, `--color-accent`, the
status colours, the pill roles (`--color-control`, `--color-control-border`, `--color-solid`,
`--color-on-solid`), `--color-dim` and more. Beside them: `--font-<role>-size`,
`-weight` and `-line-height`, `--space-*` (with `--space-touch-target: 44px`), `--radius-*`,
`--width-*` and `--motion-slide` (0ms under `prefers-reduced-motion`).

## Roles for edges, floating surfaces and states

In every theme:
`--color-border` (a quiet separator; the full-contrast `--color-rule` no longer divides lists),
`--color-field-border` and `--color-control-border` (the edge of a field and of a pill, an opaque
colour in every theme), `--color-popover` (the opaque surface of a menu, a toast and a dialog),
`--color-hover` and `--color-pressed` (overlays), and `--color-danger-soft`, `-warning-soft` and
`-success-soft` (the tint behind a state pill and a notice). `--color-surface-active` is now
clearly lighter or darker than the surface it sits on. New sizes: `--font-page-title-*` (28px),
`--font-section-*` (18px), `--radius-field` (12px), `--width-prose`, `--width-form`,
`--width-toast`, `--height-bar` and `--motion-fade`; `--width-sidebar` is 296px and
`--font-nav-size` 16px.

## Rules

- Components use roles only, from CSS files (global CSS and CSS Modules): the CSP blocks `style`
  attributes. No hex value or primitive appears outside `tokens.css`.
- The accent is never a fill: it draws the focus ring
  (`:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px }`) and marks. Its tint
  (`--color-accent-soft`) and the mark of what is current (`--color-indicator`) are roles of their own.
- A shadow comes from the tokens only: `--shadow-popover` and `--shadow-dialog` under a floating layer (a menu, a
  dialog, a toast, a guide's card), made of the theme's `--color-shade`, and `--shadow-spotlight`, which dims the rest
  of the screen around what a guide's step points at. A floating layer keeps its 1px `--color-border` edge under the
  shadow. No stylesheet draws a shadow of its own, and none uses `text-shadow` or `drop-shadow`.
- Every control has a hit area of at least 44px.
- `test/contrast.test.ts` parses `tokens.css` (keep one declaration per line) and checks, in each theme: that every
  role is defined; every text pair, the status colours on the surface and the pill pairs at 4.5:1 or better; text on
  the popover, on the hover and pressed overlays and on the status tints; each status colour on the canvas and the
  popover; and the edge of a field and of a pill at 3:1 (WCAG 1.4.11) against the canvas, a panel, the popover and the
  field's own fill. It checks the landing page's colours on its flat page, on a card, on its solid pill and, with
  sharp, on the hero picture at full brightness and on the glass over it. It also checks that the stylesheets keep the
  rules above (roles only, the focus ring, shadows from the tokens, nothing from another host, no style attribute, a
  44px hit area).
- The backdrop, `src/app/assets/backdrop.webp` (1280x720 pixel art, drawn without smoothing), was
  supplied by the owner on 2026-11-16: a generated image with no third-party licence. It is the landing page's hero
  only.
- DM Sans is bundled from `@fontsource-variable/dm-sans` into `/_next/static`; nothing loads from
  another host.

## The removed illustrated theme

Until 2026-12-10 there was a third theme, `illustrated`, drawn over the backdrop picture. It is gone from the code: a
cookie or an account that still holds `illustrated` is rendered in the dark theme. What was measured for it, kept as a
record:

- It drew a uniform scrim over the backdrop, with glass surfaces that blurred where the browser supports
  `backdrop-filter` (and were more opaque where it does not). The scrim's strength was set by the brightest pixel of
  the whole backdrop, so text kept 4.5:1 at every width and crop.
- The backdrop's brightest pixel is near white (`#FFFEE0`), so the scrim was `--illustrated-scrim` at 78% (up from
  72%): accent text on the canvas, such as a citation superscript, kept 4.82:1 over that pixel (it was 3.85:1).
- The contrast test measured, with sharp, the brightest backdrop pixel under the scrim and under the glass. The check
  of status colours on the bare canvas raised `--illustrated-danger` from `#FF8A80` to `#FF9087`: danger text was
  4.41:1 over the backdrop's brightest pixel.
- The dark and light themes had no shadows at all then; the token shadows above came with the two-theme design.
