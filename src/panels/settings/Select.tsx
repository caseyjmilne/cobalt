import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { ControlOption } from '../../elements/types';

interface SelectProps {
  value: string;
  options: ControlOption[];
  onChange: (value: string) => void;
  id?: string;
  label?: string;
  /** Inherited value: shown muted. */
  muted?: boolean;
  /** Adds a "—" option that clears the value (onChange('')). */
  clearable?: boolean;
  /** Compact width, e.g. a unit picker next to a number. */
  compact?: boolean;
  /** Shown as plain text inside another input (a unit after a number), no chevron; opens the list on click. */
  appended?: boolean;
}

const EMPTY_LABEL = '—';
const LIST_MAX_HEIGHT = 240;

/**
 * A select made of a button and a listbox, so it can be styled to match the editor. WordPress
 * admin's forms.css restyles native <select> elements (white, 40px tall) and wins on specificity.
 * The list is portaled to <body> so the scrolling settings panel never clips it.
 */
export default function Select({ value, options, onChange, id, label, muted, clearable = true, compact, appended }: SelectProps) {
  const listId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState<{ left: number; right: number; top: number; minWidth: number; placeAbove: boolean } | null>(null);

  // A value that is not one of the options (set elsewhere) is still shown and selectable.
  const known = options.some((option) => option.value === value);
  const all: ControlOption[] = [
    ...(clearable ? [{ value: '', label: EMPTY_LABEL }] : []),
    ...(value && !known ? [{ value, label: value }] : []),
    ...options,
  ];
  const selectedIndex = Math.max(0, all.findIndex((option) => option.value === value));
  const selectedLabel = all.find((option) => option.value === value)?.label ?? EMPTY_LABEL;

  const openList = () => {
    setActive(selectedIndex);
    setOpen(true);
  };

  const close = (refocus: boolean) => {
    setOpen(false);
    setPosition(null);
    if (refocus) buttonRef.current?.focus();
  };

  const choose = (index: number) => {
    const option = all[index];
    if (option && option.value !== value) onChange(option.value);
    close(true);
  };

  // Place the list under the button, or above it when there is no room below.
  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const placeAbove = window.innerHeight - rect.bottom < Math.min(LIST_MAX_HEIGHT, all.length * 26 + 8) && rect.top > window.innerHeight - rect.bottom;
    // An appended select (a unit) lines its list up with the end of the input it sits in.
    const box = appended ? (buttonRef.current.parentElement?.getBoundingClientRect() ?? rect) : rect;
    setPosition({ left: rect.left, right: window.innerWidth - box.right, top: placeAbove ? box.top - 2 : box.bottom + 2, minWidth: appended ? 64 : rect.width, placeAbove });
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Focus the list once it is positioned: while hidden for measuring it cannot take focus.
  useEffect(() => {
    if (open && position) listRef.current?.focus();
  }, [open, position]);

  // Keep the active option visible.
  useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [open, active]);

  // Close on a press outside, and when the page scrolls or resizes under the fixed list.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!listRef.current?.contains(target) && !buttonRef.current?.contains(target)) close(false);
    };
    const onScroll = (event: Event) => {
      if (!listRef.current?.contains(event.target as Node)) close(false);
    };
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

  const onButtonKeyDown = (event: KeyboardEvent) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      event.preventDefault();
      openList();
    }
  };

  const onListKeyDown = (event: KeyboardEvent) => {
    const last = all.length - 1;
    const keys: Record<string, () => void> = {
      ArrowDown: () => setActive((index) => Math.min(last, index + 1)),
      ArrowUp: () => setActive((index) => Math.max(0, index - 1)),
      Home: () => setActive(0),
      End: () => setActive(last),
      Enter: () => choose(active),
      ' ': () => choose(active),
      Escape: () => close(true),
      Tab: () => close(true),
    };
    if (keys[event.key]) {
      event.preventDefault();
      keys[event.key]();
      return;
    }
    // Type a letter to jump to the next option starting with it.
    if (event.key.length === 1) {
      const letter = event.key.toLowerCase();
      const next = all.findIndex((option, index) => index > active && option.label.toLowerCase().startsWith(letter));
      const first = all.findIndex((option) => option.label.toLowerCase().startsWith(letter));
      if (next >= 0 || first >= 0) setActive(next >= 0 ? next : first);
    }
  };

  return (
    <>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        className={`cobalt-select${compact ? ' cobalt-select--compact' : ''}${appended ? ' cobalt-select--appended' : ''}${muted ? ' cobalt-input--muted' : ''}`}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => (open ? close(true) : openList())}
        onKeyDown={onButtonKeyDown}
      >
        <span className="cobalt-select__value">{selectedLabel}</span>
        {!appended && <svg className="cobalt-select__chevron" viewBox="0 0 16 16" width="10" height="10" aria-hidden="true">
          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>}
      </button>

      {open &&
        createPortal(
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            tabIndex={-1}
            aria-label={label}
            aria-activedescendant={`${listId}-${active}`}
            className="cobalt-select__list"
            style={
              position
                ? {
                    ...(appended ? { right: position.right } : { left: position.left }),
                    minWidth: position.minWidth,
                    maxHeight: LIST_MAX_HEIGHT,
                    ...(position.placeAbove ? { bottom: window.innerHeight - position.top } : { top: position.top }),
                  }
                : { visibility: 'hidden' }
            }
            onKeyDown={onListKeyDown}
          >
            {all.map((option, index) => (
              <li
                key={`${option.value}-${index}`}
                id={`${listId}-${index}`}
                data-index={index}
                role="option"
                aria-selected={option.value === value}
                className={`cobalt-select__option${index === active ? ' cobalt-select__option--active' : ''}${option.value === value ? ' cobalt-select__option--selected' : ''}`}
                onPointerEnter={() => setActive(index)}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => choose(index)}
              >
                {option.label}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </>
  );
}
