// Small helpers for building the page. Text always goes in as text, never as HTML.
export function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k in n && k !== 'list') n[k] = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  n.append(...kids.flat(2).filter(k => k != null && k !== false));
  return n;
}

// Line drawings for the menu and buttons, colored by the text around them.
const ICONS = {
  list: 'M4 6h.01M4 12h.01M4 18h.01M9 6h11M9 12h11M9 18h11',
  discover: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM15.5 8.5l-2 5-5 2 2-5 5-2Z',
  popular: 'M4 17l5.5-5.5 4 4L20 9M15 8.5h5.5V14',
  youtube: 'M6 5h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3ZM10 9l5 3-5 3V9Z',
  detailed: 'M4 5h4v5H4zM12 6h8M12 9h5M4 14h4v5H4zM12 15h8M12 18h5',
  posters: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  compact: 'M4 7h16M4 12h16M4 17h16',
  play: 'M8 5.5v13l11-6.5z',
  find: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM16 16l4.5 4.5',
  plus: 'M12 5v14M5 12h14',
  back: 'M14.5 5l-7 7 7 7',
  next: 'M9.5 5l7 7-7 7',
  person: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4.5 20c.8-3.5 3.6-5 7.5-5s6.7 1.5 7.5 5',
  people: 'M9 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM2.5 19.500c.6-3 3-4.5 6.5-4.500s5.9 1.5 6.5 4.500M15.5 5.200a3.5 3.5 0 0 1 0 6.600M18 15.400c2 .6 3.2 2 3.5 4.1',
  theme: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 3v18M12 8h7.500M12 12h9M12 16h7.5',
  ring: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z',
  check: 'M4.5 12.5l5 5 10-11',
  bell: 'M6 16.500V11a6 6 0 0 1 12 0v5.500l1.5 1.500h-15L6 16.500ZM10 21h4',
  card: 'M5 5.500h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM3 10h18M6.5 14.500h4',
  link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.700l-1.2 1.200M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.700l1.2-1.2',
  key: 'M8 11.500a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM11 12.500L20 4M16.5 7.500l3 3',
  settings: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-2.8 1.17V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-2.9-1.08l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 3.09 14H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.18-2.8l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 10 3.09V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 2.8 1.18l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 20.91 10H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z'
};
export function icon(name) {
  const make = (tag, props) => { const n = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(props)) n.setAttribute(k, v); return n; };
  const svg = make('svg', {viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true'});
  svg.append(make('path', {d: ICONS[name]}));
  return svg;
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

// A title's own page fills the screen, with Back at the top left in place of Done.
export function page(root, title, ...body) {
  const d = sheet(root, title, ...body);
  d.classList.add('full');
  d.querySelector('.close').replaceChildren(icon('back'), 'Back');
  return d;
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
