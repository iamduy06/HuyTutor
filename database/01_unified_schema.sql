-- ====================================================================
-- HUY TUTOR UNIFIED SCHEMA (DATABASE: tovtzqbjfijoctarfwfn)
-- HỆ THỐNG XÁC THỰC TỰ CHỦ 100% & BẢO TOÀN CẤU TRÚC FLASHCARD + SHOP
-- ====================================================================

-- ── 0. TIỆN ÍCH MỞ RỘNG ──────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";



-- ── 1. BẢNG USERS TỰ CHỦ (MASTER IDENTITY - KHÔNG DÙNG AUTH.USERS)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,                     -- Chuỗi băm Bcrypt 60 ký tự ($2a$ / $2b$)
  role TEXT NOT NULL DEFAULT 'USER' 
    CHECK (role IN ('USER', 'SUBADMIN', 'ADMIN')), -- 3 cấp quyền Flashcard
  max_devices INTEGER DEFAULT NULL,                -- Giới hạn riêng từng học viên (NULL = dùng nhóm/hệ thống)
  
  -- Thông tin hồ sơ mở rộng (phục vụ cả Shop & Flashcard)
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT DEFAULT '',
  customer_group TEXT DEFAULT 'Học sinh',          -- 'Giáo viên', 'Học sinh', 'Phụ huynh', 'Khác'
  school_or_org TEXT DEFAULT '',
  default_invoice_address TEXT DEFAULT '',
  
  is_active BOOLEAN NOT NULL DEFAULT true,
  reset_password_token TEXT DEFAULT NULL,
  reset_password_expires_at TIMESTAMPTZ DEFAULT NULL,
  last_login_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_email ON public.users(email);
CREATE INDEX IF NOT EXISTS idx_users_role ON public.users(role);

-- ── 2. BẢNG QUẢN LÝ PHIÊN ĐĂNG NHẬP (USER_SESSIONS) ─────────────
CREATE TABLE IF NOT EXISTS public.user_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  session_token TEXT NOT NULL UNIQUE,              -- JWT hoặc Session ID (độ dài linh hoạt cho JWT HS256)
  app_source VARCHAR(50) DEFAULT 'shop',           -- 'shop' | 'flashcard' | 'sso'
  device_id TEXT DEFAULT '',
  device_name TEXT DEFAULT '',
  ip_address VARCHAR(64) DEFAULT '',
  user_agent TEXT DEFAULT '',
  is_revoked BOOLEAN NOT NULL DEFAULT false,       -- Thu hồi phiên khi logout
  expires_at TIMESTAMPTZ NOT NULL,
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sessions_token ON public.user_sessions(session_token);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON public.user_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_active ON public.user_sessions(user_id, is_revoked);

-- ── 3. BẢNG THIẾT BỊ FLASHCARD (USER_DEVICES) ───────────────────
-- QUY TẮC: Khi người dùng logout, record này VẪN ĐƯỢC GIỮ NGUYÊN để bảo toàn quota 3 máy
CREATE TABLE IF NOT EXISTS public.user_devices (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  device_name TEXT DEFAULT '',
  ip_address TEXT DEFAULT '',
  last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, device_id)
);

CREATE INDEX IF NOT EXISTS idx_user_devices_uid ON public.user_devices(user_id);

-- ── 4. CÁC BẢNG NGHIỆP VỤ FLASHCARD (GIỮ NGUYÊN 100% CẤU TRÚC GỐC) ─
CREATE TABLE IF NOT EXISTS public.deck_groups (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  description TEXT,
  order_index INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.decks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title TEXT NOT NULL,
  description TEXT,
  level TEXT,
  level_min TEXT DEFAULT NULL,
  level_max TEXT DEFAULT NULL,
  access_level JSONB NOT NULL DEFAULT '{"public": false, "auth": false, "paid": true, "preview": false, "preview_word_limit": 10}',
  group_id UUID REFERENCES public.deck_groups(id) ON DELETE SET NULL,
  word_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.flashcards (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  deck_id UUID NOT NULL REFERENCES public.decks(id) ON DELETE CASCADE,
  content JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_decks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  deck_id UUID NOT NULL REFERENCES public.decks(id) ON DELETE CASCADE,
  progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  learned_count INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  personal_expired_at TIMESTAMPTZ DEFAULT NULL,
  group_expired_at TIMESTAMPTZ DEFAULT NULL,
  is_lifetime BOOLEAN NOT NULL DEFAULT false,
  expired_at TIMESTAMPTZ DEFAULT NULL,
  last_studied_word TEXT DEFAULT NULL,
  last_studied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, deck_id)
);

CREATE TABLE IF NOT EXISTS public.app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.groups (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  description TEXT,
  owner_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  max_users INTEGER NOT NULL DEFAULT 10,
  student_capacity INTEGER NOT NULL DEFAULT 20,
  word_member_quota INTEGER NOT NULL DEFAULT 0,
  word_tier_upgraded BOOLEAN NOT NULL DEFAULT false,
  word_plan_expired_at TIMESTAMPTZ DEFAULT NULL,
  system_access_quota INTEGER NOT NULL DEFAULT 0,
  system_access_expired_at TIMESTAMPTZ DEFAULT NULL,
  max_device_per_user INTEGER NOT NULL DEFAULT 3,
  is_system BOOLEAN NOT NULL DEFAULT false,
  system_type TEXT,
  branding JSONB NOT NULL DEFAULT '{"allow_custom_branding": false, "show_header": true, "show_footer": true, "header_logo_text": null}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.group_users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  is_subadmin BOOLEAN NOT NULL DEFAULT false,
  has_system_access BOOLEAN NOT NULL DEFAULT false,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (group_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.group_decks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  deck_id UUID NOT NULL REFERENCES public.decks(id) ON DELETE CASCADE,
  max_users INTEGER NOT NULL DEFAULT 10,
  expired_at TIMESTAMPTZ DEFAULT NULL,
  UNIQUE (group_id, deck_id)
);

CREATE TABLE IF NOT EXISTS public.group_user_decks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  deck_id UUID NOT NULL REFERENCES public.decks(id) ON DELETE CASCADE,
  assigned_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_group_user_deck UNIQUE (group_id, user_id, deck_id)
);

-- Indexes cho Flashcard
CREATE INDEX IF NOT EXISTS idx_flashcards_deck_id ON public.flashcards(deck_id);
CREATE INDEX IF NOT EXISTS idx_user_decks_user_id ON public.user_decks(user_id);
CREATE INDEX IF NOT EXISTS idx_user_decks_deck_id ON public.user_decks(deck_id);
CREATE INDEX IF NOT EXISTS idx_group_users_uid ON public.group_users(user_id);
CREATE INDEX IF NOT EXISTS idx_group_users_gid ON public.group_users(group_id);
CREATE INDEX IF NOT EXISTS idx_group_decks_gid ON public.group_decks(group_id);
CREATE INDEX IF NOT EXISTS idx_group_decks_did ON public.group_decks(deck_id);
CREATE INDEX IF NOT EXISTS idx_gud_group_deck ON public.group_user_decks(group_id, deck_id);
CREATE INDEX IF NOT EXISTS idx_gud_user ON public.group_user_decks(user_id);

ALTER TABLE public.group_user_decks ENABLE ROW LEVEL SECURITY;

-- ── 5. CÁC BẢNG CỦA SHOP (HUYTUTOR COMMERCE) ─────────────────────
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT DEFAULT '',
  sort_order INT DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  blocks JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  category_slug TEXT DEFAULT '',
  category_name TEXT DEFAULT '',
  sub_section TEXT DEFAULT '',
  code TEXT DEFAULT '',
  title TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  google_form_product_name TEXT DEFAULT '',
  badge_text TEXT DEFAULT '',
  short_desc TEXT DEFAULT '',
  cover_tag TEXT DEFAULT '',
  thumbnail_url TEXT DEFAULT '',
  preview_type VARCHAR(20) DEFAULT 'pdf',
  sample_pdf_source VARCHAR(20) DEFAULT 'drive',
  sample_pdf_url TEXT DEFAULT '',
  watermark_enabled BOOLEAN DEFAULT true,
  watermark_text TEXT DEFAULT 'Huy Tutor',
  preview_images JSONB DEFAULT '[]'::jsonb,
  specs JSONB DEFAULT '[]'::jsonb,
  topics JSONB DEFAULT '[]'::jsonb,
  features JSONB DEFAULT '[]'::jsonb,
  is_featured BOOLEAN DEFAULT false,
  is_combo_eligible BOOLEAN DEFAULT false,
  is_active BOOLEAN DEFAULT true,
  detail_blocks JSONB DEFAULT '[]'::jsonb,
  linked_deck_ids JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.product_formats (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  format_code VARCHAR(50) NOT NULL,
  price INT NOT NULL DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  drive_url TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.product_decks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  deck_id UUID NOT NULL REFERENCES public.decks(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_product_deck UNIQUE (product_id, deck_id)
);

CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  order_code VARCHAR(50) NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT DEFAULT '',
  customer_group VARCHAR(100) DEFAULT '',
  customer_note TEXT DEFAULT '',
  selected_format VARCHAR(50) DEFAULT 'Word',
  flashcard_quantity INT DEFAULT NULL,
  need_invoice BOOLEAN DEFAULT false,
  invoice_company TEXT DEFAULT '',
  invoice_address TEXT DEFAULT '',
  subtotal_amount INT DEFAULT 0,
  discount_percent INT DEFAULT 0,
  discount_amount INT DEFAULT 0,
  total_amount INT NOT NULL DEFAULT 0,
  final_amount INT NOT NULL DEFAULT 0,
  status VARCHAR(50) DEFAULT 'pending',
  payment_status VARCHAR(50) DEFAULT 'pending',
  payment_method VARCHAR(50) DEFAULT 'vietqr',
  payment_ref_id TEXT DEFAULT '',
  paid_at TIMESTAMPTZ,
  view_token VARCHAR(100) DEFAULT '',
  google_form_submitted BOOLEAN DEFAULT false,
  consent_order_processing BOOLEAN DEFAULT true,
  consent_marketing_emails BOOLEAN DEFAULT false,
  order_type VARCHAR(50) NOT NULL DEFAULT 'document',
  flashcard_order_meta JSONB DEFAULT NULL,
  quoted_by TEXT DEFAULT NULL,
  quoted_at TIMESTAMPTZ DEFAULT NULL,
  quote_note TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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

CREATE TABLE IF NOT EXISTS public.order_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public.products(id) ON DELETE SET NULL,
  product_title TEXT NOT NULL,
  google_form_product_name TEXT DEFAULT '',
  format_code VARCHAR(50) NOT NULL,
  unit_price INT NOT NULL DEFAULT 0,
  quantity INT NOT NULL DEFAULT 1,
  subtotal INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_library (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  order_code VARCHAR(50),
  product_slug TEXT NOT NULL,
  product_title TEXT NOT NULL,
  format_code TEXT NOT NULL,
  access_drive_url TEXT DEFAULT '',
  watermarked_pdf_url TEXT DEFAULT '',
  download_count INT NOT NULL DEFAULT 0,
  last_downloaded_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT true,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_user_library_user_product_format UNIQUE (user_id, product_slug, format_code)
);

CREATE TABLE IF NOT EXISTS public.menus (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title TEXT NOT NULL,
  slug TEXT NOT NULL,
  parent_id UUID REFERENCES public.menus(id) ON DELETE CASCADE,
  sort_order INT DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  children JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.homepage_blocks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  block_type VARCHAR(50) NOT NULL,
  title TEXT DEFAULT '',
  content JSONB NOT NULL DEFAULT '{}'::jsonb,
  sort_order INT DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.site_configs (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes cho Shop
CREATE INDEX IF NOT EXISTS idx_products_category ON public.products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_slug ON public.products(slug);
CREATE INDEX IF NOT EXISTS idx_product_decks_pid ON public.product_decks(product_id);
CREATE INDEX IF NOT EXISTS idx_product_decks_did ON public.product_decks(deck_id);
CREATE INDEX IF NOT EXISTS idx_orders_uid ON public.orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_email ON public.orders(customer_email);
CREATE INDEX IF NOT EXISTS idx_orders_type_status ON public.orders(order_type, payment_status);
CREATE INDEX IF NOT EXISTS idx_user_library_uid ON public.user_library(user_id);
CREATE INDEX IF NOT EXISTS idx_groups_owner_uid ON public.groups(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_user_sys_subs_uid ON public.user_system_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_sys_subs_exp ON public.user_system_subscriptions(expired_at);
CREATE INDEX IF NOT EXISTS idx_fc_pending_act_uid ON public.flashcard_pending_activations(user_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_uq_pending_join_target
  ON public.group_join_requests(target_user_id)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_gjr_group_status ON public.group_join_requests(group_id, status);
CREATE INDEX IF NOT EXISTS idx_gjr_status ON public.group_join_requests(status);
CREATE INDEX IF NOT EXISTS idx_fc_ent_grants_uid ON public.flashcard_entitlement_grants(user_id);

ALTER TABLE public.product_decks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_system_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcard_pending_activations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_join_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flashcard_entitlement_grants ENABLE ROW LEVEL SECURITY;

-- ── 5.1 BẬT RLS CHO TOÀN BỘ BẢNG LÕI (DENY ANON/AUTHENTICATED, SERVICE_ROLE FULL ACCESS) ──
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to users" ON public.users;
CREATE POLICY "Deny public access to users" ON public.users FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on users" ON public.users;
CREATE POLICY "Service role full access on users" ON public.users FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to user_sessions" ON public.user_sessions;
CREATE POLICY "Deny public access to user_sessions" ON public.user_sessions FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on user_sessions" ON public.user_sessions;
CREATE POLICY "Service role full access on user_sessions" ON public.user_sessions FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.user_devices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to user_devices" ON public.user_devices;
CREATE POLICY "Deny public access to user_devices" ON public.user_devices FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on user_devices" ON public.user_devices;
CREATE POLICY "Service role full access on user_devices" ON public.user_devices FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.deck_groups ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to deck_groups" ON public.deck_groups;
CREATE POLICY "Deny public access to deck_groups" ON public.deck_groups FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on deck_groups" ON public.deck_groups;
CREATE POLICY "Service role full access on deck_groups" ON public.deck_groups FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.decks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to decks" ON public.decks;
CREATE POLICY "Deny public access to decks" ON public.decks FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on decks" ON public.decks;
CREATE POLICY "Service role full access on decks" ON public.decks FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.flashcards ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to flashcards" ON public.flashcards;
CREATE POLICY "Deny public access to flashcards" ON public.flashcards FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on flashcards" ON public.flashcards;
CREATE POLICY "Service role full access on flashcards" ON public.flashcards FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.user_decks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to user_decks" ON public.user_decks;
CREATE POLICY "Deny public access to user_decks" ON public.user_decks FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on user_decks" ON public.user_decks;
CREATE POLICY "Service role full access on user_decks" ON public.user_decks FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to app_settings" ON public.app_settings;
CREATE POLICY "Deny public access to app_settings" ON public.app_settings FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on app_settings" ON public.app_settings;
CREATE POLICY "Service role full access on app_settings" ON public.app_settings FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to groups" ON public.groups;
CREATE POLICY "Deny public access to groups" ON public.groups FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on groups" ON public.groups;
CREATE POLICY "Service role full access on groups" ON public.groups FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.group_users ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to group_users" ON public.group_users;
CREATE POLICY "Deny public access to group_users" ON public.group_users FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on group_users" ON public.group_users;
CREATE POLICY "Service role full access on group_users" ON public.group_users FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.group_decks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to group_decks" ON public.group_decks;
CREATE POLICY "Deny public access to group_decks" ON public.group_decks FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on group_decks" ON public.group_decks;
CREATE POLICY "Service role full access on group_decks" ON public.group_decks FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to categories" ON public.categories;
CREATE POLICY "Deny public access to categories" ON public.categories FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on categories" ON public.categories;
CREATE POLICY "Service role full access on categories" ON public.categories FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to products" ON public.products;
CREATE POLICY "Deny public access to products" ON public.products FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on products" ON public.products;
CREATE POLICY "Service role full access on products" ON public.products FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.product_formats ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to product_formats" ON public.product_formats;
CREATE POLICY "Deny public access to product_formats" ON public.product_formats FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on product_formats" ON public.product_formats;
CREATE POLICY "Service role full access on product_formats" ON public.product_formats FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to orders" ON public.orders;
CREATE POLICY "Deny public access to orders" ON public.orders FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on orders" ON public.orders;
CREATE POLICY "Service role full access on orders" ON public.orders FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to order_items" ON public.order_items;
CREATE POLICY "Deny public access to order_items" ON public.order_items FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on order_items" ON public.order_items;
CREATE POLICY "Service role full access on order_items" ON public.order_items FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.user_library ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to user_library" ON public.user_library;
CREATE POLICY "Deny public access to user_library" ON public.user_library FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on user_library" ON public.user_library;
CREATE POLICY "Service role full access on user_library" ON public.user_library FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.menus ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to menus" ON public.menus;
CREATE POLICY "Deny public access to menus" ON public.menus FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on menus" ON public.menus;
CREATE POLICY "Service role full access on menus" ON public.menus FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.homepage_blocks ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to homepage_blocks" ON public.homepage_blocks;
CREATE POLICY "Deny public access to homepage_blocks" ON public.homepage_blocks FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on homepage_blocks" ON public.homepage_blocks;
CREATE POLICY "Service role full access on homepage_blocks" ON public.homepage_blocks FOR ALL TO service_role USING (true) WITH CHECK (true);

ALTER TABLE public.site_configs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Deny public access to site_configs" ON public.site_configs;
CREATE POLICY "Deny public access to site_configs" ON public.site_configs FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on site_configs" ON public.site_configs;
CREATE POLICY "Service role full access on site_configs" ON public.site_configs FOR ALL TO service_role USING (true) WITH CHECK (true);

-- Explicit deny/service_role policies cho các bảng đã bật RLS ở trên
DROP POLICY IF EXISTS "Deny public access to group_user_decks" ON public.group_user_decks;
CREATE POLICY "Deny public access to group_user_decks" ON public.group_user_decks FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on group_user_decks" ON public.group_user_decks;
CREATE POLICY "Service role full access on group_user_decks" ON public.group_user_decks FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Deny public access to product_decks" ON public.product_decks;
CREATE POLICY "Deny public access to product_decks" ON public.product_decks FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on product_decks" ON public.product_decks;
CREATE POLICY "Service role full access on product_decks" ON public.product_decks FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Deny public access to user_system_subscriptions" ON public.user_system_subscriptions;
CREATE POLICY "Deny public access to user_system_subscriptions" ON public.user_system_subscriptions FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on user_system_subscriptions" ON public.user_system_subscriptions;
CREATE POLICY "Service role full access on user_system_subscriptions" ON public.user_system_subscriptions FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Deny public access to flashcard_pending_activations" ON public.flashcard_pending_activations;
CREATE POLICY "Deny public access to flashcard_pending_activations" ON public.flashcard_pending_activations FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on flashcard_pending_activations" ON public.flashcard_pending_activations;
CREATE POLICY "Service role full access on flashcard_pending_activations" ON public.flashcard_pending_activations FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Deny public access to group_join_requests" ON public.group_join_requests;
CREATE POLICY "Deny public access to group_join_requests" ON public.group_join_requests FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on group_join_requests" ON public.group_join_requests;
CREATE POLICY "Service role full access on group_join_requests" ON public.group_join_requests FOR ALL TO service_role USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Deny public access to flashcard_entitlement_grants" ON public.flashcard_entitlement_grants;
CREATE POLICY "Deny public access to flashcard_entitlement_grants" ON public.flashcard_entitlement_grants FOR ALL TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Service role full access on flashcard_entitlement_grants" ON public.flashcard_entitlement_grants;
CREATE POLICY "Service role full access on flashcard_entitlement_grants" ON public.flashcard_entitlement_grants FOR ALL TO service_role USING (true) WITH CHECK (true);

-- ── 6. CÁC HÀM BẢO MẬT & TÍNH TOÁN NGHIỆP VỤ ─────────────────────
CREATE OR REPLACE FUNCTION public.is_admin(p_user_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = p_user_id AND role = 'ADMIN'
  );
$$;

-- Overload tương thích hàm is_admin() không tham số (gắn chặt với auth.uid())
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid() AND role = 'ADMIN'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_subadmin(p_user_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_users 
    WHERE user_id = p_user_id AND is_subadmin = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_subadmin()
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_users 
    WHERE user_id = auth.uid() AND is_subadmin = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_group_subadmin(p_group_id UUID, p_user_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.group_users
    WHERE group_id = p_group_id AND user_id = p_user_id AND is_subadmin = true
  );
$$;

-- Hàm tự động đếm số từ vựng trong bộ thẻ Flashcard
CREATE OR REPLACE FUNCTION public.calculate_deck_words(target_deck_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  total INTEGER := 0;
BEGIN
  SELECT COALESCE(SUM(
    jsonb_array_length(
      CASE 
        WHEN jsonb_typeof(tab->'vocabulary') = 'array' THEN tab->'vocabulary'
        ELSE '[]'::jsonb
      END
    )
  ), 0)
  INTO total
  FROM public.flashcards f,
       LATERAL (
         SELECT value as tab 
         FROM jsonb_array_elements(
           CASE 
             WHEN jsonb_typeof(f.content->'tabs') = 'array' THEN f.content->'tabs'
             WHEN jsonb_typeof(f.content) = 'array' THEN f.content
             ELSE '[]'::jsonb
           END
         )
       ) tabs
  WHERE f.deck_id = target_deck_id;

  RETURN total;
END;
$$;

-- Trigger tự động cập nhật word_count khi thêm/sửa/xóa thẻ flashcards
CREATE OR REPLACE FUNCTION public.trg_update_deck_word_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  d_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    d_id := OLD.deck_id;
  ELSE
    d_id := NEW.deck_id;
  END IF;

  IF d_id IS NOT NULL THEN
    UPDATE public.decks
    SET word_count = public.calculate_deck_words(d_id)
    WHERE id = d_id;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_flashcards_word_count ON public.flashcards;
CREATE TRIGGER trg_flashcards_word_count
AFTER INSERT OR UPDATE OR DELETE ON public.flashcards
FOR EACH ROW
EXECUTE FUNCTION public.trg_update_deck_word_count();

