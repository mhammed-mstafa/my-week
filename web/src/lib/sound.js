import { createSound } from '@/lib/legacy.js';

// The sound files are addressed relative to the page in production; under /v2 they live at the site root.
const rooted = url => (/^(https?:)?\//.test(url) ? url : '/' + url);
export const sound = createSound({ fetchFn: url => fetch(rooted(url)) });
addEventListener('pointerdown', sound.unlock, { once: true, capture: true });
