// Local dry run of migration 011 on an in-memory Postgres (PGlite). No network, no Supabase.
//   npm i --no-save @electric-sql/pglite && node supabase/tests/011_legacy/test.mjs
import { PGlite } from "@electric-sql/pglite";
import fs from "fs";
const mig = fs.readFileSync(new URL("../../migrations/011_legacy_mode.sql", import.meta.url), "utf8");
const db = new PGlite();
let fails = 0;
const ok = (n, c, d = "") => { if (!c) fails++; console.log((c ? "PASS " : "FAIL ") + n + (d ? "  -> " + d : "")); };
const q = async (sql) => (await db.query(sql)).rows;
async function as(uid, sql) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try { const r = await db.query(sql); return { ok: true, rows: r.rows }; }
  catch (e) { return { ok: false, err: e.message }; }
  finally { await db.exec("reset role"); }
}
async function svc(sql) {
  await db.exec("set role service_role");
  try { const r = await db.query(sql); return { ok: true, rows: r.rows }; } catch (e) { return { ok: false, err: e.message }; } finally { await db.exec("reset role"); }
}
async function asAnon(sql) {
  await db.exec("set role anon");
  try { const r = await db.query(sql); return { ok: true, rows: r.rows }; } catch (e) { return { ok: false, err: e.message }; } finally { await db.exec("reset role"); }
}
await db.exec(`
 create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
 create schema auth;
 create table auth.users(id uuid primary key default gen_random_uuid(), email text);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
 grant usage on schema auth to anon, authenticated, service_role;
 grant execute on function auth.uid() to anon, authenticated, service_role;
 grant usage on schema public to anon, authenticated, service_role;
 alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
 create table public.profiles(id uuid primary key references auth.users(id) on delete cascade, email text, tier text default 'free');
 create table public.user_slabs(id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade, vault_location text not null default 'psa_vault');
 alter table public.user_slabs enable row level security;
 create policy us_owner on public.user_slabs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
`);
const before = await q(`select table_name, (select count(*) from information_schema.columns c where c.table_name=t.table_name)::int cols from information_schema.tables t where table_schema='public' order by 1`);
await db.exec(mig);
await db.exec(mig); // re-run safe
ok("migration applies and re-runs cleanly", true);
const after = await q(`select table_name, (select count(*) from information_schema.columns c where c.table_name=t.table_name)::int cols from information_schema.tables t where table_schema='public' order by 1`);
const existingSame = before.every((b) => after.find((a) => a.table_name === b.table_name && a.cols === b.cols));
ok("existing tables unchanged (profiles, user_slabs: same columns)", existingSame);
ok("three new tables", after.filter((a) => a.table_name.startsWith("legacy_")).map((a) => a.table_name).join(",") === "legacy_heirs,legacy_settings,legacy_slab_entries");
const rls = await q(`select relname, relrowsecurity from pg_class where relname like 'legacy_%' and relkind='r'`);
ok("RLS enabled on all legacy tables", rls.length === 3 && rls.every((r) => r.relrowsecurity));
const fnTrig = await q(`select count(*)::int c from pg_trigger t join pg_class c on c.oid=t.tgrelid where c.relname like 'legacy_%' and not t.tgisinternal`);
ok("no triggers on legacy tables (nothing tied to billing/tier deletes rows)", fnTrig[0].c === 0);

const idx = await q(`select indexname from pg_indexes where tablename='legacy_slab_entries' order by 1`);
ok("index legacy_slab_entries_slab_idx (user_slab_id) exists", idx.some((i) => i.indexname === "legacy_slab_entries_slab_idx"), idx.map((i) => i.indexname).join(","));
const heirCols = await q(`select column_name from information_schema.columns where table_name='legacy_heirs'`);
ok("legacy_heirs has updated_at", heirCols.some((c) => c.column_name === "updated_at"));
const fns = await q(`select count(*)::int c from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public'`);
ok("no functions created", fns[0].c === 0);
const priv = await q(`select table_name, string_agg(privilege_type, ',' order by privilege_type) p from information_schema.role_table_grants where grantee='authenticated' and table_name like 'legacy_%' group by 1 order by 1`);
ok("signed-in users have SELECT only on all three tables", priv.length === 3 && priv.every((r) => r.p === "SELECT"), JSON.stringify(priv));

const [a, b] = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
await db.exec(`insert into auth.users(id,email) values ('${a}','a@x.com'),('${b}','b@x.com'); insert into public.profiles(id,email,tier) values ('${a}','a@x.com','pro'),('${b}','b@x.com','free');`);
const sa = (await q(`insert into public.user_slabs(user_id) values ('${a}') returning id`))[0].id;
const sa2 = (await q(`insert into public.user_slabs(user_id) values ('${a}') returning id`))[0].id;
const sb = (await q(`insert into public.user_slabs(user_id) values ('${b}') returning id`))[0].id;

// Direct writes from a signed-in browser session are refused (bypass attempts).
let r = await as(a, `insert into public.legacy_heirs(user_id, first_name, relationship) values ('${a}','Maria','Daughter')`);
ok("signed-in user cannot insert heirs directly", !r.ok && /permission denied/.test(r.err), r.err);
r = await as(a, `insert into public.legacy_slab_entries(user_id, user_slab_id, safe_location) values ('${a}','${sa}','PIN 4821')`);
ok("signed-in user cannot insert a slab plan directly (e.g. a 4th slab or a PIN)", !r.ok && /permission denied/.test(r.err), r.err);
r = await as(a, `insert into public.legacy_settings(user_id, family_instructions) values ('${a}','password: hunter2')`);
ok("signed-in user cannot insert settings directly", !r.ok && /permission denied/.test(r.err), r.err);

// The server (service role) writes, always scoped to one user.
r = await svc(`insert into public.legacy_heirs(user_id, first_name, relationship, email) values ('${a}','Maria','Daughter','maria@example.com') returning id, updated_at`);
ok("server adds A's heir (updated_at filled)", r.ok && !!r.rows[0].updated_at, r.err);
const ha = r.rows?.[0]?.id;
r = await svc(`insert into public.legacy_heirs(user_id, first_name, relationship) values ('${b}','Jake','Son') returning id`);
ok("server adds B's heir", r.ok, r.err);
r = await svc(`insert into public.legacy_slab_entries(user_id, user_slab_id, heir_id, decision) values ('${a}','${sa}','${ha}','sell') returning *`);
ok("server saves A's slab plan", r.ok, r.err);
ok("safe_location_private defaults to true", r.rows?.[0]?.safe_location_private === true);
r = await svc(`insert into public.legacy_slab_entries(user_id, user_slab_id, decision) values ('${a}','${sa2}','keep')`);
ok("server saves A's second slab plan", r.ok, r.err);
r = await svc(`insert into public.legacy_slab_entries(user_id, user_slab_id, decision) values ('${b}','${sb}','keep')`);
ok("server saves B's slab plan", r.ok, r.err);
r = await svc(`insert into public.legacy_settings(user_id, family_instructions) values ('${a}', 'Start with the blue binder.')`);
ok("server saves A's settings", r.ok, r.err);

r = await as(a, `update public.legacy_slab_entries set decision='keep' where user_id='${a}'`);
ok("signed-in user cannot update own plan directly", !r.ok && /permission denied/.test(r.err), r.err);
r = await as(a, `delete from public.legacy_slab_entries where user_id='${a}'`);
ok("signed-in user cannot delete directly", !r.ok && /permission denied/.test(r.err), r.err);
r = await as(a, `update public.legacy_settings set updated_at = now() - interval '1 year'`);
ok("signed-in user cannot tamper with updated_at", !r.ok, r.err);

r = await as(a, `select * from public.legacy_heirs`);
ok("A reads only own heirs", r.ok && r.rows.length === 1 && r.rows[0].first_name === "Maria");
r = await as(a, `select * from public.legacy_slab_entries`);
ok("A reads only own plans", r.ok && r.rows.length === 2 && r.rows.every((x) => x.user_id === a));
r = await as(b, `select * from public.legacy_settings`);
ok("B can't read A's settings", r.ok && r.rows.length === 0);
r = await asAnon(`select * from public.legacy_heirs`);
ok("anon has no access", !r.ok, r.err);

r = await svc(`insert into public.legacy_slab_entries(user_id, user_slab_id) values ('${a}','${sa}')`);
ok("one plan per slab", !r.ok, r.err);
for (const [name, sql] of [
  ["decision check constraint", `update public.legacy_slab_entries set decision='maybe'`],
  ["note length ≤ 500 enforced", `update public.legacy_slab_entries set personal_note=repeat('x',501)`],
  ["safe location length ≤ 200 enforced", `update public.legacy_slab_entries set safe_location=repeat('x',201)`],
  ["account email format enforced", `update public.legacy_slab_entries set account_email='Not An Email'`],
  ["instructions ≤ 4000 enforced", `update public.legacy_settings set family_instructions=repeat('x',4001)`],
  ["heir name 1–40 enforced", `update public.legacy_heirs set first_name='  '`],
]) { r = await svc(sql); ok(name, !r.ok); }

// Plan lapse: changing the tier deletes nothing.
await db.exec(`update public.profiles set tier='free' where id='${a}'`);
const keep = await q(`select (select count(*) from public.legacy_slab_entries where user_id='${a}')::int e, (select count(*) from public.legacy_heirs where user_id='${a}')::int h, (select count(*) from public.legacy_settings where user_id='${a}')::int s`);
ok("downgrade (tier → free) keeps all Legacy rows", keep[0].e === 2 && keep[0].h === 1 && keep[0].s === 1);
// Removing an heir unassigns, doesn't delete the slab plan.
await svc(`delete from public.legacy_heirs where id='${ha}'`);
const un = await q(`select heir_id, decision from public.legacy_slab_entries where user_id='${a}' and user_slab_id='${sa}'`);
ok("removing an heir unassigns their slabs (plan kept)", un.length === 1 && un[0].heir_id === null && un[0].decision === "sell");
// Documented behaviour (Trever's item 2): deleting a user_slabs row ("Remove" in the app) also deletes its plan.
await db.exec(`delete from public.user_slabs where id='${sa2}'`);
const cas = await q(`select count(*)::int c from public.legacy_slab_entries where user_slab_id='${sa2}'`);
ok("removing a slab (user_slabs delete) cascades to its Legacy plan [as designed; see report]", cas[0].c === 0);
// Account deletion cascades.
await db.exec(`delete from auth.users where id='${a}'`);
const gone = await q(`select (select count(*) from public.legacy_slab_entries where user_id='${a}')::int e, (select count(*) from public.legacy_settings where user_id='${a}')::int s`);
ok("account deletion removes all Legacy rows", gone[0].e === 0 && gone[0].s === 0);
console.log(fails === 0 ? "\nALL PASS" : "\nFAILURES: " + fails);
process.exit(fails ? 1 : 0);
