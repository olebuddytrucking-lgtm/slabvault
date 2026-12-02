import { PGlite } from "@electric-sql/pglite";
import fs from "fs";
const mig = fs.readFileSync(new URL("../../migrations/009_revoke_trigger_function_execute.sql", import.meta.url),"utf8");
const defs = fs.readFileSync(new URL("prod_function_defs.sql", import.meta.url),"utf8");
const db = new PGlite();
const log=[]; let fails=0;
const ok=(n,c,d="")=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+n+(d?"  -> "+d:"")); };
async function q(sql){ return (await db.query(sql)).rows; }
async function tryas(role, sql){ await db.exec(`set role ${role}`); try { const r=await db.query(sql); await db.exec("reset role"); return {ok:true, rows:r.rows}; } catch(e){ await db.exec("reset role"); return {ok:false, err:e.message}; } }
// --- Supabase-like scaffolding
await db.exec(`
 create role anon nologin; create role authenticated nologin; create role service_role nologin;
 create schema auth;
 create table auth.users(id uuid primary key default gen_random_uuid(), email text);
 create function auth.role() returns text language sql stable as $$ select coalesce(current_setting('request.jwt.claim.role', true), current_user) $$;
 grant usage on schema auth to anon, authenticated, service_role;
 grant usage on schema public to anon, authenticated, service_role;
 alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
 alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
 create table public.profiles(id uuid primary key, email text, tier text default 'free');
 create table public.user_slabs(id uuid primary key default gen_random_uuid(), user_id uuid not null, vault_location text not null default 'psa');
 create table public.grade_checks(id uuid primary key default gen_random_uuid(), user_id uuid not null, created_at timestamptz default now(), is_public boolean default false, card_name text, year int, set_name text, card_number text, front_image_path text, centering_front jsonb, centering_back jsonb, corners jsonb, edges jsonb, surface jsonb, grade_distribution jsonb, confidence text, raw_value numeric, expected_value numeric, gain numeric, verdict text);
`);
// functions exactly as in production (default privileges give them the Supabase-style grants incl. PUBLIC default)
await db.exec(defs.replace(/CREATE OR REPLACE FUNCTION public\.rls_auto_enable\(\)[\s\S]*?\$function\$;/, m=>m)); 
await db.exec(`
 create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
 create trigger user_slabs_tier_limits before insert or update on public.user_slabs for each row execute function public.enforce_slab_tier_limits();
 create trigger grade_checks_quota before insert on public.grade_checks for each row execute function public.enforce_grade_check_quota();
 create event trigger ensure_rls on ddl_command_end when tag in ('CREATE TABLE','CREATE TABLE AS','SELECT INTO') execute function public.rls_auto_enable();
 grant execute on function public.enforce_grade_check_quota(), public.enforce_slab_tier_limits(), public.handle_new_user(), public.rls_auto_enable() to public;
`);
const priv = async()=> q(`select p.proname, has_function_privilege('anon',p.oid,'execute') anon, has_function_privilege('authenticated',p.oid,'execute') auth, has_function_privilege('service_role',p.oid,'execute') svc from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('enforce_grade_check_quota','enforce_slab_tier_limits','handle_new_user','rls_auto_enable','public_grade_check') order by 1`);
console.log("BEFORE", JSON.stringify(await priv()));
const before = await priv();
ok("before: trigger helpers callable by anon/authenticated (reproduces advisor finding)", before.filter(r=>r.proname!=="public_grade_check").every(r=>r.anon&&r.auth));
const rpcBefore = await tryas("anon","select public.handle_new_user()");
ok("before: anon RPC call is NOT permission-denied (it reaches the function)", !/permission denied/.test(rpcBefore.err||""), rpcBefore.err);
// --- apply migration
await db.exec(mig);
const after = await priv(); console.log("AFTER", JSON.stringify(after));
for (const r of after) {
  if (r.proname==="public_grade_check") ok("after: public_grade_check still callable by anon+authenticated", r.anon&&r.auth);
  else ok(`after: ${r.proname} revoked for anon+authenticated, kept for service_role`, !r.anon&&!r.auth&&r.svc);
}
for (const f of ["enforce_grade_check_quota","enforce_slab_tier_limits","handle_new_user","rls_auto_enable"]) {
  for (const role of ["anon","authenticated"]) { const r=await tryas(role,`select public.${f}()`); ok(`after: ${role} RPC ${f}() -> permission denied`, /permission denied/.test(r.err||""), r.err); }
}
// --- triggers still fire
const uid = (await q("select gen_random_uuid() u"))[0].u;
await db.exec(`insert into auth.users(id,email) values ('${uid}','a@example.com')`);
ok("handle_new_user trigger still creates the profile row on sign-up", (await q(`select count(*)::int c from public.profiles where id='${uid}'`))[0].c===1);
// as authenticated user: slab limits (25 free)
let allowed=0, blocked=null;
await db.exec("set role authenticated");
for (let i=0;i<26;i++){ try{ await db.query(`insert into public.user_slabs(user_id) values ('${uid}')`); allowed++; }catch(e){ blocked=e.message; break; } }
await db.exec("reset role");
ok("enforce_slab_tier_limits fires as authenticated: 25 allowed, 26th blocked", allowed===25 && /FREE_TIER_SLAB_LIMIT/.test(blocked||""), `${allowed} allowed; ${blocked}`);
let gc=0, gblocked=null;
await db.exec("set role authenticated");
for (let i=0;i<4;i++){ try{ await db.query(`insert into public.grade_checks(user_id,is_public,card_name) values ('${uid}',${i===0},'Card ${i}')`); gc++; }catch(e){ gblocked=e.message; break; } }
await db.exec("reset role");
ok("enforce_grade_check_quota fires as authenticated: 3 allowed, 4th blocked", gc===3 && /FREE_TIER_GRADE_CHECKS/.test(gblocked||""), `${gc} allowed; ${gblocked}`);
// public_grade_check safety
const pub = await tryas("anon",`select * from public.public_grade_check((select id from public.grade_checks where is_public limit 1))`);
ok("public_grade_check works for anon on a public row", pub.ok && pub.rows.length===1, pub.err);
ok("public_grade_check never returns user_id", pub.ok && !("user_id" in (pub.rows[0]||{})));
const priv2 = await tryas("anon",`select * from public.public_grade_check((select id from public.grade_checks where not is_public limit 1))`);
ok("public_grade_check returns nothing for a private row", priv2.ok && priv2.rows.length===0);
const bad = await tryas("anon",`select * from public.public_grade_check('not-a-uuid')`);
ok("public_grade_check rejects non-uuid input", !bad.ok, bad.err);
// event trigger
await db.exec("create table public.new_table_after_revoke(id int)");
const rls=(await q("select relrowsecurity r from pg_class where relname='new_table_after_revoke'"))[0].r;
ok("rls_auto_enable event trigger still enables RLS on new public tables", rls===true);
console.log(fails===0?"\nALL PASS":"\nFAILURES: "+fails);
process.exit(fails?1:0);
