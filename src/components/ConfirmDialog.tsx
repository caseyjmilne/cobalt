import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface ConfirmRequest {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  /** A destructive action: the confirm button is red. */
  danger?: boolean;
}

/**
 * A modal confirm: Cancel or the confirm button. Escape and a click outside cancel. Focus starts
 * on the confirm button and stays in the dialog.
 */
export default function ConfirmDialog({ request, onClose }: { request: ConfirmRequest; onClose: (confirmed: boolean) => void }) {
  const titleId = useId();
  const bodyId = useId();
  const confirmRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    confirmRef.current?.focus();
    return () => previous?.focus?.();
  }, []);

  return createPortal(
    <div className="cobalt-dialog__backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose(false)}>
      <div
        ref={dialogRef}
        className="cobalt-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            onClose(false);
          }
          // Keep Tab inside the dialog.
          if (event.key === 'Tab') {
            const buttons = [...(dialogRef.current?.querySelectorAll<HTMLElement>('button') ?? [])];
            const index = buttons.indexOf(document.activeElement as HTMLElement);
            const next = buttons[(index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length];
            event.preventDefault();
            next?.focus();
          }
        }}
      >
        <h2 id={titleId} className="cobalt-dialog__title">
          {request.title}
        </h2>
        <div id={bodyId} className="cobalt-dialog__body">
          {request.body}
        </div>
        <div className="cobalt-dialog__actions">
          <button type="button" className="cobalt-savebar__button cobalt-savebar__button--ghost" onClick={() => onClose(false)}>
            Cancel
          </button>
          <button
            ref={confirmRef}
            type="button"
            className={`cobalt-savebar__button ${request.danger ? 'cobalt-dialog__danger' : 'cobalt-publish__button'}`}
            onClick={() => onClose(true)}
          >
            {request.confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
