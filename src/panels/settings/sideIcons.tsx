import type { ReactNode } from 'react';

/** A box with one edge drawn heavier: which side an input sets (Top, Right, Bottom, Left). */
function edge(line: [number, number, number, number]): ReactNode {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
      <rect x="2.5" y="2.5" width="11" height="11" rx="1.5" strokeWidth="1.2" strokeDasharray="2 2" opacity="0.6" />
      <line x1={line[0]} y1={line[1]} x2={line[2]} y2={line[3]} strokeWidth="1.2" />
    </svg>
  );
}

/** The icons prepended inside paired inputs, by the name they stand for (kept as tooltip and label). */
export const INPUT_ICONS: Record<string, ReactNode> = {
  Top: edge([2.5, 2.5, 13.5, 2.5]),
  Right: edge([13.5, 2.5, 13.5, 13.5]),
  Bottom: edge([2.5, 13.5, 13.5, 13.5]),
  Left: edge([2.5, 2.5, 2.5, 13.5]),
  // The space between columns, and between rows.
  Columns: (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="1.5" y="2.5" width="4" height="11" rx="1" strokeWidth="1.2" opacity="0.6" />
      <rect x="10.5" y="2.5" width="4" height="11" rx="1" strokeWidth="1.2" opacity="0.6" />
      <path d="M6.5 8h3M7.5 6.5 6.5 8l1 1.5M8.5 6.5 9.5 8l-1 1.5" strokeWidth="1.2" />
    </svg>
  ),
  Rows: (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="1.5" width="11" height="4" rx="1" strokeWidth="1.2" opacity="0.6" />
      <rect x="2.5" y="10.5" width="11" height="4" rx="1" strokeWidth="1.2" opacity="0.6" />
      <path d="M8 6.5v3M6.5 7.5 8 6.5l1.5 1M6.5 8.5 8 9.5l1.5-1" strokeWidth="1.2" />
    </svg>
  ),
};
