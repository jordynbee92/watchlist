// Color themes. The colors themselves are in style.css; index.html applies the saved one before the page is drawn.
export const THEMES = [
  ['Dark', [['plum', 'Plum'], ['black', 'Movie night'], ['midnight', 'Midnight'], ['forest', 'Forest']]],
  ['Light', [['white', 'White'], ['paper', 'Paper'], ['rose', 'Rose'], ['sky', 'Sky'], ['mint', 'Mint']]]
];
const isLight = id => THEMES[1][1].some(t => t[0] === id);
export const known = id => THEMES.some(g => g[1].some(t => t[0] === id)) ? id : 'white';

export function applyTheme(id, page = document) {
  const root = page.documentElement; id = known(id);
  root.dataset.theme = id;
  const set = (name, value) => page.querySelector(`meta[name="${name}"]`)?.setAttribute('content', value);
  set('theme-color', getComputedStyle(root).getPropertyValue('--top').trim());
  set('color-scheme', isLight(id) ? 'light' : 'dark');
}
