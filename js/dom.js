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

// The iPhone keyboard covers the page instead of shrinking it, and slides the page up underneath. While it is up, fit the panel
// to the part of the screen that is really visible, and hide the list so it cannot show through around the keyboard.
export function fitKeyboard(d, view = window.visualViewport, page = document.documentElement) {
  if (!view) return () => {};
  const fit = () => {
    const up = page.clientHeight - view.height * (view.scale || 1) > 150;
    page.classList.toggle('typing', up);
    Object.assign(d.style, up ? {top: view.offsetTop + 'px', bottom: 'auto', height: view.height + 'px', maxHeight: 'none'} : {top: '', bottom: '', height: '', maxHeight: ''});
  };
  view.addEventListener('resize', fit); view.addEventListener('scroll', fit); fit();
  return () => { view.removeEventListener('resize', fit); view.removeEventListener('scroll', fit); page.classList.remove('typing'); };
}

export function sheet(root, title, ...body) {
  const d = el('dialog', {className: 'sheet', tabIndex: -1, 'aria-label': title},
    el('header', {}, el('h2', {}, title), el('button', {className: 'close', type: 'button', onclick: () => d.close()}, 'Done')), ...body);
  let release;
  d.addEventListener('close', () => { release?.(); d.remove(); });
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
  root.append(d);
  d.showModal();
  release = fitKeyboard(d);
  d.focus();  // otherwise the phone draws a highlight around Done
  return d;
}
