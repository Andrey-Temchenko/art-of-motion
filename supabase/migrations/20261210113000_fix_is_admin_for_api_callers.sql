-- ==============================================================================
-- Fix is_admin() treating every caller as an admin.
--
-- Bug: 20260723142837_fix_admin_bypass_for_service_role added a bypass
--   IF current_user IN ('postgres', 'service_role', 'supabase_admin')
-- but is_admin() is SECURITY DEFINER, so inside it current_user is always the
-- function owner (postgres). The bypass therefore returned TRUE for anonymous
-- visitors and clients too: every RLS policy and trigger that allows admins
-- let everyone through (e.g. anyone could read all bookings and profiles, and a
-- client could cancel a booking after the cancellation deadline).
--
-- Fix: decide from values a SECURITY DEFINER function does not change:
--   * Requests through the Data API carry JWT claims (auth.jwt()). Among them
--     only the service role is trusted; anon and authenticated callers are
--     admins only if their profile says so.
--   * Direct database sessions without JWT claims (migrations, seed, SQL
--     editor, the auth server syncing profiles.email) are trusted, as before.
--     PostgREST always logs in as "authenticator", so an API request without
--     claims never counts as such a session. Caveat: a direct login that
--     switches role without setting claims (e.g. SET ROLE authenticated in a
--     SQL test) is still trusted; set request.jwt.claims to act as a user.
--
-- The NOTE in 20260729104000_add_slot_edit_cancel_triggers.sql no longer
-- holds: the slot-cancel cascade passes enforce_booking_cancellation_only
-- because the caller is the service role or an admin user, not because of
-- current_user.
--
-- check_slot_capacity() ran with the caller's rights and only worked for
-- clients because of this bug: it locks the slot (SELECT ... FOR UPDATE needs
-- the admin-only UPDATE policy on slots) and counts every confirmed booking of
-- the slot (clients may only see their own). It now runs as its owner, like
-- the other booking triggers; auth.uid() still identifies the caller inside.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
DECLARE
  v_api_role TEXT := auth.jwt() ->> 'role';
BEGIN
  IF v_api_role = 'service_role' THEN
    RETURN TRUE;
  END IF;

  IF v_api_role IS NULL AND session_user <> 'authenticator' THEN
    RETURN TRUE;
  END IF;

  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'::user_role
  );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp;

-- Body unchanged (see 20261210105209_guard_booking_slot_state.sql); only the security mode changes.
ALTER FUNCTION public.check_slot_capacity() SECURITY DEFINER;
