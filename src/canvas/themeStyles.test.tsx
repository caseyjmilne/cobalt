import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ThemeStyles from '../renderer/ThemeStyles';
import { loadThemeStyles, parseThemeStyles, resetThemeStyles } from './themeStyles';

const PAGE = `<!DOCTYPE html><html><head>
<link rel='stylesheet' id='wp-block-library-css' href='http://site.test/wp-includes/css/dist/block-library/style.min.css?ver=7.2' media='all' />
<style id='global-styles-inline-css'>:root{--wp--preset--color--base:#fff}body{font-family:Manrope}</style>
<link rel='stylesheet' id='admin-bar-css' href='/wp-includes/css/admin-bar.min.css' />
<style id='admin-bar-inline-css'>html{margin-top:32px!important}</style>
<style id='cobalt-document-css'>.pb-root{}</style>
<link rel='stylesheet' id='theme-css' href='/wp-content/themes/ipsum/style.css' media='screen' />
<link rel='preload' href='/font.woff2' as='font' />
<style id='empty-css'>   </style>
<script src='/x.js'></script>
</head><body class="home blog wp-embed-responsive cobalt-canvas-styles"></body></html>`;

describe('parseThemeStyles', () => {
  it('keeps the stylesheets and <style> blocks in page order, with absolute hrefs', () => {
    expect(parseThemeStyles(PAGE, 'http://site.test/?cobalt_canvas_styles=1')).toEqual({
      styles: [
        { kind: 'link', id: 'wp-block-library-css', href: 'http://site.test/wp-includes/css/dist/block-library/style.min.css?ver=7.2', media: 'all' },
        { kind: 'inline', id: 'global-styles-inline-css', css: ':root{--wp--preset--color--base:#fff}body{font-family:Manrope}', media: undefined },
        { kind: 'link', id: 'theme-css', href: 'http://site.test/wp-content/themes/ipsum/style.css', media: 'screen' },
      ],
      bodyClass: 'home blog wp-embed-responsive cobalt-canvas-styles',
    });
  });
});

describe('loadThemeStyles', () => {
  beforeEach(() => resetThemeStyles());
  afterEach(() => {
    vi.unstubAllGlobals();
    delete window.cobaltConfig;
  });

  it('fetches the styles page once with the login cookie', async () => {
    window.cobaltConfig = { documentUrl: '/doc', nonce: 'n', dev: false, canvasStylesUrl: 'http://site.test/?cobalt_canvas_styles=1' };
    const fetchMock = vi.fn(() => Promise.resolve(new Response(PAGE, { status: 200 })));
    vi.stubGlobal('fetch', fetchMock);

    const [first, second] = await Promise.all([loadThemeStyles(), loadThemeStyles()]);

    expect(first?.styles).toHaveLength(3);
    expect(second).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('http://site.test/?cobalt_canvas_styles=1', { credentials: 'same-origin' });
  });

  it('gives null, and the canvas stays unstyled, when the page cannot be loaded', async () => {
    window.cobaltConfig = { documentUrl: '/doc', nonce: 'n', dev: false, canvasStylesUrl: 'http://site.test/?cobalt_canvas_styles=1' };
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('', { status: 403 }))));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(await loadThemeStyles()).toBeNull();
    warn.mockRestore();
  });

  it('gives null without config', async () => {
    expect(await loadThemeStyles()).toBeNull();
  });
});

describe('ThemeStyles', () => {
  it('puts the theme styles before the document CSS when they arrive later', () => {
    const head = document.createElement('div');
    const root = createRoot(head);
    const theme = parseThemeStyles(PAGE, 'http://site.test/');
    const render = (loaded: typeof theme | null) =>
      act(() =>
        root.render(
          <>
            <ThemeStyles theme={loaded} />
            <style data-cobalt="document">{'.pb-root{}'}</style>
          </>,
        ),
      );

    render(null);
    render(theme);

    expect([...head.children].map((element) => element.getAttribute('data-cobalt-theme') ?? element.getAttribute('data-cobalt'))).toEqual([
      'wp-block-library-css',
      'global-styles-inline-css',
      'theme-css',
      'document',
    ]);
    act(() => root.unmount());
  });
});
