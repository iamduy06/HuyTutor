import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { supabaseAdmin, isSupabaseConfigured } from '../config/supabase';
import {
  INITIAL_MENUS,
  INITIAL_CATEGORIES,
  INITIAL_COMBO_RULES,
  INITIAL_PRODUCTS,
  INITIAL_ORDERS,
  INITIAL_SITE_CONFIGS,
  SiteConfigs,
  FooterSocialLink,
  FooterPolicyLink,
} from '../config/seedData';
import { UiFormatCode } from '../constants/formatMapping';
import { computeCartHash } from '../utils/hash';
import { normalizeMenusForPersistence, sortMenusForRead } from './menuOrderService';
import {
  CustomPageBlock,
  CustomPageRecord,
  LEGACY_UTILITY_CONFIG_KEYS,
  MIGRATION_MARKER_KEY,
  RESERVED_PAGE_SLUGS,
  convertLegacyConfigMapToPages,
  ensureUuid,
  isValidPageSlug,
  normalizeBlocks,
  normalizePageAliases,
  normalizePageSlug,
  runIdempotentCustomPageMigration,
} from './customPageMigrationService';

export { normalizeMenusForPersistence, sortMenusForRead };
export type { CustomPageBlock, CustomPageRecord };

export class CustomPageValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'CustomPageValidationError';
    this.statusCode = statusCode;
  }
}

export interface SeedMenuItem {
  id: string;
  label: string;
  url: string;
  order_index: number;
  is_highlight?: boolean;
  is_active?: boolean;
}

export interface SeedMenu {
  id: string;
  title: string;
  slug: string;
  parent_id: string | null;
  sort_order: number;
  is_active: boolean;
  children?: SeedMenuItem[];
}

export interface SeedCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  description_format?: 'plain' | 'markdown' | 'html';
  sort_order: number;
  is_active: boolean;
  blocks?: any[];
}

export interface SeedComboRule {
  id: string;
  name: string;
  min_quantity: number;
  discount_percent: number;
  is_active: boolean;
}

export interface SeedProductFormat {
  format_code: UiFormatCode;
  price: number;
  is_active: boolean;
  drive_url?: string;
}

export interface SeedProduct {
  id: string;
  category_id: string;
  category_slug: string;
  category_name: string;
  sub_section: string;
  code: string;
  title: string;
  slug: string;
  google_form_product_name: string;
  badge_text: string;
  short_desc: string;
  cover_tag: string;
  thumbnail_url: string;
  preview_type: 'pdf' | 'images' | 'none';
  sample_pdf_source: 'drive' | 'r2';
  sample_pdf_url: string;
  watermark_enabled: boolean;
  watermark_text: string;
  preview_images: string[];
  specs: Array<{ label: string; val: string }>;
  topics: string[];
  features: string[];
  is_featured: boolean;
  is_combo_eligible: boolean;
  is_active: boolean;
  formats: SeedProductFormat[];
  detail_blocks?: any[];
  linked_deck_ids?: string[];
}

export interface SeedOrderItem {
  product_id: string;
  product_title: string;
  google_form_product_name: string;
  format_code: UiFormatCode;
  unit_price: number;
  quantity: number;
  subtotal: number;
}

export type SeedCustomerGroup =
  | 'Giáo viên công lập'
  | 'Giáo viên ngoài công lập'
  | 'Gia sư'
  | 'Học sinh'
  | 'Phụ huynh'
  | 'Chủ trung tâm'
  | 'Giáo viên'
  | 'Khác';

export interface SeedOrder {
  id: string;
  user_id?: string | null;
  order_code: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  customer_note?: string;
  customer_group: SeedCustomerGroup;
  selected_format: UiFormatCode;
  flashcard_quantity: number | null;
  need_invoice: boolean;
  invoice_tax_or_cccd: string;
  invoice_address: string;
  subtotal_amount: number;
  discount_percent: number;
  discount_amount: number;
  total_amount: number;
  final_amount?: number;
  payment_method: 'sepay';
  payment_status: 'pending' | 'paid' | 'failed' | 'rejected' | 'awaiting_quote';
  status?: string;
  order_type?: 'document' | 'flashcard_package';
  flashcard_order_meta?: Record<string, any> | null;
  quoted_by?: string | null;
  quoted_at?: string | null;
  quote_note?: string;
  payment_ref_id?: string;
  paid_at?: string;
  rejected_reason?: string;
  rejected_at?: string;
  rejected_by?: string;
  view_token?: string;
  google_form_submitted: boolean;
  consent_order_processing?: boolean;
  consent_marketing_emails?: boolean;
  consent_timestamp?: string;
  consent_policy_version?: string;
  client_ip?: string;
  client_user_agent?: string;
  created_at: string;
  items: SeedOrderItem[];
}

export interface SeedUser {
  id: string;
  email: string;
  password_hash: string; // SHA3-256 hex (64 chars)
  full_name: string;
  phone: string;
  role: 'user' | 'admin' | 'USER' | 'ADMIN';
  customer_group: SeedCustomerGroup;
  school_or_org: string;
  default_tax_cccd: string;
  default_invoice_address: string;
  reset_password_token: string | null;
  reset_password_expires_at: string | null;
  email_verified: boolean;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SeedUserSession {
  id: string;
  user_id: string;
  session_token: string;
  user_agent: string;
  ip_address: string;
  is_revoked: boolean;
  expires_at: string;
  last_active_at: string;
  created_at: string;
}

export interface SeedUserLibraryItem {
  id: string;
  user_id: string;
  order_id: string;
  order_code: string;
  product_slug: string;
  product_title: string;
  format_code: UiFormatCode;
  access_drive_url: string;
  watermarked_pdf_url: string;
  download_count: number;
  last_downloaded_at?: string;
  is_active: boolean;
  granted_at: string;
  paid_amount?: number;
}

export interface CompactCartItem {
  productId: string;
  formatCode: UiFormatCode;
  quantity: number;
  selected?: boolean;
  comboPackageId?: string | null;
  isUpgrade?: boolean;
}

export interface SeedUserCart {
  user_id: string;
  items: CompactCartItem[];
  cart_hash: string;
  updated_at: string;
}

export interface DbState {
  menus: SeedMenu[];
  categories: SeedCategory[];
  combo_rules: SeedComboRule[];
  products: SeedProduct[];
  orders: SeedOrder[];
  users: SeedUser[];
  user_sessions: SeedUserSession[];
  user_library: SeedUserLibraryItem[];
  site_configs: SiteConfigs;
  user_carts?: SeedUserCart[];
  custom_pages?: CustomPageRecord[];
}

const DATA_DIR = path.join(__dirname, '../../data');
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
  const menus: SeedMenu[] = INITIAL_MENUS.map((m) => ({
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

  const combo_rules: SeedComboRule[] = INITIAL_COMBO_RULES.map((r) => ({
    id: r.id,
    name: r.combo_name,
    min_quantity: r.min_items,
    discount_percent: r.discount_percent,
    is_active: r.is_active,
  }));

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
  const products = [...baseProducts, ...additionalProducts];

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

export function extractRejectedReasonFromNote(note?: string | null): string {
  if (!note || typeof note !== 'string') return '';
  const regex = /\[REJECTED:\s*([^\]]*?)\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(note)) !== null) {
    const candidate = (match[1] || '').trim();
    if (candidate) return candidate;
  }
  return '';
}

export function stripRejectedTagFromNote(note?: string | null): string {
  if (!note || typeof note !== 'string') return '';
  return note.replace(/\s*\[REJECTED:\s*[^\]]*\]/g, '').trim();
}

export function appendRejectedTagToNote(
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

export interface CascadeDeleteProductReport {
  deletedProduct: {
    id: string;
    slug: string;
    title: string;
    category_slug: string;
  };
  autoDeleted: {
    database: string[];
    cmsCleaned: string[];
    r2FilesDeleted: string[];
    r2TotalFiles: number;
  };
  manualAttention: {
    ordersCount: number;
    ordersNotice: string;
    libraryCount: number;
    libraryNotice: string;
    marketingNotice: string;
  };
}

export const dbService = {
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
    const db = loadLocalDb();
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

    const db = loadLocalDb();
    db.menus = rowsToInsert as any;
    saveLocalDb(db);
    return rowsToInsert as any;
  },

  async getSiteConfigs(): Promise<SiteConfigs> {
    await this.ensureCustomPagesMigrated();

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
            !shouldTryCustomPagesTable();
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
    const db = loadLocalDb();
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
    const db = loadLocalDb();
    if (!db.site_configs) {
      db.site_configs = { ...INITIAL_SITE_CONFIGS };
    }
    (db.site_configs as any)[key] = value;
    saveLocalDb(db);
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
    const db = loadLocalDb();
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
    const db = loadLocalDb();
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
              row.watermark_text || 'TÀI LIỆU ĐỌC THỬ HUY TUTOR - HUYTUTOR.EDU.VN',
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
    const db = loadLocalDb();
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
    const normalizedSlug = SLUG_ALIAS_MAP[slugOrId] || slugOrId;
    const all = await this.getProducts({ includeInactive: true });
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
    const db = loadLocalDb();
    const categories = await this.getCategories({ includeInactive: true });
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

    const existingIdx = db.products.findIndex(
      (p) =>
        (payload.id && p.id === payload.id) || (payload.slug && p.slug === payload.slug)
    );

    const existing = existingIdx >= 0 ? db.products[existingIdx] : null;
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
        'TÀI LIỆU ĐỌC THỬ HUY TUTOR - HUYTUTOR.EDU.VN',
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
    saveLocalDb(db);
    return productRecord;
  },

  async deleteProduct(slugOrId: string): Promise<boolean> {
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
        .eq('key', `product_detail_blocks:${slugOrId}`);
    }
    const db = loadLocalDb();
    const beforeLen = db.products.length;
    db.products = db.products.filter((p) => p.slug !== slugOrId && p.id !== slugOrId);
    saveLocalDb(db);
    return db.products.length < beforeLen;
  },

  async cascadeDeleteProduct(
    slugOrId: string,
    r2DeletedUrls: string[] = []
  ): Promise<CascadeDeleteProductReport | null> {
    const prod = await this.getProductBySlugOrId(slugOrId);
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
      const allCategories = await this.getCategories({ includeInactive: true });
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
          const db = loadLocalDb();
          const dbCatIdx = db.categories.findIndex((c) => c.slug === cat.slug);
          if (dbCatIdx >= 0) {
            db.categories[dbCatIdx].blocks = updatedBlocks;
            saveLocalDb(db);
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
      const siteConfigs = await this.getSiteConfigs();
      const comboBlocks = siteConfigs?.combo_page_blocks;
      if (Array.isArray(comboBlocks) && comboBlocks.length > 0) {
        let comboMutated = false;
        let removedFromPackages = 0;
        let removedFromSections = 0;

        const updatedComboBlocks = comboBlocks.map((block: any) => {
          if (block.type === 'combo_packages' && block.config && Array.isArray(block.config.packages)) {
            const updatedPackages = block.config.packages.map((pkg: any) => {
              if (Array.isArray(pkg.product_ids) && (pkg.product_ids.includes(prodId) || pkg.product_ids.includes(prodSlug))) {
                comboMutated = true;
                removedFromPackages++;
                return {
                  ...pkg,
                  product_ids: pkg.product_ids.filter((id: string) => id !== prodId && id !== prodSlug),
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
          await this.updateSiteConfig('combo_page_blocks', updatedComboBlocks);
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
      const siteConfigs = await this.getSiteConfigs();
      const homeBlocks = siteConfigs?.homepage_blocks;
      if (Array.isArray(homeBlocks) && homeBlocks.length > 0) {
        let homeMutated = false;
        const updatedHomeBlocks = homeBlocks.map((block: any) => {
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
          await this.updateSiteConfig('homepage_blocks', updatedHomeBlocks);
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
        const { data: matchedOrders } = await supabaseAdmin
          .from('orders')
          .select('id, items');
        if (Array.isArray(matchedOrders)) {
          ordersCount = matchedOrders.filter((ord: any) =>
            Array.isArray(ord.items) &&
            ord.items.some(
              (it: any) => it.productId === prodId || it.productId === prodSlug || it.slug === prodSlug
            )
          ).length;
        }

        const { count: libCount } = await supabaseAdmin
          .from('user_library')
          .select('id', { count: 'exact', head: true })
          .or(`product_slug.eq.${prodSlug},product_id.eq.${prodId}`);
        libraryCount = libCount || 0;
      } else {
        const db = loadLocalDb();
        ordersCount = (db.orders || []).filter((ord) =>
          (ord.items || []).some(
            (it: any) => it.productId === prodId || it.productId === prodSlug || it.slug === prodSlug
          )
        ).length;
        libraryCount = (db.user_library || []).filter(
          (lib) => lib.product_slug === prodSlug || (lib as any).product_id === prodId
        ).length;
      }
    } catch (statsErr) {
      console.warn('[dbService] Error counting orders/library stats:', statsErr);
    }

    // 5. Thực hiện xóa bản ghi sản phẩm trong Database
    await this.deleteProduct(prodSlug);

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
    const db = loadLocalDb();
    const cleanSlug = (payload.slug || payload.name || 'danh-muc-moi')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');

    const existingIdx = db.categories.findIndex(
      (c) => (payload.id && c.id === payload.id) || (payload.slug && c.slug === payload.slug) || c.slug === cleanSlug
    );
    const existing = existingIdx >= 0 ? db.categories[existingIdx] : null;

    const categoryRecord: SeedCategory = {
      id: payload.id || existing?.id || cleanSlug,
      name: payload.name || existing?.name || 'Danh mục mới',
      slug: cleanSlug,
      description: payload.description !== undefined ? payload.description : (existing?.description || ''),
      description_format:
        payload.description_format !== undefined
          ? payload.description_format
          : existing?.description_format,
      sort_order: payload.sort_order !== undefined ? payload.sort_order : (existing?.sort_order ?? (db.categories.length + 1)),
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
    saveLocalDb(db);
    return categoryRecord;
  },

  async deleteCategory(slugOrId: string): Promise<boolean> {
    const db = loadLocalDb();
    const idx = db.categories.findIndex((c) => c.slug === slugOrId || c.id === slugOrId);
    if (idx >= 0) {
      db.categories.splice(idx, 1);
      saveLocalDb(db);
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

  async createOrder(order: SeedOrder): Promise<SeedOrder> {
    if (isSupabaseConfigured && supabaseAdmin) {
      const insertPayload: Record<string, any> = {
        order_code: order.order_code,
        customer_name: order.customer_name,
        customer_email: order.customer_email,
        customer_phone: order.customer_phone || '',
        customer_group: order.customer_group || 'Giáo viên',
        customer_note: order.customer_note || '',
        selected_format: order.selected_format || '',
        flashcard_quantity: order.flashcard_quantity || null,
        need_invoice: Boolean(order.need_invoice),
        invoice_company: '',
        invoice_tax_code: order.invoice_tax_or_cccd || '',
        invoice_address: order.invoice_address || '',
        subtotal_amount: Math.round(order.subtotal_amount || order.total_amount),
        discount_percent: Math.round(order.discount_percent || 0),
        discount_amount: Math.round(order.discount_amount || 0),
        total_amount: Math.round(order.subtotal_amount || order.total_amount),
        final_amount: Math.round(order.total_amount),
        status:
          order.payment_status === 'paid'
            ? 'completed'
            : order.payment_status === 'rejected'
            ? 'cancelled'
            : order.payment_status === 'awaiting_quote'
            ? 'awaiting_quote'
            : 'pending',
        payment_status: order.payment_status || 'pending',
        order_type: order.order_type || 'document',
        flashcard_order_meta: order.flashcard_order_meta || null,
        payment_method: order.payment_method || 'vietqr',
        payment_ref_id: order.payment_ref_id || '',
        view_token: order.view_token || '',
        google_form_submitted: Boolean(order.google_form_submitted),
      };
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (order.user_id && uuidRegex.test(order.user_id)) {
        insertPayload.user_id = order.user_id;
      }

      const { data: insertedOrder, error } = await supabaseAdmin
        .from('orders')
        .insert(insertPayload)
        .select('*')
        .single();

      if (error) {
        console.error('[dbService] Error inserting order into Supabase:', error);
        throw error;
      }

      if (insertedOrder) {
        order.id = insertedOrder.id;
        for (const item of order.items) {
          const { error: itemErr } = await supabaseAdmin.from('order_items').insert({
            order_id: insertedOrder.id,
            ...(item.product_id && uuidRegex.test(item.product_id) ? { product_id: item.product_id } : {}),
            product_title: item.product_title,
            google_form_product_name: item.google_form_product_name || '',
            format_code: item.format_code,
            unit_price: Math.round(Number(item.unit_price) || 0),
            quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
            subtotal: Math.round(Number(item.subtotal) || 0),
          });
          if (itemErr) {
            console.error('[dbService] Error inserting order_item to Supabase:', itemErr);
          }
        }
      }
    }

    const db = loadLocalDb();
    db.orders.unshift(order);
    saveLocalDb(db);
    return order;
  },

  async getOrderByCode(orderCode: string): Promise<SeedOrder | null> {
    const normalized = orderCode.trim().toUpperCase();
    if (isSupabaseConfigured && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('orders')
        .select('*, order_items(*)')
        .eq('order_code', normalized)
        .single();
      if (!error && data) {
        return mapSupabaseOrderRow(data);
      }
    }

    const db = loadLocalDb();
    const found = db.orders.find((o) => o.order_code.toUpperCase() === normalized);
    return found ? normalizeLocalOrder(found) : null;
  },

  async getAllOrders(): Promise<SeedOrder[]> {
    if (isSupabaseConfigured && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('orders')
        .select('*, order_items(*)')
        .order('created_at', { ascending: false });
      if (!error && data) {
        return data.map((row: any) => mapSupabaseOrderRow(row));
      }
    }
    const db = loadLocalDb();
    return db.orders.map((o) => normalizeLocalOrder(o));
  },

  async updateOrderStatus(
    orderCode: string,
    updates: {
      payment_status?: 'pending' | 'paid' | 'failed' | 'rejected' | 'awaiting_quote';
      payment_ref_id?: string;
      paid_at?: string | null;
      google_form_submitted?: boolean;
      rejected_reason?: string | null;
      rejected_at?: string | null;
      rejected_by?: string | null;
      customer_note?: string;
      subtotal_amount?: number;
      discount_amount?: number;
      total_amount?: number;
      final_amount?: number;
      quoted_by?: string | null;
      quoted_at?: string | null;
      quote_note?: string;
    },
    options?: {
      expectedCurrentStatus?: 'pending' | 'paid' | 'failed' | 'rejected' | 'awaiting_quote';
    }
  ): Promise<SeedOrder | null> {
    const normalized = orderCode.trim().toUpperCase();
    if (isSupabaseConfigured && supabaseAdmin) {
      const supabaseUpdates: Record<string, any> = {};
      if (updates.payment_status !== undefined) {
        supabaseUpdates.payment_status = updates.payment_status;
        if (updates.payment_status === 'paid') {
          supabaseUpdates.status = 'completed';
        } else if (updates.payment_status === 'rejected') {
          supabaseUpdates.status = 'cancelled';
        } else if (updates.payment_status === 'awaiting_quote') {
          supabaseUpdates.status = 'awaiting_quote';
        } else if (updates.payment_status === 'pending') {
          supabaseUpdates.status = 'pending';
        }
      }
      if (updates.subtotal_amount !== undefined) {
        supabaseUpdates.subtotal_amount = Math.round(updates.subtotal_amount);
      }
      if (updates.discount_amount !== undefined) {
        supabaseUpdates.discount_amount = Math.round(updates.discount_amount);
      }
      if (updates.total_amount !== undefined) {
        supabaseUpdates.total_amount = Math.round(updates.total_amount);
      }
      if (updates.final_amount !== undefined) {
        supabaseUpdates.final_amount = Math.round(updates.final_amount);
      }
      if (updates.quoted_by !== undefined) {
        supabaseUpdates.quoted_by = updates.quoted_by;
      }
      if (updates.quoted_at !== undefined) {
        supabaseUpdates.quoted_at = updates.quoted_at;
      }
      if (updates.quote_note !== undefined) {
        supabaseUpdates.quote_note = updates.quote_note;
      }
      if (updates.paid_at !== undefined) {
        supabaseUpdates.paid_at = updates.paid_at;
      }
      if (updates.payment_ref_id !== undefined) {
        supabaseUpdates.payment_ref_id = updates.payment_ref_id;
      }
      if (updates.google_form_submitted !== undefined) {
        supabaseUpdates.google_form_submitted = updates.google_form_submitted;
      }
      if (updates.rejected_reason !== undefined) {
        supabaseUpdates.rejected_reason = updates.rejected_reason ?? '';
      }
      if (updates.rejected_at !== undefined) {
        supabaseUpdates.rejected_at = updates.rejected_at;
      }
      if (updates.rejected_by !== undefined) {
        supabaseUpdates.rejected_by = updates.rejected_by ?? '';
      }
      if (updates.customer_note !== undefined) {
        supabaseUpdates.customer_note = updates.customer_note;
      }
      supabaseUpdates.updated_at = new Date().toISOString();

      let primaryQuery = supabaseAdmin
        .from('orders')
        .update(supabaseUpdates)
        .eq('order_code', normalized);
      if (options?.expectedCurrentStatus) {
        primaryQuery = primaryQuery.eq('payment_status', options.expectedCurrentStatus);
      }
      const { data: primaryRows, error: primaryError } = await primaryQuery.select('order_code');

      if (primaryError) {
        if (!isMissingOrderColumnError(primaryError)) {
          console.error('[dbService] Error updating order status in Supabase:', primaryError);
          throw primaryError;
        }

        let currentNote = updates.customer_note ?? '';
        if (updates.customer_note === undefined) {
          const { data: existingRow } = await supabaseAdmin
            .from('orders')
            .select('customer_note')
            .eq('order_code', normalized)
            .maybeSingle();
          currentNote =
            typeof existingRow?.customer_note === 'string' ? existingRow.customer_note : '';
        }

        const fallbackUpdates: Record<string, any> = { ...supabaseUpdates };
        delete fallbackUpdates.rejected_reason;
        delete fallbackUpdates.rejected_at;
        delete fallbackUpdates.rejected_by;

        if (updates.payment_status === 'rejected' && updates.rejected_reason) {
          fallbackUpdates.customer_note = appendRejectedTagToNote(
            currentNote,
            updates.rejected_reason
          );
        } else if (
          updates.payment_status === 'pending' ||
          updates.rejected_reason === '' ||
          updates.rejected_reason === null
        ) {
          fallbackUpdates.customer_note = stripRejectedTagFromNote(
            updates.customer_note ?? currentNote
          );
        }

        let retryQuery = supabaseAdmin
          .from('orders')
          .update(fallbackUpdates)
          .eq('order_code', normalized);
        if (options?.expectedCurrentStatus) {
          retryQuery = retryQuery.eq('payment_status', options.expectedCurrentStatus);
        }
        const { data: retryRows, error: retryError } = await retryQuery.select('order_code');

        if (retryError) {
          console.error(
            '[dbService] Error updating order status in Supabase (fallback):',
            retryError
          );
          throw retryError;
        }
        if (!Array.isArray(retryRows) || retryRows.length === 0) {
          return null;
        }
      } else if (!Array.isArray(primaryRows) || primaryRows.length === 0) {
        return null;
      }
    }

    const supabaseActive = Boolean(isSupabaseConfigured && supabaseAdmin);
    const db = loadLocalDb();
    const idx = db.orders.findIndex((o) => o.order_code.toUpperCase() === normalized);
    if (!supabaseActive) {
      if (idx < 0) {
        return null;
      }
      if (
        options?.expectedCurrentStatus &&
        db.orders[idx].payment_status !== options.expectedCurrentStatus
      ) {
        return null;
      }
    }

    let updatedOrder: SeedOrder | null = null;
    if (idx >= 0) {
      const existing = db.orders[idx];
      const isReopening = updates.payment_status === 'pending';
      const nextStatus =
        updates.payment_status === 'paid'
          ? 'completed'
          : updates.payment_status === 'rejected'
          ? 'cancelled'
          : isReopening
          ? 'pending'
          : existing.status;

      const nextOrder: SeedOrder = {
        ...existing,
        ...(updates.payment_status !== undefined
          ? { payment_status: updates.payment_status }
          : {}),
        ...(updates.total_amount !== undefined
          ? { total_amount: updates.total_amount, final_amount: updates.final_amount ?? updates.total_amount }
          : {}),
        ...(updates.subtotal_amount !== undefined
          ? { subtotal_amount: updates.subtotal_amount }
          : {}),
        ...(updates.discount_amount !== undefined
          ? { discount_amount: updates.discount_amount }
          : {}),
        ...(updates.quoted_by !== undefined ? { quoted_by: updates.quoted_by } : {}),
        ...(updates.quoted_at !== undefined ? { quoted_at: updates.quoted_at } : {}),
        ...(updates.quote_note !== undefined ? { quote_note: updates.quote_note } : {}),
        ...(updates.payment_ref_id !== undefined
          ? { payment_ref_id: updates.payment_ref_id }
          : {}),
        ...(updates.google_form_submitted !== undefined
          ? { google_form_submitted: updates.google_form_submitted }
          : {}),
        status: nextStatus,
        paid_at:
          updates.paid_at === null
            ? undefined
            : updates.paid_at !== undefined
            ? updates.paid_at
            : existing.paid_at,
        rejected_at: isReopening
          ? undefined
          : updates.rejected_at === null
          ? undefined
          : updates.rejected_at !== undefined
          ? updates.rejected_at
          : existing.rejected_at,
        rejected_reason: isReopening
          ? ''
          : updates.rejected_reason === null
          ? ''
          : updates.rejected_reason !== undefined
          ? updates.rejected_reason
          : existing.rejected_reason,
        rejected_by: isReopening
          ? ''
          : updates.rejected_by === null
          ? ''
          : updates.rejected_by !== undefined
          ? updates.rejected_by
          : existing.rejected_by,
        customer_note: isReopening
          ? stripRejectedTagFromNote(updates.customer_note ?? existing.customer_note)
          : updates.customer_note !== undefined
          ? updates.customer_note
          : existing.customer_note,
      };

      db.orders[idx] = nextOrder;
      saveLocalDb(db);
      updatedOrder = normalizeLocalOrder(nextOrder);
    } else {
      updatedOrder = await this.getOrderByCode(normalized);
    }

    if (updates.payment_status === 'paid' && updatedOrder) {
      if (updatedOrder.order_type !== 'flashcard_package') {
        await this.grantOrderToUserLibrary(updatedOrder);
      }
      try {
        const { flashcardEntitlementService } = await import('./flashcardEntitlementService');
        await flashcardEntitlementService.provisionOrderEntitlements(updatedOrder);
      } catch (entErr: any) {
        console.error('[dbService] Flashcard entitlement provisioning error:', entErr?.message || entErr);
      }
    }

    return updatedOrder;
  },

  async logGoogleFormSubmission(log: {
    order_id?: string;
    order_code: string;
    product_name: string;
    payload: Record<string, string>;
    http_status: number;
    is_success: boolean;
    error_message?: string;
  }): Promise<void> {
    if (log.order_code && log.is_success) {
      await this.updateOrderStatus(log.order_code, { google_form_submitted: true });
    }
    if (isSupabaseConfigured && supabaseAdmin && log.order_id) {
      try {
        const { error } = await supabaseAdmin.from('google_form_logs').insert({
          order_id: log.order_id,
          product_name: log.product_name,
          payload: log.payload,
          http_status: log.http_status,
          is_success: log.is_success,
          error_message: log.error_message || null,
        });
        if (error && error.code !== 'PGRST205') {
          console.error('[dbService] Error logging google form submission to Supabase:', error);
        }
      } catch (err) {
        // Safe catch if table is not in schema
      }
    }
  },

  // ====================================================================
  // QUẢN LÝ TÀI KHOẢN (PUBLIC.USERS), SESSION (PUBLIC.USER_SESSIONS)
  // VÀ TỦ SÁCH CÁ NHÂN (PUBLIC.USER_LIBRARY)
  // ====================================================================

  async getUserByEmail(email: string): Promise<SeedUser | null> {
    const cleanEmail = email.trim().toLowerCase();
    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('users')
        .select('*')
        .ilike('email', cleanEmail)
        .maybeSingle();
      if (error) handleSupabaseAuthError(error);
      if (!error && data) {
        return data as SeedUser;
      }
    }
    const db = loadLocalDb();
    return db.users.find((u) => u.email.toLowerCase() === cleanEmail) || null;
  },

  async getUserById(id: string): Promise<SeedUser | null> {
    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('users')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (error) handleSupabaseAuthError(error);
      if (!error && data) {
        return data as SeedUser;
      }
    }
    const db = loadLocalDb();
    return db.users.find((u) => u.id === id) || null;
  },

  async getUserByResetToken(token: string): Promise<SeedUser | null> {
    const cleanToken = token.trim();
    if (!cleanToken) return null;
    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('users')
        .select('*')
        .eq('reset_password_token', cleanToken)
        .maybeSingle();
      if (error) handleSupabaseAuthError(error);
      if (!error && data) {
        return data as SeedUser;
      }
    }
    const db = loadLocalDb();
    return db.users.find((u) => u.reset_password_token === cleanToken) || null;
  },

  async createUser(payload: {
    email: string;
    password_hash: string;
    full_name: string;
    phone?: string;
    role?: 'user' | 'admin';
    customer_group?: SeedCustomerGroup;
    school_or_org?: string;
  }): Promise<SeedUser> {
    const nowIso = new Date().toISOString();
    const validGroups: readonly SeedCustomerGroup[] = [
      'Giáo viên công lập',
      'Giáo viên ngoài công lập',
      'Gia sư',
      'Học sinh',
      'Phụ huynh',
      'Chủ trung tâm',
      'Giáo viên',
      'Khác',
    ] as const;
    const group =
      payload.customer_group && validGroups.includes(payload.customer_group)
        ? payload.customer_group
        : 'Giáo viên công lập';

    let newUser: SeedUser = {
      id: `usr-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      email: payload.email.trim().toLowerCase(),
      password_hash: payload.password_hash,
      full_name: payload.full_name.trim(),
      phone: (payload.phone || '').trim(),
      role: (payload.role && String(payload.role).toUpperCase() === 'ADMIN') ? 'ADMIN' : 'USER',
      customer_group: group,
      school_or_org: (payload.school_or_org || '').trim(),
      default_tax_cccd: '',
      default_invoice_address: '',
      reset_password_token: null,
      reset_password_expires_at: null,
      email_verified: false,
      is_active: true,
      last_login_at: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
    };

    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('users')
        .insert({
          email: newUser.email,
          password_hash: newUser.password_hash,
          full_name: newUser.full_name,
          phone: newUser.phone,
          role: newUser.role,
          customer_group: newUser.customer_group,
          school_or_org: newUser.school_or_org,
          default_tax_cccd: newUser.default_tax_cccd,
          default_invoice_address: newUser.default_invoice_address,
          is_active: newUser.is_active,
          last_login_at: newUser.last_login_at,
        })
        .select('*')
        .single();
      if (error) handleSupabaseAuthError(error);
      if (!error && data) {
        newUser = data as SeedUser;
      }
    }

    const db = loadLocalDb();
    const existingIdx = db.users.findIndex(
      (u) => u.email.toLowerCase() === newUser.email.toLowerCase()
    );
    if (existingIdx >= 0) {
      db.users[existingIdx] = newUser;
    } else {
      db.users.push(newUser);
    }
    saveLocalDb(db);

    await this.syncPaidOrdersToUserLibrary(newUser);
    return newUser;
  },

  async updateUser(id: string, updates: Partial<SeedUser>): Promise<SeedUser | null> {
    const nowIso = new Date().toISOString();
    const cleanUpdates = { ...updates, updated_at: nowIso };

    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('users')
        .update(cleanUpdates)
        .eq('id', id)
        .select('*')
        .maybeSingle();
      if (error) handleSupabaseAuthError(error);
      if (!error && data) {
        const db = loadLocalDb();
        const idx = db.users.findIndex((u) => u.id === id || u.email === data.email);
        if (idx >= 0) {
          db.users[idx] = { ...db.users[idx], ...(data as SeedUser) };
          saveLocalDb(db);
        }
        return data as SeedUser;
      }
    }

    const db = loadLocalDb();
    const idx = db.users.findIndex((u) => u.id === id);
    if (idx < 0) return null;
    db.users[idx] = {
      ...db.users[idx],
      ...cleanUpdates,
    };
    saveLocalDb(db);
    return db.users[idx];
  },

  async getAllUsers(): Promise<SeedUser[]> {
    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('users')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) handleSupabaseAuthError(error);
      if (!error && data) {
        return data as SeedUser[];
      }
    }
    const db = loadLocalDb();
    return db.users;
  },

  async createSession(params: {
    user_id: string;
    session_token: string;
    user_agent?: string;
    ip_address?: string;
    expires_at: string;
  }): Promise<SeedUserSession> {
    const nowIso = new Date().toISOString();
    let sessionRecord: SeedUserSession = {
      id: `sess-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      user_id: params.user_id,
      session_token: params.session_token,
      user_agent: (params.user_agent || 'Trình duyệt Web').slice(0, 500),
      ip_address: (params.ip_address || '127.0.0.1').slice(0, 64),
      is_revoked: false,
      expires_at: params.expires_at,
      last_active_at: nowIso,
      created_at: nowIso,
    };

    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('user_sessions')
        .insert({
          user_id: sessionRecord.user_id,
          session_token: sessionRecord.session_token,
          user_agent: sessionRecord.user_agent,
          ip_address: sessionRecord.ip_address,
          is_revoked: false,
          expires_at: sessionRecord.expires_at,
          last_active_at: nowIso,
        })
        .select('*')
        .single();
      if (error) handleSupabaseAuthError(error);
      if (!error && data) {
        sessionRecord = data as SeedUserSession;
      }
    }

    const db = loadLocalDb();
    db.user_sessions.unshift(sessionRecord);
    saveLocalDb(db);
    return sessionRecord;
  },

  async getSessionByToken(token: string): Promise<SeedUserSession | null> {
    const cleanToken = token.trim();
    if (!cleanToken) return null;

    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('user_sessions')
        .select('*')
        .eq('session_token', cleanToken)
        .maybeSingle();
      if (error) handleSupabaseAuthError(error);
      if (!error && data) {
        return data as SeedUserSession;
      }
    }

    const db = loadLocalDb();
    return db.user_sessions.find((s) => s.session_token === cleanToken) || null;
  },

  async touchSession(sessionId: string, token: string): Promise<void> {
    const nowIso = new Date().toISOString();
    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      const { error } = await supabaseAdmin
        .from('user_sessions')
        .update({ last_active_at: nowIso })
        .eq('id', sessionId);
      if (error) handleSupabaseAuthError(error);
    }
    const db = loadLocalDb();
    const idx = db.user_sessions.findIndex(
      (s) => s.id === sessionId || s.session_token === token
    );
    if (idx >= 0) {
      db.user_sessions[idx].last_active_at = nowIso;
      saveLocalDb(db);
    }
  },

  async revokeSessionByToken(token: string): Promise<boolean> {
    const cleanToken = token.trim();
    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      const { error } = await supabaseAdmin
        .from('user_sessions')
        .update({ is_revoked: true })
        .eq('session_token', cleanToken);
      if (error) handleSupabaseAuthError(error);
    }
    const db = loadLocalDb();
    let changed = false;
    for (const s of db.user_sessions) {
      if (s.session_token === cleanToken && !s.is_revoked) {
        s.is_revoked = true;
        changed = true;
      }
    }
    if (changed) saveLocalDb(db);
    return changed;
  },

  async revokeSessionById(userId: string, sessionId: string): Promise<boolean> {
    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      const { error } = await supabaseAdmin
        .from('user_sessions')
        .update({ is_revoked: true })
        .eq('id', sessionId)
        .eq('user_id', userId);
      if (error) handleSupabaseAuthError(error);
    }
    const db = loadLocalDb();
    let changed = false;
    for (const s of db.user_sessions) {
      if (s.id === sessionId && s.user_id === userId && !s.is_revoked) {
        s.is_revoked = true;
        changed = true;
      }
    }
    if (changed) saveLocalDb(db);
    return changed;
  },

  async revokeAllUserSessions(userId: string): Promise<number> {
    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      const { error } = await supabaseAdmin
        .from('user_sessions')
        .update({ is_revoked: true })
        .eq('user_id', userId);
      if (error) handleSupabaseAuthError(error);
    }
    const db = loadLocalDb();
    let count = 0;
    for (const s of db.user_sessions) {
      if (s.user_id === userId && !s.is_revoked) {
        s.is_revoked = true;
        count++;
      }
    }
    if (count > 0) saveLocalDb(db);
    return count;
  },

  async getActiveSessionCountMap(): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    const nowIso = new Date().toISOString();
    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('user_sessions')
        .select('user_id')
        .eq('is_revoked', false)
        .gt('expires_at', nowIso);
      if (!error && data) {
        for (const s of data) {
          if (s.user_id) {
            counts.set(s.user_id, (counts.get(s.user_id) || 0) + 1);
          }
        }
        return counts;
      }
    }
    const db = loadLocalDb();
    const now = new Date();
    for (const s of db.user_sessions) {
      if (!s.is_revoked && new Date(s.expires_at) > now) {
        counts.set(s.user_id, (counts.get(s.user_id) || 0) + 1);
      }
    }
    return counts;
  },

  async getUserLibraryCountMap(): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('user_library')
        .select('user_id')
        .eq('is_active', true);
      if (error) handleSupabaseAuthError(error);
      if (!error && Array.isArray(data)) {
        for (const item of data) {
          if (item.user_id) {
            counts.set(item.user_id, (counts.get(item.user_id) || 0) + 1);
          }
        }
        return counts;
      }
    }
    const db = loadLocalDb();
    for (const item of db.user_library || []) {
      if (item.user_id && item.is_active !== false) {
        counts.set(item.user_id, (counts.get(item.user_id) || 0) + 1);
      }
    }
    return counts;
  },

  async getUserLibraryOwnershipMap(): Promise<
    Map<string, Array<{ product_slug: string; product_title: string; format_code: string }>>
  > {
    const ownershipMap = new Map<
      string,
      Array<{ product_slug: string; product_title: string; format_code: string }>
    >();

    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      const PAGE_SIZE = 1000;
      let from = 0;
      let hasError = false;

      while (true) {
        const { data, error } = await supabaseAdmin
          .from('user_library')
          .select('user_id, product_slug, product_title, format_code')
          .eq('is_active', true)
          .order('id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1);

        if (error) {
          handleSupabaseAuthError(error);
          hasError = true;
          break;
        }

        if (!Array.isArray(data) || data.length === 0) {
          break;
        }

        for (const item of data) {
          if (!item.user_id) continue;
          const list = ownershipMap.get(item.user_id) || [];
          list.push({
            product_slug: item.product_slug || '',
            product_title: item.product_title || '',
            format_code: item.format_code || '',
          });
          ownershipMap.set(item.user_id, list);
        }

        if (data.length < PAGE_SIZE) {
          break;
        }
        from += PAGE_SIZE;
      }

      if (!hasError) {
        return ownershipMap;
      }
      ownershipMap.clear();
    }

    const db = loadLocalDb();
    for (const item of db.user_library || []) {
      if (item.user_id && item.is_active !== false) {
        const list = ownershipMap.get(item.user_id) || [];
        list.push({
          product_slug: item.product_slug || '',
          product_title: item.product_title || '',
          format_code: item.format_code || '',
        });
        ownershipMap.set(item.user_id, list);
      }
    }
    return ownershipMap;
  },

  async getUserSessions(userId: string): Promise<SeedUserSession[]> {
    const now = new Date();
    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('user_sessions')
        .select('*')
        .eq('user_id', userId)
        .eq('is_revoked', false)
        .order('last_active_at', { ascending: false });
      if (error) handleSupabaseAuthError(error);
      if (!error && data) {
        return (data as SeedUserSession[]).filter((s) => new Date(s.expires_at) > now);
      }
    }
    const db = loadLocalDb();
    return db.user_sessions
      .filter((s) => s.user_id === userId && !s.is_revoked && new Date(s.expires_at) > now)
      .sort(
        (a, b) =>
          new Date(b.last_active_at).getTime() - new Date(a.last_active_at).getTime()
      );
  },

  async grantOrderToUserLibrary(order: SeedOrder): Promise<void> {
    if (order.order_type === 'flashcard_package') return;
    let targetUser: SeedUser | null = null;
    if (order.user_id) {
      targetUser = await this.getUserById(order.user_id);
    }
    if (!targetUser && order.customer_email) {
      targetUser = await this.getUserByEmail(order.customer_email);
    }
    if (!targetUser) return;

    const allProducts = await this.getProducts({ includeInactive: true });
    const db = loadLocalDb();
    let localChanged = false;

    for (const item of order.items) {
      const matchedProduct = allProducts.find(
        (p) =>
          p.id === item.product_id ||
          p.slug === item.product_id ||
          p.title === item.product_title
      );
      const productSlug = matchedProduct?.slug || item.product_id || 'tai-lieu';
      const watermarkedUrl = matchedProduct?.sample_pdf_url || '';
      const matchedFormat = matchedProduct?.formats?.find(
        (f) => f.format_code === item.format_code
      );
      const driveUrl = matchedFormat?.drive_url || '';

      if (shouldTrySupabaseAuth() && supabaseAdmin) {
        const { data: existingLib, error } = await supabaseAdmin
          .from('user_library')
          .select('id')
          .eq('user_id', targetUser.id)
          .eq('product_slug', productSlug)
          .eq('format_code', item.format_code)
          .maybeSingle();
        if (error) handleSupabaseAuthError(error);

        if (!error && !existingLib) {
          const insertPayload: Record<string, any> = {
            user_id: targetUser.id,
            order_code: order.order_code,
            product_slug: productSlug,
            product_title: item.product_title,
            format_code: item.format_code,
            access_drive_url: driveUrl,
            watermarked_pdf_url: watermarkedUrl,
            is_active: true,
          };
          const uuidRegex =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
          if (order.id && uuidRegex.test(order.id)) {
            insertPayload.order_id = order.id;
          }
          const { error: libErr } = await supabaseAdmin.from('user_library').upsert(insertPayload, { onConflict: 'user_id,product_slug,format_code' });
          if (libErr) {
            console.error('[dbService] Error granting order to user_library in Supabase:', libErr);
          }
        }
      }

      const existsInLocal = db.user_library.some(
        (lib) =>
          lib.user_id === targetUser!.id &&
          lib.product_slug === productSlug &&
          lib.format_code === item.format_code
      );
      if (!existsInLocal) {
        db.user_library.unshift({
          id: `lib-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
          user_id: targetUser.id,
          order_id: order.id,
          order_code: order.order_code,
          product_slug: productSlug,
          product_title: item.product_title,
          format_code: item.format_code,
          access_drive_url: driveUrl,
          watermarked_pdf_url: watermarkedUrl,
          download_count: 0,
          is_active: true,
          granted_at: new Date().toISOString(),
        });
        localChanged = true;
      }
    }

    if (localChanged) {
      saveLocalDb(db);
    }
  },

  async syncPaidOrdersToUserLibrary(user: SeedUser): Promise<void> {
    if (isSupabaseConfigured && supabaseAdmin) {
      const cleanEmail = user.email.trim().toLowerCase();
      const { data, error } = await supabaseAdmin
        .from('orders')
        .select('*, order_items(*)')
        .eq('payment_status', 'paid')
        .or(`user_id.eq.${user.id},customer_email.ilike.${cleanEmail}`);
      if (!error && Array.isArray(data)) {
        for (const row of data) {
          if (row.order_type === 'flashcard_package') continue;
          const ord: SeedOrder = {
            id: row.id,
            user_id: user.id,
            order_code: row.order_code,
            customer_name: row.customer_name,
            customer_email: row.customer_email,
            customer_phone: row.customer_phone,
            customer_group: row.customer_group,
            selected_format: row.selected_format,
            flashcard_quantity: row.flashcard_quantity,
            need_invoice: Boolean(row.need_invoice),
            invoice_tax_or_cccd: row.invoice_tax_or_cccd || '',
            invoice_address: row.invoice_address || '',
            subtotal_amount: Number(row.subtotal_amount || 0),
            discount_percent: Number(row.discount_percent || 0),
            discount_amount: Number(row.discount_amount || 0),
            total_amount: Number(
              row.final_amount !== undefined && row.final_amount !== null
                ? row.final_amount
                : row.total_amount
            ),
            payment_method: row.payment_method,
            payment_status: row.payment_status,
            payment_ref_id: row.payment_ref_id,
            paid_at: row.paid_at,
            view_token: row.view_token || '',
            google_form_submitted: Boolean(row.google_form_submitted),
            created_at: row.created_at,
            items: Array.isArray(row.order_items)
              ? row.order_items.map((it: any) => ({
                  product_id: it.product_id || '',
                  product_title: it.product_title,
                  google_form_product_name: it.google_form_product_name,
                  format_code: it.format_code,
                  unit_price: Number(it.unit_price),
                  quantity: Number(it.quantity),
                  subtotal: Number(it.subtotal),
                }))
              : [],
          };
          await this.grantOrderToUserLibrary(ord);
        }
        return;
      }
    }
    const db = loadLocalDb();
    const userPaidOrders = db.orders.filter(
      (o) =>
        o.payment_status === 'paid' &&
        (o.user_id === user.id ||
          o.customer_email.toLowerCase() === user.email.toLowerCase())
    );
    for (const ord of userPaidOrders) {
      await this.grantOrderToUserLibrary({ ...ord, user_id: user.id });
    }
  },

  async getUserLibrary(userId: string): Promise<SeedUserLibraryItem[]> {
    const user = await this.getUserById(userId);
    if (user) {
      await this.syncPaidOrdersToUserLibrary(user);
    }

    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('user_library')
        .select('*')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('granted_at', { ascending: false });
      if (error) handleSupabaseAuthError(error);
      if (!error && data) {
        return data as SeedUserLibraryItem[];
      }
    }

    const db = loadLocalDb();
    return db.user_library.filter((item) => item.user_id === userId && item.is_active);
  },

  async getUserOrders(userId: string, email: string): Promise<SeedOrder[]> {
    const cleanEmail = email.trim().toLowerCase();
    if (isSupabaseConfigured && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('orders')
        .select('*, order_items(*)')
        .or(`user_id.eq.${userId},customer_email.ilike.${cleanEmail}`)
        .order('created_at', { ascending: false });
      if (!error && Array.isArray(data)) {
        return data.map((row: any) => mapSupabaseOrderRow(row));
      }
    }
    const db = loadLocalDb();
    return db.orders
      .filter(
        (o) =>
          o.user_id === userId || o.customer_email.trim().toLowerCase() === cleanEmail
      )
      .map((o) => normalizeLocalOrder(o));
  },

  /**
   * Lấy giỏ hàng đồng bộ trên máy chủ của người dùng.
   * Hỗ trợ dual-mode: Supabase `public.user_carts` với tự động fallback sang `local_db.json`.
   */
  async getUserCart(userId: string): Promise<SeedUserCart | null> {
    const cleanId = String(userId || '').trim();
    if (!cleanId) return null;

    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      try {
        const { data, error } = await supabaseAdmin
          .from('user_carts')
          .select('user_id, items, cart_hash, updated_at')
          .eq('user_id', cleanId)
          .maybeSingle();

        if (error) {
          handleSupabaseAuthError(error);
        } else if (data) {
          return {
            user_id: data.user_id,
            items: Array.isArray(data.items) ? data.items : [],
            cart_hash: data.cart_hash || '',
            updated_at: data.updated_at || new Date().toISOString(),
          };
        }
      } catch (err) {
        handleSupabaseAuthError(err);
      }
    }

    const db = loadLocalDb();
    const found = (db.user_carts || []).find((c) => c.user_id === cleanId);
    return found || null;
  },

  /**
   * Lưu / Cập nhật giỏ hàng người dùng lên máy chủ.
   * Tự động tính hash nếu client không cung cấp, hỗ trợ dual-mode.
   */
  async saveUserCart(
    userId: string,
    items: CompactCartItem[],
    cartHash?: string
  ): Promise<SeedUserCart> {
    const cleanId = String(userId || '').trim();
    const nowIso = new Date().toISOString();
    const hash =
      cartHash && typeof cartHash === 'string' && cartHash.trim()
        ? cartHash.trim()
        : computeCartHash(items);

    const cartRecord: SeedUserCart = {
      user_id: cleanId,
      items: Array.isArray(items) ? items : [],
      cart_hash: hash,
      updated_at: nowIso,
    };

    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      try {
        const { data, error } = await supabaseAdmin
          .from('user_carts')
          .upsert(
            {
              user_id: cleanId,
              items: cartRecord.items,
              cart_hash: hash,
              updated_at: nowIso,
            },
            { onConflict: 'user_id' }
          )
          .select('user_id, items, cart_hash, updated_at')
          .maybeSingle();

        if (error) {
          handleSupabaseAuthError(error);
        } else if (data) {
          return {
            user_id: data.user_id,
            items: Array.isArray(data.items) ? data.items : [],
            cart_hash: data.cart_hash || '',
            updated_at: data.updated_at || nowIso,
          };
        }
      } catch (err) {
        handleSupabaseAuthError(err);
      }
    }

    const db = loadLocalDb();
    if (!Array.isArray(db.user_carts)) {
      db.user_carts = [];
    }
    const idx = db.user_carts.findIndex((c) => c.user_id === cleanId);
    if (idx >= 0) {
      db.user_carts[idx] = cartRecord;
    } else {
      db.user_carts.push(cartRecord);
    }
    saveLocalDb(db);

    return cartRecord;
  },

  /**
   * Xóa sạch giỏ hàng người dùng trên máy chủ (ví dụ khi hoàn tất đơn hoặc xóa giỏ).
   */
  async clearUserCart(userId: string): Promise<void> {
    const cleanId = String(userId || '').trim();
    if (!cleanId) return;

    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      try {
        const { error } = await supabaseAdmin
          .from('user_carts')
          .delete()
          .eq('user_id', cleanId);

        if (error) {
          handleSupabaseAuthError(error);
        }
      } catch (err) {
        handleSupabaseAuthError(err);
      }
    }

    const db = loadLocalDb();
    if (Array.isArray(db.user_carts)) {
      db.user_carts = db.user_carts.filter((c) => c.user_id !== cleanId);
      saveLocalDb(db);
    }
  },

  /**
   * Dọn dẹp các bản ghi giỏ hàng hết hạn lưu trữ (mặc định 30 ngày theo quyết định người dùng).
   * Hỗ trợ dual-mode: Supabase delete lt + local_db filter.
   */
  async cleanupExpiredCarts(days: number = 30): Promise<number> {
    const retentionDays = Math.max(1, Math.floor(days || 30));
    const cutoffDate = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
    const cutoffIso = cutoffDate.toISOString();
    let totalDeleted = 0;

    if (shouldTrySupabaseAuth() && supabaseAdmin) {
      try {
        const { data, error } = await supabaseAdmin
          .from('user_carts')
          .delete()
          .lt('updated_at', cutoffIso)
          .select('user_id');

        if (error) {
          handleSupabaseAuthError(error);
        } else if (Array.isArray(data)) {
          totalDeleted += data.length;
        }
      } catch (err) {
        handleSupabaseAuthError(err);
      }
    }

    const db = loadLocalDb();
    if (Array.isArray(db.user_carts)) {
      const beforeCount = db.user_carts.length;
      db.user_carts = db.user_carts.filter((c) => {
        const updatedTime = new Date(c.updated_at).getTime();
        return !isNaN(updatedTime) && updatedTime >= cutoffDate.getTime();
      });
      const localDeleted = beforeCount - db.user_carts.length;
      if (localDeleted > 0) {
        saveLocalDb(db);
      }
      if (totalDeleted === 0) {
        totalDeleted = localDeleted;
      }
    }

    return totalDeleted;
  },

  // ====================================================================
  // QUẢN LÝ TRANG TIỆN ÍCH & TÙY BIẾN THỐNG NHẤT THEO KHỐI (CUSTOM PAGES)
  // ====================================================================
  async ensureCustomPagesMigrated(): Promise<{ migrated: boolean; migratedSlugs: string[] }> {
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
  },

  async getCustomPages(options?: { includeInactive?: boolean }): Promise<CustomPageRecord[]> {
    await this.ensureCustomPagesMigrated();

    let allPages: CustomPageRecord[] = [];
    if (isSupabaseConfigured && supabaseAdmin) {
      let loadedFromTable = false;
      if (shouldTryCustomPagesTable()) {
        const { data, error } = await supabaseAdmin
          .from('custom_pages')
          .select('*')
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true });
        if (!error && Array.isArray(data)) {
          allPages = data.map((row, idx) => mapCustomPageRow(row, idx));
          loadedFromTable = true;
        } else if (error && !handleCustomPagesTableError(error)) {
          throw error;
        }
      }
      if (!loadedFromTable) {
        allPages = await readSupabaseFallbackCustomPages();
      }
    } else {
      const db = loadLocalDb();
      allPages = (db.custom_pages || []).map((p, idx) => mapCustomPageRow(p, idx));
    }

    const sorted = sortCustomPages(allPages);
    if (options?.includeInactive) {
      return sorted;
    }
    return sorted.filter((p) => p.is_active !== false);
  },

  async getCustomPageBySlug(
    slug: string,
    options?: { includeInactive?: boolean }
  ): Promise<CustomPageRecord | null> {
    const cleanSlug = normalizePageSlug(slug);
    if (!cleanSlug) return null;
    const pages = await this.getCustomPages(options);
    return (
      pages.find(
        (p) =>
          p.slug === cleanSlug ||
          (Array.isArray(p.aliases) &&
            p.aliases.some((a) => normalizePageSlug(a) === cleanSlug))
      ) || null
    );
  },

  async getCustomPageById(id: string): Promise<CustomPageRecord | null> {
    const cleanId = String(id || '').trim();
    if (!cleanId) return null;
    const pages = await this.getCustomPages({ includeInactive: true });
    return pages.find((p) => p.id === cleanId) || null;
  },

  async validateCustomPageInput(
    payload: {
      title?: unknown;
      slug?: unknown;
      aliases?: unknown;
      blocks?: unknown;
    },
    options?: { excludeId?: string; isUpdate?: boolean }
  ): Promise<{
    title?: string;
    slug?: string;
    aliases?: string[];
    blocks?: CustomPageBlock[];
  }> {
    const result: {
      title?: string;
      slug?: string;
      aliases?: string[];
      blocks?: CustomPageBlock[];
    } = {};

    if (!options?.isUpdate || payload.title !== undefined) {
      const cleanTitle = typeof payload.title === 'string' ? payload.title.trim() : '';
      if (!cleanTitle) {
        throw new CustomPageValidationError('Tiêu đề trang không được để trống.', 400);
      }
      result.title = cleanTitle;
    }

    if (payload.blocks !== undefined) {
      if (!Array.isArray(payload.blocks)) {
        throw new CustomPageValidationError('Danh sách khối (blocks) phải là một mảng hợp lệ.', 400);
      }
      result.blocks = normalizeBlocks(payload.blocks);
    }

    const existingPages = await this.getCustomPages({ includeInactive: true });
    const categories = await this.getCategories({ includeInactive: true });
    const reservedSet = new Set<string>(RESERVED_PAGE_SLUGS);
    for (const c of categories) {
      const cSlug = normalizePageSlug(c.slug);
      if (cSlug) reservedSet.add(cSlug);
    }

    if (!options?.isUpdate || payload.slug !== undefined) {
      const rawSlug =
        typeof payload.slug === 'string'
          ? payload.slug
              .trim()
              .toLowerCase()
              .replace(/^\/+|\/+$/g, '')
          : '';
      if (!isValidPageSlug(rawSlug)) {
        throw new CustomPageValidationError(
          'Slug không hợp lệ. Chỉ cho phép chữ thường không dấu (a-z), chữ số (0-9) và dấu gạch ngang (-).',
          400
        );
      }
      if (reservedSet.has(rawSlug)) {
        throw new CustomPageValidationError(
          `Slug "/${rawSlug}" là đường dẫn hệ thống hoặc danh mục cố định, không thể sử dụng.`,
          400
        );
      }
      const conflictPage = existingPages.find(
        (p) =>
          p.id !== options?.excludeId &&
          (p.slug === rawSlug || (p.aliases || []).includes(rawSlug))
      );
      if (conflictPage) {
        throw new CustomPageValidationError(
          `Slug "/${rawSlug}" đã được sử dụng bởi trang "${conflictPage.title}".`,
          409
        );
      }
      result.slug = rawSlug;
    }

    if (payload.aliases !== undefined) {
      const rawList = Array.isArray(payload.aliases)
        ? payload.aliases
        : typeof payload.aliases === 'string'
          ? payload.aliases.split(',')
          : null;
      if (rawList === null) {
        throw new CustomPageValidationError('Danh sách aliases phải là mảng chuỗi hợp lệ.', 400);
      }
      const primarySlug =
        result.slug ||
        existingPages.find((p) => p.id === options?.excludeId)?.slug ||
        '';
      const cleanedAliases: string[] = [];
      const seenAliases = new Set<string>();
      for (const rawItem of rawList) {
        if (rawItem === null || rawItem === undefined) continue;
        if (typeof rawItem !== 'string') {
          throw new CustomPageValidationError(
            'Mỗi slug phụ trong danh sách aliases phải là chuỗi ký tự hợp lệ.',
            400
          );
        }
        if (!rawItem.trim()) continue;
        const cleanItem = rawItem
          .trim()
          .toLowerCase()
          .replace(/^\/+|\/+$/g, '');
        if (!isValidPageSlug(cleanItem)) {
          throw new CustomPageValidationError(
            `Slug phụ "${cleanItem}" không hợp lệ. Chỉ cho phép a-z, 0-9 và dấu gạch ngang (-).`,
            400
          );
        }
        if (reservedSet.has(cleanItem)) {
          throw new CustomPageValidationError(
            `Slug phụ "/${cleanItem}" trùng với đường dẫn hệ thống cố định.`,
            400
          );
        }
        if (cleanItem === primarySlug || seenAliases.has(cleanItem)) continue;
        const conflictPage = existingPages.find(
          (p) =>
            p.id !== options?.excludeId &&
            (p.slug === cleanItem || (p.aliases || []).includes(cleanItem))
        );
        if (conflictPage) {
          throw new CustomPageValidationError(
            `Slug phụ "/${cleanItem}" đã được sử dụng bởi trang "${conflictPage.title}".`,
            409
          );
        }
        seenAliases.add(cleanItem);
        cleanedAliases.push(cleanItem);
      }
      result.aliases = cleanedAliases;
    }

    return result;
  },

  async createCustomPage(payload: Partial<CustomPageRecord>): Promise<CustomPageRecord> {
    const validated = await this.validateCustomPageInput(payload, { isUpdate: false });
    const existingPages = await this.getCustomPages({ includeInactive: true });
    const nowIso = new Date().toISOString();

    const newPage: CustomPageRecord = {
      id: randomUUID(),
      slug: validated.slug!,
      aliases: validated.aliases || [],
      title: validated.title!,
      meta_description:
        typeof payload.meta_description === 'string' ? payload.meta_description : '',
      is_active: payload.is_active !== false,
      blocks: validated.blocks || [],
      sort_order:
        typeof payload.sort_order === 'number' && Number.isFinite(payload.sort_order)
          ? Math.round(payload.sort_order)
          : existingPages.length + 1,
      legacy_key: null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    if (isSupabaseConfigured && supabaseAdmin) {
      let createdInTable = false;
      if (shouldTryCustomPagesTable()) {
        const { data, error } = await supabaseAdmin
          .from('custom_pages')
          .insert({
            id: newPage.id,
            slug: newPage.slug,
            aliases: newPage.aliases,
            title: newPage.title,
            meta_description: newPage.meta_description,
            is_active: newPage.is_active,
            blocks: newPage.blocks,
            sort_order: newPage.sort_order,
            legacy_key: null,
          })
          .select('*')
          .single();
        if (!error && data) {
          const mapped = mapCustomPageRow(data, newPage.sort_order);
          syncLocalCustomPages([...existingPages, mapped]);
          createdInTable = true;
          return mapped;
        }
        if (error && !handleCustomPagesTableError(error)) {
          if (error.code === '23505') {
            throw new CustomPageValidationError(
              `Slug "/${newPage.slug}" đã tồn tại trong cơ sở dữ liệu.`,
              409
            );
          }
          throw error;
        }
      }
      if (!createdInTable) {
        const updated = [...existingPages, newPage];
        await writeSupabaseFallbackCustomPages(updated);
      }
    }

    syncLocalCustomPages([...existingPages, newPage]);
    return newPage;
  },

  async updateCustomPage(
    id: string,
    payload: Partial<CustomPageRecord>
  ): Promise<CustomPageRecord> {
    const cleanId = String(id || '').trim();
    const existingPages = await this.getCustomPages({ includeInactive: true });
    const target = existingPages.find((p) => p.id === cleanId);
    if (!target) {
      throw new CustomPageValidationError('Không tìm thấy trang cần cập nhật.', 404);
    }

    const validated = await this.validateCustomPageInput(payload, {
      excludeId: target.id,
      isUpdate: true,
    });

    const updatedPage: CustomPageRecord = {
      ...target,
      title: validated.title !== undefined ? validated.title : target.title,
      slug: validated.slug !== undefined ? validated.slug : target.slug,
      aliases: validated.aliases !== undefined ? validated.aliases : target.aliases,
      meta_description:
        payload.meta_description !== undefined
          ? String(payload.meta_description || '')
          : target.meta_description,
      is_active:
        payload.is_active !== undefined ? Boolean(payload.is_active) : target.is_active,
      blocks: validated.blocks !== undefined ? validated.blocks : target.blocks,
      sort_order:
        typeof payload.sort_order === 'number' && Number.isFinite(payload.sort_order)
          ? Math.round(payload.sort_order)
          : target.sort_order,
      updated_at: new Date().toISOString(),
    };

    const nextPages = existingPages.map((p) => (p.id === target.id ? updatedPage : p));

    if (isSupabaseConfigured && supabaseAdmin) {
      let updatedInTable = false;
      if (shouldTryCustomPagesTable()) {
        const { data, error } = await supabaseAdmin
          .from('custom_pages')
          .update({
            title: updatedPage.title,
            slug: updatedPage.slug,
            aliases: updatedPage.aliases,
            meta_description: updatedPage.meta_description,
            is_active: updatedPage.is_active,
            blocks: updatedPage.blocks,
            sort_order: updatedPage.sort_order,
            updated_at: updatedPage.updated_at,
          })
          .eq('id', target.id)
          .select('*')
          .single();
        if (!error && data) {
          const mapped = mapCustomPageRow(data, updatedPage.sort_order);
          syncLocalCustomPages(
            existingPages.map((p) => (p.id === target.id ? mapped : p))
          );
          updatedInTable = true;
          return mapped;
        }
        if (error && !handleCustomPagesTableError(error)) {
          if (error.code === '23505') {
            throw new CustomPageValidationError(
              `Slug "/${updatedPage.slug}" đã tồn tại trong cơ sở dữ liệu.`,
              409
            );
          }
          throw error;
        }
      }
      if (!updatedInTable) {
        await writeSupabaseFallbackCustomPages(nextPages);
      }
    }

    syncLocalCustomPages(nextPages);
    return updatedPage;
  },

  async deleteCustomPage(id: string): Promise<CustomPageRecord | null> {
    const cleanId = String(id || '').trim();
    const existingPages = await this.getCustomPages({ includeInactive: true });
    const target = existingPages.find((p) => p.id === cleanId);
    if (!target) {
      return null;
    }

    const remaining = existingPages.filter((p) => p.id !== target.id);

    if (isSupabaseConfigured && supabaseAdmin) {
      let deletedFromTable = false;
      if (shouldTryCustomPagesTable()) {
        const { error } = await supabaseAdmin
          .from('custom_pages')
          .delete()
          .eq('id', target.id);
        if (!error) {
          deletedFromTable = true;
        } else if (!handleCustomPagesTableError(error)) {
          throw error;
        }
      }
      if (!deletedFromTable) {
        await writeSupabaseFallbackCustomPages(remaining);
      }
    }

    syncLocalCustomPages(remaining);
    return target;
  },
};
