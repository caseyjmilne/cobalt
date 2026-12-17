import type { ThemeStyles as ThemeStylesData } from '../canvas/themeStyles';

/** The theme's front-end stylesheets and <style> blocks, in page order, for an artboard's <head>. */
export default function ThemeStyles({ theme }: { theme: ThemeStylesData | null }) {
  if (!theme) return null;
  return (
    <>
      {theme.styles.map((style, index) =>
        style.kind === 'link' ? (
          <link key={`${index}-${style.href}`} rel="stylesheet" href={style.href} media={style.media} data-cobalt-theme={style.id ?? ''} />
        ) : (
          <style key={`${index}-${style.id ?? ''}`} media={style.media} data-cobalt-theme={style.id ?? ''}>
            {style.css}
          </style>
        ),
      )}
    </>
  );
}
