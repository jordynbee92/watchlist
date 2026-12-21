// The shared list on Firestore. Each title is its own document, so two people adding at once never clash.
import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import {initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, onSnapshot, setDoc, updateDoc, deleteDoc, disableNetwork, enableNetwork}
  from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';

export function cloudStore(config, code, onError) {
  const db = initializeFirestore(initializeApp(config), {localCache: persistentLocalCache({tabManager: persistentMultipleTabManager()})});
  const list = doc(db, 'lists', code), titles = collection(list, 'titles');
  // Writes wait on the phone while offline, so nothing here is awaited.
  const write = p => { p.catch(e => { if (e.code !== 'not-found') onError(e); }); };
  // A stalled connection looks the same as no news, so start a fresh one when the app is opened again and every minute while it is open.
  let busy = false;
  const reconnect = async () => {
    if (busy || document.hidden || !navigator.onLine) return;
    busy = true;
    try { await disableNetwork(db); } finally { await enableNetwork(db).catch(() => {}); busy = false; }
  };
  document.addEventListener('visibilitychange', reconnect);
  addEventListener('online', reconnect);
  setInterval(reconnect, 60000);
  return {
    reconnect,
    subscribe(f) {
      let first = true, confirmed = false;
      // Metadata changes are needed to learn that an empty list really is empty, but are otherwise noise.
      return onSnapshot(titles, {includeMetadataChanges: true}, s => {
        const news = first || s.docChanges().length > 0 || (!confirmed && !s.metadata.fromCache);
        first = false; confirmed = confirmed || !s.metadata.fromCache;
        if (news) f(s.docs.map(d => d.data()), s.metadata.fromCache);
      }, onError);
    },
    add: item => write(setDoc(doc(titles, item.id), item, {merge: true})),
    patch: (id, fields) => write(updateDoc(doc(titles, id), fields)),  // fails, on purpose, if the title was removed
    remove: id => write(deleteDoc(doc(titles, id))),
    watchSettings: f => onSnapshot(list, s => f(s.data() || {}), onError),
    saveSettings: s => write(setDoc(list, s, {merge: true}))
  };
}
