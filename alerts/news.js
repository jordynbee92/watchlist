// Decides what is worth a notification. Nothing here talks to the internet, so the tests can run it in a browser.
import {status, servicesFor, tidyServices, daysUntil, formatDate} from '../js/status.js';

const BACK_AFTER = 14;  // a title missing for less than this many days was a gap in the data, not a return
const RECENT = 30;      // a season or a theater date first listed long after the day is a late correction, not news

// The newest season with an episode out by today. TMDB can take a day to move an episode from next to last, and a show with
// a past first date has started even if neither is filled in.
function latestSeason({kind, lastEpisode: last, nextEpisode: next, airDate}, today) {
  if (kind !== 'tv') return null;
  const out = [last, next, airDate && {date: airDate, season: 1}].filter(e => e && e.date <= today);
  return out.sort((a, b) => b.season - a.season)[0] || null;
}

// item is the title as saved in the list, fresh is what TMDB says today, was is what this returned last time.
// services are the ones they pay for, and had the ones they paid for last time: ticking a new one in Settings is not news about every title on it.
export function check(item, fresh, was, {services, had = services, today}) {
  const s = status(fresh, today), here = s.ready ? tidyServices(fresh.services).filter(s => services.includes(s)) : [];
  const last = latestSeason(fresh, today), season = Math.max(was?.season || 0, last?.season || 0);
  const opens = fresh.kind === 'movie' && fresh.theaterDate, opened = !!opens && opens <= today;
  const hadOpened = was?.opened ?? (opened && opens < today);  // memories from before theaters were checked do not say
  const hadReady = was?.ready ?? (s.ready && s.sortDate !== today);
  const now = {on: here.length ? today : was?.on || null, season, ...(fresh.kind === 'movie' ? {opened: opened || hadOpened, ready: s.ready || hadReady} : {})};
  if (!was) return {now, news: null};  // the first look only learns how things stand
  if (last && season > (was.season || 0) && daysUntil(last.date, today) >= -RECENT) {
    const where = servicesFor(fresh)[0];
    return {now, news: {title: `${item.title} season ${season} is out`, body: where ? `On ${where}` : ''}};
  }
  const arrived = here.filter(s => had.includes(s)), away = !was.on || daysUntil(was.on, today) < -BACK_AFTER;
  if (arrived.length && away && !item.watched) return {now, news: {title: `${item.title} is now on ${arrived[0]}`, body: 'Ready to watch'}};
  // The same moment the app's Out now banner speaks up: watchable at home, even if only to rent or with no service listed yet.
  if (fresh.kind === 'movie' && s.ready && !hadReady && !item.watched) return {now, news: {title: `${item.title} is out`, body: s.label === 'Out now' ? 'Out to watch at home' : s.label}};
  if (s.inTheaters && !hadOpened && !item.watched && daysUntil(opens, today) >= -RECENT) return {now, news: {title: `${item.title} is in theaters`, body: opens === today ? 'Opens today' : `Opened ${formatDate(opens, today)}`}};
  return {now, news: null};
}

// Shows marked watched still count, for their next season. Watched movies have nothing left to say.
export const worthChecking = i => !!i.tmdbId && (i.kind === 'tv' || !i.watched);

const same = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();

// What to tell one phone about titles just added. tell holds the phone that added it, and addedBy the name: neither hears about its own.
export function addedMessage(id, phone, titles, today) {
  const theirs = titles.filter(i => i.tell !== id && !(i.addedBy && same(i.addedBy, phone.name)));
  if (!theirs.length) return null;
  const names = [...new Set(theirs.map(i => i.addedBy || 'Someone'))], who = names[0];
  const about = i => [i.kind === 'tv' ? 'TV show' : 'Movie', i.refreshedAt && status(i, today).label].filter(Boolean).join(' · ');
  if (theirs.length === 1) return {title: `${who} added ${theirs[0].title}`, body: about(theirs[0])};
  const shown = theirs.slice(0, 5).map(i => i.title);
  if (theirs.length > 5) shown.push(`and ${theirs.length - 5} more`);
  return {title: `${names.length === 1 ? who + ' added ' : ''}${theirs.length} titles${names.length === 1 ? '' : ' were added'}`, body: shown.join('\n')};
}

// One notification a day at most, however much came out. found is [{item, news}]; null means stay quiet.
export function messageFor(phone, found) {
  const mine = found.filter(({item}) => !item.onlyFor || same(item.onlyFor, phone.name)).map(f => f.news);
  if (mine.length < 2) return mine[0] || null;
  const shown = mine.slice(0, 5).map(n => n.title);
  if (mine.length > 5) shown.push(`and ${mine.length - 5} more`);
  return {title: `${mine.length} new things to watch`, body: shown.join('\n')};
}
