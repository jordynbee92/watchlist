// Decides what is ready to watch. Dates are 'YYYY-MM-DD' strings in the phone's own calendar day.
const HOME_FALLBACK_DAYS = 120;
const REISSUE_DAYS = 365;

export function localToday(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const utc = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const daysUntil = (date, today) => Math.round((utc(date) - utc(today)) / 864e5);

export function formatDate(date, today) {
  const o = {month: 'short', day: 'numeric', timeZone: 'UTC'};
  if (date.slice(0, 4) !== today.slice(0, 4)) o.year = 'numeric';
  return new Intl.DateTimeFormat('en-US', o).format(new Date(utc(date)));
}

export const addDays = (date, n) => new Date(utc(date) + n * 864e5).toISOString().slice(0, 10);

function countdown(date, today) {
  const n = daysUntil(date, today);
  return `${formatDate(date, today)} · ${n === 1 ? 'tomorrow' : n + ' days'}`;
}

// Subscriptions they can tick in Settings, by their tidied names, and the ones they had when this was built.
export const SUBSCRIPTIONS = ['Netflix', 'Hulu', 'Peacock', 'HBO Max', 'Disney+', 'Prime Video', 'Apple TV', 'Paramount+', 'Starz', 'AMC+', 'MGM+', 'Discovery+', 'MUBI', 'Crunchyroll', 'BritBox', 'YouTube TV', 'fuboTV', 'Philo'];
const FIRST = SUBSCRIPTIONS.slice(0, 7);
let mine = FIRST;
export const subscriptions = () => mine;
export const setSubscriptions = list => { mine = Array.isArray(list) ? list : FIRST; };

// TMDB lists the same service several ways: with ads, as an add-on channel, and so on.
export const tidyServices = (names = []) => [...new Set(names.map(n => n
  .replace(/^(.+?) (?:Amazon|Apple TV|Roku Premium) Channel$/i, '$1').replace(/ (?:Standard |Free )?with Ads$/i, '')
  .replace(/^Peacock Premium( Plus)?$/i, 'Peacock').replace(/^(Paramount|AMC|MGM|Disney|Discovery) ?(?:Plus\b.*|\+)$/i, '$1+').replace(/^BritBox$/i, 'BritBox').replace(/^Amazon Prime Video$/i, 'Prime Video')))];

// The stores to rent or buy from. Amazon and Apple keep their own names here, so they do not read as the subscriptions.
export const tidyStores = (names = []) => [...new Set(names.map(n => n.replace(/^Amazon Video$/i, 'Amazon').replace(/^Google Play Movies$/i, 'Google Play').replace(/^Fandango At Home$/i, 'Fandango at Home')))];

// Every service for a title: the ones they pay for first, then free ones, then the rest.
export function servicesFor(item) {
  const free = new Set(tidyServices(item.freeOn)), rank = s => mine.includes(s) ? 0 : free.has(s) ? 1 : 2;
  return tidyServices(item.services).sort((a, b) => rank(a) - rank(b));
}

// True when a title is out but would cost extra: not on their subscriptions and not free anywhere.
export function costsExtra(item, today) {
  if (item.watched || !item.freeOn || !status(item, today).ready) return false;  // freeOn is missing until TMDB has been asked
  return !item.freeOn.length && !tidyServices(item.services).some(s => mine.includes(s));
}

function whereToWatch(item) {
  const s = servicesFor(item);
  if (s.length) return s.slice(0, 2).join(', ') + (s.length > 2 ? ` +${s.length - 2}` : '');
  return item.rentable ? 'Rent or buy' : item.buyable ? 'Buy only' : 'Out now';
}

export function status(item, today) {
  if (item.kind === 'tv') return tvStatus(item, today);
  const {theaterDate: theater, homeDate: home} = item;
  const available = item.services?.length > 0 || item.rentable;
  const since = theater ? -daysUntil(theater, today) : -1;
  const homeAhead = home && home > today;
  if (available || (home && !homeAhead) || since >= (homeAhead ? REISSUE_DAYS : HOME_FALLBACK_DAYS))
    return {ready: true, label: whereToWatch(item), sortDate: home || theater || null};
  if (since >= 0) return {ready: false, inTheaters: true, label: 'In theaters now' + (homeAhead ? ` · home ${formatDate(home, today)}` : ''), sortDate: home || theater};
  if (theater && !(homeAhead && home < theater)) return {ready: false, label: 'In theaters ' + countdown(theater, today), sortDate: theater};
  if (homeAhead) return {ready: false, label: 'At home ' + countdown(home, today), sortDate: home};
  return {ready: false, label: 'No release date yet', sortDate: null};
}

function tvStatus(item, today) {
  const {airDate, nextEpisode: next} = item;
  if (airDate && airDate <= today) {
    const soon = next && next.date > today ? ` · S${next.season} E${next.episode} ${formatDate(next.date, today)}` : '';
    return {ready: true, label: whereToWatch(item) + soon, sortDate: airDate};
  }
  if (airDate) return {ready: false, label: 'Starts ' + countdown(airDate, today), sortDate: airDate};
  return {ready: false, label: 'No release date yet', sortDate: null};
}

// The day a title first came out anywhere in the US: theaters or home for a movie, first episode for a show.
const released = i => (i.kind === 'tv' ? i.airDate : [i.theaterDate, i.homeDate].filter(Boolean).sort()[0]) || '';
const newest = (a, b) => released(b).localeCompare(released(a)) || (b.addedAt || 0) - (a.addedAt || 0);

export function arrange(items, kind, today) {
  const out = {ready: [], theaters: [], soon: [], watched: []}, at = new Map();
  for (const i of items.filter(i => i.kind === kind)) {
    const s = status(i, today);
    at.set(i, s.sortDate || '9999');
    out[i.watched ? 'watched' : s.ready ? 'ready' : s.inTheaters ? 'theaters' : 'soon'].push(i);
  }
  out.ready.sort(newest);
  out.theaters.sort(newest);
  out.soon.sort((a, b) => at.get(a).localeCompare(at.get(b)));
  out.watched.sort((a, b) => (b.watchedAt || 0) - (a.watchedAt || 0) || newest(a, b));
  return out;
}
