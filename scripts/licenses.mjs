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

/**
 * Packages whose licence has been read and accepted, with the reason recorded
 * in NOTICE. `--check` reports these but does not fail on them — the gate
 * exists to catch something *new* arriving, not to stay red forever over a
 * decision that has already been made.
 *
 * Matched by name without the version, so a patch bump does not re-trigger it.
 * A major bump is worth re-reading anyway, which is why the version is printed.
 */
const REVIEWED = new Set([
  // Prebuilt libvips for Next.js image optimisation: unmodified, dynamically
  // loaded, not statically linked — the case the LGPL explicitly permits.
  '@img/sharp-libvips-linux-x64',
  '@img/sharp-libvips-linuxmusl-x64',
  '@img/sharp-libvips-darwin-arm64',
  '@img/sharp-libvips-darwin-x64',
  '@img/sharp-libvips-linux-arm',
  '@img/sharp-libvips-linux-arm64',
  '@img/sharp-libvips-linux-s390x',
  '@img/sharp-libvips-linuxmusl-arm64',
  '@img/sharp-libvips-win32-arm64',
  '@img/sharp-libvips-win32-ia32',
  '@img/sharp-libvips-win32-x64',
]);

/** Strips the trailing @version from a `name@1.2.3` key. */
function packageName(spec) {
  const at = spec.lastIndexOf('@');
  return at > 0 ? spec.slice(0, at) : spec;
}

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
const reviewed = [];

for (const [pkg, license] of rows) {
  const text = typeof license === 'string' ? license : (license?.type ?? 'UNKNOWN');
  counts.set(text, (counts.get(text) ?? 0) + 1);

  if (text === 'UNKNOWN' || COPYLEFT.test(text)) {
    (REVIEWED.has(packageName(pkg)) ? reviewed : flagged).push([pkg, text]);
  }
  console.log(`${pkg.padEnd(52)} ${text}`);
}

console.log(`\n${C.bold}${rows.length} production dependencies${C.reset}`);
for (const [license, count] of [...counts.entries()].sort((a, b) => b[1] - a[1])) {
  console.log(`  ${String(count).padStart(4)}  ${license}`);
}

if (reviewed.length) {
  console.log(`\n${C.dim}Reviewed and accepted — see NOTICE:${C.reset}`);
  for (const [pkg, license] of reviewed) console.log(`${C.dim}  ${pkg} — ${license}${C.reset}`);
}

if (flagged.length) {
  console.log(`\n${C.red}Needs a human decision:${C.reset}`);
  for (const [pkg, license] of flagged) console.log(`  ${pkg} — ${license}`);
}

if (process.argv.includes('--check') && flagged.length) {
  console.log(
    `\n${C.dim}A copyleft or unlicensed dependency changes what this project may promise.\n` +
      `Read it, then either replace it or add it to REVIEWED in this file and\n` +
      `record the reasoning in NOTICE.${C.reset}`,
  );
  process.exit(1);
}

if (process.argv.includes('--check')) {
  console.log(`\n${C.bold}No unreviewed copyleft or unlicensed dependencies.${C.reset}`);
}
