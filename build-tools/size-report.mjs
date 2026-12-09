// Reports how much JavaScript each part of the built extension loads before
// it can run (the file itself plus every file it imports statically), and
// with --check fails when a part grows past its budget.
//
//   npm run size            build, then print the report
//   node build-tools/size-report.mjs --check   (CI, after a build)
//
// Pages loaded later (dashboard pages, the AI client) are not counted: they
// load only when opened. Sizes are in kB of 1000 bytes, like the build output.
import { readFileSync } from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? '.output/chrome-mv3');

/** First-load budgets in kB. Raise one only with a reason in the pull request. */
const BUDGETS = {
  'Page script (runs on question pages)': 75,
  'Popup': 460,
  'Dashboard (first page)': 500,
  'Background worker': 320,
};

const read = (rel) => readFileSync(path.join(OUT, rel));
const STATIC_IMPORT = /(?:^|[;}\s])(?:import|export)\s*(?:[\w$*{}\s,]*?from\s*)?["']([^"']+\.js)["']/g;

function closure(entries) {
  const seen = new Set();
  const queue = [...entries];
  while (queue.length) {
    const rel = queue.shift();
    if (seen.has(rel)) continue;
    seen.add(rel);
    const code = read(rel).toString('utf8');
    for (const m of code.matchAll(STATIC_IMPORT)) {
      queue.push(path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])));
    }
  }
  return [...seen];
}

function htmlScripts(rel) {
  const html = read(rel).toString('utf8');
  const urls = [...html.matchAll(/<script[^>]+src="([^"]+\.js)"/g), ...html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+\.js)"/g)];
  return urls.map((m) => m[1].replace(/^\//, ''));
}

const manifest = JSON.parse(read('manifest.json').toString('utf8'));
const tracker = manifest.content_scripts.flatMap((c) => c.js).filter((f) => f.includes('tracker'));
const parts = {
  'Page script (runs on question pages)': tracker,
  'Popup': htmlScripts(manifest.action.default_popup),
  'Dashboard (first page)': htmlScripts('dashboard.html'),
  'Background worker': [manifest.background.service_worker],
};

let over = 0;
const rows = Object.entries(parts).map(([name, entries]) => {
  const files = closure(entries);
  const kb = files.reduce((n, f) => n + read(f).length, 0) / 1000;
  const budget = BUDGETS[name];
  const ok = kb <= budget;
  if (!ok) over++;
  return { name, kb, budget, ok, files: files.length };
});

const pad = Math.max(...rows.map((r) => r.name.length));
console.log(`\nJavaScript loaded before each part can run (${path.relative(process.cwd(), OUT) || OUT})\n`);
for (const r of rows) {
  console.log(`  ${r.name.padEnd(pad)}  ${r.kb.toFixed(1).padStart(7)} kB  budget ${String(r.budget).padStart(4)} kB  ${r.ok ? 'ok' : 'OVER BUDGET'}  (${r.files} files)`);
}
console.log('');
if (process.argv.includes('--check') && over) {
  console.error(`${over} part(s) over budget. See build-tools/size-report.mjs.`);
  process.exit(1);
}
