// Turns a pasted Apple Notes list into titles.
const HEADING = /^(?:our\s+)?(movies?|films?|tv(?:\s+(?:shows?|series))?|shows|series)(?:\s+(?:to\s+watch|list|we\s+want\s+to\s+watch))?\s*:?$/i;

export function parseNotes(text) {
  const out = [], seen = new Set();
  const MARK = /^(?:[-*•◦▪☐☑✓✔○●–—]|\[[ xX]?\]|\d{1,3}[.)]\s)/, TICK = /^(?:[-*•◦]\s*)?(?:[☑✓✔]|\[[xX]\])/;
  const lines = text.split(/\r?\n/).map(l => l.trim()), marked = lines.some(l => MARK.test(l));
  let kind = null;
  for (const raw of lines) {
    const line = raw.replace(/^(?:[-*•◦▪☐☑✓✔○●–—]\s*)?(?:\[[ xX]?\]\s*)?(?:\d{1,3}[.)]\s+)?/, '').trim();
    if (!line) continue;
    const h = line.match(HEADING) || (marked && !MARK.test(raw) && line.match(/\b(movies|films|shows|series)$/i));  // "MJ Movies" above a bulleted list
    if (h) { kind = /^(movie|film)/i.test(h[1]) ? 'movie' : 'tv'; continue; }
    const key = `${kind}|${line.toLowerCase()}`;
    if (!seen.has(key)) { seen.add(key); out.push({title: line, kind, ...(TICK.test(raw) ? {watched: true} : {})}); }
  }
  return out;
}

const plain = s => s.toLowerCase().normalize('NFKD').replace(/^the\s+/, '').replace(/[^\p{L}\p{N}]+/gu, '');
export function exactMatch(line, results) {
  const hits = results.filter(r => (!line.kind || r.kind === line.kind) && plain(r.title) === plain(line.title));
  return hits.length === 1 ? hits[0] : null;
}
