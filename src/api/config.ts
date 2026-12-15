/** Editor config printed by AdminPage.php as window.cobaltConfig. */
export interface CobaltConfig {
  /** REST URL of the document (GET loads it, POST saves it). */
  documentUrl: string;
  /** wp_rest nonce, sent as X-WP-Nonce. */
  nonce: string;
  /** WP_DEBUG: enables dev-only tools such as Reset to fixture. */
  dev: boolean;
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

export function isDev(): boolean {
  return window.cobaltConfig?.dev === true;
}
