import { STYLE_PROPERTIES } from './styleProperties.js';

const ALLOWED = new Set<string>(STYLE_PROPERTIES);
const UNSAFE_VALUE = /[;{}<]|expression\(/i;

/** Whether the property is on the shared style allowlist (schema/style-properties.json). */
export function isAllowedStyleProperty(property: string): boolean {
  return ALLOWED.has(property);
}

/** Custom CSS (the customCss style value) may hold declarations, so `;`, but never a way out of its rule or <style>. */
const UNSAFE_CUSTOM_CSS = /[{}<@\\]|expression\(|javascript:/i;
const CUSTOM_PROPERTY = /^(--[a-z0-9_-]+|-?[a-z][a-z-]*)$/;

/** Whether custom CSS is safe to store and emit: declarations only, no `{ } < @ \`, `expression(` or `javascript:`. */
export function isSafeCustomCss(value: unknown): value is string {
  return typeof value === 'string' && !UNSAFE_CUSTOM_CSS.test(value);
}

/**
 * Custom CSS as declarations ("color: red; --gap: 4px" → ["color: red", "--gap: 4px"]): comments
 * dropped, each a lowercase property and a value. Unsafe CSS gives none. Mirrors
 * CssCompiler::customDeclarations().
 */
export function customDeclarations(css: unknown): string[] {
  if (!isSafeCustomCss(css)) return [];
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(';')
    .flatMap((part) => {
      const at = part.indexOf(':');
      if (at < 0) return [];
      const property = part.slice(0, at).trim().toLowerCase();
      const value = part.slice(at + 1).trim();
      return CUSTOM_PROPERTY.test(property) && value !== '' ? [`${property}: ${value}`] : [];
    });
}

/** Whether a CSS value is safe to store and emit: no `;`, `{`, `}`, `<` or `expression(`. */
export function isSafeStyleValue(value: unknown): value is string {
  return typeof value === 'string' && !UNSAFE_VALUE.test(value);
}
