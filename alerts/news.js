// Decides what is worth a notification. Nothing here talks to the internet, so the tests can run it in a browser.
import {status, servicesFor, tidyServices, daysUntil} from '../js/status.js';

const BACK_AFTER = 14;  // a title missing for less than this many days was a gap in the data, not a return
const RECENT = 30;      // a season that began being listed long after it aired is a late correction, not news

// item is the title as saved in the list, fresh is what TMDB says today, was is what this returned last time.
// services are the ones they pay for, and had the ones they paid for last time: ticking a new one in Settings is not news about every title on it.
export function check(item, fresh, was, {services, had = services, today}) {
  const here = status(fresh, today).ready ? tidyServices(fresh.services).filter(s => services.includes(s)) : [];
  const last = fresh.lastEpisode, season = Math.max(was?.season || 0, last?.season || 0);
  const now = {on: here.length ? today : was?.on || null, season};
  if (!was) return {now, news: null};  // the first look only learns how things stand
  if (last && season > (was.season || 0) && daysUntil(last.date, today) >= -RECENT) {
    const where = servicesFor(fresh)[0];
    return {now, news: {title: `${item.title} season ${season} is out`, body: where ? `On ${where}` : ''}};
  }
  const arrived = here.filter(s => had.includes(s)), away = !was.on || daysUntil(was.on, today) < -BACK_AFTER;
  if (arrived.length && away && !item.watched) return {now, news: {title: `${item.title} is now on ${arrived[0]}`, body: 'Ready to watch'}};
  return {now, news: null};
}

// Shows marked watched still count, for their next season. Watched movies have nothing left to say.
export const worthChecking = i => !!i.tmdbId && (i.kind === 'tv' || !i.watched);

// One notification a day at most, however much came out. found is [{item, news}]; null means stay quiet.
export function messageFor(phone, found) {
  const same = (a, b) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();
  const mine = found.filter(({item}) => !item.onlyFor || same(item.onlyFor, phone.name)).map(f => f.news);
  if (mine.length < 2) return mine[0] || null;
  const shown = mine.slice(0, 5).map(n => n.title);
  if (mine.length > 5) shown.push(`and ${mine.length - 5} more`);
  return {title: `${mine.length} new things to watch`, body: shown.join('\n')};
}
