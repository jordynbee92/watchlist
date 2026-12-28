// The daily check: look at every title, then tell each phone what is new. The log is public, so it only ever gets counts.
import {check, addedMessage, messageFor, worthChecking} from './news.js';
import {setSubscriptions, subscriptions} from '../js/status.js';

export const ZONE = 'America/Chicago', HOUR = 9;
const parts = d => Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone: ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'}).formatToParts(d).map(p => [p.type, p.value]));
export const dayThere = d => { const p = parts(d); return `${p.year}-${p.month}-${p.day}`; };
// GitHub can start hours late, so it is asked many times from early morning. Whichever run lands just before 9 waits for it, and earlier ones give up.
export const minutesToWait = d => { const p = parts(d); return Math.max(0, HOUR * 60 - (Number(p.hour) * 60 + Number(p.minute))); };
export const tooEarly = d => minutesToWait(d) > 35;

const memory = s => { try { return JSON.parse(s.alerts?.memory) || {}; } catch { return {}; } };
const phonesOf = s => Object.entries(s.phones || {}).filter(([, p]) => p?.endpoint);

// newKeys makes a key pair, and send(phone, message, keys) delivers one: 'gone' means that phone turned notifications off.
export async function run({first, lists, makeTmdb, newKeys, send, log, today, force = false, test = false, added = false}) {
  const home = await lists.settings(first);
  let keys = {publicKey: home.alertKey, privateKey: home.alerts?.privateKey};
  if (!keys.publicKey || !keys.privateKey) {
    keys = await newKeys();
    await lists.save(first, {alertKey: keys.publicKey, alerts: {...home.alerts, privateKey: keys.privateKey}});
    home.alertKey = keys.publicKey; home.alerts = {...home.alerts, privateKey: keys.privateKey};
    log('Made the sending key');
  }
  if (test) {
    let sent = 0;
    for (const [, p] of phonesOf(home)) if (await send(p, {title: 'Notifications are working', body: 'You will hear from Watchlist when something new is out.'}, keys) === 'sent') sent++;
    return log(`Test: sent to ${sent} of ${phonesOf(home).length} phones`);
  }
  await tellAdded();  // the daily check does this too, for anything added while a phone had no connection
  if (added) return;
  let failed = 0;
  const codes = [first, ...await lists.friends(first)];
  for (const [n, code] of codes.entries()) {
    try { await one(code, code === first ? home : await lists.settings(code), `List ${n + 1}`); }
    catch (e) {
      if (e.missing && code !== first) { log(`List ${n + 1}: no longer there`); continue; }  // a friend's list that was deleted
      failed++; log(`List ${n + 1}: ${e.message}`);
    }
  }
  if (failed) throw new Error(`${failed} of ${codes.length} lists could not be checked`);

  async function tellAdded() {
    const titles = [], gone = [];
    for (const i of (await lists.titles(first)).filter(i => i.tell)) {
      // Marked as told first, so that two runs at once cannot both send it.
      try { await lists.save(`${first}/titles/${i.id}`, {}, ['tell']); } catch (e) { if (e.missing) continue; throw e; }  // removed again meanwhile
      if (!i.onlyFor && !i.watched) titles.push(i);
    }
    let sent = 0, unsent = 0;
    for (const [id, p] of phonesOf(home)) {
      const message = addedMessage(id, p, titles, today);
      if (!message) continue;
      const how = await send(p, {...message, tag: 'added-' + titles[0].id}, keys);
      if (how === 'sent') sent++; else if (how === 'gone') { gone.push('phones.' + id); delete home.phones[id]; } else unsent++;
    }
    if (gone.length) await lists.save(first, {}, gone);
    log(`Added: ${titles.length} titles, ${sent} phones told${unsent ? `, ${unsent} could not be reached` : ''}`);
  }

  async function one(code, s, name) {
    if (s.alertKey !== keys.publicKey) await lists.save(code, {alertKey: keys.publicKey});  // this is what makes the button appear in the app
    if (s.alerts?.checked === today && !force) return log(`${name}: already checked today`);
    if (!s.tmdbKey) return log(`${name}: no movie info key`);
    setSubscriptions(s.subscriptions);
    const tmdb = makeTmdb(s.tmdbKey), before = memory(s), after = {}, found = [], services = subscriptions();
    const queue = (await lists.titles(code)).filter(worthChecking), total = queue.length;
    let missed = 0;
    const worker = async () => {
      for (let item; (item = queue.shift());) {
        const was = before.titles?.[item.id];
        try {
          const r = check(item, await tmdb.details(item.kind, item.tmdbId), was, {services, had: before.services, today});
          after[item.id] = r.now;
          if (r.news) found.push({item, news: r.news});
        } catch (e) {
          if (e.code === 'key') throw new Error('TMDB refused the key');
          missed++; if (was) after[item.id] = was;  // try again tomorrow
        }
      }
    };
    await Promise.all([1, 2, 3, 4].map(worker));
    if (total && missed === total) throw new Error('TMDB could not be reached');
    const gone = [];
    let sent = 0, unsent = 0;
    for (const [id, p] of phonesOf(s)) {
      const message = messageFor(p, found);
      if (!message) continue;
      const how = await send(p, message, keys);
      if (how === 'sent') sent++; else if (how === 'gone') gone.push('phones.' + id); else unsent++;
    }
    await lists.save(code, {alerts: {...(code === first ? {privateKey: keys.privateKey} : {}), checked: today, memory: JSON.stringify({services, titles: after})}}, gone);
    log(`${name}: ${total} titles checked, ${missed} skipped, ${found.length} new, ${sent} phones told${unsent ? `, ${unsent} could not be reached` : ''}${gone.length ? `, ${gone.length} removed` : ''}`);
  }
}
