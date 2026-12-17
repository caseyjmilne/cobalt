import { useId, type ReactNode } from 'react';
import { usePanelStore } from '../editor/panelStore';
import Icon from './icons';

interface SectionProps {
  /** Remembers the open state across selections; the same id is the same section everywhere. */
  id: string;
  title: ReactNode;
  children: ReactNode;
}

/** A collapsible settings section: a heading that shows or hides its controls. Open by default. */
export default function Section({ id, title, children }: SectionProps) {
  const bodyId = useId();
  const open = usePanelStore((state) => !state.collapsed.has(id));

  return (
    <section className={`cobalt-section${open ? ' cobalt-section--open' : ''}`}>
      <h3 className="cobalt-section__heading">
        <button
          type="button"
          className="cobalt-section__toggle"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => usePanelStore.getState().toggleSection(id)}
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
