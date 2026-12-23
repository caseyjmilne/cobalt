import { useId, type ReactNode } from 'react';
import { usePanelStore } from '../editor/panelStore';
import Icon from './icons';

interface SectionProps {
  /** Remembers the open state; the same id is the same section everywhere (within `scope`). */
  id: string;
  title: ReactNode;
  children: ReactNode;
  /** Open until the user closes it. Default true. */
  defaultOpen?: boolean;
  /** Remember the open state separately for this scope (an element's id), instead of everywhere. */
  scope?: string;
}

/** A collapsible settings section: a heading that shows or hides its controls. */
export default function Section({ id, title, children, defaultOpen = true, scope }: SectionProps) {
  const bodyId = useId();
  const key = scope ? `${scope}|${id}` : id;
  const open = usePanelStore((state) => state.toggled.has(key) !== defaultOpen);

  return (
    <section className={`cobalt-section${open ? ' cobalt-section--open' : ''}`}>
      <h3 className="cobalt-section__heading">
        <button
          type="button"
          className="cobalt-section__toggle"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => usePanelStore.getState().toggleSection(key)}
        >
          <span className="cobalt-section__chevron">
            <Icon name="chevron" />
          </span>
          {title}
        </button>
      </h3>
      <div id={bodyId} className="cobalt-section__body" hidden={!open}>
        {children}
      </div>
    </section>
  );
}
