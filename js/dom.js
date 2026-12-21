// Small helpers for building the page. Text always goes in as text, never as HTML.
export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k in n && k !== 'list') n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat().filter(k => k != null && k !== false));
  return n;
}

export const poster = (item, size = 'w185') => item.poster
  ? el('img', {className: 'poster', src: `https://image.tmdb.org/t/p/${size}${item.poster}`, alt: '', loading: 'lazy'})
  : el('div', {className: 'poster blank', 'aria-hidden': 'true'}, item.title.slice(0, 1));

export function sheet(root, title, ...body) {
  const d = el('dialog', {className: 'sheet', tabIndex: -1, 'aria-label': title},
    el('header', {}, el('h2', {}, title), el('button', {className: 'close', type: 'button', onclick: () => d.close()}, 'Done')), ...body);
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
  root.append(d);
  d.showModal();
  d.focus();  // otherwise the phone draws a highlight around Done
  return d;
}
