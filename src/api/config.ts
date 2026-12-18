/** Editor config printed by AdminPage.php as window.cobaltConfig. */
export interface CobaltConfig {
  /** REST URL of the document (GET loads it, POST saves it). */
  documentUrl: string;
  /** wp_rest nonce, sent as X-WP-Nonce. */
  nonce: string;
  /** The REST API root, with a trailing slash (e.g. https://site.test/wp-json/). */
  restRoot?: string;
  /** WP_DEBUG: enables dev-only tools such as Reset to blank. */
  dev: boolean;
  /** The page being edited (or the test document, with id null). */
  page?: PageConfig;
  /** A bare front-end page whose <head> holds the theme's styles (CanvasStyles.php). */
  canvasStylesUrl?: string;
  /** POST: publishes the preview. */
  publishUrl?: string;
  /** GET: the classes publishing would change on other pages. */
  publishImpactUrl?: string;
  /** POST: copies the published document back to the preview. */
  revertUrl?: string;
  /** The page in preview mode (?cobalt_preview=1), or null when there is no page to show it on. */
  previewUrl?: string | null;
  /** Plugins' element manifests (element.json), registered with cobalt_register_element(). */
  elements?: import('../elements/manifest').ElementManifest[];
}

export interface PageConfig {
  /** Post id; null for the test document saved in an option. */
  id: number | null;
  title: string;
  /** Where the saved page shows on the front end (permalink or preview), or null. */
  viewUrl: string | null;
  /** Label of the view link: "View page", "Preview" or "View test page". */
  viewLabel: string;
  /** Where the exit button leads: the post's edit screen, or the Cobalt pages list. */
  backUrl: string | null;
}

declare global {
  interface Window {
    cobaltConfig?: CobaltConfig;
  }
}

export function getConfig(): CobaltConfig {
  const config = window.cobaltConfig;
  if (!config?.documentUrl) {
    throw new Error('Cobalt editor config is missing (window.cobaltConfig).');
  }
  return config;
}

export function pageConfig(): PageConfig | null {
  return window.cobaltConfig?.page ?? null;
}

export function canvasStylesUrl(): string | null {
  return window.cobaltConfig?.canvasStylesUrl ?? null;
}

/** A REST route's URL: restRoot + path ("cobalt/v1/classes"). Works with ?rest_route= roots too. */
export function restUrl(path: string, query?: Record<string, string>): string {
  const root = window.cobaltConfig?.restRoot;
  if (!root) throw new Error('Cobalt editor config is missing restRoot (window.cobaltConfig).');
  const url = new URL(root, window.location.href);
  if (url.searchParams.has('rest_route')) {
    url.searchParams.set('rest_route', `/${path.replace(/^\//, '')}`);
  } else {
    url.pathname = `${url.pathname.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
  }
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);
  return url.toString();
}

export function previewUrl(): string | null {
  return window.cobaltConfig?.previewUrl ?? null;
}

export function isDev(): boolean {
  return window.cobaltConfig?.dev === true;
}
