import type { Document, Styles, StyleValues } from '../document/types';

/** A Google font: family, category, weights, italic weights (assets/google-fonts.json). */
export type GoogleFont = [family: string, category: 'sans-serif' | 'serif' | 'display' | 'handwriting' | 'monospace', weights: number[], italic: number[]];

export interface FontList {
  fonts: GoogleFont[];
  byName: Map<string, GoogleFont>;
}

export const CSS_URL = 'https://fonts.googleapis.com/css2';

let list: FontList | null = null;
let loading: Promise<FontList> | null = null;

/** The Google font list, loaded once on first use (a separate chunk: about 100 KB). */
export function loadFontList(): Promise<FontList> {
  loading ??= import('../../assets/google-fonts.json').then((module) => {
    const fonts = (module.default as unknown as { fonts: GoogleFont[] }).fonts;
    list = { fonts, byName: new Map(fonts.map((font) => [font[0].toLowerCase(), font])) };
    return list;
  });
  return loading;
}

/** The list, if it has loaded. */
export function fontList(): FontList | null {
  return list;
}

/** The font-family value a font is stored as: the family, then a generic fallback of its kind. */
export function fontFamilyValue(font: GoogleFont): string {
  const generic = { 'sans-serif': 'sans-serif', serif: 'serif', display: 'sans-serif', handwriting: 'cursive', monospace: 'monospace' }[font[1]];
  return `"${font[0]}", ${generic}`;
}

/** The Google font a font-family value starts with, or undefined for any other (a system font, a theme's). */
export function fontOf(value: unknown, fonts: FontList): GoogleFont | undefined {
  if (typeof value !== 'string') return undefined;
  const first = value.split(',')[0].trim().replace(/^["']+|["']+$/g, '').trim();
  return fonts.byName.get(first.toLowerCase());
}

/** A stylesheet loading one family's glyphs for its own name only: a light preview in the font picker. */
export function previewUrl(family: string): string {
  return `${CSS_URL}?family=${family.replaceAll(' ', '+')}&text=${encodeURIComponent(family)}&display=swap`;
}

/**
 * The stylesheet that loads the Google fonts a document uses (its own styles and its classes',
 * hidden elements left out, as in its CSS), or '' when it uses none. Worked out from the styles
 * every time, so a font stops loading as soon as nothing uses it. Each family comes in the weights
 * the page uses that it has (400 always), and in italic when the page uses italic. Mirrors
 * includes/Fonts/GoogleFonts.php (tests/fixtures/fonts).
 */
export function stylesheetUrl(document: Document, classes: Array<{ styles: Styles }>, fonts: FontList): string {
  const records = [...Object.values(document.nodes).filter((node) => !node.flags.hidden).map((node) => node.styles), ...classes.map((item) => item.styles)];

  const families = new Map<string, GoogleFont>();
  const weights = new Set([400]);
  let italic = false;
  for (const record of records) {
    for (const values of valuesIn(record)) {
      const font = fontOf(values.fontFamily, fonts);
      if (font) families.set(font[0], font);
      const weight = weightOf(values.fontWeight);
      if (weight !== null) weights.add(weight);
      if (values.fontStyle === 'italic' || values.fontStyle === 'oblique') italic = true;
    }
  }
  if (families.size === 0) return '';

  const wanted = [...weights].sort((a, b) => a - b);
  const specs = [...families.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).map((family) => `family=${familySpec(families.get(family)!, wanted, italic)}`);
  return `${CSS_URL}?${specs.join('&')}&display=swap`;
}

/** Every set of style values in a styles record: its buckets, its states' buckets and its parts'. */
function valuesIn(styles: Styles | undefined): StyleValues[] {
  const found: StyleValues[] = [];
  for (const [key, value] of Object.entries(styles ?? {})) {
    if (!value || typeof value !== 'object') continue;
    if (key === 'states') {
      for (const state of Object.values(value as Record<string, Record<string, StyleValues>>)) found.push(...Object.values(state ?? {}).filter((bucket) => bucket && typeof bucket === 'object'));
    } else if (key === 'parts') {
      for (const part of Object.values(value as Record<string, Styles>)) found.push(...valuesIn(part));
    } else {
      found.push(value as StyleValues);
    }
  }
  return found;
}

function weightOf(value: unknown): number | null {
  if (value === 'normal') return 400;
  if (value === 'bold') return 700;
  return typeof value === 'string' && /^[1-9]00$/.test(value.trim()) ? Number(value) : null;
}

function familySpec(font: GoogleFont, weights: number[], italic: boolean): string {
  const name = font[0].replaceAll(' ', '+');
  const upright = pick(font[2], weights);
  const slanted = italic || font[2].length === 0 ? pick(font[3], weights) : [];
  if (slanted.length === 0) return upright.length === 1 && upright[0] === 400 ? name : `${name}:wght@${upright.join(';')}`;
  return `${name}:ital,wght@${[...upright.map((weight) => `0,${weight}`), ...slanted.map((weight) => `1,${weight}`)].join(';')}`;
}

/** The wanted weights a font has; if none, the one it has nearest 400 (lighter first). */
function pick(available: number[], wanted: number[]): number[] {
  const picked = wanted.filter((weight) => available.includes(weight));
  if (picked.length > 0 || available.length === 0) return picked;
  return [available.reduce((nearest, weight) => (Math.abs(weight - 400) < Math.abs(nearest - 400) ? weight : nearest), available[0])];
}
