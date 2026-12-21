// The Discover tab: rows of posters for titles that are not on the list yet.
import {el, poster} from './dom.js';
import {formatDate} from './status.js';

const FRESH = 6 * 36e5;
const ROWS = [['forYou', 'Picked for you', 'Based on your list. Changes every day.'], ['movies', 'Popular movies'], ['shows', 'Popular shows'], ['soonMovies', 'Movies coming soon'], ['soonShows', 'Shows coming soon']];

// A different handful of their own titles each day, so the picks keep changing.
export function seedsFor(items, today, most = 24) {
  const mix = s => { let h = 7; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
  return items.filter(i => i.tmdbId).map(i => [mix(today + i.id), i]).sort((a, b) => a[0] - b[0]).slice(0, most).map(x => x[1]);
}

export function createDiscover({fetchRows, find, open, today, now}) {
  let data = null, at = 0, day = '', busy = false, turn = 0;
  const note = el('p', {className: 'empty', role: 'status'}), retry = el('button', {type: 'button', hidden: true, onclick: () => draw()}, 'Try again');
  const rows = ROWS.map(([key, title, hint]) => {
    const strip = el('ul', {className: 'shelf'});
    return {key, strip, shown: '', node: el('section', {hidden: true}, el('h2', {}, title), hint ? el('p', {className: 'hint'}, hint) : '', strip)};
  });
  const node = el('div', {}, note, retry, rows.map(r => r.node));
  const say = text => { note.textContent = text; note.hidden = !text; };

  function paint() {
    for (const r of rows) {
      const list = (data?.[r.key] || []).filter(i => !find(i.id)).slice(0, 20), sign = list.map(i => i.id).join();
      r.node.hidden = !list.length;
      if (sign === r.shown) continue;  // leave the row alone so it keeps its place
      r.shown = sign;
      const sub = i => r.key.startsWith('soon') ? formatDate(i.date, today()) : [r.key === 'forYou' && (i.kind === 'tv' ? 'TV show' : 'Movie'), i.year].filter(Boolean).join(' · ');
      r.strip.replaceChildren(...list.map(i => el('li', {}, el('button', {type: 'button', onclick: () => open(i)}, poster(i), el('b', {}, i.title), el('small', {}, sub(i))))));
    }
  }
  async function draw() {
    paint();
    if (busy || (data && day === today() && now() - at < FRESH)) return;
    const mine = ++turn;
    busy = true; retry.hidden = true;
    if (!data) say('Finding things you might like…');
    try { const got = await fetchRows(); if (mine === turn) { data = got; at = now(); day = today(); say(''); } }
    catch (e) {
      if (!data) { say(e.code === 'nokey' ? 'Add your TMDB key in Settings to see suggestions.' : e.code === 'key' ? 'TMDB refused the key. Check it in Settings.' : 'Could not load suggestions. Check your connection.'); retry.hidden = false; }
    }
    busy = false;
    paint();
  }
  return {node, draw};
}
