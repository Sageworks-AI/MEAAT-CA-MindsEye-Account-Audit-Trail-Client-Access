// Small helpers for the Workspace modules. Pure: no DOM.

/** Escapes text for safe insertion as HTML (element text or attribute value). */
export function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

/** Returns 'y' or 'ies' for "entr…" counts, as the original screen words it. */
export const entrySuffix = (n) => (n === 1 ? 'y' : 'ies');
