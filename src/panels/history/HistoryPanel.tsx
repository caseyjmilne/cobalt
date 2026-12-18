import { useHistoryStore, type HistoryEntry } from '../../document/history';
import { useSyncStore } from '../../editor/syncStore';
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

/** Restore points and publish markers, newest first. */
type Row = { kind: 'entry'; entry: HistoryEntry; position: number; at: number } | { kind: 'published'; at: number };

/**
 * The rows of the history list: the restore points in order, newest first, with a marker for each
 * publish placed above the newest point at or before it. Publishes older than every point are
 * left out (the list only goes back 10 points).
 */
export function historyRows(entries: HistoryEntry[], publishEvents: number[]): Row[] {
  const rows: Row[] = [];
  const events = [...new Set(publishEvents)].sort((a, b) => b - a);
  let next = 0;
  for (let position = entries.length - 1; position >= 0; position--) {
    const entry = entries[position];
    while (next < events.length && events[next] >= entry.at) rows.push({ kind: 'published', at: events[next++] });
    rows.push({ kind: 'entry', entry, position, at: entry.at });
  }
  return rows;
}

/** "Published 12:20" (with the date for earlier days). */
export function formatPublishedAt(at: number, now: Date = new Date()): string {
  const date = new Date(at);
  const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return sameDay(date, now) ? time : `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
}

/**
 * The restore points, newest first, under the settings in the right panel. Clicking one returns
 * the page to that point (several undos or redos at once); points ahead of the current one stay
 * available, struck through, until a new change is made. Publishes show as markers between the
 * points; they are not points themselves (Publish copies the current point, it is no edit).
 */
export default function HistoryPanel() {
  const entries = useHistoryStore((state) => state.entries);
  const index = useHistoryStore((state) => state.index);
  const publishEvents = useSyncStore((state) => state.publishEvents);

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
          {historyRows(entries, publishEvents).map((row) => {
            if (row.kind === 'published') {
              return (
                <li key={`published-${row.at}`} className="cobalt-history__marker" aria-label={`Published at ${new Date(row.at).toLocaleString()}`}>
                  <span className="cobalt-history__marker-label">Published {formatPublishedAt(row.at)}</span>
                </li>
              );
            }
            const { entry, position } = row;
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
