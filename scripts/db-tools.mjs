#!/usr/bin/env node
/**
 * Bazario — operator toolbox.
 *
 *   npm run db:promote -- you@example.com     make an existing account super admin
 *   npm run db:grant   -- you@example.com admin users.read,orders.read
 *   npm run db:demo:remove                    delete every @bazario.test demo account
 *   npm run db:health                         print a live health report
 *   npm run db:keepalive                      run the heartbeat once (cron does this for you)
 */
import pg from 'pg';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const C = { reset: '[0m', dim: '[2m', green: '[32m', red: '[31m', bold: '[1m' };

function loadEnv() {
  for (const file of ['.env.local', '.env']) {
    const p = path.join(ROOT, file);
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m || process.env[m[1]] !== undefined) continue;
      let v = m[2].trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))
        v = v.slice(1, -1);
      process.env[m[1]] = v;
    }
  }
}

async function connect() {
  const ref = process.env.SUPABASE_PROJECT_REF;
  const password = process.env.SUPABASE_DB_PASSWORD;
  const region = process.env.SUPABASE_REGION || 'us-east-1';
  if (!ref || !password) throw new Error('SUPABASE_PROJECT_REF / SUPABASE_DB_PASSWORD missing.');

  const candidates = [
    { host: `aws-0-${region}.pooler.supabase.com`, port: 5432, user: `postgres.${ref}` },
    { host: `aws-1-${region}.pooler.supabase.com`, port: 5432, user: `postgres.${ref}` },
    { host: `db.${ref}.supabase.co`, port: 5432, user: 'postgres' },
  ];
  let last;
  for (const c of candidates) {
    const client = new pg.Client({
      ...c,
      password,
      database: 'postgres',
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 15000,
    });
    try {
      await client.connect();
      return client;
    } catch (e) {
      last = e;
      try {
        await client.end();
      } catch {
        /* noop */
      }
    }
  }
  throw new Error(`Could not connect: ${last?.message}`);
}

const commands = {
  async promote(client, [emailArg]) {
    if (!emailArg) throw new Error('Usage: npm run db:promote -- you@example.com');
    const email = emailArg.toLowerCase();
    const { rows } = await client.query(
      `update public.profiles set role = 'super_admin'
        where lower(email) = $1 returning id, email, role`,
      [email],
    );
    if (!rows.length) {
      throw new Error(
        `No account found for ${email}. Register on the site first, then run this again.`,
      );
    }
    console.log(`${C.green}✓${C.reset} ${rows[0].email} is now a super admin.`);
  },

  async grant(client, [emailArg, role = 'admin', permissions = '']) {
    if (!emailArg) throw new Error('Usage: npm run db:grant -- you@example.com admin perm,perm');
    const email = emailArg.toLowerCase();
    const list = permissions.split(',').map((p) => p.trim()).filter(Boolean);

    const { rows } = await client.query(
      `update public.profiles set role = $2::public.app_role
        where lower(email) = $1 returning id, email`,
      [email, role],
    );
    if (!rows.length) throw new Error(`No account found for ${email}.`);

    await client.query('delete from public.admin_permissions where user_id = $1', [rows[0].id]);
    if (list.length) {
      await client.query(
        `insert into public.admin_permissions (user_id, permission)
         select $1, unnest($2::public.admin_permission[])`,
        [rows[0].id, list],
      );
    }
    console.log(
      `${C.green}✓${C.reset} ${rows[0].email} -> ${role}` +
        (list.length ? ` with ${list.length} permission(s)` : ''),
    );
  },

  async 'demo:remove'(client) {
    const { rowCount } = await client.query(
      `delete from auth.users where email like '%@bazario.test'`,
    );
    console.log(`${C.green}✓${C.reset} removed ${rowCount} demo account(s) and their data.`);
  },

  async health(client) {
    const { rows } = await client.query(`
      select
        (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
          where n.nspname='public' and c.relkind='r') tables,
        (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
          where n.nspname='public' and c.relkind='r' and c.relrowsecurity) rls,
        (select count(*) from pg_policies where schemaname='public') policies,
        (select count(*) from pg_indexes where schemaname='public') indexes,
        (select count(*) from storage.buckets) buckets,
        (select count(*) from public.profiles) users,
        (select count(*) from public.shops where status='active') shops,
        (select count(*) from public.products where status='active') products,
        (select count(*) from public.categories where status='active') categories,
        (select count(*) from public.orders) orders,
        (select max(created_at) from public.job_runs where job='heartbeat') last_heartbeat,
        pg_size_pretty(pg_database_size(current_database())) size
    `);
    const r = rows[0];
    console.log(`\n${C.bold}Bazario — live health${C.reset}\n`);
    for (const [k, v] of Object.entries(r)) {
      console.log(`  ${k.padEnd(16)} ${v ?? '—'}`);
    }
    console.log(
      `\n  RLS coverage     ${r.rls}/${r.tables} ${r.rls === r.tables ? `${C.green}✓${C.reset}` : `${C.red}gap${C.reset}`}\n`,
    );
  },

  async keepalive(client) {
    const { rows } = await client.query('select public.heartbeat() as h');
    console.log(`${C.green}✓${C.reset} heartbeat`, rows[0].h);
  },
};

async function main() {
  loadEnv();
  const [command, ...args] = process.argv.slice(2);
  const fn = commands[command];
  if (!fn) {
    console.error(`Unknown command "${command ?? ''}". Available: ${Object.keys(commands).join(', ')}`);
    process.exit(1);
  }
  const client = await connect();
  try {
    await fn(client, args);
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(`\n${C.red}${e.message}${C.reset}\n`);
  process.exit(1);
});
