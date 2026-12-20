// Builds the static site in public/ (what GitHub Pages and the Android shell serve).
//   node scripts/build.mjs         minified bundles + service worker
//   node scripts/build.mjs --dev   unminified, rebuilds on save, serves http://localhost:8000
import * as esbuild from 'esbuild';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const pub = join(root, 'public');
const dev = process.argv.includes('--dev');

const options = {
  entryPoints: { app: join(root, 'src/main.js'), demo: join(root, 'src/demo.js') },
  bundle: true, format: 'iife', target: 'es2020', minify: !dev,
  outdir: pub, logLevel: 'info',
};

if (dev) {
  rmSync(join(pub, 'sw.js'), { force: true }); // no offline cache while developing
  const ctx = await esbuild.context(options);
  await ctx.watch();
  await ctx.serve({ servedir: pub, port: 8000 });
  console.log('Serving http://localhost:8000 (solo practice: /demo.html). Reload the page after saving.');
} else {
  await esbuild.build(options);
  writeServiceWorker();
}

// The service worker caches every file in public/ so the installed app opens
// offline. Its version is a hash of those files, so each deploy that changes
// anything installs a fresh cache and drops the old one.
function writeServiceWorker() {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name !== 'sw.js' && !name.startsWith('.')) files.push(relative(pub, p));
    }
  };
  walk(pub);
  const hash = createHash('sha256');
  for (const f of files) hash.update(f).update(readFileSync(join(pub, f)));
  const version = hash.digest('hex').slice(0, 12);
  const sw = readFileSync(join(root, 'src/sw.js'), 'utf8')
    .replace('__VERSION__', version)
    .replace('__FILES__', JSON.stringify(['./', ...files]));
  writeFileSync(join(pub, 'sw.js'), sw);
  console.log(`  public/sw.js  (version ${version}, ${files.length + 1} files cached)`);
}
