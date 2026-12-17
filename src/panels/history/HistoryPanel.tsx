import { useHistoryStore } from '../../document/history';
import { restore } from '../../editor/useEditorShortcuts';
import Section from '../Section';

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** When a point was saved: the time today, with the date for earlier days (points survive reloads). */
export function formatSavedAt(at: number, now: Date = new Date()): string {
  const date = new Date(at);
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  if (sameDay(date, now)) return time;
  return `${date.toLocaleDateString([], { month: 'short', day: 'numeric', ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }) })}, ${time}`;
}

/**
 * The restore points, newest first, under the settings in the right panel. Clicking one returns
 * the page to that point (several undos or redos at once); points ahead of the current one stay
 * available, struck through, until a new change is made.
 */
export default function HistoryPanel() {
  const entries = useHistoryStore((state) => state.entries);
  const index = useHistoryStore((state) => state.index);

  return (
    <div className="cobalt-history" aria-label="History">
      <Section
        id="history"
        title={
          <>
            History <span className="cobalt-history__count">{entries.length}</span>
          </>
        }
      >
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
                  title={`${entry.label}, ${new Date(entry.at).toLocaleString()}: ${state === 'current' ? 'the page is at this point' : 'click to restore the page to this point'}`}
                  onClick={() => restore(position)}
                >
                  <span className="cobalt-history__label">{entry.label}</span>
                  <time className="cobalt-history__time" dateTime={new Date(entry.at).toISOString()}>
                    {formatSavedAt(entry.at)}
                  </time>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="cobalt-history__hint">Changes save automatically, keeping the last 10 restore points.</p>
      </Section>
    </div>
  );
}
