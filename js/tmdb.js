// Movie and TV details from TMDB, turned into the shape the list stores.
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
    poster: d.poster_path || null, overview: d.overview || '', trailerKey: pickTrailer(d.videos?.results),
    genres: (d.genres || []).slice(0, 2).map(g => g.name), services: names('flatrate', 'free', 'ads'), freeOn: names('free', 'ads'), rentable: !!p.rent?.length, buyable: !!p.buy?.length, watchLink: p.link || null  // buyable is only for the label: it can be a pre-order
  };
}

export function parseMovie(d) {
  const us = d.release_dates?.results?.find(r => r.iso_3166_1 === US)?.release_dates || [];
  const of = (...types) => earliest(us.filter(r => types.includes(r.type)).map(r => r.release_date));
  const homeDate = of(4, 5, 6);
  return {...shared(d, 'movie'), theaterDate: of(3) || of(2) || (homeDate ? null : day(d.release_date)), homeDate};
}

export function parseTv(d) {
  const n = d.next_episode_to_air;
  return {...shared(d, 'tv'), airDate: day(d.first_air_date), nextEpisode: n?.air_date ? {date: n.air_date, season: n.season_number, episode: n.episode_number} : null};
}

export function createTmdb(key, fetcher = (...a) => fetch(...a)) {
  const token = key.startsWith('eyJ');
  async function get(path, params) {
    const q = new URLSearchParams({language: 'en-US', ...params, ...(token ? {} : {api_key: key})});
    const r = await fetcher(`${API}${path}?${q}`, token ? {headers: {Authorization: 'Bearer ' + key}} : {});
    if (!r.ok) throw Object.assign(new Error('TMDB answered ' + r.status), {code: r.status === 401 ? 'key' : 'http'});
    return r.json();
  }
  return {
    async search(query) {
      const d = await get('/search/multi', {query, include_adult: 'false', region: US});
      return d.results.filter(r => r.media_type === 'movie' || r.media_type === 'tv').map(r => ({
        id: `${r.media_type}-${r.id}`, kind: r.media_type, tmdbId: r.id, title: r.title || r.name,
        year: (r.release_date || r.first_air_date || '').slice(0, 4), poster: r.poster_path || null
      }));
    },
    async details(kind, id) {
      const extra = kind === 'movie' ? 'videos,release_dates,watch/providers' : 'videos,watch/providers';
      const d = await get(`/${kind}/${id}`, {append_to_response: extra});
      return kind === 'movie' ? parseMovie(d) : parseTv(d);
    }
  };
}
