# Supabase hardening steps for the merge

## 1. Function grants (migration 009)
`supabase/migrations/009_revoke_trigger_function_execute.sql` revokes EXECUTE on the four trigger-only functions from PUBLIC, anon and authenticated.
It is NOT applied to the shared database yet. At merge:
1. Merge the PR (the migration file lands in `main`; the app code does not change, so Vercel redeploys the same behaviour).
2. Apply the file once to the production project (Supabase SQL editor, or `apply_migration` named `slabvault_009_revoke_trigger_function_execute`). It takes a brief catalog lock and no data changes.
3. Verify with `supabase/tests/verify_009_grants.sql` (read-only): every row should show `anon_can_call = false`, `authenticated_can_call = false`, except `public_grade_check` which stays true on purpose.
4. Re-run the Supabase advisors: the four `anon_/authenticated_security_definer_function_executable` entries should be gone, leaving only `public_grade_check`.
5. Smoke test: sign up with a new email (profile row appears), add a slab, run a Grade Check (once the feature ships), start a checkout.

## 2. Leaked-password protection (not flipped yet)
This is an Auth setting, not SQL, so it is not in a migration. It checks new passwords against HaveIBeenPwned.
- Turn on at merge: Supabase dashboard → Authentication → Sign In / Providers → Email → "Prevent use of leaked passwords" ON (Management API field: `password_hibp_enabled: true`). It needs the project's organisation to be on a plan that includes it (Pro or higher). If the toggle is locked, the organisation is on Free and this needs a plan decision first.
- Effect: it applies only when a password is created or changed (sign-up, reset, `updateUser`). Existing users can still sign in with their current password; magic-link sign-in is unaffected.
- App behaviour: `LoginForm` and `ResetPasswordForm` already show Supabase's error text (`setErr(e.message)`), so a rejected password shows "Password is known to be weak and easy to guess, please choose a different one." No code change needed.
- Roll back by switching the same toggle off.
