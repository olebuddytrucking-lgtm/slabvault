CREATE OR REPLACE FUNCTION public.enforce_grade_check_quota()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_tier text;
  v_used int;
begin
  select tier into v_tier from public.profiles where id = new.user_id;
  if coalesce(v_tier, 'free') <> 'free' then
    return new;
  end if;
  select count(*) into v_used from public.grade_checks
   where user_id = new.user_id
     and created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  if v_used >= 3 then
    raise exception 'FREE_TIER_GRADE_CHECKS: Free accounts get 3 Grade Checks a month. Upgrade to Pro for unlimited checks.';
  end if;
  return new;
end $function$
;
CREATE OR REPLACE FUNCTION public.enforce_slab_tier_limits()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_tier   text;
  v_count  int;
  v_vaults int;
begin
  if coalesce(auth.role(), '') = 'service_role' then
    return new;
  end if;

  select tier into v_tier from public.profiles where id = new.user_id;
  if coalesce(v_tier, 'free') <> 'free' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    select count(*) into v_count from public.user_slabs where user_id = new.user_id;
    if v_count >= 25 then
      raise exception 'FREE_TIER_SLAB_LIMIT: Free plan is limited to 25 slabs' using errcode = 'P0001';
    end if;
  end if;

  select count(distinct vault_location) into v_vaults
  from public.user_slabs
  where user_id = new.user_id and vault_location <> new.vault_location and id <> new.id;
  if v_vaults >= 2 then
    raise exception 'FREE_TIER_VAULT_LIMIT: Free plan supports 2 vault locations' using errcode = 'P0001';
  end if;

  return new;
end $function$
;
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  insert into public.profiles (id, email) values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end $function$
;
CREATE OR REPLACE FUNCTION public.public_grade_check(p_id uuid)
 RETURNS TABLE(id uuid, card_name text, year integer, set_name text, card_number text, front_image_path text, centering_front jsonb, centering_back jsonb, corners jsonb, edges jsonb, surface jsonb, grade_distribution jsonb, confidence text, raw_value numeric, expected_value numeric, gain numeric, verdict text, created_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select g.id, g.card_name, g.year, g.set_name, g.card_number, g.front_image_path,
         g.centering_front, g.centering_back, g.corners, g.edges, g.surface,
         g.grade_distribution, g.confidence, g.raw_value, g.expected_value, g.gain,
         g.verdict, g.created_at
  from public.grade_checks g
  where g.id = p_id and g.is_public = true
$function$
;
CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
  tbl name;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
        EXECUTE format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$
;