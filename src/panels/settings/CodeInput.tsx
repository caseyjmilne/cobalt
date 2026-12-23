import { Fragment, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useDraft } from './useDraft';

interface CodeInputProps {
  id?: string;
  label: string;
  value: string;
  commit: (value: string) => void;
  muted?: boolean;
  placeholder?: string;
}

const INDENT = '  ';

/**
 * One line of CSS declarations, highlighted: property, colon, value, semicolon; comments dimmed.
 * Anything else is left as typed.
 */
export function highlightCss(line: string): ReactNode {
  const comment = line.indexOf('/*');
  if (comment >= 0) {
    return (
      <>
        {highlightCss(line.slice(0, comment))}
        <span className="cobalt-code__comment">{line.slice(comment)}</span>
      </>
    );
  }
  const match = line.match(/^(\s*)(--[\w-]+|-?[a-zA-Z][\w-]*)(\s*:)([^;]*)(;?)(.*)$/);
  if (!match) return line;
  const [, space, property, colon, value, semicolon, rest] = match;
  return (
    <>
      {space}
      <span className="cobalt-code__property">{property}</span>
      <span className="cobalt-code__punctuation">{colon}</span>
      <span className="cobalt-code__value">{value}</span>
      <span className="cobalt-code__punctuation">{semicolon}</span>
      {rest && highlightCss(rest)}
    </>
  );
}

/**
 * A small CSS code editor: line numbers, highlighting (a highlighted copy behind a transparent
 * textarea, which keeps native typing, selection and undo), Tab and Shift+Tab to indent, and
 * commits after a pause in typing, on blur, or with Ctrl/Cmd+Enter.
 */
export default function CodeInput({ id, label, value, commit, muted, placeholder }: CodeInputProps) {
  const { draft, change, flush } = useDraft(value, commit);
  const highlightRef = useRef<HTMLPreElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const lines = draft.split('\n');

  const onScroll = (event: React.UIEvent<HTMLTextAreaElement>) => {
    const { scrollTop, scrollLeft } = event.currentTarget;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = scrollTop;
      highlightRef.current.scrollLeft = scrollLeft;
    }
    if (gutterRef.current) gutterRef.current.scrollTop = scrollTop;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const area = event.currentTarget;
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      flush();
      return;
    }
    if (event.key !== 'Tab') return;
    event.preventDefault();
    // Edited in place, so the caret moves with the text at once (fast typing keeps its place).
    const { selectionStart: start, selectionEnd: end, value: text } = area;
    const lineStart = text.lastIndexOf('\n', start - 1) + 1;
    if (event.shiftKey) {
      // Outdent the line the caret is on.
      if (!text.startsWith(INDENT, lineStart)) return;
      area.setRangeText('', lineStart, lineStart + INDENT.length, 'preserve');
      area.setSelectionRange(Math.max(lineStart, start - INDENT.length), Math.max(lineStart, end - INDENT.length));
    } else {
      area.setRangeText(INDENT, start, end, 'end');
    }
    change(area.value);
  };

  return (
    <div className={`cobalt-code${muted ? ' cobalt-code--muted' : ''}`}>
      <div ref={gutterRef} className="cobalt-code__gutter" aria-hidden="true">
        {lines.map((_, index) => (
          <div key={index}>{index + 1}</div>
        ))}
      </div>
      <div className="cobalt-code__area">
        <pre ref={highlightRef} className="cobalt-code__highlight" aria-hidden="true">
          {lines.map((line, index) => (
            <Fragment key={index}>
              {highlightCss(line)}
              {'\n'}
            </Fragment>
          ))}
        </pre>
        <textarea
          id={id}
          aria-label={label}
          className="cobalt-code__input"
          value={draft}
          placeholder={placeholder}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          wrap="off"
          rows={Math.min(14, Math.max(5, lines.length + 1))}
          onChange={(event) => change(event.target.value)}
          onBlur={flush}
          onScroll={onScroll}
          onKeyDown={onKeyDown}
        />
      </div>
    </div>
  );
}
