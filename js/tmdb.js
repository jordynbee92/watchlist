// Movie and TV details from TMDB, turned into the shape the list stores.
import {addDays, tidyServices} from './status.js';

const API = 'https://api.themoviedb.org/3';
const US = 'US';
const day = s => s ? s.slice(0, 10) : null;
const earliest = dates => dates.filter(Boolean).map(day).sort()[0] || null;

export function pickTrailer(videos = []) {
  const rank = v => (v.type === 'Trailer' ? 2 : 0) + (v.official ? 1 : 0);
  const good = videos.filter(v => v.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser'));
  good.sort((a, b) => rank(b) - rank(a) || String(b.published_at).localeCompare(String(a.published_at)));
  return good[0]?.key || null;
}

export function trailerUrl(item) {
  if (item.trailerKey) return 'https://www.youtube.com/watch?v=' + encodeURIComponent(item.trailerKey);
  const words = [item.title, item.year, item.kind === 'tv' ? 'TV show' : 'movie', 'trailer'].filter(Boolean).join(' ');
  return 'https://www.youtube.com/results?search_query=' + encodeURIComponent(words);
}

function shared(d, kind) {
  const p = d['watch/providers']?.results?.[US] || {};
  const names = (...lists) => [...new Set(lists.flatMap(l => p[l] || []).map(x => x.provider_name))];
  return {
    id: `${kind}-${d.id}`, kind, tmdbId: d.id, title: d.title || d.name, year: (d.release_date || d.first_air_date || '').slice(0, 4),
    poster: d.poster_path || null, backdrop: d.backdrop_path || null, cast: (d.credits?.cast || []).slice(0, 10).map(c => ({name: c.name, as: c.character || ''})), overview: d.overview || '', trailerKey: pickTrailer(d.videos?.results),
    genres: (d.genres || []).slice(0, 2).map(g => g.name), services: names('flatrate', 'free', 'ads'), freeOn: names('free', 'ads'), rentable: !!p.rent?.length, buyable: !!p.buy?.length, rentOn: names('rent'), buyOn: names('buy'), watchLink: p.link || null  // buyable is only for the label: it can be a pre-order
  };
}

export function parseMovie(d) {
  const us = d.release_dates?.results?.find(r => r.iso_3166_1 === US)?.release_dates || [];
  const of = (...types) => earliest(us.filter(r => types.includes(r.type)).map(r => r.release_date));
  const homeDate = of(4, 5, 6);
  const rated = us.filter(x => x.certification).sort((a, b) => (b.type === 3) - (a.type === 3))[0]?.certification || '';  // the wide release's rating, as an uncut home version can differ
  return {...shared(d, 'movie'), rated, minutes: d.runtime || null, theaterDate: of(3) || of(2) || (homeDate ? null : day(d.release_date)), homeDate};
}

export function parseTv(d) {
  const n = d.next_episode_to_air, l = d.last_episode_to_air;
  return {...shared(d, 'tv'), rated: d.content_ratings?.results?.find(x => x.iso_3166_1 === US)?.rating || '', seasons: d.number_of_seasons || null, airDate: day(d.first_air_date), nextEpisode: n?.air_date ? {date: n.air_date, season: n.season_number, episode: n.episode_number} : null,
    lastEpisode: l?.air_date ? {date: l.air_date, season: l.season_number, episode: l.episode_number} : null};
}

const brief = (r, kind) => ({
  id: `${kind}-${r.id}`, kind, tmdbId: r.id, title: r.title || r.name, year: (r.release_date || r.first_air_date || '').slice(0, 4), poster: r.poster_path || null
});
const NOT_STORIES = [10763, 10764, 10766, 10767];  // news, reality, soaps, talk shows
// What they can ask Discover for. TMDB has no TV genre for some of these, so those go by its keyword of the same name.
const byId = (...pairs) => pairs.map(([name, id]) => ({name, id})), byWord = (...names) => names.map(name => ({name, word: name.toLowerCase()}));
const inOrder = list => list.sort((a, b) => a.name.localeCompare(b.name));
const LISTS = {
  movie: inOrder([...byId(['Action', 28], ['Adventure', 12], ['Animation', 16], ['Comedy', 35], ['Crime', 80], ['Documentary', 99], ['Drama', 18], ['Family', 10751], ['Fantasy', 14], ['History', 36], ['Horror', 27],
    ['Music', 10402], ['Mystery', 9648], ['Romance', 10749], ['Science Fiction', 878], ['Thriller', 53], ['War', 10752], ['Western', 37]), ...byWord('Superhero')]),
  tv: inOrder([...byId(['Action & Adventure', 10759], ['Animation', 16], ['Comedy', 35], ['Crime', 80], ['Documentary', 99], ['Drama', 18], ['Family', 10751], ['Kids', 10762], ['Mystery', 9648], ['Reality', 10764],
    ['Sci-Fi & Fantasy', 10765], ['Soap', 10766], ['Talk Show', 10767], ['War & Politics', 10768], ['Western', 37]), ...byWord('Horror', 'Romance', 'Superhero', 'Thriller', 'True Crime')])
};
// TMDB lumps some TV genres together, so Action finds shows under Action & Adventure, and so on.
const LUMPED = {'Action': 'Action & Adventure', 'Adventure': 'Action & Adventure', 'Fantasy': 'Sci-Fi & Fantasy', 'Science Fiction': 'Sci-Fi & Fantasy', 'War': 'War & Politics'};
const tvLike = name => LISTS.tv.find(g => g.name === (LUMPED[name] || name));
// Animated films from these studios since 2000. The numbers are in each studio's address on themoviedb.org. Disney has two: its older films are under
// Walt Disney Feature Animation (171656). Plain Walt Disney Pictures (2) is left out, because it would bring in sequels made for video.
export const GEMS = {name: 'Animated Gems', movie: {id: 16, studios: '6125|171656|3|521|2251|11537', since: '2000-01-01'}};
export const GENRES = {
  movie: inOrder([GEMS, ...LISTS.movie.map(g => ({name: g.name, movie: g}))]), tv: LISTS.tv.map(g => ({name: g.name, tv: g})),
  any: inOrder([GEMS, ...LISTS.movie.map(g => ({name: g.name, movie: g, tv: tvLike(g.name)})), ...LISTS.tv.filter(g => !LISTS.movie.some(m => tvLike(m.name) === g)).map(g => ({name: g.name, tv: g}))])
};
const story = r => r.poster_path && !(r.genre_ids || []).some(g => NOT_STORIES.includes(g));
const dated = (r, kind) => ({...brief(r, kind), date: r.release_date || r.first_air_date || ''});

// Titles that several of theirs lead to come first, nudged by rating. Little-seen and poorly rated ones are left out.
export function rankPicks(lists) {
  const score = new Map(), of = new Map();
  for (const {kind, results} of lists) results.forEach((r, n) => {
    if (!story(r) || r.vote_count < 200 || r.vote_average < 6.5) return;
    const i = brief(r, kind);
    of.set(i.id, i); score.set(i.id, (score.get(i.id) || 0) + (20 - n) * r.vote_average / 10);
  });
  return [...of.values()].sort((a, b) => score.get(b.id) - score.get(a.id));
}

export function createTmdb(key, fetcher = (...a) => fetch(...a)) {
  const token = key.startsWith('eyJ');
  async function get(path, params) {
    const q = new URLSearchParams({language: 'en-US', ...params, ...(token ? {} : {api_key: key})});
    const r = await fetcher(`${API}${path}?${q}`, token ? {headers: {Authorization: 'Bearer ' + key}} : {});
    if (!r.ok) throw Object.assign(new Error('TMDB answered ' + r.status), {code: r.status === 401 ? 'key' : 'http'});
    return r.json();
  }
  const words = new Map();
  async function keyword(name) {
    for (let n = 1, pages = 1; !words.has(name) && n <= Math.min(pages, 5); n++) {  // the plain word can sit below longer ones like "folk horror"
      const d = await get('/search/keyword', {query: name, page: n}), hit = d.results.find(k => k.name.toLowerCase() === name);
      if (hit) words.set(name, hit.id);
      pages = d.total_pages || 1;
    }
    return words.get(name);
  }
  // TMDB's numbers for a service. One service can have several: with ads, as a channel inside another app, and so on.
  const known = {};
  async function idsFor(kind, service) {
    const all = known[kind] ||= (await get('/watch/providers/' + kind, {watch_region: US})).results;
    const name = p => tidyServices([p.provider_name])[0].replace(/^Apple TV(?:\+| Plus)$/i, 'Apple TV').replace(/^Max$/i, 'HBO Max').toLowerCase();
    return all.filter(p => name(p) === service.toLowerCase()).map(p => p.provider_id);
  }
  async function part(kind, soon, atHome, genre, today, page) {
    const field = kind === 'movie' ? 'primary_release_date' : 'first_air_date', q = {with_original_language: 'en', sort_by: 'popularity.desc', include_adult: 'false', page};
    if (soon) Object.assign(q, {[field + '.gte']: addDays(today, 1), [field + '.lte']: addDays(today, 365)}, kind === 'movie' ? {region: US, with_release_type: '2|3|4'} : {});
    else Object.assign(q, {[field + '.lte']: today, 'vote_count.gte': kind === 'movie' ? 100 : 10, 'vote_average.gte': 6}, atHome ? {watch_region: US, with_watch_monetization_types: 'flatrate|free|ads|rent|buy'} : {});
    if (genre?.studios) {  // everything they made, apart from shorts; films not out yet often have no length listed, and are announced years ahead
      q.with_companies = genre.studios;
      delete q['vote_average.gte']; delete q.region; delete q.with_release_type;
      if (soon) q[field + '.lte'] = addDays(today, 1095);
      else Object.assign(q, {[field + '.gte']: genre.since, 'vote_count.gte': 10, 'with_runtime.gte': 60});
    }
    if (genre?.id) q.with_genres = genre.id;
    if (genre?.word && !(q.with_keywords = await keyword(genre.word))) return {items: [], more: false};
    if (kind === 'tv' && !NOT_STORIES.includes(genre?.id)) q.without_genres = NOT_STORIES.join();
    const d = await get('/discover/' + kind, q);
    return {items: d.results.filter(r => r.poster_path).map(r => dated(r, kind)).filter(i => i.date && (i.date > today) === soon), more: page < d.total_pages};
  }
  return {
    async search(query) {
      const d = await get('/search/multi', {query, include_adult: 'false', region: US});
      return d.results.filter(r => r.media_type === 'movie' || r.media_type === 'tv').map(r => brief(r, r.media_type));
    },
    // Everything for the Discover tab. seeds are titles from their list to find similar ones for.
    async discover(today, seeds) {
      const popular = async kind => (await Promise.all([1, 2].map(page => get(`/trending/${kind}/week`, {page})))).flatMap(d => d.results)
        .filter(r => story(r) && r.original_language === 'en' && r.vote_count >= 12).map(r => dated(r, kind)).filter(i => i.date && i.date <= today);
      const soon = async (kind, field, extra) => (await get(`/discover/${kind}`, {[field + '.gte']: addDays(today, 1), [field + '.lte']: addDays(today, 240), with_original_language: 'en', sort_by: 'popularity.desc', include_adult: 'false', ...extra}))
        .results.filter(story).map(r => dated(r, kind)).filter(i => i.date > today);
      const similar = async () => {
        const lists = [], queue = [...seeds];
        const worker = async () => { for (let s; (s = queue.shift());) try { lists.push({kind: s.kind, results: (await get(`/${s.kind}/${s.tmdbId}/recommendations`)).results}); } catch (e) { if (e.code === 'key') throw e; } };
        await Promise.all([1, 2, 3, 4, 5, 6].map(worker));
        return rankPicks(lists);
      };
      const [forYou, movies, shows, soonMovies, soonShows] = await Promise.all([similar(), popular('movie'), popular('tv'),
        soon('movie', 'primary_release_date', {region: US, with_release_type: '2|3|4'}), soon('tv', 'first_air_date', {without_genres: NOT_STORIES.join()})]);
      return {forYou, movies, shows, soonMovies, soonShows};
    },
    // One page of titles they asked for: movies, shows or any; watchable at home now, not out yet, or any; in a genre or none.
    async browse({kind, when, genre}, today, page = 1) {
      const parts = (kind === 'any' ? ['movie', 'tv'] : [kind]).filter(k => !genre || genre[k]).flatMap(k => when === 'soon' ? [[k, true]] : when === 'now' ? [[k, false]] : [[k, false], [k, true]]);
      const lists = await Promise.all(parts.map(([k, soon]) => part(k, soon, when === 'now', genre?.[k], today, page)));
      const items = [];
      for (let n = 0; lists.some(l => n < l.items.length); n++) for (const l of lists) if (l.items[n]) items.push(l.items[n]);  // take turns, so no kind crowds out another
      return {items, more: lists.some(l => l.more)};
    },
    // The ten most popular movies and shows on one service, by TMDB's own score.
    async popularOn(service, today) {
      const top = async (kind, field, extra) => {
        const ids = await idsFor(kind, service);
        if (!ids.length) return [];
        const d = await get('/discover/' + kind, {watch_region: US, with_watch_providers: ids.join('|'), with_watch_monetization_types: 'flatrate|free|ads', [field + '.lte']: today, with_original_language: 'en', sort_by: 'popularity.desc', include_adult: 'false', ...extra});
        return d.results.filter(r => r.poster_path).slice(0, 10).map(r => ({...dated(r, kind), genres: (r.genre_ids || []).slice(0, 2).map(id => LISTS[kind].find(g => g.id === id)?.name).filter(Boolean)}));
      };
      const [movies, shows] = await Promise.all([top('movie', 'primary_release_date'), top('tv', 'first_air_date', {without_genres: NOT_STORIES.join()})]);
      return {movies, shows};
    },
    async details(kind, id) {
      const extra = kind === 'movie' ? 'videos,release_dates,watch/providers,credits' : 'videos,content_ratings,watch/providers,credits';
      const d = await get(`/${kind}/${id}`, {append_to_response: extra});
      return kind === 'movie' ? parseMovie(d) : parseTv(d);
    }
  };
}
