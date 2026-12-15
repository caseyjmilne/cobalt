import { useState } from 'react';
import { isDev } from '../api/config';
import { useDocumentStore } from '../document/store';
import { saveLabel, useSyncStore } from '../editor/syncStore';

export default function SaveBar() {
  const isDirty = useDocumentStore((state) => state.isDirty);
  const saveStatus = useSyncStore((state) => state.saveStatus);
  const saveErrors = useSyncStore((state) => state.saveErrors);
  const [errorsOpen, setErrorsOpen] = useState(true);
  const label = saveLabel(saveStatus, isDirty);
  const state = label === 'Saving…' ? 'saving' : label.toLowerCase();

  return (
    <div className="cobalt-savebar">
      {isDev() && (
        <button
          type="button"
          className="cobalt-savebar__button cobalt-savebar__button--ghost"
          title="Dev only: load minimal.json (not saved until you save)"
          onClick={() => useSyncStore.getState().resetToFixture()}
        >
          Reset to fixture
        </button>
      )}

      <div className="cobalt-savebar__status-wrap">
        <button
          type="button"
          className={`cobalt-savebar__status cobalt-savebar__status--${state}`}
          aria-live="polite"
          disabled={label !== 'Error'}
          onClick={() => setErrorsOpen((open) => !open)}
        >
          <span className="cobalt-savebar__dot" />
          {label}
        </button>

        {label === 'Error' && errorsOpen && saveErrors.length > 0 && (
          <div className="cobalt-savebar__errors" role="alert">
            <div className="cobalt-savebar__errors-title">Not saved: fix these and save again</div>
            <ul>
              {saveErrors.map((error, index) => (
                <li key={`${error.path}-${index}`}>
                  {error.path && <code>{error.path}</code>} {error.message}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <button
        type="button"
        className="cobalt-savebar__button"
        disabled={saveStatus === 'saving' || (!isDirty && saveStatus !== 'error')}
        onClick={() => {
          setErrorsOpen(true);
          void useSyncStore.getState().save();
        }}
        title="Save (Ctrl/Cmd+S)"
      >
        Save
      </button>
    </div>
  );
}
