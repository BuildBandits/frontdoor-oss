// Visible text of an HTML fragment: tag and attribute names drop out and
// entities such as &egrave; decode. DOMParser never runs scripts.
export function htmlToText(html) {
  if (!html?.trim()) return '';
  return new DOMParser().parseFromString(html, 'text/html').body.textContent || '';
}

// `longText` is htmlToText(app.long_description), computed once per app list.
export function appMatchesSearch(app, query, longText = '') {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    app.name.toLowerCase().includes(q) ||
    Boolean(app.description?.toLowerCase().includes(q)) ||
    longText.toLowerCase().includes(q) ||
    (Array.isArray(app.tags) && app.tags.some((t) => (t ?? '').toString().trim().toLowerCase().includes(q)))
  );
}
