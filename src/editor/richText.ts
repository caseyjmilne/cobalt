/**
 * Shared behaviour for the two places text content is typed: the text element on the canvas and
 * the rich text field in the settings panel (both contenteditable).
 */

/** Enter inserts a <br> (browsers insert a <div> by default). */
export function handleRichTextKeyDown(event: KeyboardEvent, ownerDocument: Document): void {
  if (event.key === 'Enter') {
    event.preventDefault();
    ownerDocument.execCommand('insertLineBreak');
  }
}

/** Pastes plain text, so copied pages do not bring their markup and styles along. */
export function handleRichTextPaste(event: ClipboardEvent, ownerDocument: Document): void {
  const text = event.clipboardData?.getData('text/plain');
  if (text === undefined) return;
  event.preventDefault();
  ownerDocument.execCommand('insertText', false, text);
}
