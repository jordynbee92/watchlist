// Adding titles: search for one, or add it by hand.
import {el, poster, sheet} from './dom.js';

const KIND = {movie: 'Movie', tv: 'TV show'};
const problem = e => e?.code === 'key' ? 'TMDB refused the key. Check it in Settings.'
  : e?.code === 'nokey' ? 'Add your TMDB key in Settings to search. You can still add titles by hand.' : 'Could not reach the movie database. Check your connection.';

export function openAdd(ctx) {
  let turn = 0, timer;
  const input = el('input', {type: 'search', placeholder: 'Movie or TV show', autocomplete: 'off', enterKeyHint: 'search', 'aria-label': 'Movie or TV show', oninput: () => { clearTimeout(timer); timer = setTimeout(run, 300); }});
  const only = ctx.justMe(), results = el('ul', {className: 'results'}), note = el('p', {className: 'note', role: 'status'}), byHand = el('div', {className: 'byhand', hidden: true});
  const d = sheet(ctx.root, 'Add a title', el('form', {className: 'find', onsubmit: e => { e.preventDefault(); clearTimeout(timer); run(); }}, input, only.node), note, results, byHand);
  input.focus();

  async function run() {
    const q = input.value.trim(), mine = ++turn;
    byHand.hidden = !q;
    byHand.replaceChildren(el('span', {}, `Not here? Add “${q}” as a`), ...['movie', 'tv'].map(kind =>
      el('button', {type: 'button', onclick: () => { ctx.addByHand(q, kind, only.on()); d.close(); }}, KIND[kind])));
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
