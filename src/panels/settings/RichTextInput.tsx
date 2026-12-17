import { useEffect, useLayoutEffect, useRef } from 'react';
import { handleRichTextKeyDown, handleRichTextPaste } from '../../editor/richText';
import { sanitizeInlineHtml } from '../../elements/sanitizeInlineHtml';
import { COMMIT_DELAY } from './useDraft';

interface RichTextInputProps {
  /** Sanitized inline HTML. */
  value: string;
  commit: (html: string) => void;
  id?: string;
  label?: string;
  disabled?: boolean;
  placeholder?: string;
}

/**
 * A text field for inline HTML (strong, em, a, br, span): contenteditable instead of a browser
 * input, so bold, italics and line breaks show as they will on the page. Ctrl/Cmd+B and I format,
 * Enter adds a line break, paste is plain text. Commits after a pause in typing and on blur, like
 * the other inputs, and leaves its own content alone while it has focus so the caret never jumps.
 */
export default function RichTextInput({ value, commit, id, label, disabled, placeholder = 'Type something…' }: RichTextInputProps) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastCommitted = useRef(value);
  const latestCommit = useRef(commit);
  latestCommit.current = commit;

  // Follow the document (e.g. typing on the canvas) while the user is not typing here.
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    lastCommitted.current = value;
    if (element.ownerDocument.activeElement !== element && element.innerHTML !== value) {
      element.innerHTML = value;
    }
  }, [value]);

  const send = () => {
    clearTimeout(timer.current);
    const element = ref.current;
    if (!element) return;
    const html = sanitizeInlineHtml(element.innerHTML);
    if (html !== lastCommitted.current) {
      lastCommitted.current = html;
      latestCommit.current(html);
    }
    return html;
  };

  // Commit a pending edit if the field goes away mid-typing.
  useEffect(() => () => void send(), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      ref={ref}
      id={id}
      role="textbox"
      aria-multiline="true"
      aria-label={label}
      aria-disabled={disabled || undefined}
      data-placeholder={placeholder}
      className={`cobalt-richtext${disabled ? ' cobalt-richtext--disabled' : ''}`}
      contentEditable={!disabled}
      suppressContentEditableWarning
      onInput={() => {
        clearTimeout(timer.current);
        timer.current = setTimeout(send, COMMIT_DELAY);
      }}
      onBlur={(event) => {
        const html = send();
        // Show what is stored: sanitizing may have changed the markup.
        if (html !== undefined && event.currentTarget.innerHTML !== html) event.currentTarget.innerHTML = html;
      }}
      onKeyDown={(event) => handleRichTextKeyDown(event.nativeEvent, event.currentTarget.ownerDocument)}
      onPaste={(event) => handleRichTextPaste(event.nativeEvent, event.currentTarget.ownerDocument)}
    />
  );
}
