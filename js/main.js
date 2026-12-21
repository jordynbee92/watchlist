import {firebase} from './config.js';
import {el} from './dom.js';
import {readCode, inviteLink} from './code.js';
import {startApp} from './app.js';
import {memoryStore} from './store.js';
import {createTmdb} from './tmdb.js';
import {createUpdater} from './update.js';
import {localToday} from './status.js';

const root = document.getElementById('app'), SAVED = 'watchlist-code';
const today = () => localToday();
const updater = createUpdater({sw: location.hostname !== 'localhost' ? navigator.serviceWorker : null, reload: () => location.reload()});
const refreshApp = updater.refresh;
const prefs = {  // kept on this phone only
  get: k => JSON.parse(localStorage.getItem('watchlist-' + k)),
  set: (k, v) => localStorage.setItem('watchlist-' + k, JSON.stringify(v))
};

async function open(code) {
  const before = localStorage.getItem(SAVED);
  localStorage.setItem(SAVED, code);
  if (readCode(location.hash) !== code) history.replaceState(null, '', '#' + code);  // so Add to Home Screen can carry it
  const {cloudStore} = await import('./cloud.js');
  let app, denied = false;
  const store = cloudStore(firebase, code, e => {
    if (e.code === 'permission-denied') { if (!denied) { denied = true; before && before !== code ? localStorage.setItem(SAVED, before) : localStorage.removeItem(SAVED); history.replaceState(null, '', location.pathname); join('That link does not match a list. Check it and try again.'); } }
    else app?.say('Having trouble syncing. Your list will catch up when the connection is back.');
  });
  app = startApp(root, {store, prefs, makeTmdb: createTmdb, today, refreshApp, invite: inviteLink(location.href, code)});
}

function join(message = '') {
  const field = el('input', {type: 'text', autocomplete: 'off', autocapitalize: 'none', spellcheck: false, placeholder: 'Invite link', 'aria-label': 'Invite link'}), note = el('p', {className: 'note', role: 'alert'}, message);
  root.replaceChildren(el('form', {className: 'join', onsubmit: e => { e.preventDefault(); const c = readCode(field.value); c ? location.replace('#' + c) || location.reload() : note.textContent = 'That does not look like an invite link.'; }},
    el('h1', {}, 'Our Watchlist'), el('p', {}, 'Paste your invite link once and this phone will remember it.'), field, note, el('button', {className: 'main'}, 'Open the list')));
}

const code = readCode(location.hash) || localStorage.getItem(SAVED);
if (!firebase) startApp(root, {store: memoryStore(), prefs, makeTmdb: createTmdb, today});
else if (code) open(code);
else join();
