// The Pick for us reel: posters race past, slow down, and stop on the title that was already picked.
import {el, poster, sheet} from './dom.js';

const STEP = 122, START = 3, STOP = 27, TILES = 31;
const LINES = ['Spinning the reel…', 'Dimming the lights…', 'Asking the popcorn…', 'Shuffling the posters…', 'Fighting over the remote…'];
const wait = ms => new Promise(r => setTimeout(r, ms));

// The posters in order: a shuffled loop of the pool, lined up so the winner sits where the reel stops.
export function reel(pool, winner, random = Math.random) {
  const others = pool.filter(i => i.id !== winner.id).map(i => [random(), i]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const loop = [winner, ...others], n = loop.length;
  return Array.from({length: TILES}, (_, k) => loop[(((k - STOP) % n) + n) % n]);
}

// Resolves true once it lands (or is skipped by a tap), false if the panel is closed first.
export function spin(root, pool, winner, ms) {
  return new Promise(resolve => {
    const strip = el('span', {className: 'strip'}, reel(pool, winner).map(i => { const p = poster(i); p.loading = 'eager'; return p; }));
    const caption = el('p', {className: 'landed', role: 'status'}, 'Tap the posters to skip');
    let skip; const skipped = new Promise(r => skip = r);
    const d = sheet(root, LINES[Math.floor(Math.random() * LINES.length)], el('button', {type: 'button', className: 'reel', 'aria-label': 'Skip the spin', onclick: () => skip()}, strip), caption);
    d.classList.add('spinning');
    d.addEventListener('close', () => { skip(); resolve(false); });
    const at = k => `translateX(${-(STEP * k + 55)}px)`;
    strip.style.transform = at(START);
    (async () => {
      const face = strip.children[STOP];
      if (face.decode) await Promise.race([face.decode().catch(() => {}), wait(600), skipped]);  // no blank winner
      const run = strip.animate([{transform: at(START)}, {transform: at(STOP)}], {duration: ms, easing: 'cubic-bezier(.15, .55, .12, 1)', fill: 'forwards'});
      await Promise.race([run.finished.catch(() => {}), wait(ms + 500), skipped]);
      run.cancel();
      strip.style.transform = at(STOP);
      if (!d.open) return;
      face.classList.add('winner');
      caption.textContent = winner.title;
      caption.classList.add('won');
      await wait(Math.min(ms / 3, 900));
      if (!d.open) return;
      resolve(true);
      d.close();
    })();
  });
}
