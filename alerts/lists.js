// Reads and writes the lists through Firestore's web address, with the same access a phone has.
const enc = v => v == null ? {nullValue: null} : typeof v === 'boolean' ? {booleanValue: v} : typeof v === 'number' ? (Number.isInteger(v) ? {integerValue: String(v)} : {doubleValue: v})
  : typeof v === 'string' ? {stringValue: v} : Array.isArray(v) ? {arrayValue: {values: v.map(enc)}} : {mapValue: {fields: encode(v)}};
const encode = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const dec = v => 'integerValue' in v ? Number(v.integerValue) : 'mapValue' in v ? decode(v.mapValue.fields) : 'arrayValue' in v ? (v.arrayValue.values || []).map(dec) : Object.values(v)[0];
const decode = (f = {}) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, dec(v)]));

export function createLists({projectId, apiKey}, fetcher = (...a) => fetch(...a)) {
  const base = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/lists/`;
  async function call(path, params, options) {
    const r = await fetcher(`${base}${path}?${new URLSearchParams([['key', apiKey], ...params])}`, options);
    if (!r.ok) throw Object.assign(new Error('The database answered ' + r.status), {missing: r.status === 403 || r.status === 404});  // never the address: it holds the list code
    return r.json();
  }
  async function all(path) {
    const found = [];
    for (let token = '', n = 0; !n++ || token;) {
      const d = await call(path, [['pageSize', '300'], ...(token ? [['pageToken', token]] : [])]);
      found.push(...(d.documents || []).map(x => ({code: x.name.split('/').pop(), data: decode(x.fields)})));
      token = d.nextPageToken || '';
    }
    return found;
  }
  return {
    settings: async code => decode((await call(code, [])).fields),
    titles: async code => (await all(code + '/titles')).map(d => d.data),
    friends: async code => (await all(code + '/invites')).map(d => d.code),
    // Changes only the named fields, so nothing a phone saves meanwhile is lost. Names in gone are deleted.
    save: (code, fields, gone = []) => call(code, [...[...Object.keys(fields), ...gone].map(f => ['updateMask.fieldPaths', f]), ['currentDocument.exists', 'true']],
      {method: 'PATCH', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({fields: encode(fields)})})
  };
}
