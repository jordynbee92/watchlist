// The Popular tab: pick a service they pay for, then movies or shows, to see its ten most popular in order.
import {el, poster} from './dom.js';

const FRESH = 6 * 36e5, KINDS = [['movies', 'Movies'], ['shows', 'TV shows']];

export function createPopular({services, fetchFor, find, open, today, now}) {
  const got = new Map();  // what each service had, and when it was asked
  let name = null, kind = 'movies', sign = '', busy = new Set(), failed = '';
  const pills = el('div', {className: 'services', role: 'group', 'aria-label': 'Service'}), hint = el('p', {className: 'hint'}, 'Pick the services you pay for in Settings to see what’s popular on them.');
  const kinds = KINDS.map(([k, label]) => el('button', {type: 'button', onclick: () => { kind = k; paint(); }}, label)), half = el('div', {className: 'kinds', role: 'group', 'aria-label': 'Movies or TV shows'}, kinds);
  const note = el('p', {className: 'empty', role: 'status', hidden: true}), retry = el('button', {type: 'button', hidden: true, onclick: () => load()}, 'Try again'), list = el('ol', {className: 'ranked'});
  const node = el('div', {className: 'popular'}, pills, hint, half, note, retry, list);
  let shown = null;

  const row = (i, n) => { const have = find(i.id), where = have ? have.watched ? 'Watched' : 'On your list' : '';
    return el('li', {}, el('button', {type: 'button', onclick: () => open(i)}, el('span', {className: 'face'}, poster(i), el('i', {}, String(n + 1))),
      el('span', {}, el('b', {}, i.title), el('small', {}, [i.year, ...(i.genres || [])].filter(Boolean).join(' · ')), where ? el('small', {className: 'mine'}, where) : ''))); };

  function paint() {
    const data = got.get(name), rows = data?.[kind] || [], what = kind === 'movies' ? 'movies' : 'shows';
    [...pills.children].forEach(b => b.setAttribute('aria-pressed', String(b.textContent === name)));
    kinds.forEach((b, n) => b.setAttribute('aria-pressed', String(KINDS[n][0] === kind)));
    note.textContent = data ? rows.length ? '' : `No ${what} to show for ${name} right now.` : failed || (busy.has(name) ? 'Looking…' : ''); note.hidden = !note.textContent;
    retry.hidden = !failed || !!data;
    const s = name + kind + rows.map(i => { const h = find(i.id); return i.id + (h ? h.watched ? 'w' : 'y' : ''); }).join();
    if (s === sign) return;  // leave the list alone so it keeps its place
    sign = s; list.replaceChildren(...rows.map(row));
  }
  async function load() {
    const mine = name;
    busy.add(mine); failed = ''; paint();
    try { got.set(mine, {...await fetchFor(mine), at: now(), day: today()}); }
    catch (e) { if (mine === name) failed = e.code === 'nokey' ? 'Add your TMDB key in Settings to see these.' : e.code === 'key' ? 'TMDB refused the key. Check it in Settings.' : 'Could not load these. Check your connection.'; }
    busy.delete(mine); paint();
  }
  function choose(n) { name = n; failed = ''; draw(); }
  function draw() {
    const names = services(), all = names.join();
    if (all !== shown) {
      shown = all;
      if (!names.includes(name)) { name = names[0] || null; failed = ''; }  // the top one is chosen to begin with, so there are posters right away
      pills.replaceChildren(...names.map(n => el('button', {type: 'button', className: 'pill', onclick: () => choose(n)}, n)));
      hint.hidden = !!names.length; pills.hidden = half.hidden = !names.length;
    }
    paint();
    const data = got.get(name);
    if (name && !busy.has(name) && !failed && !(data && data.day === today() && now() - data.at < FRESH)) load();
  }
  return {node, draw};
}
