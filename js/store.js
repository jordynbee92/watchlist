// The list, kept in memory. cloud.js offers the same functions on the shared database.
export function memoryStore(items = [], settings = {}) {
  const all = new Map(items.map(i => [i.id, i])), subs = new Set();
  const tell = () => subs.forEach(f => f([...all.values()]));
  return {
    subscribe(onItems) { subs.add(onItems); onItems([...all.values()]); return () => subs.delete(onItems); },
    add(item) { all.set(item.id, {...all.get(item.id), ...item}); tell(); },
    patch(id, fields) { if (all.has(id)) { all.set(id, {...all.get(id), ...fields}); tell(); } },
    remove(id) { all.delete(id); tell(); },
    watchSettings(f) { f(settings); return () => {}; },
    saveSettings(s) { Object.assign(settings, s); }
  };
}
