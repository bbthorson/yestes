let domPurifyPromise: Promise<typeof import('dompurify').default> | undefined;

function loadDOMPurify() {
  domPurifyPromise ??= import('dompurify').then((mod) => mod.default ?? mod);
  return domPurifyPromise;
}

const ALLOWED_ELEMENTS = [
  'h1',
  'h2',
  'h3',
  'p',
  'br',
  'hr',
  'strong',
  'em',
  'code',
  'pre',
  'blockquote',
  'ul',
  'ol',
  'li',
  'a',
];

const ALLOWED_ATTRIBUTES = ['href', 'rel', 'target'];

type SanitizerTarget = Element & {
  setHTML?: (html: string, options?: { sanitizer?: { elements: string[]; attributes: string[] } }) => void;
};

/**
 * Safely inserts rendered HTML into `el` using the native Sanitizer API
 * (`Element.prototype.setHTML`) when available, lazy-loading DOMPurify as a
 * matching fallback otherwise.
 */
export async function safeSetHTML(el: Element, html: string): Promise<void> {
  const target = el as SanitizerTarget;
  if ('setHTML' in Element.prototype && typeof target.setHTML === 'function') {
    target.setHTML(html, { sanitizer: { elements: ALLOWED_ELEMENTS, attributes: ALLOWED_ATTRIBUTES } });
    return;
  }
  const DOMPurify = await loadDOMPurify();
  el.innerHTML = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [...ALLOWED_ELEMENTS, '#text'],
    ALLOWED_ATTR: ALLOWED_ATTRIBUTES,
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
    KEEP_CONTENT: false,
  });
}
