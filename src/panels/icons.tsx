import type { ReactElement } from 'react';

const PATHS: Record<string, ReactElement> = {
  page: <path d="M4 2.5h5.5L12 5v8.5H4z M9.5 2.5V5H12" />,
  box: <rect x="2.5" y="3.5" width="11" height="9" rx="1" />,
  text: <path d="M3.5 4V3h9v1 M8 3v10 M6.5 13h3" />,
  chevron: <path d="M6 4l4 4-4 4" />,
  eye: <path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z M8 10a2 2 0 100-4 2 2 0 000 4z" />,
  eyeOff: <path d="M2 2l12 12 M6.6 6.6a2 2 0 002.8 2.8 M4.2 4.6C2.6 5.8 1.5 8 1.5 8S4 12.5 8 12.5c1.3 0 2.4-.4 3.4-1 M7 3.6c.3 0 .7-.1 1-.1 4 0 6.5 4.5 6.5 4.5s-.6 1.1-1.7 2.3" />,
  lock: <path d="M4.5 7.5h7v6h-7z M6 7.5V5.5a2 2 0 014 0v2" />,
  unlock: <path d="M4.5 7.5h7v6h-7z M6 7.5V5.5a2 2 0 013.9-.6" />,
  plus: <path d="M8 3v10 M3 8h10" />,
  close: <path d="M4 4l8 8 M12 4l-8 8" />,
  undo: <path d="M5.5 4L2.5 7l3 3 M2.5 7h7a4 4 0 010 8H8" />,
  redo: <path d="M10.5 4l3 3-3 3 M13.5 7h-7a4 4 0 000 8H8" />,
  history: <path d="M2.5 8a5.5 5.5 0 105.5-5.5A5.6 5.6 0 003.6 4.6 M2.5 2.5v2.5H5 M8 5v3l2 1.5" />,
  data: <path d="M3 4c0-1 2.2-1.5 5-1.5s5 .5 5 1.5v8c0 1-2.2 1.5-5 1.5S3 13 3 12z M3 4c0 1 2.2 1.5 5 1.5S13 5 13 4 M3 8c0 1 2.2 1.5 5 1.5S13 9 13 8" />,
};

export type IconName = keyof typeof PATHS;

export default function Icon({ name, title }: { name: IconName; title?: string }) {
  return (
    <svg className="cobalt-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden={title ? undefined : true} role={title ? 'img' : undefined}>
      {title && <title>{title}</title>}
      {PATHS[name]}
    </svg>
  );
}

/**
 * An element type's icon: one of Cobalt's by name (page, box, text, …), or SVG markup from the
 * element's manifest. Manifests come from installed plugins, which already run code on the site.
 */
export function ElementIcon({ icon }: { icon: string }) {
  if (icon.trim().startsWith('<svg')) {
    return <span className="cobalt-icon cobalt-icon--custom" aria-hidden="true" dangerouslySetInnerHTML={{ __html: icon }} />;
  }
  return <Icon name={icon in PATHS ? icon : 'box'} />;
}
