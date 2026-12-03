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

const [a, b] = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"];
await db.exec(`insert into auth.users(id,email) values ('${a}','a@x.com'),('${b}','b@x.com'); insert into public.profiles(id,email,tier) values ('${a}','a@x.com','pro'),('${b}','b@x.com','free');`);
const sa = (await q(`insert into public.user_slabs(user_id) values ('${a}') returning id`))[0].id;
const sb = (await q(`insert into public.user_slabs(user_id) values ('${b}') returning id`))[0].id;

let r = await as(a, `insert into public.legacy_heirs(user_id, first_name, relationship, email) values ('${a}','Maria','Daughter','maria@example.com') returning id`);
ok("A adds own heir", r.ok, r.err);
const ha = r.rows?.[0]?.id;
r = await as(b, `insert into public.legacy_heirs(user_id, first_name, relationship) values ('${b}','Jake','Son') returning id`);
const hb = r.rows?.[0]?.id;
ok("B adds own heir", r.ok, r.err);
r = await as(a, `insert into public.legacy_heirs(user_id, first_name, relationship) values ('${b}','Evil','X')`);
ok("A cannot add an heir as B", !r.ok, r.err);
r = await as(a, `select * from public.legacy_heirs`);
ok("A sees only own heirs", r.ok && r.rows.length === 1 && r.rows[0].first_name === "Maria");
r = await as(a, `insert into public.legacy_slab_entries(user_id, user_slab_id, heir_id, decision) values ('${a}','${sa}','${ha}','sell') returning *`);
ok("A plans own slab with own heir", r.ok, r.err);
ok("safe_location_private defaults to true", r.rows?.[0]?.safe_location_private === true);
r = await as(a, `insert into public.legacy_slab_entries(user_id, user_slab_id) values ('${a}','${sb}')`);
ok("A cannot attach B's slab", !r.ok, r.err);
r = await as(b, `insert into public.legacy_slab_entries(user_id, user_slab_id, heir_id) values ('${b}','${sb}','${ha}')`);
ok("B cannot attach A's heir", !r.ok, r.err);
r = await as(b, `insert into public.legacy_slab_entries(user_id, user_slab_id, heir_id) values ('${b}','${sb}','${hb}')`);
ok("B plans own slab", r.ok, r.err);
r = await as(b, `update public.legacy_slab_entries set heir_id='${ha}' where user_id='${b}'`);
ok("B cannot re-point own entry to A's heir", !r.ok, r.err);
r = await as(b, `update public.legacy_slab_entries set decision='keep' where user_id='${a}' returning id`);
ok("B cannot update A's entry", r.ok && r.rows.length === 0);
r = await as(b, `delete from public.legacy_slab_entries where user_id='${a}' returning id`);
ok("B cannot delete A's entry", r.ok && r.rows.length === 0);
r = await as(a, `insert into public.legacy_slab_entries(user_id, user_slab_id) values ('${a}','${sa}')`);
ok("one entry per slab", !r.ok, r.err);
r = await as(a, `update public.legacy_slab_entries set decision='maybe'`);
ok("decision check constraint", !r.ok);
r = await as(a, `update public.legacy_slab_entries set personal_note=repeat('x',501)`);
ok("note length ≤ 500 enforced", !r.ok);
r = await as(a, `update public.legacy_slab_entries set safe_location=repeat('x',201)`);
ok("safe location length ≤ 200 enforced", !r.ok);
r = await as(a, `update public.legacy_slab_entries set account_email='Not An Email'`);
ok("account email format enforced", !r.ok);
r = await as(a, `insert into public.legacy_settings(user_id, family_instructions) values ('${a}', 'Start with the blue binder.')`);
ok("A writes own settings", r.ok, r.err);
r = await as(a, `insert into public.legacy_settings(user_id, family_instructions) values ('${b}', 'x')`);
ok("A cannot write B's settings", !r.ok);
r = await as(b, `select * from public.legacy_settings`);
ok("B can't read A's settings", r.ok && r.rows.length === 0);
r = await as(a, `update public.legacy_settings set family_instructions=repeat('x',4001)`);
ok("instructions ≤ 4000 enforced", !r.ok);
r = await asAnon(`select * from public.legacy_heirs`);
ok("anon has no access", !r.ok || r.rows.length === 0, r.err);

// Plan lapse: changing the tier deletes nothing.
await db.exec(`update public.profiles set tier='free' where id='${a}'`);
const keep = await q(`select (select count(*) from public.legacy_slab_entries where user_id='${a}')::int e, (select count(*) from public.legacy_heirs where user_id='${a}')::int h, (select count(*) from public.legacy_settings where user_id='${a}')::int s`);
ok("downgrade (tier → free) keeps all Legacy rows", keep[0].e === 1 && keep[0].h === 1 && keep[0].s === 1);
// Removing an heir unassigns, doesn't delete the slab plan.
await as(a, `delete from public.legacy_heirs where id='${ha}'`);
const un = await q(`select heir_id, decision from public.legacy_slab_entries where user_id='${a}'`);
ok("removing an heir unassigns their slabs (plan kept)", un.length === 1 && un[0].heir_id === null && un[0].decision === "sell");
// Account deletion cascades.
await db.exec(`delete from auth.users where id='${a}'`);
const gone = await q(`select (select count(*) from public.legacy_slab_entries where user_id='${a}')::int e, (select count(*) from public.legacy_settings where user_id='${a}')::int s`);
ok("account deletion removes all Legacy rows", gone[0].e === 0 && gone[0].s === 0);
console.log(fails === 0 ? "\nALL PASS" : "\nFAILURES: " + fails);
process.exit(fails ? 1 : 0);
