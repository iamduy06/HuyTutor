-- ====================================================================
-- MIGRATION: 20261201_custom_pages_unified.sql
-- MỤC TIÊU:
-- 1. TẠO BẢNG PUBLIC.CUSTOM_PAGES LƯU TRỮ THỐNG NHẤT CÁC TRANG TIỆN ÍCH & CHÍNH SÁCH THEO KHỐI (BLOCKS)
-- 2. KÍCH HOẠT ROW LEVEL SECURITY (RLS) - CHẶN ANON, CHỈ CHO PHÉP SERVICE_ROLE
-- 3. CHUYỂN ĐỔI DỮ LIỆU HIỆN CÓ TỪ PUBLIC.SITE_CONFIGS SANG PUBLIC.CUSTOM_PAGES (IDEMPOTENT)
--    - CHỈ CHUYỂN ĐỔI CÁC KEY THỰC SỰ TỒN TẠI TRONG SITE_CONFIGS
--    - TUYỆT ĐỐI KHÔNG SEED HOẶC TẠO GIẢ CÁC TRANG KHÔNG TỒN TẠI
-- ====================================================================

-- 1. Tạo bảng public.custom_pages
CREATE TABLE IF NOT EXISTS public.custom_pages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  slug TEXT NOT NULL UNIQUE,
  aliases JSONB NOT NULL DEFAULT '[]'::jsonb,
  title TEXT NOT NULL,
  meta_description TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  blocks JSONB NOT NULL DEFAULT '[]'::jsonb,
  sort_order INT NOT NULL DEFAULT 0,
  legacy_key TEXT DEFAULT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Tạo chỉ mục tối ưu truy vấn theo slug, aliases và trạng thái
CREATE INDEX IF NOT EXISTS idx_custom_pages_slug ON public.custom_pages(slug);
CREATE INDEX IF NOT EXISTS idx_custom_pages_active ON public.custom_pages(is_active, sort_order);
CREATE INDEX IF NOT EXISTS idx_custom_pages_aliases ON public.custom_pages USING GIN (aliases);

-- 3. Kích hoạt Row Level Security (RLS): Chặn anon, chỉ service_role có toàn quyền
ALTER TABLE public.custom_pages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Deny anon access to custom_pages" ON public.custom_pages;
CREATE POLICY "Deny anon access to custom_pages" ON public.custom_pages
  FOR ALL TO anon
  USING (false);

DROP POLICY IF EXISTS "Service role full access on custom_pages" ON public.custom_pages;
CREATE POLICY "Service role full access on custom_pages" ON public.custom_pages
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- 4. Trigger tự động cập nhật updated_at khi UPDATE
CREATE OR REPLACE FUNCTION public.set_custom_pages_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_custom_pages_updated_at ON public.custom_pages;
CREATE TRIGGER trigger_custom_pages_updated_at
  BEFORE UPDATE ON public.custom_pages
  FOR EACH ROW
  EXECUTE FUNCTION public.set_custom_pages_updated_at();

-- 5. Idempotent Data Backfill từ public.site_configs sang public.custom_pages
DO $$
DECLARE
  v_row RECORD;
  v_val JSONB;
  v_mode TEXT;
  v_blocks JSONB;
  v_existing_blocks JSONB;
  v_item JSONB;
  v_idx INT;
  v_slug TEXT;
  v_aliases JSONB;
  v_title TEXT;
  v_meta TEXT;
  v_sort INT;
  v_qr_url TEXT;
  v_qr_base_url TEXT;
  v_qr_sep TEXT;
  v_bank_name TEXT;
  v_acc_num TEXT;
  v_acc_holder TEXT;
  v_esc_qr TEXT;
  v_esc_bank TEXT;
  v_esc_acc TEXT;
  v_esc_holder TEXT;
  v_default_amt BIGINT;
  v_html TEXT;
  v_migrated_slugs JSONB := '[]'::jsonb;
  v_page_id UUID;
  v_marker JSONB;
  v_from_fallback BOOLEAN := false;
  v_is_active BOOLEAN;
  v_sort_order INT;
BEGIN
  IF to_regclass('public.site_configs') IS NULL THEN
    RETURN;
  END IF;

  -- Chỉ thực thi khi chưa có cờ hoặc đang ở chế độ site_configs_fallback cần nâng cấp lên custom_pages_table
  SELECT value INTO v_marker FROM public.site_configs WHERE key = 'utility_pages_migrated_v1';
  IF FOUND THEN
    IF COALESCE(v_marker->>'storage', '') = 'site_configs_fallback' THEN
      v_from_fallback := true;
    ELSE
      RETURN;
    END IF;
  END IF;

  IF NOT v_from_fallback THEN
  -- 5.1 Chuyển đổi 5 trang chính sách & điều khoản (nếu tồn tại trong site_configs)
  FOR v_row IN
    SELECT key, value
    FROM public.site_configs
    WHERE key IN (
      'privacy_policy_config',
      'payment_delivery_policy_config',
      'refund_policy_config',
      'copyright_policy_config',
      'terms_page_config'
    )
  LOOP
    v_val := COALESCE(v_row.value, '{}'::jsonb);
    v_mode := COALESCE(v_val->>'render_mode', 'legacy');
    v_existing_blocks := CASE
      WHEN jsonb_typeof(v_val->'blocks') = 'array' THEN v_val->'blocks'
      ELSE '[]'::jsonb
    END;

    IF v_row.key = 'privacy_policy_config' THEN
      v_slug := 'privacy-policy';
      v_aliases := '["chinh-sach-bao-mat"]'::jsonb;
      v_title := COALESCE(NULLIF(TRIM(v_val->>'title'), ''), 'Chính sách bảo mật');
      v_sort := 1;
    ELSIF v_row.key = 'payment_delivery_policy_config' THEN
      v_slug := 'payment-delivery-policy';
      v_aliases := '["chinh-sach-thanh-toan-giao-hang", "thanh-toan-va-giao-hang"]'::jsonb;
      v_title := COALESCE(NULLIF(TRIM(v_val->>'title'), ''), 'Chính sách thanh toán & giao hàng');
      v_sort := 2;
    ELSIF v_row.key = 'refund_policy_config' THEN
      v_slug := 'refund-policy';
      v_aliases := '["chinh-sach-hoan-tien"]'::jsonb;
      v_title := COALESCE(NULLIF(TRIM(v_val->>'title'), ''), 'Chính sách hoàn tiền');
      v_sort := 3;
    ELSIF v_row.key = 'copyright_policy_config' THEN
      v_slug := 'copyright-policy';
      v_aliases := '["chinh-sach-ban-quyen", "ban-quyen-va-so-huu"]'::jsonb;
      v_title := COALESCE(NULLIF(TRIM(v_val->>'title'), ''), 'Chính sách bản quyền');
      v_sort := 4;
    ELSE
      v_slug := 'terms-of-service';
      v_aliases := '["dieu-khoan-su-dung", "terms"]'::jsonb;
      v_title := COALESCE(NULLIF(TRIM(v_val->>'title'), ''), 'Điều khoản sử dụng');
      v_sort := 5;
    END IF;

    v_meta := COALESCE(v_val->>'description', '');
    v_blocks := '[]'::jsonb;

    IF v_mode = 'blocks' THEN
      v_blocks := v_existing_blocks;
    ELSE
      IF COALESCE(TRIM(v_val->>'last_updated'), '') <> '' THEN
        v_blocks := v_blocks || jsonb_build_array(
          jsonb_build_object(
            'id', v_row.key || '_updated',
            'type', 'rich_text',
            'title', 'Cập nhật lần cuối',
            'content', v_val->>'last_updated',
            'is_active', true
          )
        );
      END IF;

      IF jsonb_typeof(v_val->'sections') = 'array' THEN
        v_idx := 0;
        FOR v_item IN SELECT * FROM jsonb_array_elements(v_val->'sections')
        LOOP
          v_idx := v_idx + 1;
          v_blocks := v_blocks || jsonb_build_array(
            jsonb_build_object(
              'id', COALESCE(NULLIF(v_item->>'id', ''), v_row.key || '_sec_' || v_idx::text),
              'type', 'rich_text',
              'title', COALESCE(v_item->>'title', ''),
              'content', COALESCE(v_item->>'content', ''),
              'is_active', true
            )
          );
        END LOOP;
      END IF;

      IF v_mode = 'hybrid' THEN
        v_blocks := v_blocks || v_existing_blocks;
      END IF;
    END IF;

    INSERT INTO public.custom_pages (
      slug, aliases, title, meta_description, is_active, blocks, sort_order, legacy_key
    )
    VALUES (
      v_slug, v_aliases, v_title, v_meta, true, v_blocks, v_sort, v_row.key
    )
    ON CONFLICT (slug) DO NOTHING;

    v_migrated_slugs := v_migrated_slugs || to_jsonb(v_slug);
  END LOOP;

  -- 5.2 Chuyển đổi faq_page_config
  SELECT value INTO v_val FROM public.site_configs WHERE key = 'faq_page_config';
  IF FOUND THEN
    v_val := COALESCE(v_val, '{}'::jsonb);
    v_mode := COALESCE(v_val->>'render_mode', 'legacy');
    v_existing_blocks := CASE WHEN jsonb_typeof(v_val->'blocks') = 'array' THEN v_val->'blocks' ELSE '[]'::jsonb END;
    v_blocks := '[]'::jsonb;

    IF v_mode = 'blocks' THEN
      v_blocks := v_existing_blocks;
    ELSE
      IF jsonb_typeof(v_val->'faqs') = 'array' AND jsonb_array_length(v_val->'faqs') > 0 THEN
        v_blocks := jsonb_build_array(
          jsonb_build_object(
            'id', 'faq_items_block',
            'type', 'accordion_faq',
            'title', 'Câu hỏi thường gặp',
            'items', (
              SELECT COALESCE(jsonb_agg(
                jsonb_build_object(
                  'id', COALESCE(NULLIF(elem->>'id', ''), 'faq_' || ord::text),
                  'title', COALESCE(elem->>'question', ''),
                  'desc', COALESCE(elem->>'answer', '')
                )
              ), '[]'::jsonb)
              FROM jsonb_array_elements(v_val->'faqs') WITH ORDINALITY AS t(elem, ord)
            ),
            'is_active', true
          )
        );
      END IF;
      IF v_mode = 'hybrid' THEN
        v_blocks := v_blocks || v_existing_blocks;
      END IF;
    END IF;

    INSERT INTO public.custom_pages (
      slug, aliases, title, meta_description, is_active, blocks, sort_order, legacy_key
    )
    VALUES (
      'faq',
      '["cau-hoi-thuong-gap"]'::jsonb,
      COALESCE(NULLIF(TRIM(v_val->>'title'), ''), 'Câu hỏi thường gặp'),
      COALESCE(v_val->>'description', ''),
      true,
      v_blocks,
      6,
      'faq_page_config'
    )
    ON CONFLICT (slug) DO NOTHING;

    v_migrated_slugs := v_migrated_slugs || to_jsonb('faq'::text);
  END IF;

  -- 5.3 Chuyển đổi hc_rewards_page_config
  SELECT value INTO v_val FROM public.site_configs WHERE key = 'hc_rewards_page_config';
  IF FOUND THEN
    v_val := COALESCE(v_val, '{}'::jsonb);
    v_mode := COALESCE(v_val->>'render_mode', 'legacy');
    v_existing_blocks := CASE WHEN jsonb_typeof(v_val->'blocks') = 'array' THEN v_val->'blocks' ELSE '[]'::jsonb END;
    v_blocks := '[]'::jsonb;

    IF v_mode = 'blocks' THEN
      v_blocks := v_existing_blocks;
    ELSE
      IF jsonb_typeof(v_val->'benefits') = 'array' AND jsonb_array_length(v_val->'benefits') > 0 THEN
        v_blocks := jsonb_build_array(
          jsonb_build_object(
            'id', 'hc_rewards_benefits_block',
            'type', 'cards_grid',
            'title', COALESCE(NULLIF(TRIM(v_val->>'lookup_title'), ''), 'Quyền lợi thành viên'),
            'items', (
              SELECT COALESCE(jsonb_agg(
                jsonb_build_object(
                  'id', COALESCE(NULLIF(elem->>'id', ''), 'benefit_' || ord::text),
                  'title', COALESCE(elem->>'title', ''),
                  'desc', COALESCE(elem->>'desc', ''),
                  'icon', '★'
                )
              ), '[]'::jsonb)
              FROM jsonb_array_elements(v_val->'benefits') WITH ORDINALITY AS t(elem, ord)
            ),
            'is_active', true
          )
        );
      END IF;
      IF v_mode = 'hybrid' THEN
        v_blocks := v_blocks || v_existing_blocks;
      END IF;
    END IF;

    INSERT INTO public.custom_pages (
      slug, aliases, title, meta_description, is_active, blocks, sort_order, legacy_key
    )
    VALUES (
      'hc-rewards',
      '[]'::jsonb,
      COALESCE(NULLIF(TRIM(v_val->>'title'), ''), 'HC Rewards'),
      COALESCE(v_val->>'description', ''),
      true,
      v_blocks,
      7,
      'hc_rewards_page_config'
    )
    ON CONFLICT (slug) DO NOTHING;

    v_migrated_slugs := v_migrated_slugs || to_jsonb('hc-rewards'::text);
  END IF;

  -- 5.4 Chuyển đổi soan_tai_lieu_page_config
  SELECT value INTO v_val FROM public.site_configs WHERE key = 'soan_tai_lieu_page_config';
  IF FOUND THEN
    v_val := COALESCE(v_val, '{}'::jsonb);
    v_mode := COALESCE(v_val->>'render_mode', 'legacy');
    v_existing_blocks := CASE WHEN jsonb_typeof(v_val->'blocks') = 'array' THEN v_val->'blocks' ELSE '[]'::jsonb END;
    v_blocks := '[]'::jsonb;

    IF v_mode = 'blocks' THEN
      v_blocks := v_existing_blocks;
    ELSE
      IF jsonb_typeof(v_val->'commitments') = 'array' AND jsonb_array_length(v_val->'commitments') > 0 THEN
        v_blocks := jsonb_build_array(
          jsonb_build_object(
            'id', 'soan_commitments_block',
            'type', 'cards_grid',
            'title', COALESCE(NULLIF(TRIM(v_val->>'form_title'), ''), 'Cam kết chất lượng biên soạn'),
            'items', (
              SELECT COALESCE(jsonb_agg(
                jsonb_build_object(
                  'id', COALESCE(NULLIF(elem->>'id', ''), 'commitment_' || ord::text),
                  'title', COALESCE(elem->>'title', ''),
                  'desc', COALESCE(elem->>'desc', ''),
                  'icon', '✓'
                )
              ), '[]'::jsonb)
              FROM jsonb_array_elements(v_val->'commitments') WITH ORDINALITY AS t(elem, ord)
            ),
            'is_active', true
          )
        );
      END IF;
      IF v_mode = 'hybrid' THEN
        v_blocks := v_blocks || v_existing_blocks;
      END IF;
    END IF;

    INSERT INTO public.custom_pages (
      slug, aliases, title, meta_description, is_active, blocks, sort_order, legacy_key
    )
    VALUES (
      'soan-tai-lieu',
      '[]'::jsonb,
      COALESCE(NULLIF(TRIM(v_val->>'title'), ''), 'Soạn tài liệu theo yêu cầu'),
      COALESCE(v_val->>'description', ''),
      true,
      v_blocks,
      8,
      'soan_tai_lieu_page_config'
    )
    ON CONFLICT (slug) DO NOTHING;

    v_migrated_slugs := v_migrated_slugs || to_jsonb('soan-tai-lieu'::text);
  END IF;

  -- 5.5 Chuyển đổi donate_page_config
  SELECT value INTO v_val FROM public.site_configs WHERE key = 'donate_page_config';
  IF FOUND THEN
    v_val := COALESCE(v_val, '{}'::jsonb);
    v_mode := COALESCE(v_val->>'render_mode', 'legacy');
    v_existing_blocks := CASE WHEN jsonb_typeof(v_val->'blocks') = 'array' THEN v_val->'blocks' ELSE '[]'::jsonb END;
    v_blocks := '[]'::jsonb;

    IF v_mode = 'blocks' THEN
      v_blocks := v_existing_blocks;
    ELSE
      IF COALESCE(TRIM(v_val->>'message'), '') <> '' THEN
        v_blocks := v_blocks || jsonb_build_array(
          jsonb_build_object(
            'id', 'donate_message_block',
            'type', 'rich_text',
            'title', COALESCE(NULLIF(TRIM(v_val->>'title'), ''), 'Lời ngỏ'),
            'content', v_val->>'message',
            'is_active', true
          )
        );
      END IF;

      v_bank_name := TRIM(COALESCE(v_val->>'bank_name', ''));
      v_acc_num := TRIM(COALESCE(v_val->>'account_number', ''));
      v_acc_holder := TRIM(COALESCE(v_val->>'account_holder', ''));
      BEGIN
        v_default_amt := GREATEST(
          0,
          COALESCE(
            ROUND(
              NULLIF(
                regexp_replace(TRIM(COALESCE(v_val->>'default_amount', '0')), '[^0-9.]', '', 'g'),
                ''
              )::numeric
            )::bigint,
            0
          )
        );
      EXCEPTION WHEN OTHERS THEN
        v_default_amt := 0;
      END;

      IF v_bank_name <> '' OR v_acc_num <> '' OR v_acc_holder <> '' THEN
        v_qr_url := TRIM(COALESCE(v_val->>'qr_image_url', ''));
        IF v_qr_url = 'your-value' THEN
          v_qr_url := '';
        END IF;

        IF v_qr_url = '' THEN
          v_qr_base_url := TRIM(COALESCE(
            NULLIF(NULLIF(v_val->>'qr_base_url', ''), 'your-value'),
            NULLIF(NULLIF(current_setting('app.sepay_qr_base_url', true), ''), 'your-value'),
            ''
          ));
          IF v_qr_base_url = '' THEN
            SELECT TRIM(COALESCE(
              CASE
                WHEN jsonb_typeof(value) = 'string' THEN value #>> '{}'
                ELSE COALESCE(value->>'qr_base_url', value->>'url', '')
              END,
              ''
            ))
            INTO v_qr_base_url
            FROM public.site_configs
            WHERE key = 'sepay_qr_base_url';
            v_qr_base_url := COALESCE(v_qr_base_url, '');
          END IF;

          v_qr_base_url := regexp_replace(v_qr_base_url, '/+$', '');
          IF v_qr_base_url <> '' AND v_qr_base_url <> 'your-value' AND v_bank_name <> '' AND v_acc_num <> '' THEN
            v_qr_sep := CASE WHEN position('?' in v_qr_base_url) > 0 THEN '&' ELSE '?' END;
            v_qr_url := v_qr_base_url || v_qr_sep
              || 'bank=' || replace(replace(replace(v_bank_name, '%', '%25'), '&', '%26'), ' ', '%20')
              || '&acc=' || replace(replace(replace(v_acc_num, '%', '%25'), '&', '%26'), ' ', '')
              || '&template=compact2&amount=' || v_default_amt::text
              || '&des=UNG%20HO%20TAC%20GIA';
          END IF;
        END IF;

        v_esc_qr := replace(replace(replace(replace(replace(v_qr_url, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;');
        v_esc_bank := replace(replace(replace(replace(replace(v_bank_name, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;');
        v_esc_acc := replace(replace(replace(replace(replace(v_acc_num, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;');
        v_esc_holder := replace(replace(replace(replace(replace(v_acc_holder, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;');

        v_html := '<div style="max-width:480px;margin:0 auto;border:1px solid #e5e7eb;padding:20px;background:#ffffff;text-align:center;">';
        IF v_esc_qr <> '' THEN
          v_html := v_html || '<img src="' || v_esc_qr || '" alt="VietQR" style="width:176px;height:176px;object-fit:contain;margin:0 auto 14px;border:1px solid #e5e7eb;padding:4px;" />';
        END IF;
        v_html := v_html || '<div style="font-size:13px;color:#374151;line-height:1.7;">';
        IF v_esc_bank <> '' THEN
          v_html := v_html || '<div>Ngân hàng: <strong>' || v_esc_bank || '</strong></div>';
        END IF;
        IF v_esc_acc <> '' THEN
          v_html := v_html || '<div>Số tài khoản: <strong style="color:#e60049;">' || v_esc_acc || '</strong></div>';
        END IF;
        IF v_esc_holder <> '' THEN
          v_html := v_html || '<div>Chủ tài khoản: <strong>' || v_esc_holder || '</strong></div>';
        END IF;
        IF v_default_amt > 0 THEN
          v_html := v_html || '<div>Số tiền gợi ý: <strong>' || replace(to_char(v_default_amt, 'FM999,999,999,999'), ',', '.') || 'đ</strong></div>';
        END IF;
        v_html := v_html || '<div>Nội dung chuyển khoản: <strong>UNG HO TAC GIA</strong></div>';
        v_html := v_html || '</div></div>';

        v_blocks := v_blocks || jsonb_build_array(
          jsonb_build_object(
            'id', 'donate_bank_block',
            'type', 'custom_html',
            'admin_label', 'Thông tin chuyển khoản & VietQR',
            'title', 'Thông tin chuyển khoản & VietQR',
            'html_content', v_html,
            'container_mode', 'boxed',
            'no_padding', false,
            'is_active', true
          )
        );
      END IF;

      IF v_mode = 'hybrid' THEN
        v_blocks := v_blocks || v_existing_blocks;
      END IF;
    END IF;

    INSERT INTO public.custom_pages (
      slug, aliases, title, meta_description, is_active, blocks, sort_order, legacy_key
    )
    VALUES (
      'donate',
      '["ung-ho-tac-gia"]'::jsonb,
      COALESCE(NULLIF(TRIM(v_val->>'title'), ''), 'Ủng hộ tác giả'),
      COALESCE(v_val->>'message', ''),
      true,
      v_blocks,
      9,
      'donate_page_config'
    )
    ON CONFLICT (slug) DO NOTHING;

    v_migrated_slugs := v_migrated_slugs || to_jsonb('donate'::text);
  END IF;
  END IF;

  -- 5.6 Chuyển đổi custom_pages_config.pages (nếu tồn tại)
  SELECT value INTO v_val FROM public.site_configs WHERE key = 'custom_pages_config';
  IF FOUND AND jsonb_typeof(v_val->'pages') = 'array' THEN
    v_idx := 10;
    FOR v_item IN SELECT * FROM jsonb_array_elements(v_val->'pages')
    LOOP
      IF jsonb_typeof(v_item) <> 'object' THEN
        CONTINUE;
      END IF;
      v_idx := v_idx + 1;
      v_slug := regexp_replace(LOWER(TRIM(COALESCE(v_item->>'slug', ''))), '[^a-z0-9-]+', '-', 'g');
      v_slug := regexp_replace(v_slug, '-+', '-', 'g');
      v_slug := trim(both '-' from v_slug);
      IF v_slug = '' THEN
        CONTINUE;
      END IF;

      BEGIN
        v_page_id := COALESCE(NULLIF(TRIM(v_item->>'id'), '')::uuid, uuid_generate_v4());
      EXCEPTION WHEN OTHERS THEN
        v_page_id := uuid_generate_v4();
      END;

      BEGIN
        v_is_active := COALESCE(NULLIF(TRIM(v_item->>'is_active'), '')::boolean, true);
      EXCEPTION WHEN OTHERS THEN
        v_is_active := true;
      END;

      BEGIN
        v_sort_order := COALESCE(ROUND(NULLIF(TRIM(v_item->>'sort_order'), '')::numeric)::int, v_idx);
      EXCEPTION WHEN OTHERS THEN
        v_sort_order := v_idx;
      END;

      INSERT INTO public.custom_pages (
        id,
        slug,
        aliases,
        title,
        meta_description,
        is_active,
        blocks,
        sort_order,
        legacy_key
      )
      VALUES (
        v_page_id,
        v_slug,
        CASE WHEN jsonb_typeof(v_item->'aliases') = 'array' THEN v_item->'aliases' ELSE '[]'::jsonb END,
        COALESCE(NULLIF(TRIM(v_item->>'title'), ''), v_slug),
        COALESCE(v_item->>'meta_description', ''),
        v_is_active,
        CASE WHEN jsonb_typeof(v_item->'blocks') = 'array' THEN v_item->'blocks' ELSE '[]'::jsonb END,
        v_sort_order,
        'custom_pages_config'
      )
      ON CONFLICT (slug) DO NOTHING;

      v_migrated_slugs := v_migrated_slugs || to_jsonb(v_slug);
    END LOOP;
  END IF;

  -- 5.7 Ghi nhận hoàn tất chuyển đổi một lần duy nhất
  INSERT INTO public.site_configs (key, value, description, updated_at)
  VALUES (
    'utility_pages_migrated_v1',
    jsonb_build_object(
      'migratedAt', NOW(),
      'migratedSlugs', v_migrated_slugs,
      'source', 'sql_migration',
      'storage', 'custom_pages_table'
    ),
    'Đánh dấu đã chuyển đổi dữ liệu utility/policy pages sang bảng public.custom_pages',
    NOW()
  )
  ON CONFLICT (key) DO UPDATE SET
    value = EXCLUDED.value,
    description = EXCLUDED.description,
    updated_at = NOW();
END $$;

-- 6. Idempotent Post-Migration Cleanup (chạy độc lập ngoài early-RETURN guard)
DO $$
DECLARE
  v_fallback_val JSONB;
  v_item JSONB;
  v_idx INT := 10;
  v_slug TEXT;
  v_page_id UUID;
  v_is_active BOOLEAN;
  v_sort_order INT;
  v_flushed_slugs JSONB := '[]'::jsonb;
  v_marker JSONB;
BEGIN
  IF to_regclass('public.custom_pages') IS NULL OR to_regclass('public.site_configs') IS NULL THEN
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.site_configs WHERE key = 'utility_pages_migrated_v1') THEN
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.custom_pages) THEN
    SELECT value INTO v_fallback_val FROM public.site_configs WHERE key = 'custom_pages_config';
    IF FOUND AND jsonb_typeof(v_fallback_val->'pages') = 'array' AND jsonb_array_length(v_fallback_val->'pages') > 0 THEN
      FOR v_item IN SELECT * FROM jsonb_array_elements(v_fallback_val->'pages')
      LOOP
        IF jsonb_typeof(v_item) <> 'object' THEN
          CONTINUE;
        END IF;
        v_idx := v_idx + 1;
        v_slug := regexp_replace(LOWER(TRIM(COALESCE(v_item->>'slug', ''))), '[^a-z0-9-]+', '-', 'g');
        v_slug := regexp_replace(v_slug, '-+', '-', 'g');
        v_slug := trim(both '-' from v_slug);
        IF v_slug = '' THEN
          CONTINUE;
        END IF;

        BEGIN
          v_page_id := COALESCE(NULLIF(TRIM(v_item->>'id'), '')::uuid, uuid_generate_v4());
        EXCEPTION WHEN OTHERS THEN
          v_page_id := uuid_generate_v4();
        END;

        BEGIN
          v_is_active := COALESCE(NULLIF(TRIM(v_item->>'is_active'), '')::boolean, true);
        EXCEPTION WHEN OTHERS THEN
          v_is_active := true;
        END;

        BEGIN
          v_sort_order := COALESCE(ROUND(NULLIF(TRIM(v_item->>'sort_order'), '')::numeric)::int, v_idx);
        EXCEPTION WHEN OTHERS THEN
          v_sort_order := v_idx;
        END;

        INSERT INTO public.custom_pages (
          id, slug, aliases, title, meta_description, is_active, blocks, sort_order, legacy_key
        )
        VALUES (
          v_page_id,
          v_slug,
          CASE WHEN jsonb_typeof(v_item->'aliases') = 'array' THEN v_item->'aliases' ELSE '[]'::jsonb END,
          COALESCE(NULLIF(TRIM(v_item->>'title'), ''), v_slug),
          COALESCE(v_item->>'meta_description', ''),
          v_is_active,
          CASE WHEN jsonb_typeof(v_item->'blocks') = 'array' THEN v_item->'blocks' ELSE '[]'::jsonb END,
          v_sort_order,
          'custom_pages_config'
        )
        ON CONFLICT (slug) DO NOTHING;

        v_flushed_slugs := v_flushed_slugs || to_jsonb(v_slug);
      END LOOP;

      SELECT value INTO v_marker FROM public.site_configs WHERE key = 'utility_pages_migrated_v1';
      IF COALESCE(v_marker->>'storage', '') = 'site_configs_fallback' THEN
        UPDATE public.site_configs
        SET value = COALESCE(v_marker, '{}'::jsonb) || jsonb_build_object(
          'storage', 'custom_pages_table',
          'flushedFromFallbackAt', NOW(),
          'flushedSlugs', v_flushed_slugs
        ),
        updated_at = NOW()
        WHERE key = 'utility_pages_migrated_v1';
      END IF;
    END IF;
  END IF;

  DELETE FROM public.site_configs
  WHERE key IN (
    'privacy_policy_config',
    'payment_delivery_policy_config',
    'refund_policy_config',
    'copyright_policy_config',
    'terms_page_config',
    'faq_page_config',
    'hc_rewards_page_config',
    'soan_tai_lieu_page_config',
    'donate_page_config',
    'custom_pages_config'
  );
END $$;
