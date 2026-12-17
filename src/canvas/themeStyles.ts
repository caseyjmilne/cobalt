import { useEffect, useState } from 'react';
import { canvasStylesUrl } from '../api/config';

export type ThemeStyle =
  | { kind: 'link'; href: string; id?: string; media?: string }
  | { kind: 'inline'; css: string; id?: string; media?: string };

export interface ThemeStyles {
  /** In page order, so the cascade matches the front end. */
  styles: ThemeStyle[];
  /** The front end's body classes, for theme rules scoped to them. */
  bodyClass: string;
}

/** Styles that must not reach the canvas: the editor makes its own document CSS, and there is no admin bar. */
const EXCLUDED_IDS = new Set(['cobalt-document-css', 'admin-bar-css', 'admin-bar-inline-css']);

/**
 * The stylesheets and <style> blocks of a front-end page (CanvasStyles.php), in order.
 * Relative hrefs are resolved against `baseUrl`.
 */
export function parseThemeStyles(html: string, baseUrl: string): ThemeStyles {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const styles: ThemeStyle[] = [];

  for (const element of page.querySelectorAll('link[rel~="stylesheet"][href], style')) {
    const id = element.getAttribute('id') ?? undefined;
    if (id && EXCLUDED_IDS.has(id)) continue;
    const media = element.getAttribute('media') ?? undefined;

    if (element.tagName === 'LINK') {
      styles.push({ kind: 'link', href: new URL(element.getAttribute('href')!, baseUrl).href, id, media });
    } else if (element.textContent?.trim()) {
      styles.push({ kind: 'inline', css: element.textContent, id, media });
    }
  }

  return { styles, bodyClass: page.body?.className ?? '' };
}

let pending: Promise<ThemeStyles | null> | null = null;

/** Fetches the theme's styles once per editor session; null when they cannot be loaded. */
export function loadThemeStyles(): Promise<ThemeStyles | null> {
  const url = canvasStylesUrl();
  if (!url) return Promise.resolve(null);

  pending ??= fetch(url, { credentials: 'same-origin' })
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.text();
    })
    .then((html) => parseThemeStyles(html, url))
    .catch((error) => {
      console.warn(`[cobalt] Could not load the theme styles for the canvas: ${error instanceof Error ? error.message : error}`);
      return null;
    });

  return pending;
}

/** Test helper: forget the cached styles. */
export function resetThemeStyles(): void {
  pending = null;
}

export function useThemeStyles(): ThemeStyles | null {
  const [styles, setStyles] = useState<ThemeStyles | null>(null);
  useEffect(() => {
    let active = true;
    void loadThemeStyles().then((loaded) => active && setStyles(loaded));
    return () => {
      active = false;
    };
  }, []);
  return styles;
}
