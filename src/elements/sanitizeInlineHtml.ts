const ALLOWED_TAGS = new Set(['STRONG', 'EM', 'A', 'BR', 'SPAN']);
/** Removed together with everything inside them. */
const DROPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'NOSCRIPT', 'SVG', 'MATH', 'TITLE', 'META', 'LINK', 'HEAD']);
/** Unwrapped like any other tag, but kept on its own line with <br>s so lines are not run together. */
const BLOCK_TAGS = new Set([
  'P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'UL', 'OL', 'BLOCKQUOTE', 'PRE', 'SECTION',
  'ARTICLE', 'HEADER', 'FOOTER', 'ASIDE', 'NAV', 'MAIN', 'TABLE', 'TR', 'TD', 'TH', 'FIGURE', 'FIGCAPTION',
]);
const SAFE_HREF = /^(https?:|mailto:|tel:|#|\/)/i;
/** What browsers produce for Ctrl/Cmd+B and I, mapped to the allowed tags. */
const RENAMED_TAGS: Record<string, string> = { B: 'strong', I: 'em' };

/**
 * Limits HTML to the inline tags the spec allows for text content (strong, em, a, br, span).
 * <b> and <i> become <strong> and <em>. Scripts and similar are removed with their content; other
 * elements, block-level ones included, are unwrapped (their text is kept); every attribute except
 * a safe href is dropped.
 */
export function sanitizeInlineHtml(html: string): string {
  const template = document.createElement('template');
  template.innerHTML = html;
  clean(template.content);
  return template.innerHTML.replace(/(<br>)+$/, '');
}

function clean(parent: ParentNode): void {
  for (const child of Array.from(parent.childNodes)) {
    if (child.nodeType === Node.COMMENT_NODE) {
      child.remove();
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) {
      continue;
    }

    let element = child as Element;
    let tag = element.tagName.toUpperCase();

    if (RENAMED_TAGS[tag]) {
      const renamed = element.ownerDocument.createElement(RENAMED_TAGS[tag]);
      renamed.append(...Array.from(element.childNodes));
      element.replaceWith(renamed);
      element = renamed;
      tag = renamed.tagName.toUpperCase();
    }

    if (DROPPED_TAGS.has(tag)) {
      element.remove();
      continue;
    }

    clean(element);

    if (!ALLOWED_TAGS.has(tag)) {
      const replacement: globalThis.Node[] = Array.from(element.childNodes);
      if (BLOCK_TAGS.has(tag)) {
        const br = () => element.ownerDocument.createElement('br');
        const before = element.previousSibling;
        const after = element.nextSibling;
        // A break before, unless one is already there; a break after only before inline content
        // (a following block adds its own).
        if (before && !isBreak(before)) replacement.unshift(br());
        if (after && !isBreak(after) && !isBlock(after)) replacement.push(br());
      }
      element.replaceWith(...replacement);
      continue;
    }

    for (const attr of Array.from(element.attributes)) {
      const keep = tag === 'A' && attr.name === 'href' && SAFE_HREF.test(attr.value.trim());
      if (!keep) {
        element.removeAttribute(attr.name);
      }
    }
  }
}

function isBreak(node: globalThis.Node): boolean {
  return node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName.toUpperCase() === 'BR';
}

function isBlock(node: globalThis.Node): boolean {
  return node.nodeType === Node.ELEMENT_NODE && BLOCK_TAGS.has((node as Element).tagName.toUpperCase());
}
