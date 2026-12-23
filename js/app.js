// The watchlist screens.
import {el, icon, poster, sheet, page} from './dom.js';
import {arrange, status, servicesFor, costsExtra, SUBSCRIPTIONS, subscriptions, setSubscriptions, daysUntil, formatDate} from './status.js';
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
      store.add({id: 'manual-' + crypto.randomUUID(), kind: k, title, ...mine(), addedAt: now()});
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
    const body = el('div', {}, el('p', {className: 'note', role: 'status'}, 'Getting details…')), look = el('div');
    const d = page(root, r.title, body, ...have && !have.watched ? [el('p', {className: 'note'}, 'Already on your list.'), look]
      : have ? [el('p', {className: 'note'}, 'You marked this watched.'), look, actions(el('button', {type: 'button', className: 'main', onclick: () => { leave(); setWatched(have, false); }}, 'Put back on the list'))]
      : [only.node, actions(el('button', {type: 'button', className: 'main', onclick: add(false)}, 'Add to our list'), el('button', {type: 'button', onclick: add(true)}, 'Seen it')), look]);
    let i = r;
    try { i = {...r, ...await tmdb.details(r.kind, r.tmdbId)}; } catch {}  // the buttons still work without details
    body.replaceChildren(...about(i)); look.replaceChildren(actions(trailer(i), where(i)));
    if (!have) look.firstChild.classList.add('plain');  // Add to our list is the one yellow button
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
    for (const i of items.filter(i => i.tmdbId && (!i.watched || !i.refreshedAt) && (now() - (i.refreshedAt || 0) > DAY || !i.freeOn || i.buyable == null))) await load(i);
    refreshed = false;
  }
  function say(text) { notice.textContent = text; notice.hidden = !text; }

  function setWatched(i, watched) {
    store.patch(i.id, {watched, watchedAt: watched ? now() : null});
    toast(watched ? `${i.title} marked watched` : `${i.title} is back on the list`, () => store.patch(i.id, {watched: !watched, watchedAt: watched ? null : now()}));
  }
  function remove(i) { store.remove(i.id); toast(`${i.title} removed`, () => store.add(i)); }

  // Buttons in pairs, with the yellow one on the right, under a right thumb.
  const actions = (main, ...rest) => { const [left = '', ...more] = rest.filter(Boolean); return el('div', {className: 'actions'}, left, main, ...more); };
  const where = i => i.watchLink ? el('a', {href: i.watchLink, target: '_blank', rel: 'noopener'}, 'Where to watch') : '';
  const trailer = i => el('a', {className: 'trailer', href: trailerUrl(i), target: '_blank', rel: 'noopener', 'aria-label': `${i.trailerKey ? 'Trailer' : 'Search for a trailer'}: ${i.title}`}, i.trailerKey ? 'Trailer' : 'Find trailer');
  const tags = i => i.genres?.length ? el('span', {className: 'tags'}, i.genres.map(g => el('span', {}, g))) : '';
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

  // A title's page: what it is, then a line for each fact.
  function about(i) {
    const now = status(i, today()), next = i.nextEpisode, fact = (name, ...value) => el('div', {}, el('dt', {}, name), el('dd', {}, ...value));
    return [el('div', {className: 'detail'}, el('p', {className: 'note'}, [i.year, i.kind === 'tv' ? 'TV show' : 'Movie'].filter(Boolean).join(' · ')),
      el('div', {className: 'gist'}, poster(i, 'w342'), el('div', {}, tags(i), i.overview ? el('p', {}, i.overview) : '')),
      el('dl', {className: 'facts'}, now.ready ? fact('Watch on', i.services?.length ? servicesFor(i).join(', ') : now.label.split(' · ')[0]) : fact('Release', now.label),
        costsExtra(i, today()) ? fact('Price', cost(i), 'Costs extra to watch') : '',
        now.ready && next?.date > today() ? fact('Next', `Season ${next.season}, episode ${next.episode} on ${formatDate(next.date, today())}`) : '',
        i.onlyFor ? fact('Who for', 'Just for you') : i.addedBy ? fact('Added by', i.addedBy) : ''))];
  }

  // again is set when the title came from Pick for us: {genre} it was picked from, or {} for no preference.
  function details(i, again) {
    const d = page(root, i.title, ...about(i),
      actions(trailer(i), where(i),
        el('button', {type: 'button', onclick: () => { d.close(); setWatched(i, !i.watched); }}, i.watched ? 'Put back on the list' : 'Watched'),
        again ? el('button', {type: 'button', onclick: () => { d.close(); pick(again.genre, i.id); }}, 'Pick another') : '',
        me() && (own(i) || (!i.onlyFor && i.addedBy && same(i.addedBy, me()))) ? el('button', {type: 'button', onclick: () => { d.close(); setOnly(i, !i.onlyFor); }}, i.onlyFor ? 'Show to both of us' : 'Just for me') : '',
        el('button', {type: 'button', className: 'danger', onclick: () => { d.close(); remove(i); }}, 'Remove')));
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

  // Shown only where the database allows it, which is the first list.
  async function friends(box) {
    let made;
    try { made = await store.invites(); } catch { return; }
    const name = el('input', {type: 'text', maxLength: 40, autocomplete: 'off', placeholder: 'Who is it for?', 'aria-label': 'Who is it for?'}), note = el('p', {className: 'note', role: 'status'}), list = el('ul', {className: 'friends'}), go = el('button', {className: 'main'}, 'Create their list');
    const send = i => async e => {
      const b = e.currentTarget, url = linkFor(i.code), text = 'Here is your own watchlist! Open this in Safari, tap Share, then Add to Home Screen:';
      try { if (navigator.share) await navigator.share({text, url}); else { await navigator.clipboard.writeText(url); b.textContent = 'Copied'; } }
      catch (x) { if (x.name !== 'AbortError') b.parentNode.after(el('li', {className: 'link'}, url)); }
    };
    const paint = () => list.replaceChildren(...made.map(i => el('li', {}, el('span', {}, i.who), el('button', {type: 'button', onclick: send(i)}, 'Send link'))));
    paint();
    box.replaceChildren(el('h3', {}, 'Invite friends'), el('p', {}, 'Start a separate, empty list for friends. Their app will not show your list, and yours will not show theirs. It uses your movie info key.'), list,
      el('form', {onsubmit: async e => {
        e.preventDefault();
        const who = name.value.trim(), code = newCode();
        if (!who) { note.textContent = 'Type a name first, so you know whose list it is.'; return; }
        go.disabled = true; note.textContent = 'Creating…';
        try { await store.startList(code, {...(key ? {tmdbKey: key} : {}), ...(saved.alertKey ? {alertKey: saved.alertKey} : {}), subscriptions: [], setup: true}, who); made.push({code, who}); name.value = ''; note.textContent = `Ready. Send ${who} the link.`; paint(); }
        catch { note.textContent = 'Could not create it. Check your connection and try again.'; }
        go.disabled = false;
      }}, name, go, note));
    box.hidden = false;
  }

  // The playlist is this phone's own. The key is shared by both, like the TMDB one, so the other person only needs a link.
  function youtubeForm(done) {
    const link = el('input', {type: 'text', inputMode: 'url', autocomplete: 'off', autocapitalize: 'none', spellcheck: false, value: playlist() && 'https://www.youtube.com/playlist?list=' + playlist(), placeholder: 'Paste your playlist link', 'aria-label': 'YouTube playlist link'});
    const secret = el('input', {type: 'password', autocomplete: 'off', placeholder: youtubeKey ? 'Key saved. Paste a new one to replace it' : 'Paste your YouTube key', 'aria-label': 'YouTube key'}), note = el('p', {className: 'note', role: 'alert', hidden: true});
    return el('section', {}, el('h3', {}, 'YouTube playlist'), el('p', {}, 'Adds a YouTube tab on this phone with the videos in a playlist you made. Set the playlist to Unlisted. To take the tab away, clear the link and save.'),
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
      box.replaceChildren(el('h3', {}, 'Notifications'), el('p', {}, 'Around 9 in the morning, on days when a title on your list reaches one of your subscriptions or a show starts a new season. Only for this phone.'),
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

  function settings() {
    const others = el('section', {hidden: true});
    const naming = nameForm(() => { d.close(); toast('Name saved'); });
    const field = el('input', {type: 'password', autocomplete: 'off', placeholder: key ? 'Saved. Paste a new one to replace it' : 'Paste your TMDB key', 'aria-label': 'TMDB key'});
    const d = sheet(root, 'Settings',
      invite ? el('section', {}, el('h3', {}, 'Invite'), el('p', {}, 'Anyone with this link can see and change your list, so send it only to someone who should share this list.'),
        el('button', {type: 'button', onclick: async e => { const b = e.currentTarget; try { await navigator.clipboard.writeText(invite); b.textContent = 'Copied'; } catch { b.after(el('p', {className: 'link'}, invite)); } }}, 'Copy invite link')) : '',
      el('section', {}, el('h3', {}, 'Your name'), el('p', {}, 'Shown on titles added from this phone.'), naming),
      el('section', {}, el('h3', {}, 'Theme'), el('p', {}, 'Changes the look on this phone only.'), THEMES.map(([group, list]) => [el('h4', {}, group), el('div', {className: 'themes'}, list.map(([id, label]) =>
        el('button', {type: 'button', 'data-theme': id, 'aria-pressed': String(known(prefs.get('theme')) === id), onclick: e => {
          prefs.set('theme', id); applyTheme(id);
          for (const b of e.currentTarget.closest('section').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === e.currentTarget));
        }}, label)))]).flat()),
      el('section', {}, el('h3', {}, 'Your subscriptions'), el('p', {}, 'Tap the ones you pay for. Anything not on these or a free service gets a green dollar sign. Shared by both phones.'),
        chips()),
      el('section', {}, el('h3', {}, 'Movie info key'), el('p', {}, 'A free TMDB key fills in posters, dates and trailers. Save it once and it works on both phones.'),
        el('form', {onsubmit: e => { e.preventDefault(); const v = field.value.trim(); if (v) { store.saveSettings({tmdbKey: v}); useKey(v); d.close(); toast('Key saved'); } }}, field, el('button', {className: 'main'}, 'Save key'))),
      saved.alertKey && alerts ? alertsForm() : '', youtubeForm(() => d.close()), others);
    if (linkFor) friends(others);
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
  store.subscribe((x, fromCache) => { all = x; sift(); loaded = loaded || !fromCache || x.length > 0; draw(); refresh(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { draw(); refresh(); } });
  setTimeout(() => { if (navigator.onLine && stopped()) say(STOPPED); }, 15000);  // by then the saved copy has caught up
  return {say};
}
