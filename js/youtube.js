// The YouTube tab: the videos in one playlist, read with a key. YouTube lets no app read Watch Later, so it has to be a playlist they made.
import {el} from './dom.js';

const API = 'https://www.googleapis.com/youtube/v3/playlistItems', PAGES = 10, FRESH = 6e4;

// The playlist in a pasted link. Watch Later, Liked videos and History are {closed: true}: YouTube keeps those from every app.
export function readPlaylist(text) {
  const s = text.trim(), id = /[?&]list=([\w-]+)/.exec(s)?.[1] || (/^[\w-]+$/.test(s) ? s : '');
  if (['WL', 'LL', 'HL'].includes(id)) return {closed: true};
  return /^(PL|UU|FL|OL)[\w-]{10,}$/.test(id) ? {id} : {};
}

export function createYoutube(key, fetcher = (...a) => fetch(...a)) {
  async function get(params) {
    // The page sends no referrer, but a key limited to this website needs to see it. Only the site's address goes, never the list code.
    const r = await fetcher(`${API}?${new URLSearchParams({...params, key})}`, {referrerPolicy: 'origin'});
    if (r.ok) return r.json();
    const {error = {}} = await r.json().catch(() => ({})), why = [...(error.details || []), ...(error.errors || [])].map(x => x.reason);
    const is = (...names) => names.some(n => why.includes(n));
    throw Object.assign(new Error('YouTube answered ' + r.status), {code: is('API_KEY_INVALID', 'keyInvalid') ? 'key' : is('quotaExceeded', 'rateLimitExceeded', 'RATE_LIMIT_EXCEEDED') ? 'busy'
      : is('playlistNotFound', 'playlistItemsNotAccessible') || r.status === 404 ? 'playlist' : r.status === 403 ? 'blocked' : 'http'});
  }
  return {
    // Every video in it, the last one saved first. Videos that were deleted or made private are left out.
    async videos(playlistId) {
      const found = [];
      for (let n = 0, pageToken = ''; n < PAGES && (!n || pageToken); n++) {
        const d = await get({part: 'snippet', playlistId, maxResults: 50, ...(pageToken ? {pageToken} : {})});
        found.push(...d.items.map(i => i.snippet));
        pageToken = d.nextPageToken || '';
      }
      return found.filter(s => s.resourceId?.videoId && s.videoOwnerChannelTitle).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
        .map(s => ({id: s.resourceId.videoId, title: s.title, channel: s.videoOwnerChannelTitle, image: (s.thumbnails?.medium || s.thumbnails?.default)?.url || null}));
    }
  };
}

const PROBLEMS = {
  nokey: 'Add your YouTube key in Settings to see your videos.',
  key: 'YouTube refused the key. Check it in Settings.',
  blocked: 'This key is not allowed to read YouTube. Check that YouTube Data API v3 is turned on for it.',
  playlist: 'YouTube could not open this playlist. Check that it is set to Unlisted, not Private, and that the link in Settings is right.',
  busy: 'YouTube’s daily limit was reached. Try again tomorrow.'
};

// playlist gives the saved playlist's id, and fetchFor its videos.
export function createVideos({playlist, fetchFor, now}) {
  const note = el('p', {className: 'empty', role: 'status', hidden: true}), retry = el('button', {type: 'button', hidden: true, onclick: () => load()}, 'Try again'), list = el('ul', {className: 'videos'});
  const count = el('span'), all = el('a', {className: 'whole', target: '_blank', rel: 'noopener'}, 'Open playlist on YouTube');
  const node = el('section', {}, el('h2', {}, 'From YouTube', count), all, note, retry, list);
  const say = text => { note.textContent = text; note.hidden = !text; };
  let id = null, data = null, at = 0, run = 0, busy = false;

  const row = v => el('li', {}, el('a', {href: 'https://www.youtube.com/watch?v=' + encodeURIComponent(v.id), target: '_blank', rel: 'noopener'},
    v.image ? el('img', {src: v.image, alt: '', loading: 'lazy'}) : el('span', {className: 'noimage'}), el('span', {}, el('b', {}, v.title), el('small', {}, v.channel))));
  async function load() {
    const mine = ++run;
    busy = true; retry.hidden = true;
    if (!data) say('Looking…');
    try {
      const got = await fetchFor(id);
      if (mine !== run) return;  // the playlist or key changed meanwhile
      const changed = JSON.stringify(got) !== JSON.stringify(data);
      data = got; at = now(); say(got.length ? '' : 'Nothing here yet. Save a video to this playlist on YouTube and it will show up.');
      if (changed) { count.textContent = String(got.length); list.replaceChildren(...got.map(row)); }
    } catch (e) {
      if (mine !== run) return;
      at = now();
      if (!data || e.code === 'playlist') { clear(); say(PROBLEMS[e.code] || 'Could not load your videos. Check your connection.'); retry.hidden = false; }  // otherwise the ones already shown are better than nothing
    }
    busy = false;
  }
  function clear() { data = null; count.textContent = ''; list.replaceChildren(); }
  function reset() { run++; busy = false; id = null; clear(); say(''); retry.hidden = true; }
  function draw() {
    if (playlist() !== id) { reset(); id = playlist(); all.href = 'https://www.youtube.com/playlist?list=' + encodeURIComponent(id); }
    if (id && !busy && retry.hidden && !(data && now() - at < FRESH)) load();
  }
  return {node, draw, reset};
}
