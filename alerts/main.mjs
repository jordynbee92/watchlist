// Started by .github/workflows/alerts.yml every morning, and by added.yml when a phone adds a title. INVITE_LINK is a repository secret: the first list's invite link, or just its code.
import {sendNotification, generateVAPIDKeys} from 'web-push';
import {firebase} from '../js/config.js';
import {readCode} from '../js/code.js';
import {createTmdb} from '../js/tmdb.js';
import {createLists} from './lists.js';
import {run, dayThere, minutesToWait, tooEarly} from './run.js';

const SITE = 'https://jordynbee92.github.io/watchlist/';
const scheduled = process.env.EVENT === 'schedule', added = process.env.ADDED === 'true';
const SETTLE = 20000;  // time for the title to reach the database, for Undo, and for a few added in a row to share one notification

async function send(phone, message, keys) {
  try {
    await sendNotification({endpoint: phone.endpoint, keys: phone.keys}, JSON.stringify(message),
      {vapidDetails: {subject: SITE, ...keys}, TTL: 12 * 3600, urgency: 'normal', timeout: 20000});
    return 'sent';
  } catch (e) { return e.statusCode === 404 || e.statusCode === 410 ? 'gone' : 'failed'; }
}

if (scheduled && tooEarly(new Date())) {
  console.log('Too early');
  process.exit();
}
try {
  const first = readCode(process.env.INVITE_LINK || '');
  if (!first) throw new Error('The INVITE_LINK secret is missing or is not an invite link');
  if (scheduled) await new Promise(r => setTimeout(r, minutesToWait(new Date()) * 60000));
  if (added) await new Promise(r => setTimeout(r, SETTLE));
  await run({first, lists: createLists(firebase), makeTmdb: createTmdb, newKeys: () => generateVAPIDKeys(), send, log: console.log,
    today: dayThere(new Date()), force: !scheduled, added, test: process.env.TEST === 'true'});
} catch (e) {
  console.log('Stopped: ' + e.message);  // only the message: details could name a private list
  process.exitCode = 1;
}
