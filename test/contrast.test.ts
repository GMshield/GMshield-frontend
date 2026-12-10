import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

/**
 * WCAG 2.1 AA contrast of the design tokens, read from src/app/styles/tokens.css, and the rules
 * every stylesheet keeps (roles only, the focus ring, shadows from the tokens only, nothing from another host).
 *
 * Modernization pass (2026-12-10): two themes, dark and light (the illustrated theme and its backdrop scrim are gone;
 * the backdrop is now the landing page's hero only), a new neutral scale in each, the accent as the mark of what is
 * current (`indicator`), its tint (`accent-soft`), and one shadow under a floating layer, defined in the tokens.
 */
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TOKENS = readFileSync(join(ROOT, 'src/app/styles/tokens.css'), 'utf8');
const GLOBALS = readFileSync(join(ROOT, 'src/app/globals.css'), 'utf8');
const BACKDROP = join(ROOT, 'src/app/assets/backdrop.webp');
const THEMES = ['dark', 'light'] as const;
type Theme = (typeof THEMES)[number];
const AA = 4.5;
/** Non-text contrast (WCAG 1.4.11), for the focus ring the accent draws on the page. */
const NON_TEXT = 3;

type Rgb = readonly [number, number, number];
type Rgba = readonly [number, number, number, number];

/** The declarations of the first top-level block whose selector is exactly `selector`. */
function block(selector: string): Map<string, string> {
  const start = TOKENS.indexOf(`\n${selector} {\n`);
  expect(start, selector).toBeGreaterThanOrEqual(0);
  const body = TOKENS.slice(start, TOKENS.indexOf('\n}', start));
  return new Map([...body.matchAll(/^\s*(--[\w-]+):\s*([^;]+);/gm)].map((match) => [match[1] ?? '', (match[2] ?? '').trim()]));
}

const PRIMITIVES = block(':root');
const ROLES = new Map(THEMES.map((theme) => [theme, block(`:root[data-theme='${theme}']`)]));

function hex(value: string): Rgb {
  const match = /^#([0-9a-f]{6})$/i.exec(value);
  if (match?.[1] === undefined) {
    throw new Error(`Not a #rrggbb colour: ${value}`);
  }
  const n = Number.parseInt(match[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function primitive(reference: string): Rgb {
  const name = /^var\((--[\w-]+)\)$/.exec(reference)?.[1];
  const value = name === undefined ? undefined : PRIMITIVES.get(name);
  if (value === undefined) {
    throw new Error(`Not a primitive: ${reference}`);
  }
  return hex(value);
}

/** A role's colour: a primitive, `transparent`, or a primitive mixed with transparent at N%. */
function resolve(value: string): Rgba {
  if (value === 'transparent') {
    return [0, 0, 0, 0];
  }
  const mix = /^color-mix\(in srgb, (var\(--[\w-]+\)) (\d+(?:\.\d+)?)%, transparent\)$/.exec(value);
  if (mix?.[1] !== undefined && mix[2] !== undefined) {
    return [...primitive(mix[1]), Number(mix[2]) / 100];
  }
  return [...primitive(value), 1];
}

function role(theme: Theme, name: string): Rgba {
  const value = ROLES.get(theme)?.get(`--color-${name}`);
  if (value === undefined) {
    throw new Error(`${theme} has no --color-${name}`);
  }
  return resolve(value);
}

function over(top: Rgba, bottom: Rgb): Rgb {
  const [r, g, b, a] = top;
  return [r * a + bottom[0] * (1 - a), g * a + bottom[1] * (1 - a), b * a + bottom[2] * (1 - a)];
}

function luminance([r, g, b]: Rgb): number {
  const linear = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function ratio(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

function opaque(colour: Rgba): Rgb {
  expect(colour[3], 'an opaque colour').toBe(1);
  return [colour[0], colour[1], colour[2]];
}

/**
 * Every pair that carries text (or the light theme's field outline) in one theme, over `page`:
 * the colour the canvas shows.
 */
function pairs(theme: Theme, page: Rgb): [string, Rgb, Rgb][] {
  const text = opaque(role(theme, 'text'));
  const muted = opaque(role(theme, 'text-muted'));
  const surface = over(role(theme, 'surface'), page);
  const dialog = over(role(theme, 'surface'), over(role(theme, 'dim'), page));
  const list: [string, Rgb, Rgb][] = [
    ['text on canvas', text, page],
    ['muted text on canvas', muted, page],
    ['text on surface', text, surface],
    ['muted text on surface', muted, surface],
    ['accent on surface', opaque(role(theme, 'accent')), surface],
    // Story 2.5: citation superscripts and reference numbers are accent text on the canvas.
    ['accent text on canvas', opaque(role(theme, 'accent')), page],
    // Story 2.7: a cited passage of a text page is text over the passage mark, in the source view's surface.
    ['text on a cited passage', text, over(role(theme, 'passage-mark'), surface)],
    ['text on active row', text, over(role(theme, 'surface-active'), surface)],
    ['text in field', text, over(role(theme, 'field'), page)],
    ['text on dialog over the dimmed canvas', text, dialog],
    ['pill text on canvas', text, over(role(theme, 'control'), page)],
    ['pill text on surface', text, over(role(theme, 'control'), surface)],
    ['solid pill', opaque(role(theme, 'on-solid')), opaque(role(theme, 'solid'))],
    ['danger pill', opaque(role(theme, 'on-status')), opaque(role(theme, 'danger'))],
  ];
  // The usability pass (2026-11-21): the floating surface (menus, toasts, dialogs), the hover and pressed overlays, and
  // the tints behind a state pill and a notice.
  const popover = opaque(role(theme, 'popover'));
  list.push(['text on popover', text, popover]);
  list.push(['muted text on popover', muted, popover]);
  list.push(['text on active row in a popover', text, over(role(theme, 'surface-active'), popover)]);
  for (const overlay of ['hover', 'pressed']) {
    list.push([`text on ${overlay} over canvas`, text, over(role(theme, overlay), page)]);
    list.push([`text on ${overlay} over surface`, text, over(role(theme, overlay), surface)]);
    list.push([`muted text on ${overlay} over surface`, muted, over(role(theme, overlay), surface)]);
    list.push([`pill text on ${overlay} over the control`, text, over(role(theme, overlay), over(role(theme, 'control'), page))]);
  }
  for (const status of ['danger', 'warning', 'success']) {
    list.push([`${status} on surface`, opaque(role(theme, status)), surface]);
    list.push([`${status} on dialog`, opaque(role(theme, status)), dialog]);
    // An outlined danger pill and an error line sit on the canvas; a toast's and a menu's words on the popover.
    list.push([`${status} on canvas`, opaque(role(theme, status)), page]);
    list.push([`${status} on popover`, opaque(role(theme, status)), popover]);
    const tint = role(theme, `${status}-soft`);
    list.push([`text on the ${status} tint over surface`, text, over(tint, surface)]);
    list.push([`text on the ${status} tint over canvas`, text, over(tint, page)]);
    list.push([`${status} word on its tint over surface`, opaque(role(theme, status)), over(tint, surface)]);
  }
  // Modernization pass (2026-12-10): the accent's tint behind what is chosen (the guide under way in the guides' menu,
  // on the floating surface), with the text and the muted text over it; and a guide's card, a floating surface.
  const chosen = over(role(theme, 'accent-soft'), popover);
  list.push(['text on the accent tint over popover', text, chosen]);
  list.push(['muted text on the accent tint over popover', muted, chosen]);
  list.push(['text on the accent tint over surface', text, over(role(theme, 'accent-soft'), surface)]);
  list.push(['accent word on popover', opaque(role(theme, 'accent')), popover]);
  const fieldBorder = role(theme, 'field-border');
  if (fieldBorder[3] > 0) {
    list.push(['field outline on canvas', opaque(fieldBorder), page]);
  }
  return list;
}

function expectAA(theme: Theme, page: Rgb) {
  for (const [name, foreground, background] of pairs(theme, page)) {
    expect(ratio(foreground, background), `${theme}: ${name}`).toBeGreaterThanOrEqual(AA);
  }
  // The focus ring sits outside its control (outline-offset), on the canvas itself.
  expect(ratio(opaque(role(theme, 'accent')), page), `${theme}: accent on canvas`).toBeGreaterThanOrEqual(NON_TEXT);
  // Usability pass: the edge of a field and of a pill is what says "this is a control": 3:1 against what it sits on
  // and against its own fill (WCAG 1.4.11), on the canvas, on a panel and on a floating surface.
  const surface = over(role(theme, 'surface'), page);
  const popover = opaque(role(theme, 'popover'));
  for (const edge of ['field-border', 'control-border']) {
    const colour = opaque(role(theme, edge));
    for (const [name, ground] of [['canvas', page], ['surface', surface], ['popover', popover]] as const) {
      expect(ratio(colour, ground), `${theme}: ${edge} on ${name}`).toBeGreaterThanOrEqual(NON_TEXT);
    }
    expect(ratio(colour, over(role(theme, 'field'), page)), `${theme}: ${edge} on the field`).toBeGreaterThanOrEqual(NON_TEXT);
  }
  // Story 3.6: a switch. Off, its muted knob on the control's fill, on a panel and on a floating surface; on, the canvas
  // knob on the solid track, and the track itself against what it sits on (WCAG 1.4.11).
  for (const [name, ground] of [['surface', surface], ['popover', popover]] as const) {
    const track = over(role(theme, 'control'), ground);
    expect(ratio(opaque(role(theme, 'text-muted')), track), `${theme}: off switch knob on ${name}`).toBeGreaterThanOrEqual(NON_TEXT);
    expect(ratio(opaque(role(theme, 'solid')), ground), `${theme}: on switch track on ${name}`).toBeGreaterThanOrEqual(NON_TEXT);
  }
  expect(ratio(opaque(role(theme, 'on-solid')), opaque(role(theme, 'solid'))), `${theme}: on switch knob`).toBeGreaterThanOrEqual(NON_TEXT);
  // Story 3.7: a tier pill is outlined in the muted text colour with its word in it, on the canvas (an answer) and on a
  // panel: the word 4.5:1 (the muted text pairs above) and the edge 3:1 (WCAG 1.4.11).
  for (const [name, ground] of [['canvas', page], ['surface', surface]] as const) {
    expect(ratio(opaque(role(theme, 'text-muted')), ground), `${theme}: tier pill edge on ${name}`).toBeGreaterThanOrEqual(NON_TEXT);
    expect(ratio(opaque(role(theme, 'text-muted')), ground), `${theme}: tier pill word on ${name}`).toBeGreaterThanOrEqual(AA);
  }
  // Story 3.12: an answer's bookmark. Not set, its outline icon on the solid circle; set, an outlined circle with a filled
  // icon, both in the text colour, on the canvas and on the hover over it (WCAG 1.4.11). The saved items panel's words
  // are the text and muted text on the surface (the pairs above); its button in the bar is the bell's.
  expect(ratio(opaque(role(theme, 'on-solid')), opaque(role(theme, 'solid'))), `${theme}: bookmark icon on its circle`).toBeGreaterThanOrEqual(NON_TEXT);
  for (const [name, ground] of [['canvas', page], ['hover over canvas', over(role(theme, 'hover'), page)]] as const) {
    expect(ratio(opaque(role(theme, 'text')), ground), `${theme}: set bookmark outline and icon on ${name}`).toBeGreaterThanOrEqual(NON_TEXT);
  }
  for (const [name, ground] of [['surface', surface], ['hover over surface', over(role(theme, 'hover'), surface)]] as const) {
    expect(ratio(opaque(role(theme, 'text-muted')), ground), `${theme}: saved item meta-line on ${name}`).toBeGreaterThanOrEqual(AA);
  }
  // Modernization pass (2026-12-10): the mark of what is current (the line beside a sidebar entry, under a tab, along the
  // top while a page loads, around what a guide points at) is a graphic: 3:1 on the canvas, a panel, a floating surface
  // and the dimmed canvas a guide lays around its target (WCAG 1.4.11).
  const indicator = opaque(role(theme, 'indicator'));
  for (const [name, ground] of [['canvas', page], ['surface', surface], ['popover', popover], ['dimmed canvas', over(role(theme, 'dim'), page)], ['active row', over(role(theme, 'surface-active'), surface)]] as const) {
    expect(ratio(indicator, ground), `${theme}: indicator on ${name}`).toBeGreaterThanOrEqual(NON_TEXT);
  }
  // The shadow under a floating layer is its own colour, see-through: it never stands in for the layer's edge.
  expect(role(theme, 'shade')[3], `${theme}: shade is translucent`).toBeLessThan(1);
  expect(role(theme, 'skeleton')[3], `${theme}: skeleton is translucent`).toBeLessThan(1);
  // The current sidebar entry is found by more than tone, but the tone alone must still be seen on the panel.
  expect(ratio(over(role(theme, 'surface-active'), surface), surface), `${theme}: active row on surface`).toBeGreaterThan(1.15);
}

describe('contrast (WCAG 2.1 AA, 4.5:1)', () => {
  it('defines every role in every theme', () => {
    const names = [...(ROLES.get('dark')?.keys() ?? [])].sort();
    expect(names.length).toBeGreaterThan(20);
    for (const theme of THEMES) {
      expect([...(ROLES.get(theme)?.keys() ?? [])].filter((name) => name.startsWith('--color-')).sort(), theme).toEqual(
        names.filter((name) => name.startsWith('--color-')),
      );
      for (const name of names.filter((n) => n.startsWith('--color-'))) {
        expect(() => role(theme, name.slice('--color-'.length)), `${theme} ${name}`).not.toThrow();
      }
    }
  });

  it('matches the pairs DESIGN.md measured', () => {
    const p = (name: string) => hex(PRIMITIVES.get(`--${name}`) ?? '');
    const measured: [string, string, number][] = [
      // Revision of 2026-12-10 (the modernization pass's palette).
      ['dark-text', 'dark-canvas', 18.3],
      ['dark-text-muted', 'dark-surface', 7.9],
      ['dark-accent', 'dark-surface', 8.5],
      ['dark-control-edge', 'dark-popover', 3.2],
      ['light-text', 'light-canvas', 17.5],
      ['light-text-muted', 'light-surface', 7.7],
      ['light-accent', 'light-surface', 5.5],
      ['light-field-border', 'light-canvas', 4.6],
      ['light-control-edge', 'light-canvas', 3.2],
    ];
    for (const [foreground, background, expected] of measured) {
      expect(Math.abs(ratio(p(foreground), p(background)) - expected), `${foreground} on ${background}`).toBeLessThan(0.06);
    }
  });

  it('dark and light: every text pair, status colour and pill', () => {
    expectAA('dark', opaque(role('dark', 'canvas')));
    expectAA('light', opaque(role('light', 'canvas')));
  });

  it('the edge of a cited passage on a page picture: 3:1 over white and over yellowed paper, in every theme', () => {
    // A page picture is printed paper whatever the theme. The yellowed paper is the margin of a scanned 19th-century
    // book page (a 636-page scan, p. 94) as the source view rendered it on 2026-11-19, sampled from a screenshot.
    // The stroke is centred on the box, so each side is checked: the bare paper outside and the marked paper inside.
    const papers: [string, Rgb][] = [['white paper', [255, 255, 255]], ['yellowed paper', hex('#a29570')]];
    for (const theme of THEMES) {
      const edge = opaque(role(theme, 'passage-mark-edge'));
      for (const [name, paper] of papers) {
        expect(ratio(edge, paper), `${theme}: mark edge on ${name}`).toBeGreaterThanOrEqual(NON_TEXT);
        expect(ratio(edge, over(role(theme, 'passage-mark'), paper)), `${theme}: mark edge on marked ${name}`).toBeGreaterThanOrEqual(NON_TEXT);
      }
    }
  });

  it('printed ink under the selection on a page picture: still 4.5:1 on white and on yellowed paper, in every theme', () => {
    // 2026-11-23: the selection on a page picture is a translucent blue over the paper (the text layer is invisible),
    // so what the GM reads while selecting is the printed ink over the paper under that blue.
    const ink = hex('#111111');
    const papers: [string, Rgb][] = [['white paper', [255, 255, 255]], ['yellowed paper', hex('#a29570')]];
    for (const theme of THEMES) {
      for (const [name, paper] of papers) {
        expect(ratio(ink, over(role(theme, 'page-selection'), paper)), `${theme}: ink on selected ${name}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('the landing page (Story 10.1): the same colours in every theme, 4.5:1 on its flat page and on its solid pill', () => {
    const names = ['canvas', 'text', 'text-muted', 'cta-solid', 'cta-solid-text', 'accent', 'glass', 'border', 'panel'].map((name) => `--color-landing-${name}`);
    for (const name of names) {
      expect(new Set(THEMES.map((theme) => ROLES.get(theme)?.get(name))).size, name).toBe(1);
    }
    const colour = (name: string) => opaque(role('dark', `landing-${name}`));
    const page = colour('canvas');
    const glass = over(role('dark', 'landing-glass'), page);
    expect(ratio(colour('text'), page)).toBeGreaterThanOrEqual(AA);
    expect(ratio(colour('text'), glass)).toBeGreaterThanOrEqual(AA);
    // Hovered, the glass is laid over itself.
    expect(ratio(colour('text'), over(role('dark', 'landing-glass'), glass))).toBeGreaterThanOrEqual(AA);
    expect(ratio(colour('cta-solid-text'), colour('cta-solid'))).toBeGreaterThanOrEqual(AA);
    expect(ratio(colour('accent'), page)).toBeGreaterThanOrEqual(NON_TEXT);
    expect(PRIMITIVES.get('--landing-canvas')).toBe('#1a1a1a');
    // Landing refactor (2026-12-10): a card's tone, and on it a square of glass behind an icon. The quieter text (a
    // paragraph) and the accent as text (a section's label, a step's number, a source's number, an icon) are read on
    // the page, on a card and on the glass over a card.
    const panel = over(role('dark', 'landing-panel'), page);
    const grounds: [string, Rgb][] = [['the page', page], ['a card', panel], ['glass', glass], ['glass on a card', over(role('dark', 'landing-glass'), panel)]];
    for (const [where, ground] of grounds) {
      for (const name of ['text', 'text-muted', 'accent']) {
        expect(ratio(colour(name), ground), `${name} on ${where}`).toBeGreaterThanOrEqual(AA);
      }
    }
    // A card's edge is decoration: the card is told apart by its tone and its place, so the edge has no ratio to keep.
    expect(ROLES.get('dark')?.get('--color-landing-border')).toBe('color-mix(in srgb, var(--landing-text) 20%, transparent)');
  });

  it('the landing page hero (Story 10.1): white text on the picture at full brightness, and on the glass over it', async () => {
    const { data, info } = await sharp(BACKDROP).flatten({ background: '#1a0a05' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const text = opaque(role('dark', 'landing-text'));
    const glass = role('dark', 'landing-glass');
    let readable = 0;
    let worstUnderGlass = Number.POSITIVE_INFINITY;
    for (let y = 0; y < info.height; y += 1) {
      for (let x = 0; x < info.width; x += 1) {
        const i = (y * info.width + x) * 3;
        const pixel: Rgb = [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0];
        readable += ratio(text, pixel) >= AA ? 1 : 0;
        // The navigation lies over the picture's top fifth: the dark ceiling, above every torch.
        if (y < info.height / 5) {
          worstUnderGlass = Math.min(worstUnderGlass, ratio(text, over(glass, pixel)));
        }
      }
    }
    // All but the flames.
    expect(readable / (info.width * info.height)).toBeGreaterThan(0.99);
    expect(worstUnderGlass).toBeGreaterThanOrEqual(AA);
    expect(readFileSync(join(ROOT, 'src/app/landing.module.css'), 'utf8')).toMatch(/background-image: url\('\.\/assets\/backdrop\.webp'\);\s*background-position: 50% 0;/);
  });

  it('sharp loads (it measures the backdrop)', async () => {
    const { info } = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#ffffff' } }).raw().toBuffer({ resolveWithObject: true });
    expect(info.width).toBe(2);
  });

  it('reduced motion turns sliding off', () => {
    expect(PRIMITIVES.get('--motion-slide')).toMatch(/^\d+ms$/);
    expect(GLOBALS).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*:root \{\s*--motion-slide: 0ms;\s*\}\s*\}/);
  });
});

function files(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const SOURCES = files(join(ROOT, 'src')).filter((path) => !path.includes('/generated/'));
const STYLESHEETS = SOURCES.filter((path) => path.endsWith('.css'));

describe('stylesheets', () => {
  it('draw the focus ring with the accent, and nothing removes it', () => {
    expect(GLOBALS).toMatch(/:focus-visible \{\s*outline: 2px solid var\(--color-accent\);\s*outline-offset: 2px;\s*\}/);
    for (const path of STYLESHEETS) {
      expect(readFileSync(path, 'utf8'), relative(ROOT, path)).not.toMatch(/outline(-width|-style)?:\s*(none|0)\b/);
    }
  });

  it('use roles only: hex values and primitives stay in tokens.css', () => {
    for (const path of STYLESHEETS.filter((p) => !p.endsWith('/styles/tokens.css'))) {
      const css = readFileSync(path, 'utf8');
      expect(css, relative(ROOT, path)).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
      expect(css, relative(ROOT, path)).not.toMatch(/var\(--(dark|light|landing)-/);
    }
  });

  it('take a shadow from the tokens only, and never use the accent as a fill', () => {
    // Modernization pass (2026-12-10): a floating layer (a menu, a dialog, a toast, a guide's card) has one shadow, and
    // a guide's mark has the one that dims the rest of the screen; each is a token, so no stylesheet draws its own.
    // The accent's tint (`accent-soft`) and the mark of what is current (`indicator`) are their own roles.
    for (const path of STYLESHEETS.filter((p) => !p.endsWith('/styles/tokens.css'))) {
      const css = readFileSync(path, 'utf8');
      expect(css, relative(ROOT, path)).not.toMatch(/text-shadow|drop-shadow/);
      for (const [declaration] of css.matchAll(/box-shadow:[^;]*;/g)) {
        expect(declaration, relative(ROOT, path)).toMatch(/^box-shadow: var\(--shadow-(popover|dialog|spotlight)\);$/);
      }
      expect(css, relative(ROOT, path)).not.toMatch(/background(-color)?:[^;]*--color-accent\)/);
    }
    for (const theme of THEMES) {
      const roles = ROLES.get(theme);
      expect([...(roles?.keys() ?? [])].filter((name) => name.startsWith('--shadow-')).sort(), theme).toEqual(['--shadow-dialog', '--shadow-popover', '--shadow-spotlight']);
      // Every shadow is made of the theme's own shade, or of its dim: no colour of its own.
      for (const name of ['--shadow-popover', '--shadow-dialog']) {
        expect(roles?.get(name), `${theme} ${name}`).toMatch(/^(-?\d+(px)? ){4}var\(--color-shade\), (-?\d+(px)? ){4}var\(--color-shade\)$/);
      }
      expect(roles?.get('--shadow-spotlight'), theme).toBe('0 0 0 200vmax var(--color-dim)');
    }
    // A floating layer keeps its edge: the shadow is added to the border, never in its place.
    for (const path of STYLESHEETS.filter((p) => !p.endsWith('/styles/tokens.css'))) {
      const css = readFileSync(path, 'utf8');
      for (const [, body] of css.matchAll(/\{([^{}]*box-shadow: var\(--shadow-(?:popover|dialog)\);[^{}]*)\}/g)) {
        expect(body, relative(ROOT, path)).toMatch(/border: 1px solid var\(--color-border\);/);
      }
    }
  });

  it('load nothing from another host', () => {
    for (const path of STYLESHEETS) {
      expect(readFileSync(path, 'utf8'), relative(ROOT, path)).not.toMatch(/url\(\s*['"]?(https?:)?\/\/|@import\s+url\(\s*['"]?(https?:)?\/\//);
    }
  });

  it('draw the tier pill outlined in the muted text colour, with no fill, in the meta type (Story 3.7)', () => {
    const css = readFileSync(join(ROOT, 'src/components/TierLabel.module.css'), 'utf8');
    const pill = /^\.pill \{([^}]*)\}/m.exec(css)?.[1] ?? '';
    expect(pill).toMatch(/border: 1px solid var\(--color-text-muted\);/);
    expect(pill).toMatch(/border-radius: var\(--radius-full\);/);
    expect(pill).toMatch(/background: none;/);
    expect(pill).toMatch(/color: var\(--color-text-muted\);/);
    expect(pill).toMatch(/font-size: var\(--font-meta-size\);/);
    expect(pill).toMatch(/font-weight: var\(--font-meta-weight\);/);
    expect(pill).not.toMatch(/cursor|:hover/);
  });

  it('no component sets a style attribute (the CSP blocks them)', () => {
    for (const path of SOURCES.filter((p) => p.endsWith('.tsx'))) {
      expect(readFileSync(path, 'utf8'), relative(ROOT, path)).not.toMatch(/\bstyle=/);
    }
  });

  it('gives every control a hit area of at least 44px', () => {
    const rules = (file: string) => readFileSync(join(ROOT, 'src', file), 'utf8');
    const hitArea = (css: string, selector: string) => {
      const body = new RegExp(`^${selector.replace('.', '\\.')} \\{([^}]*)\\}`, 'm').exec(css)?.[1] ?? '';
      return body;
    };
    for (const [file, selector] of [
      ['components/PillButton.module.css', '.pill'],
      ['components/Notice.module.css', '.link'],
      ['components/PreferencesForm.module.css', '.segment'],
      ['app/page.module.css', '.link'],
      // Story 10.1: the landing page.
      ['components/landing/LandingNav.module.css', '.link'],
      ['app/landing.module.css', '.footerLink'],
      // Landing refactor (2026-12-10): "Ver como funciona", beside the hero's button.
      ['app/landing.module.css', '.more'],
      // Story 1.11: the shell's controls.
      ['components/Sidebar.module.css', '.entry'],
      // Chat sidebar (2026-12-10): "Nova conversa", a recent conversation and "Ver todas" (one rule for both), a row of
      // the profile menu, and a suggestion's card on a new conversation.
      ['components/Sidebar.module.css', '.newChat'],
      ['components/Sidebar.module.css', '.chat,\n.allChats'],
      ['components/AccountMenu.module.css', '.item'],
      ['components/conversation/Conversation.module.css', '.example'],
      // Usability pass: the logo is a link home, and the account menu sits in the bar.
      ['components/Sidebar.module.css', '.home'],
      ['components/AccountMenu.module.css', '.trigger'],
      ['components/Shell.module.css', '.skip'],
      ['components/ContextBar.module.css', '.link'],
      ['components/ContextBar.module.css', '.bar'],
      // Third round: the pager's arrows and numbers (one rule for both), and the page jump's field.
      ['components/Pager.module.css', '.step,\n.page'],
      ['components/Pager.module.css', '.gap'],
      // Story 3.6: a switch (the whole row) and the scope summary in the context bar.
      ['components/Switch.module.css', '.switch'],
      ['components/ScopePopover.module.css', '.trigger'],
      // Modernization pass (2026-12-10): the guides' menu (its rows) and a guide's card (its buttons are pills).
      ['components/guides/Guides.module.css', '.guide'],
      ['app/(signed-in)/files/[id]/pages/[page]/page.module.css', '.jumpInput'],
    ] as const) {
      const body = hitArea(rules(file), selector);
      expect(body, `${file} ${selector}`).toMatch(/min-height: var\(--space-touch-target\)/);
    }
    const dismiss = hitArea(rules('components/Notice.module.css'), '.dismiss');
    expect(dismiss).toMatch(/width: var\(--space-touch-target\)/);
    expect(dismiss).toMatch(/height: var\(--space-touch-target\)/);
    // The sidebar's collapse control and handle (icon only): 44px both ways at least.
    const iconControls = /^\.collapse,\n\.handle \{([^}]*)\}/m.exec(rules('components/Sidebar.module.css'))?.[1] ?? '';
    expect(iconControls).toMatch(/width: var\(--space-touch-target\)/);
    expect(iconControls).toMatch(/height: var\(--space-touch-target\)/);
    expect(PRIMITIVES.get('--space-touch-target')).toBe('44px');
  });
});
