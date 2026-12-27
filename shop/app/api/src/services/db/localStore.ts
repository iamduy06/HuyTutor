import fs from 'fs';
import path from 'path';
import { supabaseAdmin, isSupabaseConfigured } from '../../config/supabase';
import {
  INITIAL_MENUS,
  INITIAL_CATEGORIES,
  INITIAL_COMBO_RULES,
  INITIAL_PRODUCTS,
  INITIAL_ORDERS,
  INITIAL_SITE_CONFIGS,
} from '../../config/seedData';
import { UiFormatCode } from '../../constants/formatMapping';
import {
  LEGACY_UTILITY_CONFIG_KEYS,
  MIGRATION_MARKER_KEY,
  convertLegacyConfigMapToPages,
  ensureUuid,
  normalizeBlocks,
  normalizePageAliases,
  normalizePageSlug,
  runIdempotentCustomPageMigration,
} from '../customPageMigrationService';
import type {
  SeedMenu,
  SeedCategory,
  SeedComboRule,
  SeedProductFormat,
  SeedProduct,
  SeedOrder,
  SeedUser,
  DbState,
  CustomPageRecord,
} from '../../types/dbTypes';

const DATA_DIR = path.join(__dirname, '../../../data');
const LOCAL_DB_PATH = path.join(DATA_DIR, 'local_db.json');

let supabaseAuthMissingUntil = 0;
let customPagesTableMissingUntil = 0;

function shouldTryCustomPagesTable(): boolean {
  return Boolean(
    isSupabaseConfigured && supabaseAdmin && Date.now() >= customPagesTableMissingUntil
  );
}

function isMissingRelationError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  );
}

function handleCustomPagesTableError(error: any): boolean {
  if (isMissingRelationError(error)) {
    customPagesTableMissingUntil = Date.now() + 60 * 1000;
    return true;
  }
  return false;
}

function shouldTrySupabaseAuth(): boolean {
  return Boolean(
    isSupabaseConfigured && supabaseAdmin && Date.now() >= supabaseAuthMissingUntil
  );
}

function handleSupabaseAuthError(error: any): void {
  if (!error) return;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  ) {
    supabaseAuthMissingUntil = Date.now() + 60 * 1000;
  }
}

// Bảng ánh xạ slug tương đương giữa 39 trang gốc huytutor.io.vn và slug chuẩn mới
const SLUG_ALIAS_MAP: Record<string, string> = {
  chotha: '30-de-chot-ha',
  '30-de-chot-ha': '30-de-chot-ha',
  'de-nang-cao-b2-c2': 'dot-pha-b2-c2',
  'dot-pha-b2-c2': 'dot-pha-b2-c2',
  'de-theo-chu-de-b1-b2': 'thuc-chien-b1-b2',
  'thuc-chien-b1-b2': 'thuc-chien-b1-b2',
  'nen-tang-tot-nghiep-thpt-mon-tieng-anh': 'chuyen-de-nen-tang',
  'chuyen-de-nen-tang': 'chuyen-de-nen-tang',
  sotaytv: 'so-tay-tu-vung',
  'so-tay-tu-vung': 'so-tay-tu-vung',
  'vocabulary-g10': 'tu-vung-10',
  'tu-vung-10': 'tu-vung-10',
  'vocabulary-g11': 'tu-vung-11',
  'tu-vung-11': 'tu-vung-11',
  'vocabulary-g12': 'tu-vung-12',
  'tu-vung-12': 'tu-vung-12',
};

const SECTION_LABEL_MAP: Record<string, string> = {
  'de-thi-thu': 'Đề thi thử THPT/ĐGNL',
  'bo-tro': 'Bổ trợ',
  'tu-vung-gs': 'Từ vựng Global Success',
  'lop-9': 'Cấp THCS',
  'lop-8': 'Cấp THCS',
  utilities: 'Tiện ích',
};

function buildAdditionalProductsForAll39Pages(): SeedProduct[] {
  return [];
}

function buildNormalizedSeedState(): DbState {
  const _menus: SeedMenu[] = INITIAL_MENUS.map((m) => ({
    id: String(m.id),
    title: m.title,
    slug: m.url,
    parent_id: null,
    sort_order: m.order_index,
    is_active: m.is_active,
    children: m.children?.map((c) => ({
      id: String(c.id),
      label: c.label,
      url: c.url,
      order_index: c.order_index,
      is_highlight: c.is_highlight,
    })) || [],
  }));
  void _menus;

  const extraCategories: SeedCategory[] = [
    {
      id: 'gifts',
      name: 'Tài liệu miễn phí & Quà tặng tri ân',
      slug: 'gifts',
      description: 'Kho tài liệu miễn phí do Thầy Huy biên soạn và sưu tầm dành tặng Thầy/Cô và học sinh.',
      sort_order: 4,
      is_active: true,
    },
    {
      id: 'other',
      name: 'Tài liệu khác & Chuyên đề mở rộng',
      slug: 'other',
      description: 'Các chuyên đề cụm từ cố định, thành ngữ và tài liệu bổ trợ liên cấp.',
      sort_order: 5,
      is_active: true,
    },
    {
      id: 'template',
      name: 'Mẫu trang tính & Thiết kế quản lý lớp học',
      slug: 'template',
      description: 'Trang tính quản lý điểm danh, học phí tự động và mẫu thiết kế hỗ trợ giảng dạy.',
      sort_order: 6,
      is_active: true,
    },
    {
      id: 'do-dung-day-hoc',
      name: 'Tiện ích & Đồ dùng dạy học',
      slug: 'do-dung-day-hoc',
      description: 'Hệ thống Flashcard, Trang tính điểm danh và tiện ích hỗ trợ giáo viên.',
      sort_order: 7,
      is_active: true,
    },
  ];

  const categories: SeedCategory[] = [
    ...INITIAL_CATEGORIES.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description,
      sort_order: c.order_index,
      is_active: true,
    })),
    ...extraCategories,
  ];

  const _combo_rules: SeedComboRule[] = INITIAL_COMBO_RULES.map((r) => ({
    id: r.id,
    name: r.combo_name,
    min_quantity: r.min_items,
    discount_percent: r.discount_percent,
    is_active: r.is_active,
  }));
  void _combo_rules;

  const baseProducts: SeedProduct[] = INITIAL_PRODUCTS.map((p) => {
    const cat = categories.find((c) => c.id === p.category_id || c.slug === p.category_id);
    const defaultFormats: SeedProductFormat[] = [
      { format_code: 'Word', price: 229000, is_active: true, drive_url: '' },
      { format_code: 'PDF', price: 150000, is_active: true, drive_url: '' },
      { format_code: 'Flashcard', price: 100000, is_active: true, drive_url: '' },
      { format_code: 'Trang tính', price: 120000, is_active: false, drive_url: '' },
      { format_code: 'Thiết kế', price: 180000, is_active: false, drive_url: '' },
    ];

    const mappedFormats: SeedProductFormat[] = defaultFormats.map((df) => {
      const existing = p.formats.find((f) => f.ui_format_name === df.format_code);
      if (existing) {
        return {
          format_code: existing.ui_format_name,
          price: existing.price,
          is_active: existing.is_active,
          drive_url: (existing as any).drive_url || '',
        };
      }
      return df;
    });

    const readableSection =
      SECTION_LABEL_MAP[p.section_group] || p.section_group || 'Đề thi thử THPT/ĐGNL';

    return {
      id: p.id,
      category_id: cat?.id || p.category_id,
      category_slug: cat?.slug || p.category_id,
      category_name: cat?.name || 'Tài liệu THPT',
      sub_section: readableSection,
      code: p.short_title || p.slug.toUpperCase(),
      title: p.title,
      slug: p.slug,
      google_form_product_name: p.google_form_product_name || p.title,
      badge_text: p.badge || 'Mới',
      short_desc: p.description || '',
      cover_tag: p.subtitle
        ? p.subtitle.replace(/ • /g, '\n')
        : `Dành cho\n${p.grade || 'Kỳ thi THPTQG'}`,
      thumbnail_url: p.r2_thumbnail_url || '',
      preview_type: p.preview_type || 'images',
      sample_pdf_source: p.sample_pdf_source || 'r2',
      sample_pdf_url: p.sample_pdf_url || '',
      watermark_enabled: p.watermark_enabled ?? true,
      watermark_text:
        p.watermark_text || 'TÀI LIỆU ĐỌC THỬ HUY TUTOR - HUYTUTOR.EDU.VN',
      preview_images: Array.isArray(p.r2_demo_images_urls) ? p.r2_demo_images_urls : [],
      specs: Array.isArray(p.specs) ? p.specs : [],
      topics: Array.isArray(p.topics) ? p.topics : [],
      features: Array.isArray(p.features) ? p.features : [],
      is_featured: true,
      is_combo_eligible: true,
      is_active: p.is_published ?? true,
      formats: mappedFormats,
    };
  });

  const additionalProducts = buildAdditionalProductsForAll39Pages();
  const _products = [...baseProducts, ...additionalProducts];
  void _products;

  const orders: SeedOrder[] = INITIAL_ORDERS.map((o) => ({
    id: o.id,
    order_code: o.order_code,
    customer_name: o.customer_name,
    customer_email: o.customer_email,
    customer_phone: o.customer_phone,
    customer_group: 'Giáo viên',
    selected_format: o.checkout_format,
    flashcard_quantity: o.flashcard_quantity ?? null,
    need_invoice: o.need_invoice,
    invoice_tax_or_cccd: o.tax_id_or_cccd || '',
    invoice_address: o.customer_address || '',
    subtotal_amount: o.original_subtotal,
    discount_percent:
      o.original_subtotal > 0
        ? Math.round((o.combo_discount / o.original_subtotal) * 100)
        : 0,
    discount_amount: o.combo_discount,
    total_amount: o.final_amount,
    payment_method: o.payment_gateway,
    payment_status: o.status === 'paid' ? 'paid' : 'pending',
    paid_at: o.paid_at,
    google_form_submitted: o.google_form_submitted,
    created_at: o.created_at,
    items: o.items.map((it) => ({
      product_id: it.product_id,
      product_title: it.product_name,
      google_form_product_name: it.google_form_product_name,
      format_code: it.ui_format,
      unit_price: it.unit_price,
      quantity: it.quantity || 1,
      subtotal: it.final_item_price,
    })),
  }));

  const defaultAdminUser: SeedUser = {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'huymdcc@gmail.com',
    password_hash: '8e6b8cb7aa0ce9ec3c88a50e42cc9bb51c4aa62fd0fc2a3139fbf713ec7d6eda', // SHA3-256('Admin@123')
    full_name: 'Thầy Huỳnh Thanh Duy (Huy Tutor)',
    phone: '0358999147',
    role: 'admin',
    customer_group: 'Giáo viên',
    school_or_org: 'Huy Tutor Education',
    default_tax_cccd: '',
    default_invoice_address: '',
    reset_password_token: null,
    reset_password_expires_at: null,
    email_verified: true,
    is_active: true,
    last_login_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  return {
    menus: [],
    categories: [],
    combo_rules: [],
    products: [],
    orders,
    users: [defaultAdminUser],
    user_sessions: [],
    user_library: [],
    site_configs: INITIAL_SITE_CONFIGS,
    user_carts: [],
    custom_pages: [],
  };
}

function ensureAuthArraysInState(parsed: DbState): boolean {
  let mutated = false;
  if (!parsed.site_configs) {
    parsed.site_configs = { ...INITIAL_SITE_CONFIGS };
    mutated = true;
  }
  if (!Array.isArray(parsed.menus)) {
    parsed.menus = [];
    mutated = true;
  }
  if (!Array.isArray(parsed.users)) {
    parsed.users = [];
    mutated = true;
  }
  const hasAdmin = parsed.users.some(
    (u) => u.email.toLowerCase() === 'huymdcc@gmail.com'
  );
  if (!hasAdmin) {
    parsed.users.unshift({
      id: '00000000-0000-4000-8000-000000000001',
      email: 'huymdcc@gmail.com',
      password_hash: '8e6b8cb7aa0ce9ec3c88a50e42cc9bb51c4aa62fd0fc2a3139fbf713ec7d6eda',
      full_name: 'Thầy Huỳnh Thanh Duy (Huy Tutor)',
      phone: '0358999147',
      role: 'admin',
      customer_group: 'Giáo viên',
      school_or_org: 'Huy Tutor Education',
      default_tax_cccd: '',
      default_invoice_address: '',
      reset_password_token: null,
      reset_password_expires_at: null,
      email_verified: true,
      is_active: true,
      last_login_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    mutated = true;
  }
  if (!Array.isArray(parsed.user_sessions)) {
    parsed.user_sessions = [];
    mutated = true;
  }
  if (!Array.isArray(parsed.user_library)) {
    parsed.user_library = [];
    mutated = true;
  }
  if (!Array.isArray(parsed.user_carts)) {
    parsed.user_carts = [];
    mutated = true;
  }
  if (!Array.isArray(parsed.custom_pages)) {
    parsed.custom_pages = [];
    mutated = true;
  }
  return mutated;
}

function loadLocalDb(): DbState {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(LOCAL_DB_PATH)) {
      const initial = buildNormalizedSeedState();
      fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(initial, null, 2), 'utf-8');
      return initial;
    }
    const raw = fs.readFileSync(LOCAL_DB_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as DbState;
    if (!Array.isArray(parsed.products)) {
      parsed.products = [];
    }
    if (ensureAuthArraysInState(parsed)) {
      fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(parsed, null, 2), 'utf-8');
    }
    return parsed;
  } catch (err) {
    console.error('[dbService] Error reading local_db.json, falling back to memory seed:', err);
    return buildNormalizedSeedState();
  }
}

function saveLocalDb(state: DbState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(LOCAL_DB_PATH, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.error('[dbService] Error writing local_db.json:', err);
  }
}

function mapCustomPageRow(row: any, fallbackOrder = 0): CustomPageRecord {
  const nowIso = new Date().toISOString();
  const slug = normalizePageSlug(row?.slug || '');
  return {
    id: ensureUuid(row?.id),
    slug,
    aliases: normalizePageAliases(row?.aliases, slug),
    title: typeof row?.title === 'string' && row.title.trim() ? row.title.trim() : slug,
    meta_description: typeof row?.meta_description === 'string' ? row.meta_description : '',
    is_active: row?.is_active !== false,
    blocks: normalizeBlocks(row?.blocks),
    sort_order: typeof row?.sort_order === 'number' ? row.sort_order : fallbackOrder,
    legacy_key: typeof row?.legacy_key === 'string' ? row.legacy_key : null,
    created_at: typeof row?.created_at === 'string' && row.created_at ? row.created_at : nowIso,
    updated_at: typeof row?.updated_at === 'string' && row.updated_at ? row.updated_at : nowIso,
  };
}

function sortCustomPages(pages: CustomPageRecord[]): CustomPageRecord[] {
  return [...pages].sort((a, b) => {
    const orderDiff = (a.sort_order ?? 0) - (b.sort_order ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return String(a.created_at || '').localeCompare(String(b.created_at || ''));
  });
}

function syncLocalCustomPages(pages: CustomPageRecord[]): void {
  const db = loadLocalDb();
  db.custom_pages = sortCustomPages(pages);
  saveLocalDb(db);
}

async function readSupabaseFallbackCustomPages(): Promise<CustomPageRecord[]> {
  if (!isSupabaseConfigured || !supabaseAdmin) return [];
  const { data } = await supabaseAdmin
    .from('site_configs')
    .select('value')
    .eq('key', 'custom_pages_config')
    .maybeSingle();
  const rawPages = Array.isArray(data?.value?.pages) ? data.value.pages : [];
  return sortCustomPages(rawPages.map((p: any, idx: number) => mapCustomPageRow(p, idx)));
}

async function writeSupabaseFallbackCustomPages(pages: CustomPageRecord[]): Promise<void> {
  if (!isSupabaseConfigured || !supabaseAdmin) return;
  await supabaseAdmin.from('site_configs').upsert(
    {
      key: 'custom_pages_config',
      value: { pages: sortCustomPages(pages) },
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' }
  );
}

function extractRejectedReasonFromNote(note?: string | null): string {
  if (!note || typeof note !== 'string') return '';
  const regex = /\[REJECTED:\s*([^\]]*?)\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(note)) !== null) {
    const candidate = (match[1] || '').trim();
    if (candidate) return candidate;
  }
  return '';
}

function stripRejectedTagFromNote(note?: string | null): string {
  if (!note || typeof note !== 'string') return '';
  return note.replace(/\s*\[REJECTED:\s*[^\]]*\]/g, '').trim();
}

function appendRejectedTagToNote(
  note: string | null | undefined,
  reason: string
): string {
  const cleanBase = stripRejectedTagFromNote(note);
  const sanitizedReason = String(reason || '')
    .replace(/\]/g, ')')
    .trim();
  if (!sanitizedReason) return cleanBase;
  const tag = `[REJECTED: ${sanitizedReason}]`;
  return cleanBase ? `${cleanBase}\n${tag}` : tag;
}

function isMissingOrderColumnError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  if (code === 'PGRST204' || code === '42703') return true;
  return (
    (msg.includes('schema cache') || msg.includes('does not exist')) &&
    (msg.includes('rejected_reason') ||
      msg.includes('rejected_at') ||
      msg.includes('rejected_by'))
  );
}

function mapSupabaseOrderRow(row: any): SeedOrder {
  const paymentStatus = (row?.payment_status || 'pending') as SeedOrder['payment_status'];
  const isRejected = paymentStatus === 'rejected';
  const rawNote = typeof row?.customer_note === 'string' ? row.customer_note : '';
  const resolvedRejectedReason = isRejected
    ? (row?.rejected_reason && String(row.rejected_reason).trim()) ||
      extractRejectedReasonFromNote(rawNote) ||
      ''
    : '';

  return {
    id: row.id,
    user_id: row.user_id || null,
    order_code: row.order_code,
    customer_name: row.customer_name,
    customer_email: row.customer_email,
    customer_phone: row.customer_phone,
    customer_note: stripRejectedTagFromNote(rawNote),
    customer_group: row.customer_group,
    selected_format: row.selected_format as UiFormatCode,
    flashcard_quantity: row.flashcard_quantity,
    need_invoice: Boolean(row.need_invoice),
    invoice_tax_or_cccd: row.invoice_tax_or_cccd || '',
    invoice_address: row.invoice_address || '',
    subtotal_amount: Number(row.subtotal_amount || row.total_amount || 0),
    discount_percent: Number(row.discount_percent || 0),
    discount_amount: Number(row.discount_amount || 0),
    total_amount: Number(
      row.final_amount !== undefined && row.final_amount !== null
        ? row.final_amount
        : row.total_amount
    ),
    payment_method: row.payment_method,
    payment_status: paymentStatus,
    status: row.status,
    order_type: row.order_type || 'document',
    flashcard_order_meta: row.flashcard_order_meta || null,
    quoted_by: row.quoted_by || null,
    quoted_at: row.quoted_at || undefined,
    quote_note: row.quote_note || '',
    payment_ref_id: row.payment_ref_id,
    paid_at: row.paid_at || undefined,
    rejected_reason: resolvedRejectedReason,
    rejected_at: isRejected ? row.rejected_at || undefined : undefined,
    rejected_by: isRejected ? row.rejected_by || '' : '',
    view_token: row.view_token || '',
    google_form_submitted: Boolean(row.google_form_submitted),
    created_at: row.created_at,
    items: Array.isArray(row.order_items)
      ? row.order_items.map((it: any) => ({
          product_id: it.product_id || '',
          product_title: it.product_title,
          google_form_product_name: it.google_form_product_name,
          format_code: it.format_code as UiFormatCode,
          unit_price: Number(it.unit_price),
          quantity: Number(it.quantity),
          subtotal: Number(it.subtotal),
        }))
      : [],
  };
}

function normalizeLocalOrder(order: SeedOrder): SeedOrder {
  const isRejected = order.payment_status === 'rejected';
  const rawNote = typeof order.customer_note === 'string' ? order.customer_note : '';
  const resolvedRejectedReason = isRejected
    ? (order.rejected_reason && String(order.rejected_reason).trim()) ||
      extractRejectedReasonFromNote(rawNote) ||
      ''
    : '';

  return {
    ...order,
    customer_note: stripRejectedTagFromNote(rawNote),
    rejected_reason: resolvedRejectedReason,
    rejected_at: isRejected ? order.rejected_at || undefined : undefined,
    rejected_by: isRejected ? order.rejected_by || '' : '',
  };
}

async function ensureCustomPagesMigrated(): Promise<{ migrated: boolean; migratedSlugs: string[] }> {
  return runIdempotentCustomPageMigration({
    hasMigratedMarker: async () => {
      if (isSupabaseConfigured && supabaseAdmin) {
        try {
          const { data, error } = await supabaseAdmin
            .from('site_configs')
            .select('key, value')
            .eq('key', MIGRATION_MARKER_KEY)
            .maybeSingle();
          if (!error) {
            if (!data) return false;
            if (data.value?.storage === 'site_configs_fallback') {
              if (!shouldTryCustomPagesTable()) return true;
              const { error: probeErr } = await supabaseAdmin
                .from('custom_pages')
                .select('id')
                .limit(1);
              if (probeErr) {
                handleCustomPagesTableError(probeErr);
                return true;
              }
              return false;
            }
            return true;
          }
          console.warn('[dbService.ensureCustomPagesMigrated] Supabase marker query error:', error);
          return false;
        } catch (err) {
          console.warn('[dbService.ensureCustomPagesMigrated] Supabase marker error:', err);
          return false;
        }
      }
      const db = loadLocalDb();
      return Boolean((db.site_configs as any)?.[MIGRATION_MARKER_KEY]);
    },
    canCleanupLegacyConfigs: async () => {
      if (isSupabaseConfigured && supabaseAdmin) {
        if (!shouldTryCustomPagesTable()) return false;
        try {
          const { error } = await supabaseAdmin
            .from('custom_pages')
            .select('id')
            .limit(1);
          if (error) {
            handleCustomPagesTableError(error);
            return false;
          }
          return true;
        } catch {
          return false;
        }
      }
      return true;
    },
    flushFallbackPagesIfTableEmpty: async () => {
      if (isSupabaseConfigured && supabaseAdmin) {
        if (!shouldTryCustomPagesTable()) return;
        const { data: existingRows, error: checkErr } = await supabaseAdmin
          .from('custom_pages')
          .select('id')
          .limit(1);
        if (checkErr) {
          handleCustomPagesTableError(checkErr);
          return;
        }
        if (Array.isArray(existingRows) && existingRows.length > 0) {
          return;
        }
        const { data: fbRow, error: fbErr } = await supabaseAdmin
          .from('site_configs')
          .select('value')
          .eq('key', 'custom_pages_config')
          .maybeSingle();
        if (
          fbErr ||
          !fbRow?.value ||
          !Array.isArray(fbRow.value.pages) ||
          fbRow.value.pages.length === 0
        ) {
          return;
        }
        const pages = convertLegacyConfigMapToPages({
          custom_pages_config: fbRow.value,
        });
        if (pages.length === 0) return;
        const rows = pages.map((p) => ({
          id: p.id,
          slug: p.slug,
          aliases: p.aliases || [],
          title: p.title,
          meta_description: p.meta_description || '',
          is_active: p.is_active !== false,
          blocks: p.blocks || [],
          sort_order: p.sort_order ?? 0,
          legacy_key: p.legacy_key || 'custom_pages_config',
          created_at: p.created_at,
          updated_at: p.updated_at,
        }));
        const { error: upsertErr } = await supabaseAdmin
          .from('custom_pages')
          .upsert(rows, { onConflict: 'slug', ignoreDuplicates: true });
        if (upsertErr) {
          if (!handleCustomPagesTableError(upsertErr)) {
            throw upsertErr;
          }
          return;
        }
        syncLocalCustomPages(pages);
        return;
      }

      const db = loadLocalDb();
      const hasPages = Array.isArray(db.custom_pages) && db.custom_pages.length > 0;
      const fbCfg = (db.site_configs as any)?.custom_pages_config;
      if (!hasPages && fbCfg && Array.isArray(fbCfg.pages) && fbCfg.pages.length > 0) {
        const pages = convertLegacyConfigMapToPages({ custom_pages_config: fbCfg });
        if (pages.length > 0) {
          db.custom_pages = sortCustomPages(pages);
          saveLocalDb(db);
        }
      }
    },
    deleteLegacyConfigs: async (keys: string[]) => {
      if (!Array.isArray(keys) || keys.length === 0) return;
      if (isSupabaseConfigured && supabaseAdmin) {
        try {
          const { data: foundRows, error: selErr } = await supabaseAdmin
            .from('site_configs')
            .select('key')
            .in('key', keys);
          if (!selErr && Array.isArray(foundRows) && foundRows.length > 0) {
            const presentKeys = foundRows.map((r: any) => r.key).filter(Boolean);
            if (presentKeys.length > 0) {
              const { error: delErr } = await supabaseAdmin
                .from('site_configs')
                .delete()
                .in('key', presentKeys);
              if (delErr) {
                console.warn('[dbService.ensureCustomPagesMigrated] Supabase cleanup warning:', delErr);
              }
            }
          }
        } catch (err) {
          console.warn('[dbService.ensureCustomPagesMigrated] Supabase cleanup error:', err);
        }
      }
      const db = loadLocalDb();
      if (db.site_configs && typeof db.site_configs === 'object') {
        let mutated = false;
        for (const k of keys) {
          if (k in (db.site_configs as Record<string, any>)) {
            delete (db.site_configs as Record<string, any>)[k];
            mutated = true;
          }
        }
        if (mutated) {
          saveLocalDb(db);
        }
      }
    },
    readLegacyConfigMap: async () => {
      const configMap: Record<string, any> = {};
      if (isSupabaseConfigured && supabaseAdmin) {
        try {
          const { data: markerRow } = await supabaseAdmin
            .from('site_configs')
            .select('value')
            .eq('key', MIGRATION_MARKER_KEY)
            .maybeSingle();
          const fromFallback = markerRow?.value?.storage === 'site_configs_fallback';
          const keysToRead = fromFallback
            ? ['custom_pages_config']
            : LEGACY_UTILITY_CONFIG_KEYS;
          const { data, error } = await supabaseAdmin
            .from('site_configs')
            .select('key, value')
            .in('key', keysToRead);
          if (!error && Array.isArray(data)) {
            for (const row of data) {
              configMap[row.key] = row.value;
            }
            return configMap;
          }
        } catch (err) {
          console.warn('[dbService.ensureCustomPagesMigrated] Supabase read warning:', err);
        }
      }
      const db = loadLocalDb();
      const localConfigs = (db.site_configs || {}) as Record<string, any>;
      const fromLocalFallback =
        localConfigs[MIGRATION_MARKER_KEY]?.storage === 'site_configs_fallback';
      const localKeys = fromLocalFallback
        ? ['custom_pages_config']
        : LEGACY_UTILITY_CONFIG_KEYS;
      for (const k of localKeys) {
        if (localConfigs[k] !== undefined && localConfigs[k] !== null) {
          configMap[k] = localConfigs[k];
        }
      }
      return configMap;
    },
    listExistingSlugs: async () => {
      if (isSupabaseConfigured && supabaseAdmin) {
        if (shouldTryCustomPagesTable()) {
          const { data, error } = await supabaseAdmin.from('custom_pages').select('slug');
          if (!error && Array.isArray(data)) {
            return data.map((r: any) => String(r.slug || ''));
          }
          if (error && !handleCustomPagesTableError(error)) {
            console.warn('[dbService.ensureCustomPagesMigrated] list slugs error:', error);
          }
        }
        const fallbackPages = await readSupabaseFallbackCustomPages();
        return fallbackPages.map((p) => p.slug);
      }
      const db = loadLocalDb();
      return (db.custom_pages || []).map((p) => p.slug);
    },
    getTargetStorage: async () => {
      if (isSupabaseConfigured && supabaseAdmin) {
        if (shouldTryCustomPagesTable()) {
          const { error } = await supabaseAdmin
            .from('custom_pages')
            .select('id')
            .limit(1);
          if (!error) return 'custom_pages_table';
          handleCustomPagesTableError(error);
        }
        return 'site_configs_fallback';
      }
      return 'local_db';
    },
    insertMigratedPages: async (pages: CustomPageRecord[]) => {
      let targetStorage: 'custom_pages_table' | 'site_configs_fallback' | 'local_db' =
        'local_db';
      if (pages.length === 0) {
        if (isSupabaseConfigured && supabaseAdmin) {
          if (shouldTryCustomPagesTable()) {
            const { error } = await supabaseAdmin
              .from('custom_pages')
              .select('id')
              .limit(1);
            if (!error) return 'custom_pages_table';
            handleCustomPagesTableError(error);
          }
          return 'site_configs_fallback';
        }
        return 'local_db';
      }
      if (isSupabaseConfigured && supabaseAdmin) {
        let insertedIntoTable = false;
        if (shouldTryCustomPagesTable()) {
          const rows = pages.map((p) => ({
            id: p.id,
            slug: p.slug,
            aliases: p.aliases || [],
            title: p.title,
            meta_description: p.meta_description || '',
            is_active: p.is_active !== false,
            blocks: p.blocks || [],
            sort_order: p.sort_order ?? 0,
            legacy_key: p.legacy_key || null,
            created_at: p.created_at,
            updated_at: p.updated_at,
          }));
          const { error } = await supabaseAdmin
            .from('custom_pages')
            .upsert(rows, { onConflict: 'slug', ignoreDuplicates: true });
          if (!error) {
            insertedIntoTable = true;
          } else if (!handleCustomPagesTableError(error)) {
            throw error;
          }
        }
        if (insertedIntoTable) {
          targetStorage = 'custom_pages_table';
        } else {
          targetStorage = 'site_configs_fallback';
          const existing = await readSupabaseFallbackCustomPages();
          const existingSlugs = new Set(existing.map((p) => p.slug));
          const merged = [...existing, ...pages.filter((p) => !existingSlugs.has(p.slug))];
          await writeSupabaseFallbackCustomPages(merged);
        }
      }
      const db = loadLocalDb();
      const existingLocal = Array.isArray(db.custom_pages) ? db.custom_pages : [];
      const localSlugs = new Set(existingLocal.map((p) => p.slug));
      const mergedLocal = [
        ...existingLocal,
        ...pages.filter((p) => !localSlugs.has(p.slug)),
      ];
      db.custom_pages = sortCustomPages(mergedLocal);
      saveLocalDb(db);
      return targetStorage;
    },
    setMigratedMarker: async (info) => {
      if (isSupabaseConfigured && supabaseAdmin) {
        await supabaseAdmin.from('site_configs').upsert(
          {
            key: MIGRATION_MARKER_KEY,
            value: info,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'key' }
        );
      }
      const db = loadLocalDb();
      if (!db.site_configs) {
        db.site_configs = { ...INITIAL_SITE_CONFIGS };
      }
      (db.site_configs as any)[MIGRATION_MARKER_KEY] = info;
      saveLocalDb(db);
    },
  });
}

export const localStore = {
  SLUG_ALIAS_MAP,
  loadLocalDb,
  saveLocalDb,
  shouldTrySupabaseAuth,
  handleSupabaseAuthError,
  shouldTryCustomPagesTable,
  handleCustomPagesTableError,
  isMissingRelationError,
  isMissingOrderColumnError,
  mapSupabaseOrderRow,
  normalizeLocalOrder,
  extractRejectedReasonFromNote,
  stripRejectedTagFromNote,
  appendRejectedTagToNote,
  mapCustomPageRow,
  sortCustomPages,
  syncLocalCustomPages,
  readSupabaseFallbackCustomPages,
  writeSupabaseFallbackCustomPages,
  ensureCustomPagesMigrated,
};
