import { useCallback, useEffect, useId, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { classByName, classNameError, cleanClassName, type EditorClass } from '../../document/classes';
import { useDocumentStore } from '../../document/store';
import { classesInGlobalOrder } from '../../document/styles';
import type { NodeId } from '../../document/types';
import { useEditorStore } from '../../editor/editorStore';
import ChipMenu, { EllipsisVerticalIcon } from './ChipMenu';

const NO_CLASSES: string[] = [];
const MAX_SUGGESTIONS = 8;
const LOCAL = 'local';

/** A suggestion in the input's list: an existing class, or creating one with the typed name. */
type Suggestion = { kind: 'class'; item: EditorClass } | { kind: 'create'; name: string };

/**
 * The top of the Style tab: what style edits apply to.
 *
 * - "Local" (the element's own styles) first, then the element's classes in the site-wide class
 *   order (later wins, on every page). Click a chip to edit it; double-click (or F2) a class to
 *   rename it everywhere; Delete takes it off this element; drag (or Alt+←/→) moves the class in
 *   the site-wide order.
 * - Each chip's ⋮ menu (also right-click, Shift+F10 or the Menu key): "Class" (Rename, Duplicate,
 *   Remove; classes only), then "States" (Normal, Hover, Focus, Active). Picking a state makes the
 *   chip the active target in that state; the active chip shows the state next to its name.
 * - Type in the input to add a class: an existing one from the list, or a new one (Enter).
 *   Backspace in the empty input selects the last class; Backspace again removes it.
 * - Arrow keys move between chips and the input.
 */
export default function ClassChipInput({ nodeId }: { nodeId: NodeId }) {
  const classIds = useDocumentStore((state) => state.document.nodes[nodeId]?.classes ?? NO_CLASSES);
  const classes = useDocumentStore((state) => state.classes);
  const locked = useDocumentStore((state) => state.document.nodes[nodeId]?.flags.locked ?? false);
  const activeTarget = useEditorStore((state) => state.activeTarget);
  const activeState = useEditorStore((state) => state.activeState);

  const [renaming, setRenaming] = useState<string | null>(null);
  /** The class Backspace selected in the empty input: the next Backspace removes it. */
  const [armed, setArmed] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  /** Where a dragged class would land: an index into the ordered chips (before that class), or their count. */
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  /** Roving tabindex: the chip that Tab lands on. */
  const [focusKey, setFocusKey] = useState(LOCAL);
  /** The chip whose ⋮ menu is open. */
  const [menuFor, setMenuFor] = useState<string | null>(null);

  const chipRefs = useRef(new Map<string, HTMLElement>());
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const listId = useId();
  const errorId = useId();

  // The element's classes as they apply: in the site-wide order.
  const ordered = classesInGlobalOrder(classIds, classes);
  const chips = [LOCAL, ...ordered];
  const name = (id: string) => classes.classes[id]?.name ?? id;
  const store = () => useDocumentStore.getState();
  const editor = () => useEditorStore.getState();

  // Move focus once the chips have re-rendered (after a removal, a rename, a reorder).
  useEffect(() => {
    const key = pendingFocus.current;
    if (key === null) return;
    pendingFocus.current = null;
    chipRefs.current.get(key)?.focus();
  });

  // The tabbable chip must exist (a removed class can't keep it).
  const tabbable = chips.includes(focusKey) ? focusKey : LOCAL;

  /** Focuses a chip now, or after the next render when it isn't there yet (e.g. after a rename). */
  const focusChip = (key: string) => {
    setFocusKey(key);
    const element = chipRefs.current.get(key);
    if (element?.isConnected) element.focus();
    else pendingFocus.current = key;
  };

  const activate = (key: string) => {
    if (locked) return;
    editor().setActiveTarget(key);
  };

  const remove = (id: string) => {
    if (locked) return;
    const index = ordered.indexOf(id);
    store().removeClass(nodeId, id);
    setArmed(null);
    return chips[index]; // The chip before it (Local, or the previous class).
  };

  /**
   * Moves a class to position `to` among this element's chips (before the chip there, or last):
   * a move in the site-wide order, so it applies on every page.
   */
  const reorder = (id: string, to: number) => {
    const from = ordered.indexOf(id);
    if (locked || from < 0) return;
    const without = ordered.filter((classId) => classId !== id);
    const at = Math.max(0, Math.min(to > from ? to - 1 : to, without.length));
    if (at === from) return;

    let before: string | null = without[at] ?? null;
    if (before === null && without.length > 0) {
      // Last: right after the element's last class in the site-wide order.
      const global = classes.order.filter((classId) => classId !== id);
      before = global[global.indexOf(without[without.length - 1]) + 1] ?? null;
    }
    store().moveClass(id, before);
  };

  // Suggestions: classes this element does not have whose name contains the query (prefix matches
  // first), then "Create" for a new valid name.
  const cleaned = cleanClassName(query);
  const suggestions: Suggestion[] = [];
  if (open) {
    const candidates = classes.order
      .map((id) => classes.classes[id])
      .filter((item) => item && !classIds.includes(item.id) && item.name.includes(cleaned))
      .sort((a, b) => Number(!a.name.startsWith(cleaned)) - Number(!b.name.startsWith(cleaned)));
    suggestions.push(...candidates.slice(0, MAX_SUGGESTIONS).map((item) => ({ kind: 'class' as const, item })));
    if (cleaned !== '' && !classByName(classes, cleaned) && classNameError(cleaned) === null) suggestions.push({ kind: 'create', name: cleaned });
  }
  const listOpen = suggestions.length > 0;
  const optionId = (index: number) => `${listId}-${index}`;

  const resetInput = () => {
    setQuery('');
    setOpen(false);
    setHighlight(-1);
  };

  /** Adds a class by name: an existing one, or a new one. It becomes the active target. */
  const submit = (raw: string) => {
    const value = cleanClassName(raw);
    if (value === '' || locked) return;
    const nameError = classNameError(value);
    if (nameError) {
      setError(nameError);
      return;
    }

    const existing = classByName(classes, value);
    let id: string | null;
    if (existing) {
      id = existing.id;
      if (!classIds.includes(id) && !store().addClass(nodeId, id)) id = null;
    } else {
      id = store().createClassOn(nodeId, value);
    }
    if (!id) {
      setError(`“${value}” could not be added.`);
      return;
    }
    editor().setActiveTarget(id);
    setError(null);
    resetInput();
  };

  const choose = (suggestion: Suggestion) => submit(suggestion.kind === 'class' ? suggestion.item.name : suggestion.name);

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const caretAtStart = event.currentTarget.selectionStart === 0 && event.currentTarget.selectionEnd === 0;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setHighlight(0);
        return;
      }
      const count = suggestions.length;
      if (count > 0) setHighlight((current) => (event.key === 'ArrowDown' ? (current + 1) % count : (current - 1 + count) % count));
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (listOpen && highlight >= 0 && suggestions[highlight]) choose(suggestions[highlight]);
      else submit(query);
      return;
    }
    if (event.key === 'Escape') {
      if (open || query !== '' || armed) {
        event.preventDefault();
        setArmed(null);
        setError(null);
        resetInput();
      }
      return;
    }
    if (event.key === 'Backspace' && query === '') {
      const last = ordered[ordered.length - 1];
      if (!last || locked) return;
      event.preventDefault();
      if (armed === last) {
        remove(last);
      } else {
        setArmed(last);
      }
      return;
    }
    if (event.key === 'ArrowLeft' && caretAtStart) {
      event.preventDefault();
      setArmed(null);
      focusChip(chips[chips.length - 1]);
      return;
    }
    if (event.key === 'Tab') setOpen(false);
  };

  const onChipKeyDown = (event: KeyboardEvent<HTMLElement>, key: string) => {
    const index = chips.indexOf(key);
    const isClass = key !== LOCAL;

    if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && event.altKey) {
      event.preventDefault();
      if (!isClass) return;
      const classIndex = ordered.indexOf(key);
      reorder(key, event.key === 'ArrowLeft' ? classIndex - 1 : classIndex + 2);
      focusChip(key);
      return;
    }
    if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
      event.preventDefault();
      openMenu(key);
      return;
    }
    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        if (index > 0) focusChip(chips[index - 1]);
        break;
      case 'ArrowRight':
        event.preventDefault();
        if (index < chips.length - 1) focusChip(chips[index + 1]);
        else inputRef.current?.focus();
        break;
      case 'Home':
        event.preventDefault();
        focusChip(chips[0]);
        break;
      case 'End':
        event.preventDefault();
        focusChip(chips[chips.length - 1]);
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        activate(key);
        break;
      case 'F2':
        if (isClass && !locked) {
          event.preventDefault();
          setRenaming(key);
        }
        break;
      case 'Delete':
      case 'Backspace':
        if (isClass && !locked) {
          event.preventDefault();
          const previous = remove(key) ?? LOCAL;
          // The previous chip stays where it is.
          setFocusKey(previous);
          pendingFocus.current = previous;
        }
        break;
    }
  };

  // Drag to reorder: the drop lands before or after the chip under the pointer.
  const onChipDragOver = (event: DragEvent<HTMLElement>, id: string) => {
    if (!dragging) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    const rect = event.currentTarget.getBoundingClientRect();
    const after = event.clientX >= rect.left + rect.width / 2;
    setDropIndex(ordered.indexOf(id) + (after ? 1 : 0));
  };

  const endDrag = () => {
    setDragging(null);
    setDropIndex(null);
  };

  const onDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    if (dragging && dropIndex !== null) reorder(dragging, dropIndex);
    endDrag();
  };

  const openMenu = (key: string) => {
    if (!locked) setMenuFor(key);
  };

  const closeMenu = useCallback((refocus: boolean) => {
    setMenuFor((key) => {
      if (refocus && key) pendingFocus.current = key;
      return null;
    });
  }, []);

  const menuKey = menuFor && chips.includes(menuFor) ? menuFor : null;
  const menuAnchor = menuKey ? chipRefs.current.get(menuKey) : undefined;

  return (
    <div className="cobalt-classes">
      <div className="cobalt-classes__row">
        <div
          className={`cobalt-classes__field${locked ? ' cobalt-classes__field--locked' : ''}`}
          onClick={(event) => {
            // Clicking the empty part of the field goes to the input.
            if (event.target === event.currentTarget) inputRef.current?.focus();
          }}
        >
          <div className="cobalt-classes__chips" role="listbox" aria-label="Style target" aria-orientation="horizontal">
            {chips.map((key, index) => {
              const isClass = key !== LOCAL;
              if (isClass && renaming === key) {
                return (
                  <ChipRename
                    key={key}
                    id={key}
                    initial={name(key)}
                    errorId={errorId}
                    onError={setError}
                    onDone={() => {
                      setRenaming(null);
                      focusChip(key);
                    }}
                  />
                );
              }

              const classIndex = index - 1;
              const className = [
                'cobalt-chip',
                isClass ? 'cobalt-chip--class' : 'cobalt-chip--local',
                activeTarget === key && 'cobalt-chip--active',
                armed === key && 'cobalt-chip--armed',
                dragging === key && 'cobalt-chip--dragging',
                dragging && dropIndex === classIndex && 'cobalt-chip--drop-before',
                dragging && dropIndex === classIndex + 1 && classIndex === ordered.length - 1 && 'cobalt-chip--drop-after',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <div
                  key={key}
                  ref={(element) => {
                    if (element) chipRefs.current.set(key, element);
                    else chipRefs.current.delete(key);
                  }}
                  className={className}
                  role="option"
                  aria-selected={activeTarget === key}
                  aria-disabled={locked || undefined}
                  tabIndex={tabbable === key ? 0 : -1}
                  title={isClass ? `.${name(key)}: double-click to rename (everywhere), drag to change its place in the site-wide class order` : 'This element’s own styles'}
                  draggable={isClass && !locked}
                  onFocus={() => setFocusKey(key)}
                  onClick={() => activate(key)}
                  onDoubleClick={() => isClass && !locked && setRenaming(key)}
                  onKeyDown={(event) => onChipKeyDown(event, key)}
                  onDragStart={(event) => {
                    if (!isClass || locked) return;
                    setDragging(key);
                    if (event.dataTransfer) {
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', name(key));
                    }
                  }}
                  onDragOver={(event) => isClass && onChipDragOver(event, key)}
                  onDrop={onDrop}
                  onDragEnd={endDrag}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    openMenu(key);
                  }}
                >
                  <span className="cobalt-chip__label">{isClass ? name(key) : 'Local'}</span>
                  {activeTarget === key && activeState !== 'normal' && (
                    <span className={`cobalt-chip__state cobalt-chip__state--${activeState}`}>{activeState}</span>
                  )}
                  {!locked && (
                    <span
                      className={`cobalt-chip__menu${menuKey === key ? ' cobalt-chip__menu--open' : ''}`}
                      role="presentation"
                      title={isClass ? 'Class options and states' : 'States'}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (menuKey === key) closeMenu(false);
                        else openMenu(key);
                      }}
                    >
                      <EllipsisVerticalIcon />
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="cobalt-classes__combo">
            <input
              ref={inputRef}
              className="cobalt-classes__input"
              role="combobox"
              aria-label="Add a class"
              aria-autocomplete="list"
              aria-expanded={listOpen}
              aria-controls={listId}
              aria-activedescendant={listOpen && highlight >= 0 ? optionId(highlight) : undefined}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              placeholder={classIds.length === 0 ? 'Add a class…' : ''}
              value={query}
              disabled={locked}
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => {
                setQuery(event.target.value);
                setOpen(true);
                setHighlight(event.target.value.trim() === '' ? -1 : 0);
                setArmed(null);
                setError(null);
              }}
              onFocus={() => setFocusKey(tabbable)}
              onBlur={() => {
                setOpen(false);
                setArmed(null);
              }}
              onKeyDown={onInputKeyDown}
            />
            {listOpen && (
              <ul className="cobalt-classes__list" id={listId} role="listbox" aria-label="Classes">
                {suggestions.map((suggestion, index) => (
                  <li
                    key={suggestion.kind === 'class' ? suggestion.item.id : 'create'}
                    id={optionId(index)}
                    role="option"
                    aria-selected={index === highlight}
                    className={`cobalt-classes__option${index === highlight ? ' cobalt-classes__option--active' : ''}${suggestion.kind === 'create' ? ' cobalt-classes__option--create' : ''}`}
                    // Keep focus in the input.
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setHighlight(index)}
                    onClick={() => choose(suggestion)}
                  >
                    {suggestion.kind === 'class' ? `.${suggestion.item.name}` : `Create “.${suggestion.name}”`}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

      </div>

      {menuKey && menuAnchor && (
        <ChipMenu
          anchor={menuAnchor}
          isClass={menuKey !== LOCAL}
          checkedState={activeTarget === menuKey ? activeState : null}
          onRename={() => {
            setMenuFor(null);
            setRenaming(menuKey);
          }}
          onDuplicate={() => {
            setMenuFor(null);
            const copy = store().duplicateClassOn(nodeId, menuKey);
            if (copy) {
              editor().setActiveTarget(copy);
              focusChip(copy);
            }
          }}
          onRemove={() => {
            setMenuFor(null);
            const previous = remove(menuKey) ?? LOCAL;
            setFocusKey(previous);
            pendingFocus.current = previous;
          }}
          onState={(state) => {
            editor().setActiveTarget(menuKey);
            editor().setActiveState(state);
            closeMenu(true);
          }}
          onClose={closeMenu}
        />
      )}

      {error && (
        <p className="cobalt-classes__error" id={errorId} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Renames a class everywhere. Enter saves (an invalid or taken name stays open with the error), Escape cancels, blur saves if valid. */
function ChipRename({ id, initial, errorId, onError, onDone }: { id: string; initial: string; errorId: string; onError: (error: string | null) => void; onDone: () => void }) {
  const done = useRef(false);

  const finish = () => {
    done.current = true;
    onError(null);
    onDone();
  };

  /** Returns false (and shows why) when the name can't be used. */
  const save = (value: string): boolean => {
    const cleaned = cleanClassName(value);
    const nameError = classNameError(cleaned);
    const taken = classByName(useDocumentStore.getState().classes, cleaned);
    if (nameError || (taken && taken.id !== id)) {
      onError(nameError ?? `There is already a class named “${cleaned}”.`);
      return false;
    }
    useDocumentStore.getState().renameClass(id, cleaned);
    return true;
  };

  return (
    <input
      className="cobalt-chip cobalt-chip--rename"
      defaultValue={initial}
      autoFocus
      aria-label="Class name"
      aria-describedby={errorId}
      spellCheck={false}
      onFocus={(event) => event.currentTarget.select()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Enter') {
          event.preventDefault();
          if (save(event.currentTarget.value)) finish();
        }
        if (event.key === 'Escape') {
          event.preventDefault();
          finish();
        }
      }}
      onBlur={(event) => {
        if (done.current) return;
        // Leaving with an unusable name keeps the old one.
        save(event.currentTarget.value);
        finish();
      }}
    />
  );
}
