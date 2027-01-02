import { randomUUID } from 'crypto';
import { supabaseAdmin, isSupabaseConfigured } from '../../config/supabase';
import { INITIAL_SITE_CONFIGS, SiteConfigs } from '../../config/seedData';
import { UiFormatCode } from '../../constants/formatMapping';
import { normalizeMenusForPersistence, sortMenusForRead } from '../menuOrderService';
import {
  LEGACY_UTILITY_CONFIG_KEYS,
  MIGRATION_MARKER_KEY,
} from '../customPageMigrationService';
import { localStore } from './localStore';
import type {
  SeedMenu,
  SeedCategory,
  SeedComboRule,
  SeedProductFormat,
  SeedProduct,
  CascadeDeleteProductReport,
} from '../../types/dbTypes';

export const catalogRepo = {
  async getMenus(includeInactive = false): Promise<SeedMenu[]> {
    if (isSupabaseConfigured && supabaseAdmin) {
      try {
        let query = supabaseAdmin
          .from('menus')
          .select('id, title, slug, parent_id, sort_order, is_active, children')
          .order('sort_order', { ascending: true });
        if (!includeInactive) {
          query = query.eq('is_active', true);
        }
        const { data, error } = await query;
        if (!error && data) {
          return sortMenusForRead(data, includeInactive) as SeedMenu[];
        }
        if (error) {
          console.error('[dbService] Supabase getMenus query error:', error);
        }
      } catch (err) {
        console.error('[dbService] Supabase getMenus error:', err);
      }
    }
    const db = localStore.loadLocalDb();
    return sortMenusForRead(db.menus || [], includeInactive) as SeedMenu[];
  },

  async updateMenus(menus: SeedMenu[]): Promise<SeedMenu[]> {
    const isUuid = (val: string) =>
      typeof val === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val);

    const normalizedMenus = normalizeMenusForPersistence(menus);
    const rowsToInsert = normalizedMenus.map((m) => ({
      id: isUuid(m.id) ? m.id : randomUUID(),
      title: m.title,
      slug: m.slug,
      parent_id: isUuid(m.parent_id || '') ? m.parent_id : null,
      sort_order: m.sort_order,
      is_active: m.is_active,
      children: Array.isArray(m.children) ? m.children : [],
    }));

    if (isSupabaseConfigured && supabaseAdmin) {
      try {
        // Delete all existing menus to sync the full dynamic list
        const { error: delError } = await supabaseAdmin
          .from('menus')
          .delete()
          .neq('id', '00000000-0000-0000-0000-000000000000');

        if (delError) {
          console.error('[dbService] Supabase delete error in updateMenus:', delError);
          throw delError;
        }

        if (rowsToInsert.length > 0) {
          const { error: insertError } = await supabaseAdmin
            .from('menus')
            .insert(rowsToInsert);

          if (insertError) {
            console.error('[dbService] Supabase insert error in updateMenus:', insertError);
            throw insertError;
          }
        }
      } catch (err) {
        console.error('[dbService] Error updating menus in Supabase:', err);
        throw err;
      }
    }

    const db = localStore.loadLocalDb();
    db.menus = rowsToInsert as any;
    localStore.saveLocalDb(db);
    return rowsToInsert as any;
  },

  async getSiteConfigs(): Promise<SiteConfigs> {
    await localStore.ensureCustomPagesMigrated();

    if (isSupabaseConfigured && supabaseAdmin) {
      try {
        const { data, error } = await supabaseAdmin.from('site_configs').select('*');
        if (!error && data) {
          const configMap: Record<string, any> = {};
          for (const row of data) {
            configMap[row.key] = row.value;
          }
          const isFallbackMode =
            configMap[MIGRATION_MARKER_KEY]?.storage === 'site_configs_fallback' ||
            !localStore.shouldTryCustomPagesTable();
          delete configMap[MIGRATION_MARKER_KEY];
          if (!isFallbackMode) {
            for (const legacyKey of LEGACY_UTILITY_CONFIG_KEYS) {
              delete configMap[legacyKey];
            }
          }
          let homepageBlocks = Array.isArray(configMap['homepage_blocks'])
            ? configMap['homepage_blocks']
            : null;

          if (!homepageBlocks) {
            homepageBlocks = [
              {
                id: 'block_hero_default',
                type: 'hero',
                title_label: 'Khung Đen: Hero Top Header',
                is_active: configMap['homepage_hero']?.is_active ?? true,
                sort_order: 1,
                config: configMap['homepage_hero'] || {},
              },
              {
                id: 'block_banner_default',
                type: 'top_banner',
                title_label: 'Khung Xanh Dương: Top Banner',
                is_active: configMap['homepage_top_banner']?.is_active ?? true,
                sort_order: 2,
                config: configMap['homepage_top_banner'] || {},
              },
              {
                id: 'block_cat_grid_default',
                type: 'categories_grid',
                title_label: 'Khung Vàng: Danh mục ô vuông',
                is_active: configMap['homepage_categories_grid']?.is_active ?? true,
                sort_order: 3,
                config: configMap['homepage_categories_grid'] || {},
              },
              {
                id: 'block_sec_groups_default',
                type: 'section_groups',
                title_label: 'Khung Tím: Nhóm tài liệu cấp 1 & Cấp 2',
                is_active: configMap['homepage_section_groups']?.is_active ?? true,
                sort_order: 4,
                config: configMap['homepage_section_groups'] || {},
              },
              {
                id: 'block_notice_default',
                type: 'notice_text',
                title_label: 'Khung Xám: Dòng chữ thông báo & Nút',
                is_active: configMap['homepage_notice_text']?.is_active ?? true,
                sort_order: 5,
                config: configMap['homepage_notice_text'] || {},
              },
              {
                id: 'block_bottom_banner_default',
                type: 'bottom_banner',
                title_label: 'Khung Nâu: Banner cuối trang',
                is_active: configMap['homepage_bottom_banner']?.is_active ?? true,
                sort_order: 6,
                config: configMap['homepage_bottom_banner'] || {},
              },
            ];
          }

          // Tự động kiểm tra và seed vào Supabase nếu chưa có footer_info_sections hoặc footer_brand
          if (!configMap['footer_info_sections'] && INITIAL_SITE_CONFIGS.footer_info_sections) {
            await supabaseAdmin.from('site_configs').upsert({
              key: 'footer_info_sections',
              value: INITIAL_SITE_CONFIGS.footer_info_sections,
              updated_at: new Date().toISOString(),
            });
            configMap['footer_info_sections'] = INITIAL_SITE_CONFIGS.footer_info_sections;
          }

          if (!configMap['footer_brand'] && INITIAL_SITE_CONFIGS.footer_brand) {
            await supabaseAdmin.from('site_configs').upsert({
              key: 'footer_brand',
              value: INITIAL_SITE_CONFIGS.footer_brand,
              updated_at: new Date().toISOString(),
            });
            configMap['footer_brand'] = INITIAL_SITE_CONFIGS.footer_brand;
          }

          return {
            footer_brand: configMap['footer_brand'] || INITIAL_SITE_CONFIGS.footer_brand || null,
            footer_social_links: Array.isArray(configMap['footer_social_links'])
              ? configMap['footer_social_links']
              : [],
            footer_policy_links: Array.isArray(configMap['footer_policy_links'])
              ? configMap['footer_policy_links']
              : [],
            footer_info_sections: configMap['footer_info_sections'] || null,
            homepage_hero: configMap['homepage_hero'] || null,
            homepage_top_banner: configMap['homepage_top_banner'] || null,
            homepage_categories_grid: configMap['homepage_categories_grid'] || null,
            homepage_section_groups: configMap['homepage_section_groups'] || null,
            homepage_notice_text: configMap['homepage_notice_text'] || null,
            homepage_bottom_banner: configMap['homepage_bottom_banner'] || null,
            homepage_blocks: homepageBlocks,
            ...configMap,
          };
        }
      } catch (err) {
        console.error('[dbService] Supabase getSiteConfigs error:', err);
      }
      return { footer_social_links: [], footer_policy_links: [] };
    }
    const db = localStore.loadLocalDb();
    const localConfigs: Record<string, any> = {
      ...(db.site_configs || { footer_social_links: [], footer_policy_links: [] }),
    };
    delete localConfigs[MIGRATION_MARKER_KEY];
    for (const legacyKey of LEGACY_UTILITY_CONFIG_KEYS) {
      delete localConfigs[legacyKey];
    }
    return localConfigs as SiteConfigs;
  },

  async updateSiteConfig(key: string, value: any): Promise<any> {
    if (isSupabaseConfigured && supabaseAdmin) {
      try {
        const { error } = await supabaseAdmin.from('site_configs').upsert({
          key,
          value,
          updated_at: new Date().toISOString(),
        });
        if (error) {
          console.error('[dbService] Error updating site_configs in Supabase:', error);
          throw error;
        }
      } catch (err) {
        console.error('[dbService] Error updating site_configs in Supabase:', err);
        throw err;
      }
    }
    const db = localStore.loadLocalDb();
    if (!db.site_configs) {
      db.site_configs = { ...INITIAL_SITE_CONFIGS };
    }
    (db.site_configs as any)[key] = value;
    localStore.saveLocalDb(db);
    return (db.site_configs as any)[key];
  },

  async getCategories(options?: { includeInactive?: boolean }): Promise<SeedCategory[]> {
    if (isSupabaseConfigured && supabaseAdmin) {
      try {
        let query = supabaseAdmin
          .from('categories')
          .select('*')
          .order('sort_order', { ascending: true });

        if (!options?.includeInactive) {
          query = query.eq('is_active', true);
        }

        const { data, error } = await query;
        if (!error && data) {
          // Lấy cấu hình blocks và metadata (description_format) dự phòng từ site_configs
          const [{ data: configRows }, { data: metaRows }] = await Promise.all([
            supabaseAdmin
              .from('site_configs')
              .select('key, value')
              .like('key', 'category_blocks:%'),
            supabaseAdmin
              .from('site_configs')
              .select('key, value')
              .like('key', 'category_meta:%'),
          ]);
          const configMap = new Map<string, any[]>();
          if (Array.isArray(configRows)) {
            for (const r of configRows) {
              const slug = r.key.replace('category_blocks:', '');
              configMap.set(slug, r.value);
            }
          }
          const metaMap = new Map<string, any>();
          if (Array.isArray(metaRows)) {
            for (const r of metaRows) {
              const slug = r.key.replace('category_meta:', '');
              metaMap.set(slug, r.value);
            }
          }

          return data.map((row: any) => ({
            id: row.id,
            name: row.name,
            slug: row.slug,
            description: row.description || '',
            description_format:
              row.description_format || metaMap.get(row.slug)?.description_format,
            sort_order: row.sort_order ?? 0,
            is_active: row.is_active ?? true,
            blocks:
              Array.isArray(row.blocks) && row.blocks.length > 0
                ? row.blocks
                : configMap.get(row.slug) || [],
          }));
        }
      } catch (err) {
        console.error('[dbService] Supabase getCategories error:', err);
      }
      return [];
    }
    const db = localStore.loadLocalDb();
    const list = options?.includeInactive
      ? db.categories
      : db.categories.filter((c) => c.is_active);
    return list.sort((a, b) => a.sort_order - b.sort_order);
  },

  async getComboRules(): Promise<SeedComboRule[]> {
    if (isSupabaseConfigured && supabaseAdmin) {
      try {
        const { data: configRow, error: cfgErr } = await supabaseAdmin
          .from('site_configs')
          .select('value')
          .eq('key', 'combo_rules')
          .maybeSingle();

        if (!cfgErr && configRow && Array.isArray(configRow.value)) {
          return configRow.value.filter((r: any) => r.is_active);
        }
      } catch (err) {
        console.error('[dbService] Supabase getComboRules error:', err);
      }
    }
    const db = localStore.loadLocalDb();
    return (db.combo_rules || [])
      .filter((r) => r.is_active)
      .sort((a, b) => a.min_quantity - b.min_quantity);
  },

  async getProducts(options?: {
    categorySlug?: string;
    search?: string;
    includeInactive?: boolean;
  }): Promise<SeedProduct[]> {
    let products: SeedProduct[] = [];

    if (isSupabaseConfigured && supabaseAdmin) {
      try {
        let query = supabaseAdmin
          .from('products')
          .select('*, categories(slug, name), product_formats(*)');
        if (!options?.includeInactive) {
          query = query.eq('is_active', true);
        }
        const [prodRes, cfgRes] = await Promise.all([
          query,
          supabaseAdmin
            .from('site_configs')
            .select('key, value')
            .like('key', 'product_detail_blocks:%'),
        ]);
        const { data, error } = prodRes;
        const blocksBySlug: Record<string, any[]> = {};
        if (!cfgRes.error && Array.isArray(cfgRes.data)) {
          for (const row of cfgRes.data) {
            const slugKey = String(row.key || '').replace('product_detail_blocks:', '');
            if (slugKey && Array.isArray(row.value)) {
              blocksBySlug[slugKey] = row.value;
            }
          }
        }

        if (!error && data) {
          products = data.map((row: any) => ({
            id: row.id,
            category_id: row.category_id,
            category_slug: row.categories?.slug || row.category_slug || 'high-school',
            category_name: row.categories?.name || row.category_name || 'Tài liệu',
            sub_section: row.sub_section || '',
            code: row.code,
            title: row.title,
            slug: row.slug,
            google_form_product_name: row.google_form_product_name,
            badge_text: row.badge_text || '',
            short_desc: row.short_desc || '',
            cover_tag: row.cover_tag || '',
            thumbnail_url: row.thumbnail_url || '',
            preview_type: row.preview_type || 'images',
            sample_pdf_source: row.sample_pdf_source || 'r2',
            sample_pdf_url: row.sample_pdf_url || '',
            watermark_enabled: row.watermark_enabled ?? true,
            watermark_text:
              row.watermark_text || 'TÀI LIỆU ĐỌC THỬ HUY TUTOR',
            preview_images: Array.isArray(row.preview_images) ? row.preview_images : [],
            specs: Array.isArray(row.specs) ? row.specs : [],
            topics: Array.isArray(row.topics) ? row.topics : [],
            features: Array.isArray(row.features) ? row.features : [],
            is_featured: Boolean(row.is_featured),
            is_combo_eligible: Boolean(row.is_combo_eligible),
            is_active: Boolean(row.is_active),
            formats: Array.isArray(row.product_formats)
              ? row.product_formats.map((f: any) => ({
                  format_code: f.format_code as UiFormatCode,
                  price: Number(f.price),
                  is_active: Boolean(f.is_active),
                  drive_url: f.drive_url || '',
                }))
              : [],
            detail_blocks:
              Array.isArray(row.detail_blocks) && row.detail_blocks.length > 0
                ? row.detail_blocks
                : blocksBySlug[row.slug] || [],
            linked_deck_ids: Array.isArray(row.linked_deck_ids) ? row.linked_deck_ids : [],
          }));

          if (options?.categorySlug) {
            products = products.filter((p) => p.category_slug === options.categorySlug);
          }
          if (options?.search && options.search.trim() !== '') {
            const q = options.search.trim().toLowerCase();
            products = products.filter(
              (p) =>
                p.title.toLowerCase().includes(q) ||
                p.code.toLowerCase().includes(q) ||
                p.short_desc.toLowerCase().includes(q) ||
                p.sub_section.toLowerCase().includes(q)
            );
          }
          // STRICT ZERO-FALLBACK: Luôn trả về đúng dữ liệu thực tế từ Supabase (dù rỗng [])
          return products;
        }
      } catch (err) {
        console.error('[dbService] Supabase getProducts error:', err);
      }
      return [];
    }

    // Chỉ chạy khi hoàn toàn không kết nối Supabase
    const db = localStore.loadLocalDb();
    products = options?.includeInactive
      ? db.products
      : db.products.filter((p) => p.is_active);

    if (options?.categorySlug) {
      products = products.filter((p) => p.category_slug === options.categorySlug);
    }
    if (options?.search && options.search.trim() !== '') {
      const q = options.search.trim().toLowerCase();
      products = products.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.short_desc.toLowerCase().includes(q) ||
          p.sub_section.toLowerCase().includes(q)
      );
    }
    return products;
  },

  async getProductBySlugOrId(slugOrId: string): Promise<SeedProduct | null> {
    const normalizedSlug = localStore.SLUG_ALIAS_MAP[slugOrId] || slugOrId;
    const all = await catalogRepo.getProducts({ includeInactive: true });
    return (
      all.find(
        (p) =>
          p.slug === normalizedSlug ||
          p.slug === slugOrId ||
          p.id === slugOrId ||
          p.code === slugOrId
      ) || null
    );
  },

  async upsertProduct(payload: Partial<SeedProduct>): Promise<SeedProduct> {
    const db = localStore.loadLocalDb();
    const categories = await catalogRepo.getCategories({ includeInactive: true });
    const fallbackCat = {
      id: 'c3b9b4f7-0000-0000-0000-000000000001',
      name: 'Tài liệu THPT',
      slug: 'high-school',
      description: '',
      sort_order: 1,
      is_active: true,
    };
    const normalizeCatSlug = (s?: string | null) =>
      typeof s === 'string' ? s.trim().replace(/^\/+|\/+$/g, '').toLowerCase() : '';
    const normalizedPayloadSlug = normalizeCatSlug(payload.category_slug);
    const matchedCat =
      (normalizedPayloadSlug
        ? categories.find((c) => normalizeCatSlug(c.slug) === normalizedPayloadSlug)
        : undefined) ||
      (payload.category_id
        ? categories.find((c) => c.id === payload.category_id)
        : undefined) ||
      categories[0] ||
      fallbackCat;

    const allProducts = await catalogRepo.getProducts({ includeInactive: true });
    const existing =
      allProducts.find(
        (p) =>
          (payload.id && p.id === payload.id) || (payload.slug && p.slug === payload.slug)
      ) || null;
    const existingIdx = db.products.findIndex(
      (p) =>
        (payload.id && p.id === payload.id) || (payload.slug && p.slug === payload.slug)
    );
    const nowId = payload.id || existing?.id || `prod-${Date.now()}`;
    const cleanSlug = (
      payload.slug ||
      existing?.slug ||
      payload.code ||
      `san-pham-${Date.now()}`
    )
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '');

    const formats: SeedProductFormat[] =
      Array.isArray(payload.formats) && payload.formats.length > 0
        ? payload.formats
        : existing?.formats || [
            { format_code: 'Word', price: 229000, is_active: true },
            { format_code: 'PDF', price: 150000, is_active: true },
            { format_code: 'Flashcard', price: 100000, is_active: false },
            { format_code: 'Trang tính', price: 120000, is_active: false },
            { format_code: 'Thiết kế', price: 180000, is_active: false },
          ];

    const productRecord: SeedProduct = {
      id: nowId,
      category_id: matchedCat.id,
      category_slug: matchedCat.slug,
      category_name: matchedCat.name,
      sub_section:
        typeof payload.sub_section === 'string'
          ? payload.sub_section.trim()
          : (existing?.sub_section ?? ''),
      code: payload.code || existing?.code || cleanSlug.toUpperCase(),
      title: payload.title || existing?.title || 'Tài liệu mới',
      slug: cleanSlug,
      google_form_product_name:
        payload.google_form_product_name ||
        payload.title ||
        existing?.google_form_product_name ||
        'Tài liệu mới',
      badge_text: payload.badge_text ?? existing?.badge_text ?? 'Mới',
      short_desc: payload.short_desc ?? existing?.short_desc ?? '',
      cover_tag:
        payload.cover_tag ??
        existing?.cover_tag ??
        'Dành cho\nKỳ thi THPTQG\ntừ năm 2027',
      thumbnail_url: payload.thumbnail_url ?? existing?.thumbnail_url ?? '',
      preview_type: payload.preview_type || existing?.preview_type || 'images',
      sample_pdf_source: payload.sample_pdf_source || existing?.sample_pdf_source || 'r2',
      sample_pdf_url: payload.sample_pdf_url ?? existing?.sample_pdf_url ?? '',
      watermark_enabled: payload.watermark_enabled ?? existing?.watermark_enabled ?? true,
      watermark_text:
        payload.watermark_text ||
        existing?.watermark_text ||
        'TÀI LIỆU ĐỌC THỬ HUY TUTOR',
      preview_images: Array.isArray(payload.preview_images)
        ? payload.preview_images
        : existing?.preview_images || [],
      specs: Array.isArray(payload.specs) ? payload.specs : existing?.specs || [],
      topics: Array.isArray(payload.topics) ? payload.topics : existing?.topics || [],
      features: Array.isArray(payload.features)
        ? payload.features
        : existing?.features || [],
      is_featured: payload.is_featured ?? existing?.is_featured ?? true,
      is_combo_eligible: payload.is_combo_eligible ?? existing?.is_combo_eligible ?? true,
      is_active: payload.is_active ?? existing?.is_active ?? true,
      formats,
      detail_blocks: Array.isArray(payload.detail_blocks)
        ? payload.detail_blocks
        : existing?.detail_blocks || [],
      linked_deck_ids: Array.isArray(payload.linked_deck_ids)
        ? payload.linked_deck_ids
        : existing?.linked_deck_ids || [],
    };

    if (isSupabaseConfigured && supabaseAdmin) {
      const baseDbRow: Record<string, any> = {
        category_id: productRecord.category_id,
        category_slug: productRecord.category_slug,
        category_name: productRecord.category_name,
        code: productRecord.code,
        title: productRecord.title,
        slug: productRecord.slug,
        sub_section: productRecord.sub_section,
        google_form_product_name: productRecord.google_form_product_name,
        badge_text: productRecord.badge_text,
        short_desc: productRecord.short_desc,
        cover_tag: productRecord.cover_tag,
        thumbnail_url: productRecord.thumbnail_url,
        preview_type: productRecord.preview_type,
        sample_pdf_source: productRecord.sample_pdf_source,
        sample_pdf_url: productRecord.sample_pdf_url,
        watermark_enabled: productRecord.watermark_enabled,
        watermark_text: productRecord.watermark_text,
        preview_images: productRecord.preview_images,
        specs: productRecord.specs,
        topics: productRecord.topics,
        features: productRecord.features,
        is_featured: productRecord.is_featured,
        is_combo_eligible: productRecord.is_combo_eligible,
        is_active: productRecord.is_active,
        linked_deck_ids: productRecord.linked_deck_ids || [],
      };

      const extractMissingColumnName = (err: any): string | null => {
        if (!err) return null;
        const msg = String(err.message || err.details || '');
        const isMissingColCode = err.code === 'PGRST204' || err.code === '42703';
        const pgrstMatch = msg.match(/Could not find the '([^']+)' column/i);
        if (pgrstMatch && pgrstMatch[1]) return pgrstMatch[1];
        const pgMatch = msg.match(/column "([^"]+)" of relation/i);
        if (pgMatch && pgMatch[1]) return pgMatch[1];
        const pgShortMatch = msg.match(/column\s+(?:[a-z_]+\.)?"?([a-z0-9_]+)"?\s+does not exist/i);
        if (isMissingColCode && pgShortMatch && pgShortMatch[1]) return pgShortMatch[1];
        return null;
      };

      const PROTECTED_COLUMNS = new Set(['category_id', 'slug', 'title']);
      const isExistingUuid =
        typeof payload.id === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          payload.id
        );

      const rowToSave: Record<string, any> = {
        ...baseDbRow,
        detail_blocks: productRecord.detail_blocks || [],
      };

      let upsertedProd: any = null;
      let prodErr: any = null;

      for (let attempt = 0; attempt < 8; attempt++) {
        if (isExistingUuid) {
          const updateRes = await supabaseAdmin
            .from('products')
            .update(rowToSave)
            .eq('id', payload.id)
            .select('*')
            .maybeSingle();

          if (!updateRes.error && updateRes.data) {
            upsertedProd = updateRes.data;
            prodErr = null;
            break;
          }
          if (!updateRes.error && !updateRes.data) {
            const upsertRes = await supabaseAdmin
              .from('products')
              .upsert(rowToSave, { onConflict: 'slug' })
              .select('*')
              .single();
            upsertedProd = upsertRes.data;
            prodErr = upsertRes.error;
          } else {
            prodErr = updateRes.error;
          }
        } else {
          const upsertRes = await supabaseAdmin
            .from('products')
            .upsert(rowToSave, { onConflict: 'slug' })
            .select('*')
            .single();
          upsertedProd = upsertRes.data;
          prodErr = upsertRes.error;
        }

        if (!prodErr) {
          break;
        }

        const missingCol = extractMissingColumnName(prodErr);
        if (
          missingCol &&
          !PROTECTED_COLUMNS.has(missingCol) &&
          Object.prototype.hasOwnProperty.call(rowToSave, missingCol)
        ) {
          console.warn(
            `[dbService] Column '${missingCol}' not found in Supabase products, retrying without it`
          );
          delete rowToSave[missingCol];
          continue;
        }

        break;
      }

      if (prodErr) {
        console.error('[dbService] Error upserting product in Supabase:', prodErr);
        throw prodErr;
      }

      // Đồng bộ lưu detail_blocks vào site_configs (product_detail_blocks:<slug>) để luôn bền vững
      if (Array.isArray(productRecord.detail_blocks)) {
        await supabaseAdmin.from('site_configs').upsert(
          {
            key: `product_detail_blocks:${productRecord.slug}`,
            value: productRecord.detail_blocks,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'key' }
        );
      }

      if (!prodErr && upsertedProd) {
        productRecord.id = upsertedProd.id;

        // Đồng bộ bảng quan hệ phụ trợ product_decks
        try {
          await supabaseAdmin.from('product_decks').delete().eq('product_id', upsertedProd.id);
          if (Array.isArray(productRecord.linked_deck_ids) && productRecord.linked_deck_ids.length > 0) {
            const deckRows = productRecord.linked_deck_ids.map((deckId) => ({
              product_id: upsertedProd.id,
              deck_id: deckId,
            }));
            const { error: deckErr } = await supabaseAdmin.from('product_decks').insert(deckRows);
            if (deckErr) {
              console.error('[dbService] Error inserting product_decks in Supabase:', deckErr);
            }
          }
        } catch (deckSyncErr) {
          console.error('[dbService] Lỗi đồng bộ bảng product_decks:', deckSyncErr);
        }

        // Xóa formats cũ và insert formats mới (tránh lỗi 42P10 thiếu constraint unique trên product_formats)
        await supabaseAdmin.from('product_formats').delete().eq('product_id', upsertedProd.id);
        if (Array.isArray(productRecord.formats) && productRecord.formats.length > 0) {
          const formatRows = productRecord.formats.map((fmt) => ({
            product_id: upsertedProd.id,
            format_code: fmt.format_code,
            price: Number(fmt.price) || 0,
            is_active: fmt.is_active !== false,
            drive_url: fmt.drive_url || '',
          }));
          const { error: fmtErr } = await supabaseAdmin.from('product_formats').insert(formatRows);
          if (fmtErr) {
            if (fmtErr.code === '42703') {
              console.warn('[dbService] Column drive_url not found in Supabase product_formats, retrying without drive_url');
              const fallbackRows = formatRows.map(({ drive_url, ...rest }) => rest);
              await supabaseAdmin.from('product_formats').insert(fallbackRows);
            } else {
              console.error('[dbService] Error inserting product_formats in Supabase:', fmtErr);
            }
          }
        }
      }
    }

    if (existingIdx >= 0) {
      db.products[existingIdx] = productRecord;
    } else {
      db.products.unshift(productRecord);
    }
    localStore.saveLocalDb(db);
    return productRecord;
  },

  async deleteProduct(slugOrId: string): Promise<boolean> {
    const existing = await catalogRepo.getProductBySlugOrId(slugOrId);
    const resolvedSlug = existing?.slug || slugOrId;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(slugOrId);
    if (isSupabaseConfigured && supabaseAdmin) {
      let query = supabaseAdmin.from('products').delete();
      if (isUuid) {
        query = query.or(`slug.eq.${slugOrId},id.eq.${slugOrId}`);
      } else {
        query = query.eq('slug', slugOrId);
      }
      const { error: delErr } = await query;
      if (delErr) {
        console.error('[dbService] Error deleting product from Supabase:', delErr);
      }
      await supabaseAdmin
        .from('site_configs')
        .delete()
        .eq('key', `product_detail_blocks:${resolvedSlug}`);
      if (resolvedSlug !== slugOrId) {
        await supabaseAdmin
          .from('site_configs')
          .delete()
          .eq('key', `product_detail_blocks:${slugOrId}`);
      }
    }
    const db = localStore.loadLocalDb();
    const beforeLen = db.products.length;
    db.products = db.products.filter(
      (p) => p.slug !== slugOrId && p.id !== slugOrId && p.slug !== resolvedSlug
    );
    localStore.saveLocalDb(db);
    return db.products.length < beforeLen || Boolean(existing);
  },

  async cascadeDeleteProduct(
    slugOrId: string,
    r2DeletedUrls: string[] = []
  ): Promise<CascadeDeleteProductReport | null> {
    const prod = await catalogRepo.getProductBySlugOrId(slugOrId);
    if (!prod) return null;

    const prodId = prod.id;
    const prodSlug = prod.slug;
    const catSlug = prod.category_slug || '';

    const autoDeletedDb: string[] = [
      `Bản ghi sản phẩm "${prod.title}" trong bảng products & 5 định dạng giá`,
      `Cấu hình Bố cục Trang cấp 2 (product_detail_blocks:${prodSlug})`,
    ];
    const cmsCleaned: string[] = [];

    // 1. Quét và dọn dẹp liên kết trong categories (Trang Cấp 1)
    try {
      const allCategories = await catalogRepo.getCategories({ includeInactive: true });
      for (const cat of allCategories) {
        if (!Array.isArray(cat.blocks) || cat.blocks.length === 0) continue;
        let catMutated = false;
        let removedCardsCount = 0;

        const updatedBlocks = cat.blocks.map((block: any) => {
          if (block.type === 'category_section' && block.config) {
            const cfg = block.config;
            if (Array.isArray(cfg.items) && cfg.items.length > 0) {
              const beforeCount = cfg.items.length;
              const filteredItems = cfg.items.filter((it: any) => {
                const isMatchId =
                  it.product_id === prodId ||
                  it.id === prodId ||
                  it.id === prodSlug ||
                  it.id === `card_${prodId}` ||
                  it.id === `card_${prodSlug}`;
                const target = String(it.target_url || '').toLowerCase();
                const isMatchTarget =
                  (catSlug && target.includes(`/${catSlug}/${prodSlug}`)) ||
                  target.endsWith(`/${prodSlug}`) ||
                  target === `/${prodSlug}`;
                return !(isMatchId || isMatchTarget);
              });
              if (filteredItems.length < beforeCount) {
                catMutated = true;
                removedCardsCount += beforeCount - filteredItems.length;
                return { ...block, config: { ...cfg, items: filteredItems } };
              }
            }
          }
          return block;
        });

        if (catMutated) {
          cat.blocks = updatedBlocks;
          // Lưu vào Supabase và site_configs
          if (isSupabaseConfigured && supabaseAdmin) {
            await supabaseAdmin
              .from('categories')
              .update({ blocks: updatedBlocks })
              .eq('slug', cat.slug);

            await supabaseAdmin.from('site_configs').upsert(
              {
                key: `category_blocks:${cat.slug}`,
                value: updatedBlocks,
                updated_at: new Date().toISOString(),
              },
              { onConflict: 'key' }
            );
          }
          // Cập nhật local DB
          const db = localStore.loadLocalDb();
          const dbCatIdx = db.categories.findIndex((c) => c.slug === cat.slug);
          if (dbCatIdx >= 0) {
            db.categories[dbCatIdx].blocks = updatedBlocks;
            localStore.saveLocalDb(db);
          }
          cmsCleaned.push(
            `Đã tự động gỡ ${removedCardsCount} thẻ tài liệu khỏi Trang cấp 1 (Danh mục "${cat.name}")`
          );
        }
      }
    } catch (catCleanErr) {
      console.error('[dbService] Error cleaning category blocks:', catCleanErr);
    }

    // 2. Quét và dọn dẹp liên kết trong combo_page_blocks (Trang Combo THPT)
    try {
      const siteConfigs = await catalogRepo.getSiteConfigs();
      const comboBlocks = siteConfigs?.combo_page_blocks;
      if (Array.isArray(comboBlocks) && comboBlocks.length > 0) {
        let comboMutated = false;
        let removedFromPackages = 0;
        let removedFromSections = 0;

        const updatedComboBlocks = comboBlocks.map((block: any) => {
          if (block.type === 'combo_packages' && block.config && Array.isArray(block.config.packages)) {
            const updatedPackages = block.config.packages.map((pkg: any) => {
              const hasInMain =
                Array.isArray(pkg.product_ids) &&
                (pkg.product_ids.includes(prodId) || pkg.product_ids.includes(prodSlug));
              const hasInOpt =
                Array.isArray(pkg.optional_product_ids) &&
                (pkg.optional_product_ids.includes(prodId) || pkg.optional_product_ids.includes(prodSlug));
              if (hasInMain || hasInOpt) {
                comboMutated = true;
                removedFromPackages++;
                return {
                  ...pkg,
                  ...(hasInMain
                    ? {
                        product_ids: pkg.product_ids.filter(
                          (id: string) => id !== prodId && id !== prodSlug
                        ),
                      }
                    : {}),
                  ...(hasInOpt
                    ? {
                        optional_product_ids: pkg.optional_product_ids.filter(
                          (id: string) => id !== prodId && id !== prodSlug
                        ),
                      }
                    : {}),
                };
              }
              return pkg;
            });
            return { ...block, config: { ...block.config, packages: updatedPackages } };
          }

          if (block.type === 'combo_sections' && block.config && Array.isArray(block.config.groups)) {
            const updatedGroups = block.config.groups.map((group: any) => {
              if (Array.isArray(group.product_ids) && (group.product_ids.includes(prodId) || group.product_ids.includes(prodSlug))) {
                comboMutated = true;
                removedFromSections++;
                return {
                  ...group,
                  product_ids: group.product_ids.filter((id: string) => id !== prodId && id !== prodSlug),
                };
              }
              return group;
            });
            return { ...block, config: { ...block.config, groups: updatedGroups } };
          }

          return block;
        });

        if (comboMutated) {
          await catalogRepo.updateSiteConfig('combo_page_blocks', updatedComboBlocks);
          cmsCleaned.push(
            `Đã loại bỏ ID tài liệu khỏi ${removedFromPackages} Thẻ gói Combo và ${removedFromSections} Nhóm sách trên Trang Combo THPT`
          );
        }
      }
    } catch (comboCleanErr) {
      console.error('[dbService] Error cleaning combo blocks:', comboCleanErr);
    }

    // 3. Quét và dọn dẹp liên kết trong homepage_blocks (Trang chủ)
    try {
      const siteConfigs = await catalogRepo.getSiteConfigs();
      const homeBlocks = siteConfigs?.homepage_blocks;
      if (Array.isArray(homeBlocks) && homeBlocks.length > 0) {
        let homeMutated = false;
        const updatedHomeBlocks = homeBlocks.map((block: any) => {
          if (block.type === 'section_groups' && block.config && Array.isArray(block.config.sections)) {
            let secMutated = false;
            const updatedSections = block.config.sections.map((sec: any) => {
              if (Array.isArray(sec.items) && sec.items.length > 0) {
                const beforeLen = sec.items.length;
                const filteredItems = sec.items.filter((it: any) => {
                  const isMatchId =
                    it?.product_id === prodId ||
                    it?.product_id === prodSlug ||
                    it?.id === prodId ||
                    it?.id === prodSlug ||
                    it?.id === `card_${prodId}` ||
                    it?.id === `card_${prodSlug}`;
                  const target = String(it?.target_url || '').toLowerCase();
                  const isMatchTarget =
                    (catSlug &&
                      target.includes(`/${catSlug.toLowerCase()}/${prodSlug.toLowerCase()}`)) ||
                    target.endsWith(`/${prodSlug.toLowerCase()}`) ||
                    target === `/${prodSlug.toLowerCase()}`;
                  return !(isMatchId || isMatchTarget);
                });
                if (filteredItems.length < beforeLen) {
                  secMutated = true;
                  homeMutated = true;
                  return { ...sec, items: filteredItems };
                }
              }
              return sec;
            });
            if (secMutated) {
              return { ...block, config: { ...block.config, sections: updatedSections } };
            }
          }
          if (block.type === 'homepage_sections' && block.config && Array.isArray(block.config.sections)) {
            const updatedSections = block.config.sections.map((sec: any) => {
              if (Array.isArray(sec.product_ids) && (sec.product_ids.includes(prodId) || sec.product_ids.includes(prodSlug))) {
                homeMutated = true;
                return {
                  ...sec,
                  product_ids: sec.product_ids.filter((id: string) => id !== prodId && id !== prodSlug),
                };
              }
              return sec;
            });
            return { ...block, config: { ...block.config, sections: updatedSections } };
          }
          return block;
        });

        if (homeMutated) {
          await catalogRepo.updateSiteConfig('homepage_blocks', updatedHomeBlocks);
          cmsCleaned.push('Đã dọn dẹp liên kết sản phẩm trên Trang chủ (Homepage CMS)');
        }
      }
    } catch (homeCleanErr) {
      console.error('[dbService] Error cleaning homepage blocks:', homeCleanErr);
    }

    // 4. Thống kê orders & user_library liên quan
    let ordersCount = 0;
    let libraryCount = 0;

    try {
      if (isSupabaseConfigured && supabaseAdmin) {
        const { data: matchedItems } = await supabaseAdmin
          .from('order_items')
          .select('order_id, product_id, product_title');
        if (Array.isArray(matchedItems)) {
          const orderIdSet = new Set<string>();
          for (const it of matchedItems) {
            const matchesItem =
              it.product_id === prodId ||
              it.product_id === prodSlug ||
              it.product_title === prod.title;
            if (matchesItem && it.order_id) {
              orderIdSet.add(String(it.order_id));
            }
          }
          ordersCount = orderIdSet.size;
        }

        const { count: libCount } = await supabaseAdmin
          .from('user_library')
          .select('id', { count: 'exact', head: true })
          .or(`product_slug.eq.${prodSlug},product_slug.eq.${prodId}`);
        libraryCount = libCount || 0;
      } else {
        const db = localStore.loadLocalDb();
        ordersCount = (db.orders || []).filter((ord) =>
          (ord.items || []).some(
            (it: any) =>
              it.product_id === prodId ||
              it.product_id === prodSlug ||
              it.productId === prodId ||
              it.productId === prodSlug ||
              it.slug === prodSlug ||
              it.product_title === prod.title
          )
        ).length;
        libraryCount = (db.user_library || []).filter(
          (lib) => lib.product_slug === prodSlug || lib.product_slug === prodId
        ).length;
      }
    } catch (statsErr) {
      console.warn('[dbService] Error counting orders/library stats:', statsErr);
    }

    // 5. Thực hiện xóa bản ghi sản phẩm trong Database
    await catalogRepo.deleteProduct(prodSlug);

    return {
      deletedProduct: {
        id: prodId,
        slug: prodSlug,
        title: prod.title,
        category_slug: catSlug,
      },
      autoDeleted: {
        database: autoDeletedDb,
        cmsCleaned,
        r2FilesDeleted: r2DeletedUrls,
        r2TotalFiles: r2DeletedUrls.length,
      },
      manualAttention: {
        ordersCount,
        ordersNotice:
          ordersCount > 0
            ? `Có ${ordersCount} đơn hàng lịch sử chứa tài liệu này (vẫn được lưu trữ an toàn trong Database để phục vụ kế toán, đối soát SePay và Google Sheets).`
            : 'Không có đơn hàng nào trong lịch sử chứa tài liệu này.',
        libraryCount,
        libraryNotice:
          libraryCount > 0
            ? `Có ${libraryCount} học viên đang sở hữu tài liệu này trong Tủ sách cá nhân (quyền sở hữu của người học được bảo lưu an toàn).`
            : 'Chưa có học viên nào sở hữu tài liệu này trong Tủ sách.',
        marketingNotice:
          'Vui lòng tự rà soát và gỡ các liên kết tiếp thị trên mạng xã hội (Facebook Fanpage, Zalo, TikTok, video...) nếu có dẫn về đường dẫn cũ của tài liệu này.',
      },
    };
  },

  async upsertCategory(payload: Partial<SeedCategory>): Promise<SeedCategory> {
    const db = localStore.loadLocalDb();
    const allCategories = await catalogRepo.getCategories({ includeInactive: true });
    const rawSlugInput = payload.slug || payload.name || '';
    const candidateSlug = rawSlugInput
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    const existing =
      allCategories.find(
        (c) =>
          (payload.id && c.id === payload.id) ||
          (payload.slug && c.slug === payload.slug) ||
          (candidateSlug && c.slug === candidateSlug)
      ) || null;

    const cleanSlug =
      candidateSlug || existing?.slug || 'danh-muc-moi';

    const existingIdx = db.categories.findIndex(
      (c) => (payload.id && c.id === payload.id) || (payload.slug && c.slug === payload.slug) || c.slug === cleanSlug
    );

    const categoryRecord: SeedCategory = {
      id: payload.id || existing?.id || cleanSlug,
      name: payload.name || existing?.name || 'Danh mục mới',
      slug: cleanSlug,
      description: payload.description !== undefined ? payload.description : (existing?.description || ''),
      description_format:
        payload.description_format !== undefined
          ? payload.description_format
          : existing?.description_format,
      sort_order: payload.sort_order !== undefined ? payload.sort_order : (existing?.sort_order ?? (allCategories.length + 1)),
      is_active: payload.is_active !== undefined ? payload.is_active : (existing?.is_active ?? true),
      blocks: Array.isArray(payload.blocks) ? payload.blocks : (existing?.blocks || []),
    };

    if (isSupabaseConfigured && supabaseAdmin) {
      const baseDbRow: Record<string, any> = {
        name: categoryRecord.name,
        slug: categoryRecord.slug,
        description: categoryRecord.description,
        sort_order: categoryRecord.sort_order,
        is_active: categoryRecord.is_active,
      };

      // Thử lưu trực tiếp cột blocks và description_format vào bảng categories
      let { data: upsertedCat, error: catErr } = await supabaseAdmin
        .from('categories')
        .upsert(
          {
            ...baseDbRow,
            blocks: categoryRecord.blocks || [],
            description_format: categoryRecord.description_format || 'plain',
          },
          { onConflict: 'slug' }
        )
        .select('*')
        .single();

      // Nếu bảng categories chưa có cột description_format, thử lưu với blocks
      if (catErr) {
        const blocksOnlyRes = await supabaseAdmin
          .from('categories')
          .upsert(
            {
              ...baseDbRow,
              blocks: categoryRecord.blocks || [],
            },
            { onConflict: 'slug' }
          )
          .select('*')
          .single();
        upsertedCat = blocksOnlyRes.data;
        catErr = blocksOnlyRes.error;
      }

      // Nếu bảng categories chưa chạy migration thêm cột blocks, tự động lưu baseDbRow
      if (catErr) {
        const retryRes = await supabaseAdmin
          .from('categories')
          .upsert(baseDbRow, { onConflict: 'slug' })
          .select('*')
          .single();
        upsertedCat = retryRes.data;
        catErr = retryRes.error;
      }

      // Đồng bộ lưu blocks vào site_configs (category_blocks:<slug>) để luôn bền vững
      if (Array.isArray(categoryRecord.blocks)) {
        await supabaseAdmin.from('site_configs').upsert(
          {
            key: `category_blocks:${categoryRecord.slug}`,
            value: categoryRecord.blocks,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'key' }
        );
      }

      // Đồng bộ lưu description_format vào site_configs (category_meta:<slug>)
      await supabaseAdmin.from('site_configs').upsert(
        {
          key: `category_meta:${categoryRecord.slug}`,
          value: {
            description_format: categoryRecord.description_format || 'plain',
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      );

      if (!catErr && upsertedCat) {
        categoryRecord.id = upsertedCat.id;
      }
    }

    if (existingIdx >= 0) {
      db.categories[existingIdx] = categoryRecord;
    } else {
      db.categories.push(categoryRecord);
    }
    localStore.saveLocalDb(db);
    return categoryRecord;
  },

  async deleteCategory(slugOrId: string): Promise<boolean> {
    const db = localStore.loadLocalDb();
    const idx = db.categories.findIndex((c) => c.slug === slugOrId || c.id === slugOrId);
    if (idx >= 0) {
      db.categories.splice(idx, 1);
      localStore.saveLocalDb(db);
    }

    if (isSupabaseConfigured && supabaseAdmin) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(slugOrId);
      let query = supabaseAdmin.from('categories').delete();
      if (isUuid) {
        query = query.or(`slug.eq.${slugOrId},id.eq.${slugOrId}`);
      } else {
        query = query.eq('slug', slugOrId);
      }
      const { error: delErr } = await query;
      if (delErr) {
        console.error('[dbService] Error deleting category from Supabase:', delErr);
      }
      await Promise.all([
        supabaseAdmin.from('site_configs').delete().eq('key', `category_blocks:${slugOrId}`),
        supabaseAdmin.from('site_configs').delete().eq('key', `category_meta:${slugOrId}`),
      ]);
    }
    return true;
  },
};
