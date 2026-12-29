// The watchlist screens.
import {el, icon, poster, sheet, page} from './dom.js';
import {arrange, status, servicesFor, costsExtra, SUBSCRIPTIONS, subscriptions, setSubscriptions, daysUntil, formatDate, tidyStores} from './status.js';
import {trailerUrl} from './tmdb.js';
import {openAdd} from './add.js';
import {spin} from './spin.js';
import {THEMES, applyTheme, known} from './theme.js';
import {createDiscover, seedsFor} from './discover.js';
import {createPopular} from './popular.js';
import {createVideos, readPlaylist} from './youtube.js';

const DAY = 864e5, LOOKS = [['detailed', 'Detailed list'], ['posters', 'Posters'], ['compact', 'Compact list']];

export function startApp(root, {store, prefs, makeTmdb, makeYoutube, alerts, today, now = Date.now, invite, linkFor, newCode, refreshApp, random = Math.random, spinMs = 3000}) {
  let all = [], items = [], kind = 'movie', tmdb = null, key = '', youtube = null, youtubeKey = '', loaded = false, historyOpen = false, onlyMine = false, refreshed = false;
  // The bar at the bottom goes between places. Movies or TV Shows is a choice within the list, so it sits at the top of it.
  const LIST = ['movie', 'tv'], place = () => LIST.includes(kind) ? 'list' : kind;
  let lastKind = 'movie';  // which half of the list to come back to
  const go = k => { kind = k; draw(); scrollTo(0, 0); };
  const kinds = new Map([['movie', 'Movies'], ['tv', 'TV Shows']].map(([k, name]) => [k, el('button', {type: 'button', onclick: () => go(k)}, name)]));
  const tabs = new Map([['list', 'Our list'], ['discover', 'Discover'], ['popular', 'Popular'], ['youtube', 'YouTube']].map(([k, name]) => [k, el('button', {type: 'button', onclick: () => go(k === 'list' ? lastKind : k)}, icon(k), el('span', {}, name))]));
  const nav = el('nav', {'aria-label': 'Main menu'}, [...tabs.values()]);
  const filter = el('button', {type: 'button', className: 'pill filter', onclick: () => { onlyMine = !onlyMine; draw(); }}, 'Just for me');
  const within = el('div', {className: 'within'}, el('div', {className: 'kinds', role: 'group', 'aria-label': 'Movies or TV shows'}, [...kinds.values()]));
  const list = el('main'), toastBox = el('div', {className: 'toast', role: 'status', hidden: true}), notice = el('p', {className: 'notice', role: 'status', hidden: true}), news = el('section', {className: 'news', 'aria-label': 'Out now', hidden: true});
  const pickButton = el('button', {type: 'button', className: 'pill pick', onclick: mood}, 'Pick for us');
  const pills = el('div', {className: 'pills'}, pickButton, filter);
  // How the list is shown, remembered on each phone.
  const look = () => LOOKS.some(l => l[0] === prefs.get('look')) ? prefs.get('look') : 'detailed';
  const looks = new Map(LOOKS.map(([k, name]) => [k, el('button', {type: 'button', 'aria-label': name, onclick: () => { prefs.set('look', k); draw(); }}, icon(k))]));
  const total = el('span'), tools = el('div', {className: 'tools'}, total, el('div', {role: 'group', 'aria-label': 'How to show the list'}, [...looks.values()]));
  const again = refreshApp && el('button', {type: 'button', className: 'again', 'aria-label': 'Refresh', onclick: async () => {
    again.disabled = true;
    if (!await refreshApp()) { again.disabled = false; toast('No connection right now'); }
  }}, '↻');
  root.replaceChildren(
    el('header', {className: 'top'}, el('h1', {}, 'Our Watchlist'), again || el('span'), el('button', {type: 'button', className: 'gear', 'aria-label': 'Settings', onclick: settings}, icon('settings'), el('span', {className: 'unseen'}, 'Settings')), within),
    notice, news, pills, tools, list, toastBox, el('footer', {}, el('button', {type: 'button', className: 'main float', onclick: () => openAdd(ctx)}, icon('plus'), 'Add'), nav));

  let toastTimer;
  function toast(text, undo) {
    clearTimeout(toastTimer);
    toastBox.replaceChildren(el('span', {}, text), undo ? el('button', {type: 'button', onclick: () => { undo(); toastBox.hidden = true; }}, 'Undo') : '');
    toastBox.hidden = false;
    toastTimer = setTimeout(() => toastBox.hidden = true, 6000);
  }

  const mine = () => prefs.get('name') ? {addedBy: prefs.get('name')} : {};
  // A title with onlyFor set shows only on phones using that name. It is hidden, not locked: both phones share one list.
  const me = () => (prefs.get('name') || '').trim(), same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const own = i => !!i.onlyFor && same(i.onlyFor, me());
  const sift = () => { items = all.filter(i => !i.onlyFor || own(i)); };
  function justMe() {
    const box = el('input', {type: 'checkbox', disabled: !me()});
    return {node: el('label', {className: 'just'}, me() ? 'Just for me' : 'Just for me (add your name in Settings first)', box), on: () => box.checked};
  }
  const landed = (r, only) => only ? `${r.title} is on the list, just for you` : `${r.title} is on the list`;
  const ticked = seen => seen ? {watched: true, watchedAt: now()} : {};
  const ctx = {
    root, toast, preview,
    find: id => items.find(i => i.id === id),
    search: async q => { if (!tmdb) throw Object.assign(new Error('no key'), {code: 'nokey'}); return tmdb.search(q); },
    // Returns a way to undo it.
    addFound(r, seen, only) {
      saw(r.id);
      const have = ctx.find(r.id), hidden = !have && all.find(i => i.id === r.id);
      let undo = () => store.remove(r.id);
      if (hidden) {  // the other person kept it to themselves, and now both want it
        store.patch(r.id, {onlyFor: null, watched: !!seen, watchedAt: seen ? now() : null});
        undo = () => store.patch(r.id, {onlyFor: hidden.onlyFor, watched: !!hidden.watched, watchedAt: hidden.watchedAt || null});
      } else if (!have) store.add({...r, ...mine(), ...(only ? {onlyFor: me()} : {}), addedAt: now(), ...ticked(seen)});
      else if (seen) store.patch(r.id, ticked(true));
      load(r);
      return undo;
    },
    addByHand(title, k) {
      const id = 'manual-' + crypto.randomUUID();
      saw(id);
      store.add({id, kind: k, title, ...mine(), addedAt: now()});
      kind = k; onlyMine = false; draw(); toast(landed({title}));
    }
  };

  const discover = createDiscover({root, today, now, find: ctx.find, open: preview, browse: async (want, page) => {
    if (!tmdb) throw Object.assign(new Error('no key'), {code: 'nokey'});
    return tmdb.browse(want, today(), page);
  }, fetchRows: async () => {
    if (!tmdb) throw Object.assign(new Error('no key'), {code: 'nokey'});
    return tmdb.discover(today(), seedsFor(items, today()));
  }});
  const popular = createPopular({services: subscriptions, prefs, today, now, find: ctx.find, open: preview, fetchFor: async name => {
    if (!tmdb) throw Object.assign(new Error('no key'), {code: 'nokey'});
    return tmdb.popularOn(name, today());
  }});
  // The YouTube tab is there only on a phone with a playlist saved in Settings.
  const playlist = () => prefs.get('youtube') || '';
  const videos = createVideos({playlist, now, fetchFor: async id => {
    if (!youtube) throw Object.assign(new Error('no key'), {code: 'nokey'});
    return youtube.videos(id);
  }});
  // A title from Discover, Popular or a search: what it is and where to watch it, before it goes on the list.
  // A search passes finish, which closes it once they decide, and the page behind moves to where the title landed.
  async function preview(r, finish) {
    const have = ctx.find(r.id), only = justMe(), leave = () => { d.close(); if (finish) { finish(); kind = r.kind; if (!only.on() && !(have && own(have))) onlyMine = false; draw(); } };  // the filter must not hide what they just added
    const add = seen => () => { const undo = ctx.addFound(r, seen, only.on()); leave(); toast(seen ? `${r.title} is in Watched` : landed(r, only.on()), undo); };
    const buttons = have && !have.watched ? [el('p', {className: 'note'}, 'Already on your list.')]
      : have ? [el('p', {className: 'note'}, 'You marked this watched.'), actions(el('button', {type: 'button', className: 'main', onclick: () => { leave(); setWatched(have, false); }}, 'Put back on the list'))]
      : [only.node, actions(el('button', {type: 'button', className: 'main', onclick: add(false)}, 'Add to our list'), el('button', {type: 'button', onclick: add(true)}, 'Seen it'))];
    const box = el('div', {className: 'fill'}, el('div', {className: 'hero'}), el('p', {className: 'note', role: 'status'}, 'Getting details…'), ...buttons), d = titlePage(r.title, box);
    let i = r;
    try { i = {...r, ...await tmdb.details(r.kind, r.tmdbId)}; } catch {}  // the buttons still work without details
    box.replaceChildren(about(i, ...buttons));
  }

  let line = Promise.resolve();
  const load = item => line = line.then(() => fetchDetails(item));  // one at a time, so a long list does not flood TMDB
  async function fetchDetails(item) {
    if (!tmdb) return;
    try { store.patch(item.id, {...await tmdb.details(item.kind, item.tmdbId), refreshedAt: now()}); }
    catch (e) { if (e.code === 'key') say('TMDB refused the key, so dates are not updating. Check it in Settings.'); }
  }
  async function refresh() {
    if (refreshed || !tmdb || !loaded) return;
    refreshed = true;
    for (const i of items.filter(i => i.tmdbId && (!i.watched || !i.refreshedAt) && (now() - (i.refreshedAt || 0) > DAY || !i.freeOn || i.buyable == null || !i.rentOn || !i.cast))) await load(i);
    refreshed = false;
  }
  function say(text) { notice.textContent = text; notice.hidden = !text; }

  function setWatched(i, watched) {
    store.patch(i.id, {watched, watchedAt: watched ? now() : null});
    toast(watched ? `${i.title} marked watched` : `${i.title} is back on the list`, () => store.patch(i.id, {watched: !watched, watchedAt: watched ? null : now()}));
  }
  function remove(i) { store.remove(i.id); toast(`${i.title} removed`, () => { saw(i.id); store.add(i); }); }

  // When the app is opened, say what the other person added since last time. Each phone remembers the titles it has seen, rather than a time,
  // so one that was added offline and arrived late still counts. One that arrives while the app is already in use waits for the next opening.
  const OPENING = 30000;
  let openedAt = now();
  function catchUp(whole) {
    if (!loaded) return;
    const before = prefs.get('seen'), seen = new Set(before || items.map(i => i.id));
    if (whole) { const here = new Set(all.map(i => i.id)); for (const id of seen) if (!here.has(id)) seen.delete(id); }  // one that is removed and added again is new again
    for (const i of items) if (i.watched || own(i) || (i.addedBy && same(i.addedBy, me()))) seen.add(i.id);
    if (!before || before.join() !== [...seen].join()) prefs.set('seen', [...seen]);
    const fresh = items.filter(i => !seen.has(i.id)).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    if (!fresh.length || document.hidden || now() - openedAt > OPENING || root.querySelector('dialog')) return;
    const names = [...new Set(fresh.map(i => i.addedBy || 'Someone'))], n = fresh.length;
    const d = sheet(root, names.length > 1 ? `${n} new on the list` : `${names[0]} added ${n === 1 ? 'a title' : n + ' titles'}`,
      ...names.map(name => el('div', {className: 'added'}, names.length > 1 ? el('h3', {}, 'Added by ' + name) : '', el('ul', {}, fresh.filter(i => (i.addedBy || 'Someone') === name).map(card)))),
      el('div', {}, el('button', {type: 'button', className: 'main', onclick: () => d.close()}, 'Got it')));
    d.addEventListener('close', () => saw(...fresh.map(i => i.id)));
  }
  const saw = (...ids) => { if (prefs.get('seen')) prefs.set('seen', [...new Set([...prefs.get('seen'), ...ids])]); };

  // Buttons in pairs, with the yellow one on the right, under a right thumb.
  const actions = (main, ...rest) => { const [left = '', ...more] = rest.filter(Boolean); return el('div', {className: 'actions'}, left, main, ...more); };
  const where = i => i.watchLink ? el('a', {href: i.watchLink, target: '_blank', rel: 'noopener'}, i.rentOn?.length || i.buyOn?.length ? 'See prices' : 'All ways to watch') : '';
  const trailer = i => el('a', {className: 'trailer', href: trailerUrl(i), target: '_blank', rel: 'noopener', 'aria-label': `${i.trailerKey ? 'Trailer' : 'Search for a trailer'}: ${i.title}`}, i.trailerKey ? 'Trailer' : 'Find trailer');
  const cost = i => costsExtra(i, today()) ? el('i', {className: 'cost', role: 'img', 'aria-label': 'Costs extra'}, '$') : '';
  // The trailer button in the list is a picture: play, or a magnifier when it opens a YouTube search.
  const play = i => { const a = trailer(i), pic = icon(i.trailerKey ? 'play' : 'find'); if (i.trailerKey) pic.classList.add('solid'); a.replaceChildren(pic); return a; };
  const card = i => {
    const full = look() === 'detailed', facts = [i.year, ...(i.genres || [])].filter(Boolean).join(' · ');
    return el('li', {className: 'card'}, el('button', {type: 'button', className: 'open', onclick: () => details(i)}, poster(i),
      el('span', {}, el('b', {}, i.title), full && facts ? el('small', {className: 'about'}, facts) : '', el('small', {}, cost(i), i.tmdbId && !i.refreshedAt ? 'Getting details…' : status(i, today()).label),
        i.onlyFor ? el('small', {className: 'mine'}, 'Just for you') : full && i.addedBy ? el('small', {}, 'Added by ' + i.addedBy) : '')), look() === 'posters' ? '' : play(i));
  };
  const cards = rows => el('ul', {className: {detailed: '', posters: 'shelf grid', compact: 'tight'}[look()]}, rows.map(card));

  // Each phone remembers which titles were still waiting, so it can say when one comes out.
  function drawNews() {
    if (!loaded) return;
    const waiting = new Set(prefs.get('waiting') || []), known = items.filter(i => !i.watched && (!i.tmdbId || i.refreshedAt));
    const out = known.filter(i => waiting.has(i.id) && status(i, today()).ready), before = waiting.size;
    for (const i of known) if (!status(i, today()).ready) waiting.add(i.id);
    if (waiting.size !== before) prefs.set('waiting', [...waiting]);
    news.hidden = !out.length;
    news.replaceChildren(el('h2', {}, 'Out now'), ...out.map(i => el('button', {type: 'button', onclick: () => details(i)}, el('b', {}, i.title), el('small', {}, status(i, today()).label))),
      el('button', {type: 'button', className: 'quiet', onclick: () => { const seen = new Set(out.map(i => i.id)); prefs.set('waiting', (prefs.get('waiting') || []).filter(id => !seen.has(id))); drawNews(); }}, 'Got it'));
  }

  function nameForm(done) {
    const field = el('input', {type: 'text', maxLength: 30, autocomplete: 'given-name', value: prefs.get('name') || '', placeholder: 'Your first name', 'aria-label': 'Your first name'});
    return el('form', {onsubmit: e => { e.preventDefault(); const was = me(); prefs.set('name', field.value.trim()); done(); renamed(was); keepAddress(); }}, field, el('button', {className: 'main'}, 'Save name'));
  }
  // Just for me titles go by name, so a new name would lose sight of them. Ask, in case this phone simply had the wrong name.
  function renamed(was) {
    sift(); draw();
    const left = was && me() && !same(was, me()) ? all.filter(i => i.onlyFor && same(i.onlyFor, was)) : [];
    if (!left.length) return;
    const n = left.length === 1 ? '1 title is' : `${left.length} titles are`;
    const d = sheet(root, 'Keep your own titles?', el('p', {}, `${n} marked just for ${was}. If that was you, move ${left.length === 1 ? 'it' : 'them'} to ${me()}.`), actions(
      el('button', {type: 'button', className: 'main', onclick: () => { left.forEach(i => store.patch(i.id, {onlyFor: me()})); d.close(); }}, 'Move to me'), el('button', {type: 'button', onclick: () => d.close()}, `Leave with ${was}`)));
  }
  function setOnly(i, on) {
    store.patch(i.id, {onlyFor: on ? me() : null});
    toast(on ? `${i.title} now shows only for you` : `${i.title} now shows for both of you`, () => store.patch(i.id, {onlyFor: on ? null : i.onlyFor}));
  }
  function askName() {
    if (prefs.get('name') !== null) return;
    const d = sheet(root, 'Who is this?', el('p', {}, 'Your name shows on the titles you add. Tap Done to skip.'), nameForm(() => d.close()));
    d.addEventListener('close', () => { if (prefs.get('name') === null) prefs.set('name', ''); setTimeout(welcome); });
  }

  function draw() {
    if (kind === 'youtube' && !playlist()) kind = 'movie';
    drawNews();
    const mineOnly = onlyMine && !!me(), a = arrange(mineOnly ? items.filter(own) : items, kind, today());
    if (LIST.includes(kind)) lastKind = kind;
    for (const [k, t] of tabs) t.setAttribute('aria-pressed', String(k === place()));
    for (const [k, t] of kinds) t.setAttribute('aria-pressed', String(k === kind));
    tabs.get('youtube').hidden = !playlist(); within.hidden = place() !== 'list';
    filter.hidden = !me(); filter.setAttribute('aria-pressed', String(mineOnly));
    pickButton.disabled = !shared().length;
    const other = {discover, popular, youtube: videos}[kind];
    pickButton.hidden = pills.hidden = !!other; tools.hidden = !!other || !loaded;
    for (const [k, b] of looks) b.setAttribute('aria-pressed', String(k === look()));
    const n = a.ready.length + a.theaters.length + a.soon.length; total.textContent = n === 1 ? '1 title' : `${n} titles`;
    if (!loaded) return list.replaceChildren(el('p', {className: 'empty'}, 'Opening your list…'));
    if (other) { if (other.node.parentNode !== list) list.replaceChildren(other.node); other.draw(); return; }
    const part = (title, rows, empty) => el('section', {}, el('h2', {}, title, el('span', {}, String(rows.length))), rows.length ? cards(rows) : el('p', {className: 'empty'}, empty));
    const what = kind === 'movie' ? 'movies' : 'shows';
    if (mineOnly && !Object.values(a).some(rows => rows.length)) return list.replaceChildren(el('p', {className: 'empty'}, `No ${what} are marked just for you. To mark one you added, open it and tap Just for me.`));
    list.replaceChildren(part('Ready to watch', a.ready, mineOnly ? `None of your own ${what} are ready yet.` : `No ${what} ready yet. Tap Add to find one.`), a.theaters.length ? part('In theaters now', a.theaters) : '', part('Coming soon', a.soon, mineOnly ? `None of your own ${what} are coming up.` : `No upcoming ${what}.`),
      a.watched.length ? el('details', {open: historyOpen, ontoggle: e => historyOpen = e.target.open}, el('summary', {}, `Watched (${a.watched.length})`), cards(a.watched)) : '',
      el('p', {className: 'credit'}, 'This product uses the TMDB API but is not endorsed or certified by TMDB. Streaming info by JustWatch.'));
  }

  // A title's page: a wide picture that plays the trailer, what it is, its buttons, then where to watch and who is in it.
  const length = m => m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`;
  const shape = i => i.kind === 'tv' ? i.seasons ? `${i.seasons} season${i.seasons === 1 ? '' : 's'}` : 'TV show' : i.minutes ? length(i.minutes) : 'Movie';
  const face = i => i.backdrop ? el('img', {src: 'https://image.tmdb.org/t/p/w780' + i.backdrop, alt: ''}) : i.poster ? el('img', {src: 'https://image.tmdb.org/t/p/w780' + i.poster, alt: ''}) : '';
  function hero(i) {
    const a = trailer(i), pic = icon(i.trailerKey ? 'play' : 'find');
    if (i.trailerKey) pic.classList.add('solid');
    a.classList.add('hero'); a.replaceChildren(face(i), el('span', {}, pic), el('b', {}, i.trailerKey ? 'Play trailer' : 'Find trailer'));
    return a;
  }
  // The data has store names but no prices, so the link under them goes to a page that has both. Before a release, a store may only be taking pre-orders.
  const storesFor = (i, ready) => [['Rent', tidyStores(i.rentOn)], [ready ? 'Buy' : 'Buy or pre-order', tidyStores(i.buyOn)]].filter(([, names]) => names.length);
  const lookUp = i => el('a', {href: 'https://www.justwatch.com/us/search?q=' + encodeURIComponent(i.title), target: '_blank', rel: 'noopener'}, 'Check JustWatch');
  function about(i, ...buttons) {
    const now = status(i, today()), next = i.nextEpisode, services = now.ready ? servicesFor(i) : [], stores = storesFor(i, now.ready), bare = now.ready && i.freeOn && !services.length && !stores.length, part = (name, ...rest) => el('section', {}, el('h3', {}, name), ...rest);
    return el('div', {className: 'detail'}, hero(i), el('p', {className: 'note'}, [i.year, i.rated, shape(i), i.genres?.join(', ')].filter(Boolean).join(' · ')), i.overview ? el('p', {}, i.overview) : '', ...buttons,
      part(now.ready ? 'Where to watch' : 'Release', services.length || (now.ready && stores.length) ? '' : el('p', {}, now.label), services.length && costsExtra(i, today()) ? el('p', {}, cost(i), ' Costs extra to watch') : '',
        services.length || i.watchLink ? el('div', {className: 'ways'}, services.map(s => el('span', {}, s)), stores.length ? '' : where(i)) : '',
        stores.length ? [el('dl', {className: 'stores'}, stores.map(([how, names]) => el('div', {}, el('dt', {}, how), el('dd', {}, names.join(', '))))), el('div', {className: 'ways'}, where(i))] : '',
        bare ? [el('p', {className: 'note'}, 'No places to watch it are listed yet. New releases can take a little while to show up.'), el('div', {className: 'ways'}, lookUp(i))] : ''),
      now.ready && next?.date > today() ? part('Next episode', el('p', {}, `Season ${next.season}, episode ${next.episode} on ${formatDate(next.date, today())}`)) : '',
      i.cast?.length ? part('Cast', el('ul', {className: 'cast'}, i.cast.map(c => el('li', {}, el('b', {}, c.name), c.as ? el('small', {}, c.as) : '')))) : '');
  }
  // A title's page covers the app, so it carries its own copy of the menu.
  function titlePage(title, ...body) {
    const d = page(root, title, ...body, el('footer', {}, el('nav', {'aria-label': 'Main menu'}, [...tabs].filter(([k]) => k !== 'youtube' || playlist()).map(([k, t]) => {
      const b = t.cloneNode(true);
      b.addEventListener('click', () => { root.querySelectorAll('dialog').forEach(x => x.close()); if (k !== place()) t.click(); });
      return b;
    }))));
    d.classList.add('titled');
    return d;
  }

  // again is set when the title came from Pick for us: {genre} it was picked from, or {} for no preference.
  function details(i, again) {
    const box = el('div', {className: 'fill'}), shut = f => () => { d.close(); f(); };
    // An empty circle and no yellow until it is watched, so the button does not read as already done.
    const paint = i => box.replaceChildren(about(i, i.watched ? el('p', {className: 'done'}, icon('check'), 'Watched') : '', actions(
      el('button', {type: 'button', onclick: shut(() => setWatched(i, !i.watched))}, i.watched ? 'Put back on the list' : [icon('ring'), 'Mark watched']),
      me() && (own(i) || (!i.onlyFor && i.addedBy && same(i.addedBy, me()))) ? el('button', {type: 'button', onclick: shut(() => setOnly(i, !i.onlyFor))}, i.onlyFor ? 'Show to both of us' : [icon('person'), 'Just for me']) : '')),
      el('section', {className: 'ours'}, el('h3', {}, 'On our list'), i.onlyFor || i.addedBy ? el('p', {}, i.onlyFor ? 'Who for' : 'Added by', el('span', {}, i.onlyFor ? 'Just for you' : i.addedBy)) : '',
        el('button', {type: 'button', className: 'danger', onclick: shut(() => remove(i))}, 'Remove from our list')));
    paint(i);
    const d = titlePage(i.title, again ? el('button', {type: 'button', className: 'another', onclick: shut(() => pick(again.genre, i.id))}, 'Pick another') : '', box);
    // Titles last looked up before the cast, wide pictures and stores were kept, such as watched ones, get them now.
    if (tmdb && i.tmdbId && (!i.cast || !i.rentOn)) tmdb.details(i.kind, i.tmdbId).then(x => { if (!x.cast) return; store.patch(i.id, {...x, refreshedAt: now()}); paint({...i, ...x}); }, () => {});
  }

  // Pick for us is for watching together, so it leaves out titles marked just for one person.
  const shared = () => arrange(items, kind, today()).ready.filter(i => !i.onlyFor);
  function mood() {
    const ready = shared(), count = new Map();
    for (const g of ready.flatMap(i => i.genres || [])) count.set(g, (count.get(g) || 0) + 1);
    if (ready.length < 2 || !count.size) return pick();
    const go = genre => () => { d.close(); pick(genre); };
    const d = sheet(root, 'What are you in the mood for?', el('div', {className: 'moods'}, el('button', {type: 'button', className: 'main', onclick: go()}, 'No preference'),
      [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([g, n]) => el('button', {type: 'button', onclick: go(g)}, g, el('small', {}, String(n))))));
  }

  async function pick(genre, not) {
    const ready = shared().filter(i => !genre || i.genres?.includes(genre)), others = ready.filter(i => i.id !== not), from = others.length ? others : ready;
    if (genre && not && !others.length) return mood();  // that was the only one, so offer the other genres
    if (!from.length || root.querySelector('dialog.spinning')) return;
    const won = from[Math.floor(random() * from.length)];
    // With one title there is nothing to spin through, and some people turn moving effects off on their phone.
    if (spinMs && ready.length > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches && !await spin(root, ready, won, spinMs)) return;
    details(ctx.find(won.id) || won, {genre});
  }

  const chips = () => el('div', {className: 'chips'}, SUBSCRIPTIONS.map(s => el('button', {type: 'button', 'aria-pressed': String(subscriptions().includes(s)), onclick: e => {
    const on = !subscriptions().includes(s), list = SUBSCRIPTIONS.filter(x => x === s ? on : subscriptions().includes(x));
    e.currentTarget.setAttribute('aria-pressed', String(on)); setSubscriptions(list); store.saveSettings({subscriptions: list}); draw();
  }}, s)));

  // A list started for friends asks its first person which services they pay for, once they have given a name.
  let fresh = false, asked = false;
  function welcome() {
    if (!fresh || asked || prefs.get('name') === null || root.querySelector('dialog')) return;
    asked = true;  // once is enough, even if an older copy of the settings arrives late
    const d = sheet(root, 'Which do you pay for?', el('p', {}, 'Tap your subscriptions. Anything not on these or a free service gets a green dollar sign. You can change this in Settings.'), chips(), el('div', {}, el('button', {type: 'button', className: 'main', onclick: () => d.close()}, 'Start our list')));
    d.addEventListener('close', () => store.saveSettings({setup: false}));
  }

  function friendsForm(made) {
    const name = el('input', {type: 'text', maxLength: 40, autocomplete: 'off', placeholder: 'Who is it for?', 'aria-label': 'Who is it for?'}), note = el('p', {className: 'note', role: 'status'}), list = el('ul', {className: 'friends'}), go = el('button', {className: 'main'}, 'Create their list');
    const send = i => async e => {
      const b = e.currentTarget, url = linkFor(i.code), text = 'Here is your own watchlist! Open this in Safari, tap Share, then Add to Home Screen:';
      try { if (navigator.share) await navigator.share({text, url}); else { await navigator.clipboard.writeText(url); b.textContent = 'Copied'; } }
      catch (x) { if (x.name !== 'AbortError') b.parentNode.after(el('li', {className: 'link'}, url)); }
    };
    const paint = () => list.replaceChildren(...made.map(i => el('li', {}, el('span', {}, i.who), el('button', {type: 'button', onclick: send(i)}, 'Send link'))));
    paint();
    return el('section', {}, el('p', {}, 'Start a separate, empty list for friends. Their app will not show your list, and yours will not show theirs. It uses your movie info key.'), list,
      el('form', {onsubmit: async e => {
        e.preventDefault();
        const who = name.value.trim(), code = newCode();
        if (!who) { note.textContent = 'Type a name first, so you know whose list it is.'; return; }
        go.disabled = true; note.textContent = 'Creating…';
        try { await store.startList(code, {...(key ? {tmdbKey: key} : {}), ...(saved.alertKey ? {alertKey: saved.alertKey} : {}), subscriptions: [], setup: true}, who); made.push({code, who}); name.value = ''; note.textContent = `Ready. Send ${who} the link.`; paint(); }
        catch { note.textContent = 'Could not create it. Check your connection and try again.'; }
        go.disabled = false;
      }}, name, go, note));
  }

  // The playlist is this phone's own. The key is shared by both, like the TMDB one, so the other person only needs a link.
  function youtubeForm(done) {
    const link = el('input', {type: 'text', inputMode: 'url', autocomplete: 'off', autocapitalize: 'none', spellcheck: false, value: playlist() && 'https://www.youtube.com/playlist?list=' + playlist(), placeholder: 'Paste your playlist link', 'aria-label': 'YouTube playlist link'});
    const secret = el('input', {type: 'password', autocomplete: 'off', placeholder: youtubeKey ? 'Key saved. Paste a new one to replace it' : 'Paste your YouTube key', 'aria-label': 'YouTube key'}), note = el('p', {className: 'note', role: 'alert', hidden: true});
    return el('section', {}, el('p', {}, 'Adds a YouTube tab on this phone with the videos in a playlist you made. Set the playlist to Unlisted. To take the tab away, clear the link and save.'),
      el('form', {onsubmit: e => {
        e.preventDefault();
        const text = link.value.trim(), want = text ? readPlaylist(text) : {id: ''}, v = secret.value.trim(), had = playlist();
        if (want.id == null) { note.textContent = want.closed ? 'YouTube does not let other apps read Watch Later, Liked videos or History. Use a playlist you made.' : 'That does not look like a playlist link. In YouTube, open the playlist, tap Share, then Copy link.'; note.hidden = false; return; }
        if (v) { store.saveSettings({youtubeKey: v}); useYoutubeKey(v); }
        prefs.set('youtube', want.id);
        if (want.id && want.id !== had) kind = 'youtube';
        done(); draw(); toast(want.id ? 'YouTube playlist saved' : had ? 'YouTube tab removed' : 'Saved');
      }}, link, secret, note, el('button', {className: 'main'}, 'Save YouTube')));
  }

  // Daily notifications. saved.alertKey appears once the daily check has run, so there is nothing to turn on before that.
  let saved = {};
  const savePhone = address => store.saveSettings({phones: {[alerts.id()]: address && {...address, name: me()}}});
  // The phone's address can change, and the daily check drops ones that stopped working, so put it right whenever the app is open.
  async function keepAddress() {
    if (!saved.alertKey || !alerts?.isOn()) return;
    try {
      const a = await alerts.address(saved.alertKey), had = saved.phones?.[alerts.id()];
      if (had?.endpoint !== a.endpoint || had?.keys?.auth !== a.keys.auth || had?.name !== me()) savePhone(a);
    } catch {}  // it is tried again next time
  }
  // No news normally means nothing came out, so say when it really means the check has stopped.
  const stopped = () => alerts?.isOn() && saved.alerts?.checked && daysUntil(saved.alerts.checked, today()) < -3;
  const STOPPED = 'The daily check for new titles has stopped, so no notifications are coming. It needs turning back on in GitHub.';
  function alertsForm() {
    const box = el('section'), note = el('p', {className: 'note', role: 'status'});
    const paint = () => {
      const on = alerts.isOn();
      box.replaceChildren(el('p', {}, 'Around 9 in the morning, on days when a title on your list comes out at home or in theaters, or reaches one of your subscriptions, or a show starts a new season. Only for this phone.'),
        alerts.able ? el('button', {type: 'button', 'aria-pressed': String(on), onclick: flip}, on ? 'Turn off' : 'Turn on') : el('p', {}, 'To use this on an iPhone, open Watchlist from its Home Screen icon.'), note);
      note.textContent = stopped() ? STOPPED : on ? 'On for this phone.' : '';
    };
    const flip = async e => {
      const b = e.currentTarget; b.disabled = true;
      if (alerts.isOn()) { await alerts.turnOff(); savePhone(null); return paint(); }
      try { savePhone(await alerts.turnOn(saved.alertKey)); paint(); }
      catch (x) { paint(); note.textContent = x.code === 'denied' ? 'Your phone is blocking them. Allow Watchlist in the iPhone’s Settings, under Notifications, then try again.' : 'Could not turn them on. Check your connection and try again.'; }
    };
    paint();
    return box;
  }

  function themePicker() {
    return el('section', {}, el('p', {}, 'Changes the look on this phone only.'), THEMES.map(([group, list]) => [el('h4', {}, group), el('div', {className: 'themes'}, list.map(([id, label]) =>
      el('button', {type: 'button', 'data-theme': id, 'aria-pressed': String(known(prefs.get('theme')) === id), onclick: e => {
        prefs.set('theme', id); applyTheme(id);
        for (const b of e.currentTarget.closest('section').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === e.currentTarget));
      }}, label)))]).flat());
  }
  const invitation = () => el('section', {}, el('p', {}, 'Anyone with this link can see and change your list, so send it only to someone who should share this list.'),
    el('button', {type: 'button', className: 'main', onclick: async e => { const b = e.currentTarget; try { await navigator.clipboard.writeText(invite); b.textContent = 'Copied'; } catch { b.after(el('p', {className: 'link'}, invite)); } }}, 'Copy invite link'));
  function movieKeyForm(done) {
    const field = el('input', {type: 'password', autocomplete: 'off', placeholder: key ? 'Saved. Paste a new one to replace it' : 'Paste your TMDB key', 'aria-label': 'TMDB key'});
    return el('section', {}, el('p', {}, 'A free TMDB key fills in posters, dates and trailers. Save it once and it works on both phones.'),
      el('form', {onsubmit: e => { e.preventDefault(); const v = field.value.trim(); if (v) { store.saveSettings({tmdbKey: v}); useKey(v); done(); } }}, field, el('button', {className: 'main'}, 'Save key')));
  }

  // A short menu that shows what each setting is now. Tapping one opens its own page, and Back returns here.
  function settings() {
    const menu = el('div', {className: 'menu'}); let made;
    const row = (art, name, now, body) => el('li', {}, el('button', {type: 'button', 'aria-label': `${name}, ${now}`, onclick: () => {
      const p = page(root, name, body(() => p.close()));
      p.addEventListener('close', paint);
    }}, icon(art), el('span', {}, el('b', {}, name), el('small', {}, now)), icon('next')));
    const group = (name, ...rows) => el('section', {}, el('h3', {}, name), el('ul', {}, rows));
    const theme = () => THEMES.flatMap(g => g[1]).find(t => t[0] === known(prefs.get('theme')))[1];
    const paint = () => menu.replaceChildren(
      group('This phone', row('person', 'Your name', me() || 'Not set', done => el('section', {}, el('p', {}, 'Shown on titles added from this phone.'), nameForm(done))),
        row('theme', 'Theme', theme(), themePicker),
        saved.alertKey && alerts ? row('bell', 'Notifications', stopped() ? 'The daily check has stopped' : alerts.isOn() ? 'On' : 'Off', alertsForm) : '',
        row('youtube', 'YouTube playlist', playlist() ? 'Showing in the YouTube tab' : 'Not set up', () => youtubeForm(() => root.querySelectorAll('dialog').forEach(x => x.close())))),
      group('Our list', row('card', 'Subscriptions', subscriptions().join(', ') || 'None picked', () => el('section', {}, el('p', {}, 'Tap the ones you pay for. Anything not on these or a free service gets a green dollar sign. Shared by both phones.'), chips())),
        invite ? row('link', 'Invite link', 'Share this list with someone', invitation) : '',
        row('key', 'Movie info key', key ? 'Saved' : 'Needed for posters and dates', movieKeyForm)),
      made ? group('Friends', row('people', 'Invite friends', made.length ? made.map(i => i.who).join(', ') : 'Start a separate list for them', () => friendsForm(made))) : '');
    paint();
    page(root, 'Settings', menu);
    if (linkFor) store.invites().then(x => { made = x; paint(); }, () => {});  // only the first list may start others, so elsewhere this is refused
  }

  function useKey(k) {
    if (k === key && tmdb) return;
    key = k || ''; tmdb = key ? makeTmdb(key) : null; say(''); refresh();
  }
  function useYoutubeKey(k) {
    if ((k || '') === youtubeKey) return;
    youtubeKey = k || ''; youtube = youtubeKey ? makeYoutube(youtubeKey) : null; videos.reset();
    if (kind === 'youtube') draw();
  }
  draw();
  askName();
  store.watchSettings(s => { saved = s; keepAddress(); setSubscriptions(s.subscriptions); draw(); useKey(s.tmdbKey); useYoutubeKey(s.youtubeKey); fresh = !!s.setup; welcome(); });
  store.subscribe((x, fromCache) => { all = x; sift(); loaded = loaded || !fromCache || x.length > 0; draw(); refresh(); catchUp(!fromCache); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { openedAt = now(); draw(); refresh(); catchUp(); } });
  setTimeout(() => { if (navigator.onLine && stopped()) say(STOPPED); }, 15000);  // by then the saved copy has caught up
  return {say};
}
