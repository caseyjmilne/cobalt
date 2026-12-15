import { STYLE_PROPERTIES } from './styleProperties.js';

const ALLOWED = new Set<string>(STYLE_PROPERTIES);
const UNSAFE_VALUE = /[;{}<]|expression\(/i;

/** Whether the property is on the shared style allowlist (schema/style-properties.json). */
export function isAllowedStyleProperty(property: string): boolean {
  return ALLOWED.has(property);
}

/** Whether a CSS value is safe to store and emit: no `;`, `{`, `}`, `<` or `expression(`. */
export function isSafeStyleValue(value: unknown): value is string {
  return typeof value === 'string' && !UNSAFE_VALUE.test(value);
}
