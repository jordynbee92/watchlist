// Adding titles: search for one, or paste the whole Notes list.
import {el, poster, sheet} from './dom.js';
import {parseNotes, exactMatch} from './importer.js';

const KIND = {movie: 'Movie', tv: 'TV show'};
const problem = e => e?.code === 'key' ? 'TMDB refused the key. Check it in Settings.'
  : e?.code === 'nokey' ? 'Add your TMDB key in Settings to search. You can still add titles by hand.' : 'Could not reach the movie database. Check your connection.';

export function openAdd(ctx) {
  let turn = 0, timer;
  const input = el('input', {type: 'search', placeholder: 'Movie or TV show', autocomplete: 'off', enterKeyHint: 'search', 'aria-label': 'Movie or TV show', oninput: () => { clearTimeout(timer); timer = setTimeout(run, 300); }});
  const only = ctx.justMe(), results = el('ul', {className: 'results'}), note = el('p', {className: 'note', role: 'status'}), byHand = el('div', {className: 'byhand', hidden: true});
  const d = sheet(ctx.root, 'Add a title', el('form', {className: 'find', onsubmit: e => { e.preventDefault(); clearTimeout(timer); run(); }}, input, only.node), note, results, byHand,
    el('button', {className: 'quiet', type: 'button', onclick: () => { d.close(); openImport(ctx); }}, 'Paste a list from Notes'));
  input.focus();

  async function run() {
    const q = input.value.trim(), mine = ++turn;
    byHand.hidden = !q;
    byHand.replaceChildren(el('span', {}, `Not here? Add “${q}” as a`), ...['movie', 'tv'].map(kind =>
      el('button', {type: 'button', onclick: () => { ctx.addByHand(q, kind, false, false, only.on()); d.close(); }}, KIND[kind])));
    if (!q) { results.replaceChildren(); note.textContent = ''; return; }
    try {
      const found = await ctx.search(q);
      if (mine !== turn) return;
      d.scrollTop = 0;  // the best match is first, so show it
      note.textContent = found.length ? '' : 'No matches.';
      results.replaceChildren(...found.map(r => {
        const have = ctx.find(r.id);
        return el('li', {}, el('button', {type: 'button', disabled: have && !have.watched, onclick: () => { ctx.addFound(r, false, false, only.on()); d.close(); }},
          poster(r, 'w92'), el('span', {}, el('b', {}, r.title), el('small', {}, [KIND[r.kind], r.year, have && (have.watched ? 'watched, tap to put back' : 'on the list')].filter(Boolean).join(' · ')))));
      }));
    } catch (e) {
      if (mine !== turn) return;
      results.replaceChildren(); note.textContent = problem(e);
    }
  }
}

export function openImport(ctx) {
  const box = el('textarea', {rows: 9, placeholder: 'Movies\nDune: Part Three\n\nTV Shows\nSeverance', 'aria-label': 'Your list'});
  const body = el('div', {}, el('p', {className: 'note'}, 'Copy your whole note and paste it here. Nothing is added until you check the matches.'), box,
    el('button', {className: 'main', type: 'button', onclick: match}, 'Find matches'));
  sheet(ctx.root, 'Paste a list', body);

  async function match() {
    const lines = parseNotes(box.value);
    if (!lines.length) return box.focus();
    const list = el('ul', {className: 'matches'}), go = el('button', {className: 'main', type: 'button', disabled: true, onclick: commit});
    const status = el('p', {className: 'note', role: 'status'});
    body.replaceChildren(status, list, go);
    const rows = lines.map(line => {
      const row = {line, pick: null, node: el('li', {}, el('b', {}, line.title), el('small', {}, 'Looking…'))};
      list.append(row.node); return row;
    });
    count();
    for (const [n, row] of rows.entries()) {
      if (!body.isConnected) return;
      status.textContent = `Looking up ${n + 1} of ${rows.length}`;
      let found = [], why = '';
      try { found = await ctx.search(row.line.title); } catch (e) { why = problem(e); }
      row.pick = exactMatch(row.line, found);
      const likely = [...found].sort((a, b) => (b.kind === row.line.kind) - (a.kind === row.line.kind)).slice(0, 4);
      const options = [...likely.map(r => ({text: `${r.title} (${[r.kind === 'tv' ? 'TV' : 'Movie', r.year].filter(Boolean).join(', ')})`, value: r})),
        ...(row.line.kind ? [row.line.kind] : ['movie', 'tv']).map(kind => ({text: `By hand as ${kind === 'tv' ? 'TV' : 'movie'}`, value: {hand: true, title: row.line.title, kind}})),
        {text: 'Skip', value: {skip: true}}];
      if (row.pick && !likely.includes(row.pick)) options.unshift({text: `${row.pick.title} (${row.pick.year})`, value: row.pick});
      const hint = el('small', {}, row.pick ? 'Matched' : why || (found.length ? 'Which one?' : 'No match found'));
      const chips = options.map(o => el('button', {type: 'button', 'aria-pressed': String(o.value === row.pick), onclick: e => {
        row.pick = o.value; hint.textContent = o.value.skip ? 'Skipped' : 'Chosen';
        for (const c of chips) c.setAttribute('aria-pressed', String(c === e.currentTarget));
        count();
      }}, o.text));
      row.node.replaceChildren(el('b', {}, row.line.title + (row.line.watched ? ' ✓ watched' : '')), hint, el('div', {className: 'chips'}, chips));
      count();
    }
    status.textContent = 'Check the matches, then add them.';

    function count() {
      const n = rows.filter(r => r.pick && !r.pick.skip && !r.done).length;
      go.textContent = n === 1 ? 'Add 1 title' : `Add ${n} titles`; go.disabled = !n;
    }
    function commit() {
      for (const r of rows.filter(r => r.pick && !r.done)) {
        if (!r.pick.skip) r.pick.hand ? ctx.addByHand(r.pick.title, r.pick.kind, true, r.line.watched) : ctx.addFound(r.pick, true, r.line.watched);
        r.done = true; r.node.remove();
      }
      const left = rows.filter(r => !r.done).length;
      count();
      if (left) status.textContent = `Added. ${left} still ${left === 1 ? 'needs' : 'need'} a choice.`;
      else { body.closest('dialog').close(); ctx.toast('Your list is in'); }
    }
  }
}
