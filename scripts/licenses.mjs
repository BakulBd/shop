#!/usr/bin/env node
/**
 * Lists every production dependency and its licence.
 *
 * Run before a release so NOTICE stays honest: a transitive dependency can
 * change its licence in a patch bump, and nobody notices until it matters.
 *
 *   npm run licenses            print the list
 *   npm run licenses -- --check fail if anything is unlicensed or copyleft
 */
import { execFileSync } from 'node:child_process';

const C = { reset: '[0m', dim: '[2m', red: '[31m', bold: '[1m' };

/** Licences that would change this project's own obligations if they appeared. */
const COPYLEFT = /^(GPL|AGPL|LGPL|SSPL|EUPL|CDDL|MPL|OSL)/i;

let tree;
try {
  tree = JSON.parse(
    execFileSync('npm', ['ls', '--all', '--long', '--json', '--omit=dev'], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      // `npm ls` exits non-zero on peer-dependency warnings while still
      // producing perfectly good JSON on stdout.
      stdio: ['ignore', 'pipe', 'ignore'],
    }),
  );
} catch (error) {
  if (!error.stdout) {
    console.error('Could not read the dependency tree.');
    process.exit(1);
  }
  tree = JSON.parse(error.stdout);
}

const found = new Map();
(function walk(node) {
  for (const [name, meta] of Object.entries(node.dependencies ?? {})) {
    if (meta.version) found.set(`${name}@${meta.version}`, meta.license ?? 'UNKNOWN');
    walk(meta);
  }
})(tree);

const rows = [...found.entries()].sort(([a], [b]) => a.localeCompare(b));
const counts = new Map();
const flagged = [];

for (const [pkg, license] of rows) {
  const text = typeof license === 'string' ? license : (license?.type ?? 'UNKNOWN');
  counts.set(text, (counts.get(text) ?? 0) + 1);
  if (text === 'UNKNOWN' || COPYLEFT.test(text)) flagged.push([pkg, text]);
  console.log(`${pkg.padEnd(52)} ${text}`);
}

console.log(`\n${C.bold}${rows.length} production dependencies${C.reset}`);
for (const [license, count] of [...counts.entries()].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${String(count).padStart(4)}  ${license}`);
}

if (flagged.length) {
  console.log(`\n${C.red}Needs a human decision:${C.reset}`);
  for (const [pkg, license] of flagged) console.log(`  ${pkg} — ${license}`);
}

if (process.argv.includes('--check') && flagged.length) {
  console.log(
    `\n${C.dim}A copyleft or unlicensed dependency changes what this project may promise.${C.reset}`,
  );
  process.exit(1);
}
