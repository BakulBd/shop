#!/usr/bin/env node
/**
 * Bazario — migration runner.
 *
 * Applies supabase/migrations/*.sql to a Supabase project over a direct
 * Postgres connection, tracking what has already run in `_bazario_migrations`
 * so it is safe to re-run. Use this when you do not want the Supabase CLI.
 *
 *   npm run db:migrate              apply pending migrations
 *   npm run db:migrate -- --seed    also apply supabase/seed.sql
 *   npm run db:migrate -- --demo    also apply supabase/seed_demo.sql
 *   npm run db:migrate -- --status  show what has run, change nothing
 *
 * Credentials come from .env.local:
 *   SUPABASE_PROJECT_REF, SUPABASE_DB_PASSWORD, SUPABASE_REGION
 */
import pg from 'pg';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS = path.join(ROOT, 'supabase', 'migrations');

const C = {
  reset: '[0m',
  dim: '[2m',
  green: '[32m',
  red: '[31m',
  yellow: '[33m',
  cyan: '[36m',
  bold: '[1m',
};

/* --- tiny .env.local reader (no dependency needed) ----------------------- */
function loadEnv() {
  for (const file of ['.env.local', '.env']) {
    const p = path.join(ROOT, file);
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      const [, key, rawValue] = m;
      if (process.env[key] !== undefined) continue;
      let value = rawValue.trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      process.env[key] = value;
    }
  }
}

async function connect() {
  const ref = process.env.SUPABASE_PROJECT_REF;
  const password = process.env.SUPABASE_DB_PASSWORD;
  const region = process.env.SUPABASE_REGION || 'us-east-1';

  if (!ref || !password) {
    throw new Error(
      'Set SUPABASE_PROJECT_REF and SUPABASE_DB_PASSWORD in .env.local before running migrations.',
    );
  }

  // Session poolers first (IPv4-friendly), then the direct host.
  const candidates = [
    { host: `aws-0-${region}.pooler.supabase.com`, port: 5432, user: `postgres.${ref}` },
    { host: `aws-1-${region}.pooler.supabase.com`, port: 5432, user: `postgres.${ref}` },
    { host: `db.${ref}.supabase.co`, port: 5432, user: 'postgres' },
  ];

  let lastError;
  for (const c of candidates) {
    const client = new pg.Client({
      ...c,
      password,
      database: 'postgres',
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 15000,
      statement_timeout: 300000,
      application_name: 'bazario-migrate',
    });
    try {
      await client.connect();
      console.log(`${C.dim}connected via ${c.host}${C.reset}`);
      return client;
    } catch (e) {
      lastError = e;
      try {
        await client.end();
      } catch {
        /* already closed */
      }
    }
  }
  throw new Error(`Could not connect to Postgres: ${lastError?.message}`);
}

const checksum = (sql) => createHash('sha256').update(sql).digest('hex').slice(0, 16);

async function main() {
  loadEnv();
  const args = process.argv.slice(2);
  const wantSeed = args.includes('--seed') || args.includes('--demo');
  const wantDemo = args.includes('--demo');
  const statusOnly = args.includes('--status');

  const client = await connect();

  await client.query(`
    create table if not exists public._bazario_migrations (
      name text primary key,
      checksum text not null,
      applied_at timestamptz not null default now()
    );
  `);

  const applied = new Map(
    (await client.query('select name, checksum from public._bazario_migrations')).rows.map((r) => [
      r.name,
      r.checksum,
    ]),
  );

  const files = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  if (statusOnly) {
    console.log(`\n${C.bold}Migration status${C.reset}\n`);
    for (const f of files) {
      const sql = readFileSync(path.join(MIGRATIONS, f), 'utf8');
      const state = !applied.has(f)
        ? `${C.yellow}pending${C.reset}`
        : applied.get(f) === checksum(sql)
          ? `${C.green}applied${C.reset}`
          : `${C.red}applied (file changed since)${C.reset}`;
      console.log(`  ${state.padEnd(30)} ${f}`);
    }
    await client.end();
    return;
  }

  console.log(`\n${C.bold}Applying migrations${C.reset}\n`);
  let ran = 0;

  for (const f of files) {
    const sql = readFileSync(path.join(MIGRATIONS, f), 'utf8');
    const sum = checksum(sql);

    if (applied.get(f) === sum) {
      console.log(`  ${C.dim}skip    ${f}${C.reset}`);
      continue;
    }

    const started = Date.now();
    try {
      // Each migration is one transaction: it applies completely or not at all.
      await client.query('begin');
      await client.query(sql);
      await client.query(
        `insert into public._bazario_migrations (name, checksum) values ($1, $2)
         on conflict (name) do update set checksum = excluded.checksum, applied_at = now()`,
        [f, sum],
      );
      await client.query('commit');
      ran++;
      console.log(`  ${C.green}ok${C.reset}      ${f} ${C.dim}(${Date.now() - started}ms)${C.reset}`);
    } catch (e) {
      await client.query('rollback').catch(() => {});
      console.error(`  ${C.red}failed${C.reset}  ${f}\n          ${e.message}`);
      if (e.position) {
        const pos = Number(e.position);
        console.error(
          `          near: ${JSON.stringify(sql.slice(Math.max(0, pos - 140), pos + 100))}`,
        );
      }
      await client.end();
      process.exit(1);
    }
  }

  console.log(`\n  ${ran} migration(s) applied, ${files.length - ran} already up to date.`);

  if (wantSeed) {
    console.log(`\n${C.bold}Seeding${C.reset}\n`);
    const seed = path.join(ROOT, 'supabase', 'seed.sql');
    await client.query(readFileSync(seed, 'utf8'));
    console.log(`  ${C.green}ok${C.reset}      seed.sql ${C.dim}(categories, banners)${C.reset}`);

    if (wantDemo) {
      // Demo accounts get a freshly generated password, printed once, so a
      // publicly reachable deployment never ships with known credentials.
      const demoPassword = process.env.DEMO_PASSWORD || `Bz-${randomBytes(9).toString('base64url')}`;
      await client.query("select set_config('bazario.demo_password', $1, false)", [demoPassword]);
      await client.query(readFileSync(path.join(ROOT, 'supabase', 'seed_demo.sql'), 'utf8'));
      console.log(`  ${C.green}ok${C.reset}      seed_demo.sql ${C.dim}(shops, products, reviews)${C.reset}`);
      console.log(
        `\n  ${C.yellow}Demo accounts (development only — delete before launch):${C.reset}\n` +
          `    admin@bazario.test      super admin\n` +
          `    moderator@bazario.test  admin, limited permissions\n` +
          `    vendor1@bazario.test    vendor — Lumen Audio\n` +
          `    vendor2@bazario.test    vendor — Thread & Grain\n` +
          `    vendor3@bazario.test    vendor — Verde Home\n` +
          `    customer@bazario.test   customer\n\n` +
          `    ${C.bold}password: ${demoPassword}${C.reset}\n` +
          `    ${C.dim}Shown once. Remove them later with: npm run db:demo:remove${C.reset}`,
      );
    }
  }

  const health = await client.query(`
    select
      (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname='public' and c.relkind='r') as tables,
      (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname='public' and c.relkind='r' and c.relrowsecurity) as rls_tables,
      (select count(*) from pg_policies where schemaname='public') as policies,
      (select count(*) from pg_indexes where schemaname='public') as indexes,
      (select count(*) from storage.buckets) as buckets
  `);
  const h = health.rows[0];
  console.log(
    `\n${C.bold}Schema${C.reset}\n` +
      `  tables            ${h.tables}\n` +
      `  RLS enabled       ${h.rls_tables}/${h.tables}${h.rls_tables === h.tables ? ` ${C.green}✓${C.reset}` : ` ${C.red}← gap${C.reset}`}\n` +
      `  policies          ${h.policies}\n` +
      `  indexes           ${h.indexes}\n` +
      `  storage buckets   ${h.buckets}\n`,
  );

  await client.end();
}

main().catch((e) => {
  console.error(`\n${C.red}${e.message}${C.reset}\n`);
  process.exit(1);
});
