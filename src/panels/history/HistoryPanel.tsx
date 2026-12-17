import { useHistoryStore } from '../../document/history';
import { restore } from '../../editor/useEditorShortcuts';

const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

/**
 * The restore points of this editing session, newest first. Clicking one returns the page to
 * that point (undo or redo several steps at once); points ahead of the current one are dimmed
 * and stay available until a new change is made.
 */
export default function HistoryPanel() {
  const entries = useHistoryStore((state) => state.entries);
  const index = useHistoryStore((state) => state.index);

  return (
    <section className="cobalt-history" aria-label="History">
      <ol className="cobalt-history__list" reversed>
        {[...entries.keys()].reverse().map((position) => {
          const entry = entries[position];
          const state = position === index ? 'current' : position > index ? 'undone' : 'past';
          return (
            <li key={entry.id}>
              <button
                type="button"
                className={`cobalt-history__entry cobalt-history__entry--${state}`}
                aria-current={state === 'current' ? 'step' : undefined}
                title={`${entry.label}: ${state === 'current' ? 'the page is at this point' : 'click to restore the page to this point'}`}
                onClick={() => restore(position)}
              >
                <span className="cobalt-history__label">{entry.label}</span>
                <span className="cobalt-history__time">{time(entry.at)}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="cobalt-history__hint">Changes save automatically. Restore points last until the editor is closed.</p>
    </section>
  );
}
