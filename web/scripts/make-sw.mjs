// After `vite build`: writes public/sw.js with the list of files to keep and a version taken from their content.
// The app lives at the site root now, so the worker is scoped to the whole site.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = join(here, '../../public');

const walk = dir => readdirSync(dir).flatMap(f => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
const url = f => '/' + relative(publicDir, f).split('\\').join('/');
const built = walk(join(publicDir, 'assets')).map(url);
const shared = ['/style.css', '/offline.css', '/theme-init.js', '/manifest.webmanifest', '/icon.svg', '/icon-180.png', '/icon-192.png', '/icon-512.png',
  '/sounds/check.mp3', '/sounds/missed.mp3', '/sounds/celebrate.mp3',
  ...walk(join(publicDir, 'fonts')).map(url)];
const precache = ['/', ...built, ...shared].sort();

const hash = createHash('sha256');
for (const p of precache) {
  try { hash.update(p).update(readFileSync(join(publicDir, p.slice(1)))); } catch (_) { hash.update(p); }
}
try { hash.update(readFileSync(join(publicDir, 'index.html'))); } catch (_) { /* no index */ }
const source = readFileSync(join(here, '../sw.template.js'), 'utf8')
  .replace('__VERSION__', hash.digest('hex').slice(0, 12))
  .replace('__PRECACHE__', JSON.stringify(precache, null, 2));
writeFileSync(join(publicDir, 'sw.js'), source);
console.log(`service worker: ${precache.length} files`);
