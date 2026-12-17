/** Editor config printed by AdminPage.php as window.cobaltConfig. */
export interface CobaltConfig {
  /** REST URL of the document (GET loads it, POST saves it). */
  documentUrl: string;
  /** wp_rest nonce, sent as X-WP-Nonce. */
  nonce: string;
  /** WP_DEBUG: enables dev-only tools such as Reset to blank. */
  dev: boolean;
  /** The front-end preview page (slug "test"), or null when that page does not exist. */
  testPageUrl?: string | null;
  /** A bare front-end page whose <head> holds the theme's styles (CanvasStyles.php). */
  canvasStylesUrl?: string;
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

export function testPageUrl(): string | null {
  return window.cobaltConfig?.testPageUrl ?? null;
}

export function canvasStylesUrl(): string | null {
  return window.cobaltConfig?.canvasStylesUrl ?? null;
}

export function isDev(): boolean {
  return window.cobaltConfig?.dev === true;
}
