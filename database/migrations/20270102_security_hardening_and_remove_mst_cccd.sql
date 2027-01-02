-- ============================================================================
-- Migration: 20270102_security_hardening_and_remove_mst_cccd
-- 1. Remove MST/CCCD columns completely from public.users and public.orders
-- 2. Set public.users.max_devices DEFAULT NULL and normalize legacy default=3 rows
-- 3. Bind public.is_admin() and public.is_subadmin() to auth.uid() & harden search_path
-- 4. Revoke PUBLIC/anon/authenticated EXECUTE on project SECURITY DEFINER functions
-- 5. Add explicit deny(anon, authenticated) + allow(service_role) RLS policies on all 26 core tables
-- ============================================================================

-- 1. Remove MST/CCCD columns
ALTER TABLE public.users DROP COLUMN IF EXISTS default_tax_cccd;
ALTER TABLE public.orders DROP COLUMN IF EXISTS invoice_tax_code;
ALTER TABLE public.orders DROP COLUMN IF EXISTS invoice_tax_or_cccd;

-- 2. Fix users.max_devices default (NULL = inherit group/global quota)
ALTER TABLE public.users ALTER COLUMN max_devices SET DEFAULT NULL;
UPDATE public.users SET max_devices = NULL WHERE max_devices = 3;

-- 3. Fix is_admin() / is_subadmin() and pin search_path on project functions
CREATE OR REPLACE FUNCTION public.is_admin(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = p_user_id AND role = 'ADMIN'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid() AND role = 'ADMIN'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_subadmin(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_users
    WHERE user_id = p_user_id AND is_subadmin = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_subadmin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_users
    WHERE user_id = auth.uid() AND is_subadmin = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_group_subadmin(p_group_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_users
    WHERE group_id = p_group_id AND user_id = p_user_id AND is_subadmin = true
  );
$$;

DO $$
BEGIN
  IF to_regprocedure('public.calculate_deck_words(uuid)') IS NOT NULL THEN
    ALTER FUNCTION public.calculate_deck_words(uuid) SET search_path = public, pg_temp;
    REVOKE EXECUTE ON FUNCTION public.calculate_deck_words(uuid) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.calculate_deck_words(uuid) TO service_role;
  END IF;
  IF to_regprocedure('public.trg_update_deck_word_count()') IS NOT NULL THEN
    ALTER FUNCTION public.trg_update_deck_word_count() SET search_path = public, pg_temp;
    REVOKE EXECUTE ON FUNCTION public.trg_update_deck_word_count() FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.trg_update_deck_word_count() TO service_role;
  END IF;
  IF to_regprocedure('public.cleanup_expired_user_carts()') IS NOT NULL THEN
    ALTER FUNCTION public.cleanup_expired_user_carts() SET search_path = public, pg_temp;
    REVOKE EXECUTE ON FUNCTION public.cleanup_expired_user_carts() FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.cleanup_expired_user_carts() TO service_role;
  END IF;
  IF to_regprocedure('public.set_user_carts_updated_at()') IS NOT NULL THEN
    ALTER FUNCTION public.set_user_carts_updated_at() SET search_path = public, pg_temp;
  END IF;
  IF to_regprocedure('public.set_custom_pages_updated_at()') IS NOT NULL THEN
    ALTER FUNCTION public.set_custom_pages_updated_at() SET search_path = public, pg_temp;
  END IF;
END $$;

-- 4. Enable RLS & create explicit deny(anon, authenticated) + allow(service_role) policies on all 26 core tables
DO $$
DECLARE
  tbl TEXT;
  core_tables TEXT[] := ARRAY[
    'users',
    'user_sessions',
    'user_devices',
    'deck_groups',
    'decks',
    'flashcards',
    'user_decks',
    'app_settings',
    'groups',
    'group_users',
    'group_decks',
    'categories',
    'products',
    'product_formats',
    'orders',
    'order_items',
    'user_library',
    'menus',
    'homepage_blocks',
    'site_configs',
    'group_user_decks',
    'product_decks',
    'user_system_subscriptions',
    'flashcard_pending_activations',
    'group_join_requests',
    'flashcard_entitlement_grants'
  ];
BEGIN
  FOREACH tbl IN ARRAY core_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Deny public access to ' || tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)',
      'Deny public access to ' || tbl,
      tbl
    );
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Service role full access on ' || tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',
      'Service role full access on ' || tbl,
      tbl
    );
  END LOOP;
END $$;
