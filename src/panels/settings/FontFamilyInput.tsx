import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { fontFamilyValue, fontList, fontOf, loadFontList, previewUrl, type FontList, type GoogleFont } from '../../fonts/googleFonts';

interface FontFamilyInputProps {
  id?: string;
  label: string;
  value: string;
  commit: (value: string) => void;
  muted?: boolean;
}

const ROW_HEIGHT = 32;
const LIST_HEIGHT = 320;
/** Rows rendered above and below the visible ones, so a short scroll shows no gap. */
const OVERSCAN = 4;
/** Previews load once scrolling has paused this long, so a fast scroll loads nothing it passes. */
const PREVIEW_DELAY = 120;

const CATEGORY_LABELS: Record<GoogleFont[1], string> = { 'sans-serif': 'Sans', serif: 'Serif', display: 'Display', handwriting: 'Script', monospace: 'Mono' };

/** Preview stylesheets already added to the editor page, by family. */
const previews = new Set<string>();

/** Loads a family's glyphs for its own name only (a few KB), to show the name in its font. */
export function loadPreview(family: string): void {
  if (previews.has(family)) return;
  previews.add(family);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = previewUrl(family);
  link.dataset.cobaltFontPreview = family;
  document.head.appendChild(link);
}

type Row = { kind: 'default' } | { kind: 'current'; value: string } | { kind: 'font'; font: GoogleFont };

/** Families matching a search: the exact name, then those starting with it, then those containing it, each by popularity. */
export function searchFonts(fonts: GoogleFont[], query: string): GoogleFont[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return fonts;
  const exact: GoogleFont[] = [];
  const starts: GoogleFont[] = [];
  const contains: GoogleFont[] = [];
  for (const font of fonts) {
    const name = font[0].toLowerCase();
    if (name === needle) exact.push(font);
    else if (name.startsWith(needle)) starts.push(font);
    else if (name.includes(needle)) contains.push(font);
  }
  return [...exact, ...starts, ...contains];
}

/**
 * The font family control: a searchable list of every Google font, each previewed in its own font
 * as it scrolls into view. Stores the family with a fallback ("Open Sans", sans-serif); the page
 * then loads the font (fonts/googleFonts.ts). Empty: the theme's font.
 */
export default function FontFamilyInput({ id, label, value, commit, muted }: FontFamilyInputProps) {
  const listId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [fonts, setFonts] = useState<FontList | null>(fontList);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [position, setPosition] = useState<{ left: number; top: number; width: number } | null>(null);

  const current = fonts ? fontOf(value, fonts) : undefined;
  const currentName = current?.[0] ?? (value.split(',')[0].trim().replace(/^["']+|["']+$/g, '') || '');

  useEffect(() => {
    if (!fonts && (open || value)) void loadFontList().then(setFonts);
  }, [fonts, open, value]);
  useEffect(() => {
    if (current) loadPreview(current[0]);
  }, [current]);

  const rows = useMemo<Row[]>(() => {
    const matches = fonts ? searchFonts(fonts.fonts, query).map((font): Row => ({ kind: 'font', font })) : [];
    if (query.trim()) return matches;
    return [{ kind: 'default' }, ...(value && !current ? [{ kind: 'current' as const, value }] : []), ...matches];
  }, [fonts, query, value, current]);

  const first = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const last = Math.min(rows.length, Math.ceil((scrollTop + LIST_HEIGHT) / ROW_HEIGHT) + OVERSCAN);

  // Preview the rows in view once scrolling pauses.
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      const top = Math.floor(scrollTop / ROW_HEIGHT);
      for (const row of rows.slice(top, top + Math.ceil(LIST_HEIGHT / ROW_HEIGHT) + 1)) if (row.kind === 'font') loadPreview(row.font[0]);
    }, PREVIEW_DELAY);
    return () => clearTimeout(timer);
  }, [open, rows, scrollTop]);

  const openList = () => {
    setQuery('');
    setOpen(true);
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    setPosition(null);
    if (refocus) buttonRef.current?.focus();
  };
  const choose = (row: Row | undefined) => {
    if (!row) return;
    const next = row.kind === 'font' ? fontFamilyValue(row.font) : row.kind === 'current' ? row.value : '';
    if (next !== value) commit(next);
    close(true);
  };

  // Open on the selected font, under the button.
  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    setPosition({ left: rect.left, top: rect.bottom + 2, width: Math.max(rect.width, 260) });
  }, [open]);
  useEffect(() => {
    if (!open || !position) return;
    searchRef.current?.focus();
    const selected = Math.max(0, rows.findIndex((row) => (row.kind === 'font' ? row.font === current : row.kind === 'default' ? !value : row.value === value)));
    setActive(selected);
    const top = Math.max(0, selected * ROW_HEIGHT - LIST_HEIGHT / 2);
    if (scrollRef.current) scrollRef.current.scrollTop = top;
    setScrollTop(top);
  }, [open, position, fonts]); // eslint-disable-line react-hooks/exhaustive-deps

  // A new search starts at the top.
  useEffect(() => {
    setActive(0);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    setScrollTop(0);
  }, [query]);

  // Keep the active row in view.
  const reveal = (index: number) => {
    const element = scrollRef.current;
    if (!element) return;
    if (index * ROW_HEIGHT < element.scrollTop) element.scrollTop = index * ROW_HEIGHT;
    else if ((index + 1) * ROW_HEIGHT > element.scrollTop + LIST_HEIGHT) element.scrollTop = (index + 1) * ROW_HEIGHT - LIST_HEIGHT;
  };

  // Close on a press outside, and when the page scrolls or resizes under the fixed popover.
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => !popoverRef.current?.contains(event.target as Node) && !buttonRef.current?.contains(event.target as Node);
    const onPointerDown = (event: PointerEvent) => outside(event) && close(false);
    const onScroll = (event: Event) => outside(event) && close(false);
    const onResize = () => close(false);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  const onSearchKeyDown = (event: KeyboardEvent) => {
    const move = (to: number) => {
      const index = Math.max(0, Math.min(rows.length - 1, to));
      setActive(index);
      reveal(index);
    };
    const keys: Record<string, () => void> = {
      ArrowDown: () => move(active + 1),
      ArrowUp: () => move(active - 1),
      PageDown: () => move(active + Math.floor(LIST_HEIGHT / ROW_HEIGHT)),
      PageUp: () => move(active - Math.floor(LIST_HEIGHT / ROW_HEIGHT)),
      Enter: () => choose(rows[active]),
      Escape: () => close(true),
      Tab: () => close(false),
    };
    if (keys[event.key]) {
      event.preventDefault();
      keys[event.key]();
    }
  };

  const fontStyle = (font: GoogleFont) => ({ fontFamily: fontFamilyValue(font) });

  return (
    <>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        className={`cobalt-select cobalt-font${muted ? ' cobalt-input--muted' : ''}`}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? close(true) : openList())}
        onKeyDown={(event) => {
          if (['ArrowDown', 'Enter', ' '].includes(event.key)) {
            event.preventDefault();
            openList();
          }
        }}
      >
        <span className="cobalt-select__value" style={current ? fontStyle(current) : undefined}>
          {currentName || 'Theme default'}
        </span>
        <svg className="cobalt-select__chevron" viewBox="0 0 16 16" width="10" height="10" aria-hidden="true">
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            className="cobalt-font__popover"
            style={position ? { left: position.left, top: position.top, width: position.width } : { visibility: 'hidden' }}
          >
            <input
              ref={searchRef}
              className="cobalt-font__search"
              type="search"
              placeholder={fonts ? `Search ${fonts.fonts.length} fonts` : 'Loading fonts…'}
              aria-label="Search fonts"
              aria-controls={listId}
              aria-activedescendant={rows[active] ? `${listId}-${active}` : undefined}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={onSearchKeyDown}
            />
            <div ref={scrollRef} className="cobalt-font__scroll" style={{ height: LIST_HEIGHT }} onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}>
              <ul id={listId} role="listbox" aria-label={label} className="cobalt-font__list" style={{ height: rows.length * ROW_HEIGHT }}>
                {rows.slice(first, last).map((row, offset) => {
                  const index = first + offset;
                  const selected = row.kind === 'font' ? row.font === current : row.kind === 'default' ? !value : row.value === value;
                  return (
                    <li
                      key={row.kind === 'font' ? row.font[0] : row.kind}
                      id={`${listId}-${index}`}
                      role="option"
                      aria-selected={selected}
                      className={`cobalt-font__option${index === active ? ' cobalt-font__option--active' : ''}${selected ? ' cobalt-font__option--selected' : ''}`}
                      style={{ top: index * ROW_HEIGHT, height: ROW_HEIGHT }}
                      onPointerEnter={() => setActive(index)}
                      onPointerDown={(event) => event.preventDefault()}
                      onClick={() => choose(row)}
                    >
                      {row.kind === 'font' ? (
                        <>
                          <span className="cobalt-font__name" style={fontStyle(row.font)}>
                            {row.font[0]}
                          </span>
                          <span className="cobalt-font__category">{CATEGORY_LABELS[row.font[1]]}</span>
                        </>
                      ) : (
                        <span className="cobalt-font__name">{row.kind === 'default' ? 'Theme default' : row.value}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
              {fonts && rows.length === 0 && <p className="cobalt-font__empty">No font matches “{query}”.</p>}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
