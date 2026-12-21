// Picks up new versions. A home screen app is usually paused rather than closed, so it has to ask for updates itself.
export function createUpdater({sw, reload, doc = document, online = () => navigator.onLine, patience = 15000}) {
  let reg = null, had = !!sw?.controller, due = false, done = false;
  const go = () => { if (!done) { done = true; reload(); } };
  const settle = () => { if (due && !doc.querySelector('dialog[open]')) go(); };  // never interrupt someone who is typing
  const check = () => reg?.update().catch(() => {});
  if (sw) {
    sw.register('sw.js').then(r => { reg = r; }, () => {});
    sw.addEventListener('controllerchange', () => { if (had) { due = true; settle(); } had = true; });
    doc.addEventListener('visibilitychange', () => { if (!doc.hidden) check(); });
    doc.addEventListener('close', () => setTimeout(settle), true);
  }
  return {
    // The refresh button: fetch the newest version if there is one, then start over. False means there is no connection.
    async refresh() {
      if (!online()) return false;
      await check();
      if (reg?.installing || reg?.waiting) await new Promise(r => { sw.addEventListener('controllerchange', r, {once: true}); setTimeout(r, patience); });
      go();
      return true;
    }
  };
}
