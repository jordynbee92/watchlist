// The Discover tab: rows of posters for titles that are not on the list yet.
import {el, poster, sheet} from './dom.js';
import {GENRES, BIG_KID} from './tmdb.js';
import {formatDate} from './status.js';

const FRESH = 6 * 36e5;
const ROWS = [['forYou', 'Picked for you', 'Based on your list. Changes every day.'], ['movies', 'Popular movies'], ['shows', 'Popular shows'], ['soonMovies', 'Movies coming soon'], ['soonShows', 'Shows coming soon']];

// A different handful of their own titles each day, so the picks keep changing.
export function seedsFor(items, today, most = 24) {
  const mix = s => { let h = 7; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
  return items.filter(i => i.tmdbId).map(i => [mix(today + i.id), i]).sort((a, b) => a[0] - b[0]).slice(0, most).map(x => x[1]);
}

// Asks what they feel like, then shows a page of just that.
function createFinder({root, browse, find, open, today, changed}) {
  let mood = {kind: 'any', when: 'any'}, want = mood, found = null, page = 0, more = false, turn = 0, busy = false, failed = '';
  const title = el('h2'), note = el('p', {className: 'empty', role: 'status'}), grid = el('ul', {className: 'shelf grid'});
  const next = el('button', {type: 'button', className: 'wide', onclick: () => load()});
  const change = el('button', {type: 'button', className: 'main', onclick: ask});
  const node = el('section', {className: 'found', hidden: true}, title, el('div', {className: 'actions'}, el('button', {type: 'button', onclick: () => { found = null; turn++; busy = false; changed(); }}, 'Back to Discover'), change), note, grid, next);

  function ask() {
    let {kind, when} = mood;
    const genres = el('div', {className: 'moods'});
    const choice = (label, options, get, set) => {
      const buttons = options.map(([value, text]) => el('button', {type: 'button', 'aria-pressed': String(value === get()), onclick: () => { set(value); buttons.forEach((b, n) => b.setAttribute('aria-pressed', String(options[n][0] === value))); list(); }}, text));
      return el('div', {className: 'either', role: 'group', 'aria-label': label}, buttons);
    };
    const go = genre => () => { mood = {kind, when}; d.close(); show({kind, when, genre}); };
    const list = () => genres.replaceChildren(el('button', {type: 'button', className: 'main', onclick: go()}, 'Any genre'), ...GENRES[kind].map(g => el('button', {type: 'button', onclick: go(g)}, g.name)));
    const d = sheet(root, 'What are you in the mood to discover?', el('div', {className: 'asks'},
      choice('Movie or TV show', [['any', 'Both'], ['movie', 'Movies'], ['tv', 'TV Shows']], () => kind, v => kind = v), choice('Out yet or not', [['any', 'Both'], ['now', 'Watch now'], ['soon', 'Coming soon']], () => when, v => when = v)), genres);
    list();
  }
  function show(asked) { want = asked; found = []; page = 0; more = false; changed(); scrollTo(0, 0); load(true); }
  async function load(fresh) {
    if (busy && !fresh) return;
    const mine = ++turn, ids = new Set(found.map(i => i.id)), asked = want;
    busy = true; failed = ''; paint();
    try {
      // Pages can be full of titles they already have, so keep going until there is something new to see.
      for (let tries = 0, gained = 0; tries < 4 && gained < 9 && (tries === 0 || more); tries++) {
        const got = await browse(asked, page + 1);
        if (mine !== turn) return;
        page++; more = got.more;
        for (const i of got.items) if (!ids.has(i.id)) { ids.add(i.id); found.push(i); if (!find(i.id)) gained++; }
      }
    } catch (e) {
      if (mine !== turn) return;
      failed = e.code === 'nokey' ? 'Add your TMDB key in Settings to see suggestions.' : e.code === 'key' ? 'TMDB refused the key. Check it in Settings.' : 'Could not load these. Check your connection.';
    }
    busy = false; paint();
  }
  function paint() {
    node.hidden = !found;
    if (!found) return;
    const {kind, when, genre} = want, list = found.filter(i => !find(i.id)), what = {any: 'movies and shows', movie: 'movies', tv: 'shows'}[kind];
    const special = genre === BIG_KID;
    change.textContent = special ? 'Pick a genre' : 'Change';
    title.textContent = special ? genre.name : (genre ? genre.name + ' ' + what : {any: 'Movies and shows', movie: 'Movies', tv: 'TV shows'}[kind]) + {any: '', now: ' to watch now', soon: ' coming soon'}[when];
    note.textContent = failed || (list.length ? '' : busy ? 'Looking…' : special ? 'Nothing new here right now.' : 'Nothing new here. Try another genre.'); note.hidden = !note.textContent;
    next.hidden = !failed && !(more && list.length); next.disabled = busy; next.textContent = failed ? 'Try again' : busy ? 'Looking…' : 'Show more';
    const sign = list.map(i => i.id).join();
    if (grid.dataset.sign !== sign) { grid.dataset.sign = sign; grid.replaceChildren(...list.map(i => tile(i, [kind === 'any' && (i.kind === 'tv' ? 'TV' : 'Movie'), i.date > today() ? formatDate(i.date, today()) : i.year].filter(Boolean).join(' · '), open))); }
  }
  return {node, ask, paint, bigKid: () => show({kind: 'movie', when: 'any', genre: BIG_KID}), on: () => !!found};
}

export const tile = (i, sub, open) => el('li', {}, el('button', {type: 'button', onclick: () => open(i)}, poster(i), el('b', {}, i.title), el('small', {}, sub)));

export function createDiscover({root, fetchRows, browse, find, open, today, now}) {
  let data = null, at = 0, day = '', busy = false, turn = 0;
  const note = el('p', {className: 'empty', role: 'status'}), retry = el('button', {type: 'button', hidden: true, onclick: () => draw()}, 'Try again');
  const rows = ROWS.map(([key, title, hint]) => {
    const strip = el('ul', {className: 'shelf'});
    return {key, strip, shown: '', node: el('section', {hidden: true}, el('h2', {}, title), hint ? el('p', {className: 'hint'}, hint) : '', strip)};
  });
  const feed = el('div', {}, el('button', {type: 'button', className: 'main wide mood', onclick: () => finder.ask()}, 'What are you in the mood to discover?'),
    el('button', {type: 'button', className: 'wide special', onclick: () => finder.bigKid()}, el('b', {}, BIG_KID.name), el('small', {}, 'Pixar, DreamWorks, Sony Animation and Laika')), note, retry, rows.map(r => r.node));
  const finder = createFinder({root, browse, find, open, today, changed: paint}), node = el('div', {}, finder.node, feed);
  const say = text => { note.textContent = text; note.hidden = !text; };

  function paint() {
    finder.paint(); feed.hidden = finder.on();
    for (const r of rows) {
      const list = (data?.[r.key] || []).filter(i => !find(i.id)).slice(0, 20), sign = list.map(i => i.id).join();
      r.node.hidden = !list.length;
      if (sign === r.shown) continue;  // leave the row alone so it keeps its place
      r.shown = sign;
      const sub = i => r.key.startsWith('soon') ? formatDate(i.date, today()) : [r.key === 'forYou' && (i.kind === 'tv' ? 'TV show' : 'Movie'), i.year].filter(Boolean).join(' · ');
      r.strip.replaceChildren(...list.map(i => tile(i, sub(i), open)));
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
