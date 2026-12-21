// The list, kept in memory. cloud.js offers the same functions on the shared database.
export function memoryStore(items = [], settings = {}, friends = null) {
  const all = new Map(items.map(i => [i.id, i])), subs = new Set();
  const tell = () => subs.forEach(f => f([...all.values()]));
  return {
    subscribe(onItems) { subs.add(onItems); onItems([...all.values()]); return () => subs.delete(onItems); },
    add(item) { all.set(item.id, {...all.get(item.id), ...item}); tell(); },
    patch(id, fields) { if (all.has(id)) { all.set(id, {...all.get(id), ...fields}); tell(); } },
    remove(id) { all.delete(id); tell(); },
    watchSettings(f) { f(settings); return () => {}; },
    async invites() { if (!friends) throw Object.assign(new Error('no'), {code: 'permission-denied'}); return friends; },
    async startList(code, settings, who) { friends.push({code, who, at: 1, settings}); },
    saveSettings(s) { Object.assign(settings, s); }
  };
}
