-- ====================================================================
-- MIGRATION: 20261226_flashcard_commerce_and_groups.sql
-- MỤC TIÊU:
-- 1. MỞ RỘNG BẢNG GROUPS, GROUP_USERS, USER_DECKS, ORDERS CHO HỆ THỐNG THƯƠNG MẠI & QUẢN LÝ NHÓM FLASHCARD
-- 2. TẠO BẢNG USER_SYSTEM_SUBSCRIPTIONS (GÓI CÁ NHÂN TOÀN HỆ THỐNG A.I)
-- 3. TẠO BẢNG FLASHCARD_PENDING_ACTIVATIONS (CƠ CHẾ CÁCH B CHỜ XÁC NHẬN RỜI NHÓM CŨ)
-- 4. TẠO BẢNG GROUP_JOIN_REQUESTS (HÀNG ĐỢI DUYỆT HỌC VIÊN ĐÃ CÓ TÀI KHOẢN)
-- 5. TẠO BẢNG FLASHCARD_ENTITLEMENT_GRANTS (IDEMPOTENCY CHỐNG CẤP QUYỀN TRÙNG LẶP)
-- 6. BACKFILL AN TOÀN & BẬT ROW LEVEL SECURITY (RLS)
-- ====================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ── 1. MỞ RỘNG BẢNG PUBLIC.GROUPS ────────────────────────────────────
ALTER TABLE public.groups
  ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS student_capacity INTEGER NOT NULL DEFAULT 20,
  ADD COLUMN IF NOT EXISTS word_member_quota INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS word_tier_upgraded BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS word_plan_expired_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS system_access_quota INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS system_access_expired_at TIMESTAMPTZ DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_groups_owner_uid ON public.groups(owner_user_id);

-- Backfill student_capacity & owner_user_id cho các nhóm thường hiện có nếu chưa đặt
DO $$
BEGIN
  UPDATE public.groups g
  SET owner_user_id = sub.user_id
  FROM (
    SELECT DISTINCT ON (gu.group_id) gu.group_id, gu.user_id
    FROM public.group_users gu
    WHERE gu.is_subadmin = true
    ORDER BY gu.group_id, gu.id ASC
  ) sub
  WHERE g.id = sub.group_id
    AND g.is_system = false
    AND g.owner_user_id IS NULL;

  UPDATE public.groups g
  SET student_capacity = GREATEST(
    0,
    COALESCE(g.max_users, 20) - COALESCE((
      SELECT COUNT(*)::INTEGER
      FROM public.group_users gu
      WHERE gu.group_id = g.id AND gu.is_subadmin = true
    ), 0)
  )
  WHERE g.is_system = false
    AND g.student_capacity = 20
    AND g.max_users IS NOT NULL
    AND g.max_users <> 21;
END $$;

-- ── 2. MỞ RỘNG BẢNG PUBLIC.GROUP_USERS ───────────────────────────────
ALTER TABLE public.group_users
  ADD COLUMN IF NOT EXISTS has_system_access BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ── 3. MỞ RỘNG BẢNG PUBLIC.USER_DECKS (TÁCH QUYỀN CÁ NHÂN & NHÓM) ───
ALTER TABLE public.user_decks
  ADD COLUMN IF NOT EXISTS personal_expired_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS group_expired_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS is_lifetime BOOLEAN NOT NULL DEFAULT false;

-- Backfill 1 lần duy nhất dựa trên group_user_decks để không làm mất quyền hiện tại
DO $$
BEGIN
  -- Những bản ghi có expired_at IS NULL trước đây (chưa gán cờ is_lifetime) -> gán is_lifetime = true
  -- Chỉ chạy cho các bản ghi chưa có personal_expired_at và group_expired_at và is_lifetime = false
  UPDATE public.user_decks ud
  SET is_lifetime = true
  WHERE ud.expired_at IS NULL
    AND ud.is_lifetime = false
    AND ud.personal_expired_at IS NULL
    AND ud.group_expired_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.decks d WHERE d.id = ud.deck_id
    );

  -- Nếu đang thuộc group_user_decks -> backfill vào group_expired_at
  UPDATE public.user_decks ud
  SET group_expired_at = ud.expired_at
  WHERE ud.group_expired_at IS NULL
    AND ud.expired_at IS NOT NULL
    AND ud.expired_at > '1970-01-02T00:00:00Z'::timestamptz
    AND EXISTS (
      SELECT 1
      FROM public.group_user_decks gud
      WHERE gud.user_id = ud.user_id AND gud.deck_id = ud.deck_id
    );

  -- Phần còn lại có hạn dùng -> backfill vào personal_expired_at
  UPDATE public.user_decks ud
  SET personal_expired_at = ud.expired_at
  WHERE ud.personal_expired_at IS NULL
    AND ud.group_expired_at IS NULL
    AND ud.expired_at IS NOT NULL
    AND ud.expired_at > '1970-01-02T00:00:00Z'::timestamptz;
END $$;

-- ── 4. BẢNG USER_SYSTEM_SUBSCRIPTIONS (GÓI CÁ NHÂN TOÀN HỆ THỐNG A.I) ─
CREATE TABLE IF NOT EXISTS public.user_system_subscriptions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  last_duration_months INTEGER NOT NULL DEFAULT 12,
  last_paid_amount INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expired_at TIMESTAMPTZ NOT NULL,
  last_order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_sys_subs_uid ON public.user_system_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sys_subs_exp ON public.user_system_subscriptions(expired_at);

ALTER TABLE public.user_system_subscriptions ENABLE ROW LEVEL SECURITY;

-- ── 5. BẢNG FLASHCARD_PENDING_ACTIVATIONS (CƠ CHẾ CÁCH B) ────────────
CREATE TABLE IF NOT EXISTS public.flashcard_pending_activations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id UUID NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  current_group_id UUID REFERENCES public.groups(id) ON DELETE SET NULL,
  activation_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending_confirm'
    CHECK (status IN ('pending_confirm', 'activated', 'cancelled')),
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  activated_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fc_pending_act_uid ON public.flashcard_pending_activations(user_id, status);

ALTER TABLE public.flashcard_pending_activations ENABLE ROW LEVEL SECURITY;

-- ── 6. BẢNG GROUP_JOIN_REQUESTS (HÀNG ĐỢI DUYỆT HỌC VIÊN) ────────────
CREATE TABLE IF NOT EXISTS public.group_join_requests (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  target_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  requested_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  assign_all_decks BOOLEAN NOT NULL DEFAULT true,
  custom_expired_at TIMESTAMPTZ DEFAULT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ DEFAULT NULL,
  reject_reason TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_uq_pending_join_target
  ON public.group_join_requests(target_user_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_gjr_group_status ON public.group_join_requests(group_id, status);
CREATE INDEX IF NOT EXISTS idx_gjr_status ON public.group_join_requests(status);

ALTER TABLE public.group_join_requests ENABLE ROW LEVEL SECURITY;

-- ── 7. BẢNG FLASHCARD_ENTITLEMENT_GRANTS (IDEMPOTENCY LEDGER) ────────
CREATE TABLE IF NOT EXISTS public.flashcard_entitlement_grants (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  grant_key TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  grant_type TEXT NOT NULL,
  grant_details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_flashcard_entitlement_grant UNIQUE (order_id, grant_key)
);

CREATE INDEX IF NOT EXISTS idx_fc_ent_grants_uid ON public.flashcard_entitlement_grants(user_id);

ALTER TABLE public.flashcard_entitlement_grants ENABLE ROW LEVEL SECURITY;

-- ── 8. MỞ RỘNG BẢNG PUBLIC.ORDERS CHO GÓI FLASHCARD & BÁO GIÁ HƯỚNG 2
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS order_type VARCHAR(50) NOT NULL DEFAULT 'document',
  ADD COLUMN IF NOT EXISTS flashcard_order_meta JSONB DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS quoted_by TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS quoted_at TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS quote_note TEXT DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_orders_type_status ON public.orders(order_type, payment_status);
