import { useEffect, useRef, useState } from 'react';
import { previewUrl } from '../api/config';
import { fetchPublishImpact, type PublishImpact } from '../api/documentApi';
import { useSyncStore } from '../editor/syncStore';
import ConfirmDialog, { type ConfirmRequest } from './ConfirmDialog';

const pages = (count: number) => `${count} other page${count === 1 ? '' : 's'}`;

/**
 * Top right of the header: Preview ↗ (the saved preview on the front end), Publish (makes the
 * preview live; a dot when there is something to publish) and a ⋯ menu with "Revert to published".
 */
export default function PublishControls() {
  const status = useSyncStore((state) => state.status);
  const publishState = useSyncStore((state) => state.publishState);
  const publishErrors = useSyncStore((state) => state.publishErrors);
  const [confirmRequest, setConfirmRequest] = useState<(ConfirmRequest & { resolve: (ok: boolean) => void }) | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [errorsOpen, setErrorsOpen] = useState(true);
  const menuRef = useRef<HTMLDivElement>(null);
  const url = previewUrl();

  const hasUnpublished = status?.hasUnpublished ?? false;
  const published = status?.publishedAt != null;
  const busy = publishState === 'publishing';

  // A click outside the ⋯ menu closes it.
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('pointerdown', close, true);
    return () => document.removeEventListener('pointerdown', close, true);
  }, [menuOpen]);

  useEffect(() => {
    if (publishState === 'error') setErrorsOpen(true);
  }, [publishState]);

  const confirm = (request: ConfirmRequest) =>
    new Promise<boolean>((resolve) => setConfirmRequest({ ...request, resolve }));

  const confirmImpact = (impact: PublishImpact[]) =>
    confirm({
      title: 'Publish shared classes?',
      body: (
        <>
          <p>Publishing also changes how these classes look on other pages:</p>
          <ul className="cobalt-dialog__list">
            {impact.map((item) => (
              <li key={item.id}>
                <code>.{item.name}</code> also affects {pages(item.otherDocuments.length)}
              </li>
            ))}
          </ul>
        </>
      ),
      confirmLabel: 'Publish',
    });

  const openPreview = async () => {
    if (!url) return;
    // Opened now, during the click, so popup blockers allow it; pointed at the preview once saved.
    const tab = window.open('about:blank', '_blank');
    try {
      await useSyncStore.getState().flush();
    } catch {
      // Not saved: the preview shows the last saved state, and the save error is shown.
    }
    if (tab) tab.location.href = url;
    else window.open(url, '_blank');
  };

  const revert = async () => {
    setMenuOpen(false);
    // Which shared classes have unpublished changes: reverting drops those changes everywhere.
    let shared: PublishImpact[] = [];
    try {
      await useSyncStore.getState().flush();
      shared = await fetchPublishImpact();
    } catch {
      // Still offer the revert; the list is only a warning.
    }
    const ok = await confirm({
      title: 'Revert to published?',
      body: (
        <>
          <p>
            The page goes back to what is published, replacing your unpublished changes. You can undo the page change, but not
            the class changes.
          </p>
          <p>Unpublished changes to the classes the published page uses are discarded too.</p>
          {shared.length > 0 && (
            <ul className="cobalt-dialog__list">
              {shared.map((item) => (
                <li key={item.id}>
                  <code>.{item.name}</code> is also used on {pages(item.otherDocuments.length)}: their unpublished changes to it are lost
                </li>
              ))}
            </ul>
          )}
        </>
      ),
      confirmLabel: 'Revert',
      danger: true,
    });
    if (ok) await useSyncStore.getState().revert();
  };

  const publishLabel = publishState === 'publishing' ? 'Publishing…' : publishState === 'published' ? 'Published ✓' : 'Publish';

  return (
    <div className="cobalt-publish">
      <button
        type="button"
        className="cobalt-savebar__button cobalt-savebar__button--ghost"
        disabled={!url}
        title={url ? 'Saves, then opens the page in preview mode in a new tab' : 'There is no page to preview this on'}
        onClick={() => void openPreview()}
      >
        Preview ↗
      </button>

      <div className="cobalt-publish__group">
        <button
          type="button"
          className={`cobalt-savebar__button cobalt-publish__button cobalt-publish__button--${publishState}`}
          disabled={busy || publishState === 'published' || !hasUnpublished}
          aria-live="polite"
          title={hasUnpublished ? 'Make the preview live' : 'Everything is published'}
          onClick={() => void useSyncStore.getState().publish(confirmImpact)}
        >
          {hasUnpublished && publishState === 'idle' && <span className="cobalt-publish__dot" aria-label="Unpublished changes" />}
          {publishLabel}
        </button>

        <div className="cobalt-publish__more" ref={menuRef}>
          <button
            type="button"
            className="cobalt-savebar__button cobalt-publish__more-button"
            aria-label="More publish options"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            ⋯
          </button>
          {menuOpen && (
            <div className="cobalt-publish__menu" role="menu">
              <button
                type="button"
                role="menuitem"
                className="cobalt-publish__menu-item"
                disabled={!published || busy}
                title={published ? undefined : 'Never published'}
                onClick={() => void revert()}
              >
                Revert to published
              </button>
            </div>
          )}
        </div>
      </div>

      {publishState === 'error' && errorsOpen && publishErrors.length > 0 && (
        <div className="cobalt-savebar__errors cobalt-publish__errors" role="alert">
          <div className="cobalt-savebar__errors-title">Not published: fix these first</div>
          <ul>
            {publishErrors.map((error, index) => (
              <li key={`${error.path}-${index}`}>
                {error.path && <code>{error.path}</code>} {error.message}
              </li>
            ))}
          </ul>
          <button type="button" className="cobalt-savebar__button cobalt-savebar__retry" onClick={() => setErrorsOpen(false)}>
            Close
          </button>
        </div>
      )}

      {confirmRequest && (
        <ConfirmDialog
          request={confirmRequest}
          onClose={(ok) => {
            confirmRequest.resolve(ok);
            setConfirmRequest(null);
          }}
        />
      )}
    </div>
  );
}
