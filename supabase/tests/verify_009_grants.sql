-- Read-only check to run on production AFTER 009 is applied.
select p.proname,
       has_function_privilege('anon', p.oid, 'execute')          as anon_can_call,
       has_function_privilege('authenticated', p.oid, 'execute') as authenticated_can_call,
       has_function_privilege('service_role', p.oid, 'execute') as service_role_can_call
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('enforce_grade_check_quota','enforce_slab_tier_limits','handle_new_user','rls_auto_enable','public_grade_check')
order by 1;
