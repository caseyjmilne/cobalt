import { useState } from 'react';
import { isDev, pageConfig } from '../api/config';
import { selectCanRedo, selectCanUndo, useHistoryStore } from '../document/history';
import { useDocumentStore } from '../document/store';
import { saveLabel, useSyncStore } from '../editor/syncStore';
import { redo, undo } from '../editor/useEditorShortcuts';
import Icon from '../panels/icons';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? '⌘' : 'Ctrl+';

export default function SaveBar() {
  const isDirty = useDocumentStore((state) => state.isDirty);
  const saveStatus = useSyncStore((state) => state.saveStatus);
  const saveErrors = useSyncStore((state) => state.saveErrors);
  const canUndo = useHistoryStore(selectCanUndo);
  const canRedo = useHistoryStore(selectCanRedo);
  const [errorsOpen, setErrorsOpen] = useState(true);
  const label = saveLabel(saveStatus, isDirty);
  const state = label === 'Saving…' ? 'saving' : label.toLowerCase();
  const page = pageConfig();
  const previewUrl = page?.viewUrl ?? null;

  return (
    <div className="cobalt-savebar">
      <div className="cobalt-savebar__history">
        <button type="button" className="cobalt-icon-button" aria-label="Undo" title={`Undo (${MOD}Z)`} disabled={!canUndo} onClick={() => undo()}>
          <Icon name="undo" />
        </button>
        <button
          type="button"
          className="cobalt-icon-button"
          aria-label="Redo"
          title={`Redo (${isMac ? '⇧⌘Z' : 'Ctrl+Shift+Z or Ctrl+Y'})`}
          disabled={!canRedo}
          onClick={() => redo()}
        >
          <Icon name="redo" />
        </button>
      </div>

      {previewUrl && (
        <a
          className="cobalt-savebar__button cobalt-savebar__button--ghost cobalt-savebar__link"
          href={previewUrl}
          target="_blank"
          rel="noreferrer"
          title={isDirty ? 'Shows the last saved version: changes save automatically in a moment' : 'Open in a new tab'}
        >
          {page?.viewLabel ?? 'View page'} ↗
        </a>
      )}

      {isDev() && (
        <button
          type="button"
          className="cobalt-savebar__button cobalt-savebar__button--ghost"
          title="Dev only: clear the page (undoable)"
          onClick={() => useSyncStore.getState().resetToBlank()}
        >
          Reset to blank
        </button>
      )}

      <div className="cobalt-savebar__status-wrap">
        <button
          type="button"
          className={`cobalt-savebar__status cobalt-savebar__status--${state}`}
          aria-live="polite"
          title={label === 'Error' ? 'Show the errors' : `Changes save automatically (${MOD}S saves now)`}
          disabled={label !== 'Error'}
          onClick={() => setErrorsOpen((open) => !open)}
        >
          <span className="cobalt-savebar__dot" />
          {label}
        </button>

        {label === 'Error' && errorsOpen && saveErrors.length > 0 && (
          <div className="cobalt-savebar__errors" role="alert">
            <div className="cobalt-savebar__errors-title">Not saved: fix these, or undo the last change</div>
            <ul>
              {saveErrors.map((error, index) => (
                <li key={`${error.path}-${index}`}>
                  {error.path && <code>{error.path}</code>} {error.message}
                </li>
              ))}
            </ul>
            <button type="button" className="cobalt-savebar__button cobalt-savebar__retry" onClick={() => void useSyncStore.getState().save()}>
              Try again
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
