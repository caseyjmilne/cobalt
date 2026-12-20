// Builds assets/google-fonts.json from Google Fonts' public metadata: every family with its
// category and the weights it has, upright and italic, most popular first. Run it to refresh the
// list: node scripts/update-google-fonts.mjs (or with a saved copy: node … path/to/metadata.json).
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const source = 'https://fonts.google.com/metadata/fonts';
const metadata = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], 'utf8')) : await (await fetch(source)).json();

const CATEGORIES = { 'Sans Serif': 'sans-serif', Serif: 'serif', Display: 'display', Handwriting: 'handwriting', Monospace: 'monospace' };

const fonts = metadata.familyMetadataList
  .filter((font) => font.fonts && Object.keys(font.fonts).length > 0 && CATEGORIES[font.category])
  .sort((a, b) => a.popularity - b.popularity || a.family.localeCompare(b.family))
  .map((font) => {
    const styles = Object.keys(font.fonts);
    const weights = (italic) => styles.filter((style) => style.endsWith('i') === italic).map((style) => Number.parseInt(style, 10)).sort((a, b) => a - b);
    return [font.family, CATEGORIES[font.category], weights(false), weights(true)];
  });

// One font per line, so updates diff readably.
const json = `{"source":${JSON.stringify(source)},"count":${fonts.length},"fonts":[\n${fonts.map((font) => JSON.stringify(font)).join(',\n')}\n]}`;
writeFileSync(resolve(root, 'assets/google-fonts.json'), json + '\n');
console.log(`Wrote ${fonts.length} fonts.`);
