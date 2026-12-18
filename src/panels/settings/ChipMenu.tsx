import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { EditState } from '../../document/styles';

export const STATES: Array<{ value: EditState; label: string }> = [
  { value: 'normal', label: 'Normal' },
  { value: 'hover', label: 'Hover' },
  { value: 'focus', label: 'Focus' },
  { value: 'active', label: 'Active' },
];

const MENU_WIDTH = 180;

/** The chip menu button's icon: three vertical dots. */
export function EllipsisVerticalIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="1" />
      <circle cx="12" cy="5" r="1" />
      <circle cx="12" cy="19" r="1" />
    </svg>
  );
}

interface ChipMenuProps {
  /** The element the menu opens under (the chip). */
  anchor: HTMLElement;
  /** A class chip has the Class section; the Local chip only has States. */
  isClass: boolean;
  /** The state checked in States: the active state when this chip is the active target, else none. */
  checkedState: EditState | null;
  onRename: () => void;
  onDuplicate: () => void;
  onRemove: () => void;
  /** Picks a state: the chip becomes the active target, in that state. */
  onState: (state: EditState) => void;
  /** Closes the menu; `refocus` returns focus to the chip (Escape, or after a choice). */
  onClose: (refocus: boolean) => void;
}

/**
 * A chip's menu: "Class" (Rename, Duplicate, Remove) for classes, then "States" (Normal, Hover,
 * Focus, Active). Portaled to <body> so the scrolling panel never clips it. Arrow keys, Home and
 * End move between items; Enter picks; Escape closes.
 */
export default function ChipMenu({ anchor, isClass, checkedState, onRename, onDuplicate, onRemove, onState, onClose }: ChipMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const classHeading = useId();
  const statesHeading = useId();
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const rect = anchor.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - MENU_WIDTH - 8));
    setPosition({ left, top: rect.bottom + 4 });
  }, [anchor]);

  // Focus the first item once placed.
  useEffect(() => {
    if (position) menuRef.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus();
  }, [position]);

  // A pointer down outside the menu (and its chip) closes it.
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !anchor.contains(target)) onClose(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [anchor, onClose]);

  const items = () => [...(menuRef.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])];

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const all = items();
    const index = all.indexOf(document.activeElement as HTMLElement);
    const move = (to: number) => {
      event.preventDefault();
      all[(to + all.length) % all.length]?.focus();
    };
    switch (event.key) {
      case 'ArrowDown':
        move(index + 1);
        break;
      case 'ArrowUp':
        move(index - 1);
        break;
      case 'Home':
        move(0);
        break;
      case 'End':
        move(all.length - 1);
        break;
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        onClose(true);
        break;
      case 'Tab':
        onClose(false);
        break;
    }
  };

  const item = (label: string, onSelect: () => void, className = '') => (
    <button type="button" role="menuitem" tabIndex={-1} className={`cobalt-chip-menu__item ${className}`} onClick={onSelect}>
      {label}
    </button>
  );

  return createPortal(
    <div
      ref={menuRef}
      className="cobalt-chip-menu"
      role="menu"
      aria-label={isClass ? 'Class options' : 'Local style options'}
      style={{ left: position?.left ?? 0, top: position?.top ?? 0, width: MENU_WIDTH, visibility: position ? 'visible' : 'hidden' }}
      onKeyDown={onKeyDown}
      // The item under the pointer takes focus, so one item is highlighted at a time.
      onMouseOver={(event) => (event.target as HTMLElement).closest<HTMLElement>('[role^="menuitem"]')?.focus()}
    >
      {isClass && (
        <div role="group" aria-labelledby={classHeading} className="cobalt-chip-menu__section">
          <div id={classHeading} className="cobalt-chip-menu__heading">
            Class
          </div>
          {item('Rename', onRename)}
          {item('Duplicate', onDuplicate)}
          {item('Remove', onRemove, 'cobalt-chip-menu__item--danger')}
        </div>
      )}
      <div role="group" aria-labelledby={statesHeading} className="cobalt-chip-menu__section">
        <div id={statesHeading} className="cobalt-chip-menu__heading">
          States
        </div>
        {STATES.map((state) => (
          <button
            key={state.value}
            type="button"
            role="menuitemradio"
            aria-checked={checkedState === state.value}
            tabIndex={-1}
            className="cobalt-chip-menu__item cobalt-chip-menu__item--state"
            onClick={() => onState(state.value)}
          >
            {state.label}
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}
