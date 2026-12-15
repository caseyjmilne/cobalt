const ALLOWED_TAGS = new Set(['STRONG', 'EM', 'A', 'BR', 'SPAN']);
const SAFE_HREF = /^(https?:|mailto:|tel:|#|\/)/i;

/**
 * Limits HTML to the inline tags the spec allows for text content (strong, em, a, br, span).
 * Other elements are unwrapped (their text is kept), every attribute except a safe href is dropped.
 */
export function sanitizeInlineHtml(html: string): string {
  const template = document.createElement('template');
  template.innerHTML = html;
  clean(template.content);
  return template.innerHTML;
}

function clean(parent: ParentNode): void {
  for (const child of Array.from(parent.childNodes)) {
    if (child.nodeType === Node.COMMENT_NODE) {
      child.remove();
      continue;
    }
    if (!(child instanceof Element)) {
      continue;
    }

    clean(child);

    if (!ALLOWED_TAGS.has(child.tagName)) {
      child.replaceWith(...Array.from(child.childNodes));
      continue;
    }

    for (const attr of Array.from(child.attributes)) {
      const keep = child.tagName === 'A' && attr.name === 'href' && SAFE_HREF.test(attr.value.trim());
      if (!keep) {
        child.removeAttribute(attr.name);
      }
    }
  }
}
