// The private list code. Anyone holding it can see and change the list.
const LETTERS = 'abcdefghijklmnopqrstuvwxyz234567';
export const makeCode = () => [...crypto.getRandomValues(new Uint8Array(24))].map(b => LETTERS[b % 32]).join('');
export const readCode = text => String(text || '').toLowerCase().match(/(?:^|[^a-z0-9])([a-z2-7]{24})(?![a-z0-9])/)?.[1] || null;
export const inviteLink = (base, code) => `${base.split('#')[0]}#${code}`;
