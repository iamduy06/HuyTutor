-- ====================================================================
-- FILE: shop/app/api/sql/10_blog_posts.sql
-- MỤC ĐÍCH: BẢNG PUBLIC.BLOG_CATEGORIES & PUBLIC.BLOG_POSTS
-- BẢO MẬT: RLS BẬT, CHẶN ANON, CHỈ SERVICE_ROLE CÓ TOÀN QUYỀN
-- ====================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Bảng chuyên mục Blog
CREATE TABLE IF NOT EXISTS public.blog_categories (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  sort_order INT NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_blog_categories_slug ON public.blog_categories(slug);
CREATE INDEX IF NOT EXISTS idx_blog_categories_active_sort ON public.blog_categories(is_active, sort_order);

ALTER TABLE public.blog_categories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Deny anon access to blog_categories" ON public.blog_categories;
CREATE POLICY "Deny anon access to blog_categories" ON public.blog_categories
  FOR ALL TO anon USING (false);

DROP POLICY IF EXISTS "Service role full access on blog_categories" ON public.blog_categories;
CREATE POLICY "Service role full access on blog_categories" ON public.blog_categories
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2. Bảng bài viết Blog
CREATE TABLE IF NOT EXISTS public.blog_posts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  excerpt TEXT NOT NULL DEFAULT '',
  cover_image TEXT NOT NULL DEFAULT '',
  cover_caption TEXT NOT NULL DEFAULT '',
  category_slug TEXT NOT NULL DEFAULT '',
  category_name TEXT NOT NULL DEFAULT '',
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  author_name TEXT NOT NULL DEFAULT 'Huy Tutor',
  content_json JSONB NOT NULL DEFAULT '{"type":"doc","content":[]}'::jsonb,
  content_html TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  is_featured BOOLEAN NOT NULL DEFAULT false,
  reading_time_minutes INT NOT NULL DEFAULT 1,
  view_count INT NOT NULL DEFAULT 0,
  meta_title TEXT NOT NULL DEFAULT '',
  meta_description TEXT NOT NULL DEFAULT '',
  published_at TIMESTAMPTZ DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_blog_posts_slug ON public.blog_posts(slug);
CREATE INDEX IF NOT EXISTS idx_blog_posts_status_published ON public.blog_posts(status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_blog_posts_category ON public.blog_posts(category_slug);
CREATE INDEX IF NOT EXISTS idx_blog_posts_featured ON public.blog_posts(is_featured, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_blog_posts_tags_gin ON public.blog_posts USING GIN (tags);

ALTER TABLE public.blog_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Deny anon access to blog_posts" ON public.blog_posts;
CREATE POLICY "Deny anon access to blog_posts" ON public.blog_posts
  FOR ALL TO anon USING (false);

DROP POLICY IF EXISTS "Service role full access on blog_posts" ON public.blog_posts;
CREATE POLICY "Service role full access on blog_posts" ON public.blog_posts
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 3. Trigger tự động cập nhật updated_at
CREATE OR REPLACE FUNCTION public.set_blog_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_blog_categories_updated_at ON public.blog_categories;
CREATE TRIGGER trigger_blog_categories_updated_at
  BEFORE UPDATE ON public.blog_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_blog_updated_at();

DROP TRIGGER IF EXISTS trigger_blog_posts_updated_at ON public.blog_posts;
CREATE TRIGGER trigger_blog_posts_updated_at
  BEFORE UPDATE ON public.blog_posts
  FOR EACH ROW EXECUTE FUNCTION public.set_blog_updated_at();

-- 4. RPC tăng lượt xem nguyên tử (chỉ service_role gọi qua Backend API)
CREATE OR REPLACE FUNCTION public.increment_blog_post_views(p_slug TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.blog_posts
  SET view_count = view_count + 1
  WHERE slug = p_slug AND status = 'published';
END;
$$;

REVOKE ALL ON FUNCTION public.increment_blog_post_views(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_blog_post_views(TEXT) TO service_role;
