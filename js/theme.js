// Color themes. The colors themselves are in style.css; index.html applies the saved one before the page is drawn.
export const THEMES = [
  ['Dark', [['plum', 'Plum'], ['black', 'Movie night'], ['midnight', 'Midnight'], ['forest', 'Forest']]],
  ['Light', [['paper', 'Paper'], ['rose', 'Rose'], ['sky', 'Sky'], ['mint', 'Mint']]]
];
const isLight = id => THEMES[1][1].some(t => t[0] === id);
export const known = id => THEMES.some(g => g[1].some(t => t[0] === id)) ? id : 'plum';

export function applyTheme(id, page = document) {
  const root = page.documentElement;
  root.dataset.theme = known(id);
  const set = (name, value) => page.querySelector(`meta[name="${name}"]`)?.setAttribute('content', value);
  set('theme-color', getComputedStyle(root).getPropertyValue('--bg').trim());
  set('color-scheme', isLight(id) ? 'light' : 'dark');
  set('apple-mobile-web-app-status-bar-style', isLight(id) ? 'default' : 'black');  // so the clock and battery stay readable
}
