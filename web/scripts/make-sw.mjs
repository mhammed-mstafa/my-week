// After `vite build`: writes public/v2/sw.js with the list of files to keep and a version taken from their content.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = join(here, '../../public');
const out = join(publicDir, 'v2');

const walk = dir => readdirSync(dir).flatMap(f => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
const built = walk(out).filter(f => !f.endsWith('sw.js')).map(f => '/v2/' + relative(out, f).split('\\').join('/'));
const shared = ['/style.css', '/offline.css', '/admin.css', '/theme-init.js', '/icon.svg', '/icon-180.png', '/icon-192.png', '/icon-512.png',
  '/sounds/check.mp3', '/sounds/missed.mp3', '/sounds/celebrate.mp3',
  ...walk(join(publicDir, 'fonts')).map(f => '/fonts/' + relative(join(publicDir, 'fonts'), f).split('\\').join('/'))];
const precache = ['/v2/', ...built.filter(p => p !== '/v2/index.html'), ...shared].sort();

const hash = createHash('sha256');
for (const p of precache) {
  const file = p.startsWith('/v2/') ? join(out, p.slice(4)) : join(publicDir, p);
  try { hash.update(p).update(readFileSync(file)); } catch (_) { hash.update(p); }
}
try { hash.update(readFileSync(join(out, 'index.html'))); } catch (_) { /* no index */ }
const source = readFileSync(join(here, '../sw.template.js'), 'utf8')
  .replace('__VERSION__', hash.digest('hex').slice(0, 12))
  .replace('__PRECACHE__', JSON.stringify(precache, null, 2));
writeFileSync(join(out, 'sw.js'), source);
console.log(`v2 service worker: ${precache.length} files`);
