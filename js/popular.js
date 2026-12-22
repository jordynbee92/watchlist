// The Popular tab: a section for each service they pay for, with its most popular movies and shows in rows to swipe.
import {el} from './dom.js';
import {tile} from './discover.js';

const FRESH = 6 * 36e5;

export function createPopular({services, fetchFor, find, open, today, now, prefs}) {
  const node = el('div'), sections = new Map();
  let shown = null;

  function section(name) {
    let data = null, at = 0, day = '', busy = false;
    const note = el('p', {className: 'empty', role: 'status', hidden: true}), retry = el('button', {type: 'button', hidden: true, onclick: () => load()}, 'Try again');
    const rows = [['movies', 'Movies'], ['shows', 'TV shows']].map(([key, title]) => { const strip = el('ul', {className: 'shelf'}); return {key, strip, sign: '', node: el('div', {hidden: true}, el('h3', {}, title), strip)}; });
    const box = el('details', {className: 'service', open: (prefs.get('popularOpen') || []).includes(name), ontoggle: () => {
      const others = (prefs.get('popularOpen') || []).filter(n => n !== name);
      prefs.set('popularOpen', box.open ? [...others, name] : others);
      draw();
    }}, el('summary', {}, name), note, retry, rows.map(r => r.node));
    const say = text => { note.textContent = text; note.hidden = !text; };

    function paint() {
      for (const r of rows) {
        const list = data?.[r.key] || [], label = i => { const have = find(i.id); return have ? have.watched ? 'Watched' : 'On your list' : i.year; }, sign = list.map(i => i.id + label(i)).join();
        r.node.hidden = !list.length;
        if (sign === r.sign) continue;
        const place = r.strip.scrollLeft;
        r.sign = sign; r.strip.replaceChildren(...list.map(i => tile(i, label(i), open))); r.strip.scrollLeft = place;
      }
    }
    async function load() {
      busy = true; retry.hidden = true;
      if (!data) say('Looking…');
      try { data = await fetchFor(name); at = now(); day = today(); say(data.movies.length || data.shows.length ? '' : `Nothing to show for ${name} right now.`); }
      catch (e) { if (!data) { say(e.code === 'nokey' ? 'Add your TMDB key in Settings to see these.' : e.code === 'key' ? 'TMDB refused the key. Check it in Settings.' : 'Could not load these. Check your connection.'); retry.hidden = false; } }
      busy = false; paint();
    }
    function draw() {  // only looks things up once it is opened
      if (!box.open) return;
      paint();
      if (!busy && retry.hidden && !(data && day === today() && now() - at < FRESH)) load();
    }
    return {box, draw};
  }

  function draw() {
    const names = services(), sign = names.join();
    if (sign !== shown) {
      shown = sign;
      for (const n of names) if (!sections.has(n)) sections.set(n, section(n));
      node.replaceChildren(el('section', {}, el('h2', {}, 'Popular on your services'), names.length ? '' : el('p', {className: 'hint'}, 'Pick the services you pay for in Settings to see what’s popular on them.')), ...names.map(n => sections.get(n).box));
      if (names.length) sections.get(names[0]).box.open = true;  // the top one starts open whatever was saved, so there are posters right away
    }
    for (const n of names) sections.get(n).draw();
  }
  return {node, draw};
}
