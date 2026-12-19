import { randomUUID } from 'crypto';

export type CustomPageTextFormat = 'plain' | 'markdown' | 'html';

export type CustomBlockType =
  | 'rich_text'
  | 'banner_hero'
  | 'accordion_faq'
  | 'cards_grid'
  | 'cta_box'
  | 'image_only'
  | 'custom_html';

export interface CustomPageBlockItem {
  id: string;
  title: string;
  desc?: string;
  desc_format?: CustomPageTextFormat;
  icon?: string;
  link?: string;
  image_url?: string;
}

export interface CustomPageBlock {
  id: string;
  type: CustomBlockType;
  title?: string;
  subtitle?: string;
  subtitle_format?: CustomPageTextFormat;
  content?: string;
  content_format?: CustomPageTextFormat;
  image_url?: string;
  link_url?: string;
  caption?: string;
  caption_format?: CustomPageTextFormat;
  items?: CustomPageBlockItem[];
  is_active?: boolean;
  html_content?: string;
  container_mode?: 'boxed' | 'full_width';
  no_padding?: boolean;
  admin_label?: string;
}

export interface CustomPageRecord {
  id: string;
  slug: string;
  aliases: string[];
  title: string;
  meta_description: string;
  is_active: boolean;
  blocks: CustomPageBlock[];
  sort_order: number;
  legacy_key?: string | null;
  created_at: string;
  updated_at: string;
}

export const MIGRATION_MARKER_KEY = 'utility_pages_migrated_v1';

export const RESERVED_PAGE_SLUGS = new Set<string>([
  'admin',
  'blog',
  'my-library',
  'flashcard',
  'combo-thpt',
  'reset-password',
  'header-footer',
  'home',
  'category',
  'p',
  'api',
  'health',
  'cart',
  'checkout',
  'login',
  'logout',
  'sso',
  'high-school',
  'secondary-school',
  'gifted-students',
  'gifts',
  'other',
  'template',
  'do-dung-day-hoc',
]);

export interface LegacyPageDefinition {
  key: string;
  slug: string;
  aliases: string[];
  defaultTitle: string;
  sortOrder: number;
  kind: 'policy' | 'faq' | 'rewards' | 'soan' | 'donate';
}

export const LEGACY_UTILITY_PAGE_DEFS: LegacyPageDefinition[] = [
  {
    key: 'privacy_policy_config',
    slug: 'privacy-policy',
    aliases: ['chinh-sach-bao-mat'],
    defaultTitle: 'Chính sách bảo mật',
    sortOrder: 1,
    kind: 'policy',
  },
  {
    key: 'payment_delivery_policy_config',
    slug: 'payment-delivery-policy',
    aliases: ['chinh-sach-thanh-toan-giao-hang', 'thanh-toan-va-giao-hang'],
    defaultTitle: 'Chính sách thanh toán & giao hàng',
    sortOrder: 2,
    kind: 'policy',
  },
  {
    key: 'refund_policy_config',
    slug: 'refund-policy',
    aliases: ['chinh-sach-hoan-tien'],
    defaultTitle: 'Chính sách hoàn tiền',
    sortOrder: 3,
    kind: 'policy',
  },
  {
    key: 'copyright_policy_config',
    slug: 'copyright-policy',
    aliases: ['chinh-sach-ban-quyen', 'ban-quyen-va-so-huu'],
    defaultTitle: 'Chính sách bản quyền',
    sortOrder: 4,
    kind: 'policy',
  },
  {
    key: 'terms_page_config',
    slug: 'terms-of-service',
    aliases: ['dieu-khoan-su-dung', 'terms'],
    defaultTitle: 'Điều khoản sử dụng',
    sortOrder: 5,
    kind: 'policy',
  },
  {
    key: 'faq_page_config',
    slug: 'faq',
    aliases: ['cau-hoi-thuong-gap'],
    defaultTitle: 'Câu hỏi thường gặp',
    sortOrder: 6,
    kind: 'faq',
  },
  {
    key: 'hc_rewards_page_config',
    slug: 'hc-rewards',
    aliases: [],
    defaultTitle: 'HC Rewards',
    sortOrder: 7,
    kind: 'rewards',
  },
  {
    key: 'soan_tai_lieu_page_config',
    slug: 'soan-tai-lieu',
    aliases: [],
    defaultTitle: 'Soạn tài liệu theo yêu cầu',
    sortOrder: 8,
    kind: 'soan',
  },
  {
    key: 'donate_page_config',
    slug: 'donate',
    aliases: ['ung-ho-tac-gia'],
    defaultTitle: 'Ủng hộ tác giả',
    sortOrder: 9,
    kind: 'donate',
  },
];

export const LEGACY_UTILITY_CONFIG_KEYS: string[] = [
  ...LEGACY_UTILITY_PAGE_DEFS.map((d) => d.key),
  'custom_pages_config',
];

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function ensureUuid(rawId?: string | null): string {
  if (typeof rawId === 'string' && UUID_REGEX.test(rawId.trim())) {
    return rawId.trim();
  }
  return randomUUID();
}

export function normalizePageSlug(rawSlug?: string | null): string {
  if (typeof rawSlug !== 'string') return '';
  return rawSlug
    .toLowerCase()
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function isValidPageSlug(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length > 0 && slug.length <= 120;
}

export function normalizePageAliases(rawAliases: unknown, primarySlug = ''): string[] {
  let list: string[] = [];
  if (Array.isArray(rawAliases)) {
    list = rawAliases.map((a) => (typeof a === 'string' ? normalizePageSlug(a) : ''));
  } else if (typeof rawAliases === 'string') {
    list = rawAliases
      .split(',')
      .map((a) => normalizePageSlug(a));
  }
  const cleanPrimary = normalizePageSlug(primarySlug);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of list) {
    if (!item || item === cleanPrimary || seen.has(item)) continue;
    seen.add(item);
    result.push(item);
  }
  return result;
}

function normalizeTextFormat(raw: unknown): CustomPageTextFormat | undefined {
  if (raw === 'plain' || raw === 'markdown' || raw === 'html') {
    return raw;
  }
  return undefined;
}

export function normalizeBlocks(rawBlocks: unknown): CustomPageBlock[] {
  if (!Array.isArray(rawBlocks)) return [];
  const validTypes = new Set<string>([
    'rich_text',
    'banner_hero',
    'accordion_faq',
    'cards_grid',
    'cta_box',
    'image_only',
    'custom_html',
  ]);
  return rawBlocks
    .filter((b): b is Record<string, any> => Boolean(b && typeof b === 'object'))
    .map((b, idx) => {
      const type = validTypes.has(String(b.type))
        ? (String(b.type) as CustomBlockType)
        : 'rich_text';
      const subtitleFormat = normalizeTextFormat(b.subtitle_format);
      const contentFormat = normalizeTextFormat(b.content_format);
      const captionFormat = normalizeTextFormat(b.caption_format);
      const normalized: CustomPageBlock = {
        id: typeof b.id === 'string' && b.id.trim() ? b.id.trim() : `blk_${idx + 1}`,
        type,
        title: typeof b.title === 'string' ? b.title : '',
        subtitle: typeof b.subtitle === 'string' ? b.subtitle : '',
        ...(subtitleFormat ? { subtitle_format: subtitleFormat } : {}),
        content: typeof b.content === 'string' ? b.content : '',
        ...(contentFormat ? { content_format: contentFormat } : {}),
        image_url: typeof b.image_url === 'string' ? b.image_url : '',
        link_url: typeof b.link_url === 'string' ? b.link_url : '',
        caption: typeof b.caption === 'string' ? b.caption : '',
        ...(captionFormat ? { caption_format: captionFormat } : {}),
        is_active: b.is_active !== false,
      };
      if (Array.isArray(b.items)) {
        normalized.items = b.items
          .filter((it: any) => Boolean(it && typeof it === 'object'))
          .map((it: any, itIdx: number) => {
            const descFormat = normalizeTextFormat(it.desc_format);
            return {
              id:
                typeof it.id === 'string' && it.id.trim()
                  ? it.id.trim()
                  : `item_${itIdx + 1}`,
              title: typeof it.title === 'string' ? it.title : '',
              desc: typeof it.desc === 'string' ? it.desc : '',
              ...(descFormat ? { desc_format: descFormat } : {}),
              icon: typeof it.icon === 'string' ? it.icon : '',
              link: typeof it.link === 'string' ? it.link : '',
              ...(typeof it.image_url === 'string' && it.image_url
                ? { image_url: it.image_url }
                : {}),
            };
          });
      }
      if (type === 'custom_html') {
        normalized.html_content =
          typeof b.html_content === 'string' ? b.html_content : '';
        normalized.container_mode =
          b.container_mode === 'full_width' ? 'full_width' : 'boxed';
        normalized.no_padding = Boolean(b.no_padding);
        normalized.admin_label =
          typeof b.admin_label === 'string' ? b.admin_label : normalized.title || '';
      }
      return normalized;
    });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function convertPolicyToBlocks(legacyKey: string, cfg: any): CustomPageBlock[] {
  if (!cfg || typeof cfg !== 'object') return [];
  const mode = cfg.render_mode;
  const existingBlocks = normalizeBlocks(cfg.blocks);
  if (mode === 'blocks') {
    return existingBlocks;
  }

  const blocks: CustomPageBlock[] = [];
  if (typeof cfg.last_updated === 'string' && cfg.last_updated.trim()) {
    blocks.push({
      id: `${legacyKey}_updated`,
      type: 'rich_text',
      title: 'Cập nhật lần cuối',
      content: cfg.last_updated.trim(),
      is_active: true,
    });
  }

  if (Array.isArray(cfg.sections)) {
    cfg.sections.forEach((sec: any, idx: number) => {
      if (!sec || typeof sec !== 'object') return;
      blocks.push({
        id:
          typeof sec.id === 'string' && sec.id.trim()
            ? sec.id.trim()
            : `${legacyKey}_sec_${idx + 1}`,
        type: 'rich_text',
        title: typeof sec.title === 'string' ? sec.title : '',
        content: typeof sec.content === 'string' ? sec.content : '',
        is_active: true,
      });
    });
  }

  if (mode === 'hybrid') {
    return [...blocks, ...existingBlocks];
  }
  return blocks;
}

export function convertFaqToBlocks(cfg: any): CustomPageBlock[] {
  if (!cfg || typeof cfg !== 'object') return [];
  const mode = cfg.render_mode;
  const existingBlocks = normalizeBlocks(cfg.blocks);
  if (mode === 'blocks') {
    return existingBlocks;
  }

  const blocks: CustomPageBlock[] = [];
  if (Array.isArray(cfg.faqs) && cfg.faqs.length > 0) {
    blocks.push({
      id: 'faq_items_block',
      type: 'accordion_faq',
      title: 'Câu hỏi thường gặp',
      items: cfg.faqs
        .filter((f: any) => Boolean(f && typeof f === 'object'))
        .map((f: any, idx: number) => ({
          id:
            typeof f.id === 'string' && f.id.trim()
              ? f.id.trim()
              : `faq_${idx + 1}`,
          title: typeof f.question === 'string' ? f.question : '',
          desc: typeof f.answer === 'string' ? f.answer : '',
        })),
      is_active: true,
    });
  }

  if (mode === 'hybrid') {
    return [...blocks, ...existingBlocks];
  }
  return blocks;
}

export function convertRewardsToBlocks(cfg: any): CustomPageBlock[] {
  if (!cfg || typeof cfg !== 'object') return [];
  const mode = cfg.render_mode;
  const existingBlocks = normalizeBlocks(cfg.blocks);
  if (mode === 'blocks') {
    return existingBlocks;
  }

  const blocks: CustomPageBlock[] = [];
  if (Array.isArray(cfg.benefits) && cfg.benefits.length > 0) {
    blocks.push({
      id: 'hc_rewards_benefits_block',
      type: 'cards_grid',
      title:
        typeof cfg.lookup_title === 'string' && cfg.lookup_title.trim()
          ? cfg.lookup_title.trim()
          : 'Quyền lợi thành viên',
      items: cfg.benefits
        .filter((b: any) => Boolean(b && typeof b === 'object'))
        .map((b: any, idx: number) => ({
          id:
            typeof b.id === 'string' && b.id.trim()
              ? b.id.trim()
              : `benefit_${idx + 1}`,
          title: typeof b.title === 'string' ? b.title : '',
          desc: typeof b.desc === 'string' ? b.desc : '',
          icon: '★',
        })),
      is_active: true,
    });
  }

  if (mode === 'hybrid') {
    return [...blocks, ...existingBlocks];
  }
  return blocks;
}

export function convertSoanToBlocks(cfg: any): CustomPageBlock[] {
  if (!cfg || typeof cfg !== 'object') return [];
  const mode = cfg.render_mode;
  const existingBlocks = normalizeBlocks(cfg.blocks);
  if (mode === 'blocks') {
    return existingBlocks;
  }

  const blocks: CustomPageBlock[] = [];
  if (Array.isArray(cfg.commitments) && cfg.commitments.length > 0) {
    blocks.push({
      id: 'soan_commitments_block',
      type: 'cards_grid',
      title:
        typeof cfg.form_title === 'string' && cfg.form_title.trim()
          ? cfg.form_title.trim()
          : 'Cam kết chất lượng biên soạn',
      items: cfg.commitments
        .filter((c: any) => Boolean(c && typeof c === 'object'))
        .map((c: any, idx: number) => ({
          id:
            typeof c.id === 'string' && c.id.trim()
              ? c.id.trim()
              : `commitment_${idx + 1}`,
          title: typeof c.title === 'string' ? c.title : '',
          desc: typeof c.desc === 'string' ? c.desc : '',
          icon: '✓',
        })),
      is_active: true,
    });
  }

  if (mode === 'hybrid') {
    return [...blocks, ...existingBlocks];
  }
  return blocks;
}

export function convertDonateToBlocks(
  cfg: any,
  options?: { qrBaseUrl?: string }
): CustomPageBlock[] {
  if (!cfg || typeof cfg !== 'object') return [];
  const mode = cfg.render_mode;
  const existingBlocks = normalizeBlocks(cfg.blocks);
  if (mode === 'blocks') {
    return existingBlocks;
  }

  const blocks: CustomPageBlock[] = [];
  const titleText =
    typeof cfg.title === 'string' && cfg.title.trim() ? cfg.title.trim() : 'Lời ngỏ';
  const msgText =
    typeof cfg.message === 'string' ? cfg.message.trim() : '';

  if (msgText) {
    blocks.push({
      id: 'donate_message_block',
      type: 'rich_text',
      title: titleText,
      content: msgText,
      is_active: true,
    });
  }

  const bankName = typeof cfg.bank_name === 'string' ? cfg.bank_name.trim() : '';
  const accountNumber =
    typeof cfg.account_number === 'string' ? cfg.account_number.trim() : '';
  const accountHolder =
    typeof cfg.account_holder === 'string' ? cfg.account_holder.trim() : '';
  const rawDefaultAmountStr =
    typeof cfg.default_amount === 'string' ? cfg.default_amount.trim() : '';
  const sanitizedDefaultAmountStr =
    rawDefaultAmountStr && !rawDefaultAmountStr.startsWith('-')
      ? rawDefaultAmountStr.replace(/[^0-9.]/g, '')
      : '';
  const parsedDefaultAmount =
    typeof cfg.default_amount === 'number'
      ? cfg.default_amount
      : sanitizedDefaultAmountStr
      ? Number(sanitizedDefaultAmountStr)
      : 0;
  const defaultAmount =
    Number.isFinite(parsedDefaultAmount) && parsedDefaultAmount > 0
      ? Math.round(parsedDefaultAmount)
      : 0;

  if (bankName || accountNumber || accountHolder) {
    const rawEnvQrBase = (options?.qrBaseUrl ?? process.env.SEPAY_QR_BASE_URL ?? '').trim();
    const rawCfgQrBase = typeof cfg.qr_base_url === 'string' ? cfg.qr_base_url.trim() : '';
    const directQrUrl = typeof cfg.qr_image_url === 'string' ? cfg.qr_image_url.trim() : '';
    const cleanCfgQrBase =
      rawCfgQrBase && rawCfgQrBase !== 'your-value' ? rawCfgQrBase : '';
    const cleanEnvQrBase =
      rawEnvQrBase && rawEnvQrBase !== 'your-value' ? rawEnvQrBase : '';
    const effectiveQrBase = (cleanCfgQrBase || cleanEnvQrBase).replace(/\/+$/, '');

    let qrUrl = '';
    if (directQrUrl && directQrUrl !== 'your-value') {
      qrUrl = directQrUrl;
    } else if (bankName && accountNumber && effectiveQrBase) {
      const sep = effectiveQrBase.includes('?') ? '&' : '?';
      qrUrl = `${effectiveQrBase}${sep}bank=${encodeURIComponent(
        bankName
      )}&acc=${encodeURIComponent(accountNumber)}&template=compact2&amount=${defaultAmount}&des=${encodeURIComponent(
        'UNG HO TAC GIA'
      )}`;
    }

    const qrHtml = qrUrl
      ? `<img src="${escapeHtml(
          qrUrl
        )}" alt="VietQR" style="width:176px;height:176px;object-fit:contain;margin:0 auto 14px;border:1px solid #e5e7eb;padding:4px;" />`
      : '';

    const detailLines: string[] = [];
    if (bankName) {
      detailLines.push(`<div>Ngân hàng: <strong>${escapeHtml(bankName)}</strong></div>`);
    }
    if (accountNumber) {
      detailLines.push(
        `<div>Số tài khoản: <strong style="color:#e60049;">${escapeHtml(
          accountNumber
        )}</strong></div>`
      );
    }
    if (accountHolder) {
      detailLines.push(
        `<div>Chủ tài khoản: <strong>${escapeHtml(accountHolder)}</strong></div>`
      );
    }
    if (defaultAmount > 0) {
      detailLines.push(
        `<div>Số tiền gợi ý: <strong>${defaultAmount.toLocaleString('vi-VN')}đ</strong></div>`
      );
    }
    detailLines.push('<div>Nội dung chuyển khoản: <strong>UNG HO TAC GIA</strong></div>');

    const htmlContent = [
      '<div style="max-width:480px;margin:0 auto;border:1px solid #e5e7eb;padding:20px;background:#ffffff;text-align:center;">',
      qrHtml,
      `<div style="font-size:13px;color:#374151;line-height:1.7;">${detailLines.join('')}</div>`,
      '</div>',
    ].join('');

    blocks.push({
      id: 'donate_bank_block',
      type: 'custom_html',
      admin_label: 'Thông tin chuyển khoản & VietQR',
      title: 'Thông tin chuyển khoản & VietQR',
      html_content: htmlContent,
      container_mode: 'boxed',
      no_padding: false,
      is_active: true,
    });
  }

  if (mode === 'hybrid') {
    return [...blocks, ...existingBlocks];
  }
  return blocks;
}

/**
 * Chuyển đổi thuần túy dữ liệu site_configs hiện có sang CustomPageRecord[].
 * CHỈ chuyển đổi các key thực sự tồn tại trong configMap — KHÔNG tự ý tạo mới hoặc seed trang thiếu.
 */
export function convertLegacyConfigMapToPages(
  configMap: Record<string, any> | null | undefined,
  nowIso = new Date().toISOString(),
  options?: { qrBaseUrl?: string }
): CustomPageRecord[] {
  if (!configMap || typeof configMap !== 'object') return [];

  const result: CustomPageRecord[] = [];
  const seenSlugs = new Set<string>();

  for (const def of LEGACY_UTILITY_PAGE_DEFS) {
    const rawCfg = configMap[def.key];
    if (!rawCfg || typeof rawCfg !== 'object') continue;

    let blocks: CustomPageBlock[] = [];
    if (def.kind === 'policy') {
      blocks = convertPolicyToBlocks(def.key, rawCfg);
    } else if (def.kind === 'faq') {
      blocks = convertFaqToBlocks(rawCfg);
    } else if (def.kind === 'rewards') {
      blocks = convertRewardsToBlocks(rawCfg);
    } else if (def.kind === 'soan') {
      blocks = convertSoanToBlocks(rawCfg);
    } else if (def.kind === 'donate') {
      blocks = convertDonateToBlocks(rawCfg, options);
    }

    const title =
      typeof rawCfg.title === 'string' && rawCfg.title.trim()
        ? rawCfg.title.trim()
        : def.defaultTitle;
    const metaDesc =
      def.kind === 'donate'
        ? typeof rawCfg.message === 'string'
          ? rawCfg.message
          : ''
        : typeof rawCfg.description === 'string'
          ? rawCfg.description
          : '';

    if (seenSlugs.has(def.slug)) continue;
    seenSlugs.add(def.slug);

    result.push({
      id: randomUUID(),
      slug: def.slug,
      aliases: [...def.aliases],
      title,
      meta_description: metaDesc,
      is_active: true,
      blocks,
      sort_order: def.sortOrder,
      legacy_key: def.key,
      created_at: nowIso,
      updated_at: nowIso,
    });
  }

  const customPagesRaw = configMap.custom_pages_config;
  if (customPagesRaw && Array.isArray(customPagesRaw.pages)) {
    let sortCounter = 10;
    for (const rawPage of customPagesRaw.pages) {
      if (!rawPage || typeof rawPage !== 'object') continue;
      sortCounter += 1;
      const slug = normalizePageSlug(rawPage.slug);
      if (!slug || seenSlugs.has(slug)) continue;
      seenSlugs.add(slug);

      result.push({
        id: ensureUuid(rawPage.id),
        slug,
        aliases: normalizePageAliases(rawPage.aliases, slug),
        title:
          typeof rawPage.title === 'string' && rawPage.title.trim()
            ? rawPage.title.trim()
            : slug,
        meta_description:
          typeof rawPage.meta_description === 'string'
            ? rawPage.meta_description
            : '',
        is_active: rawPage.is_active !== false,
        blocks: normalizeBlocks(rawPage.blocks),
        sort_order:
          typeof rawPage.sort_order === 'number'
            ? rawPage.sort_order
            : sortCounter,
        legacy_key: 'custom_pages_config',
        created_at:
          typeof rawPage.created_at === 'string' && rawPage.created_at
            ? rawPage.created_at
            : nowIso,
        updated_at:
          typeof rawPage.updated_at === 'string' && rawPage.updated_at
            ? rawPage.updated_at
            : nowIso,
      });
    }
  }

  return result;
}

export type CustomPageStorageTarget =
  | 'custom_pages_table'
  | 'site_configs_fallback'
  | 'local_db';

export interface CustomPageMigrationAdapter {
  hasMigratedMarker: () => Promise<boolean>;
  readLegacyConfigMap: () => Promise<Record<string, any>>;
  listExistingSlugs: () => Promise<string[]>;
  insertMigratedPages: (
    pages: CustomPageRecord[]
  ) => Promise<CustomPageStorageTarget | void>;
  getTargetStorage?: () => Promise<CustomPageStorageTarget>;
  setMigratedMarker: (info: {
    migratedAt: string;
    migratedSlugs: string[];
    source: string;
    storage: CustomPageStorageTarget;
  }) => Promise<void>;
  canCleanupLegacyConfigs?: () => Promise<boolean>;
  flushFallbackPagesIfTableEmpty?: () => Promise<void>;
  deleteLegacyConfigs?: (keys: string[]) => Promise<void>;
}

let inFlightMigration: Promise<{ migrated: boolean; migratedSlugs: string[] }> | null =
  null;

export async function runIdempotentCustomPageMigration(
  adapter: CustomPageMigrationAdapter,
  options?: { bypassSingletonLock?: boolean }
): Promise<{ migrated: boolean; migratedSlugs: string[] }> {
  const execute = async () => {
    const alreadyMigrated = await adapter.hasMigratedMarker();
    let migrated = false;
    let migratedSlugs: string[] = [];

    if (!alreadyMigrated) {
      const configMap = await adapter.readLegacyConfigMap();
      const converted = convertLegacyConfigMapToPages(configMap);
      const existingSlugs = new Set(
        (await adapter.listExistingSlugs()).map((s) => normalizePageSlug(s))
      );

      const toInsert = converted.filter((p) => !existingSlugs.has(p.slug));
      let storage: CustomPageStorageTarget = 'local_db';
      if (toInsert.length > 0) {
        const insertStorage = await adapter.insertMigratedPages(toInsert);
        if (insertStorage) {
          storage = insertStorage;
        } else if (adapter.getTargetStorage) {
          storage = await adapter.getTargetStorage();
        }
      } else if (adapter.getTargetStorage) {
        storage = await adapter.getTargetStorage();
      }

      migratedSlugs = toInsert.map((p) => p.slug);
      await adapter.setMigratedMarker({
        migratedAt: new Date().toISOString(),
        migratedSlugs,
        source: 'runtime_migration',
        storage,
      });
      migrated = true;
    }

    // Dọn sạch 10 key cũ khỏi site_configs kể cả khi utility_pages_migrated_v1 đã tồn tại trước đó,
    // nhưng CHỈ thực hiện sau khi xác nhận bảng public.custom_pages đã tồn tại (canCleanupLegacyConfigs = true).
    if (adapter.canCleanupLegacyConfigs && adapter.deleteLegacyConfigs) {
      const canCleanup = await adapter.canCleanupLegacyConfigs();
      if (canCleanup) {
        if (adapter.flushFallbackPagesIfTableEmpty) {
          await adapter.flushFallbackPagesIfTableEmpty();
        }
        await adapter.deleteLegacyConfigs(LEGACY_UTILITY_CONFIG_KEYS);
      }
    }

    return { migrated, migratedSlugs };
  };

  if (options?.bypassSingletonLock) {
    return execute();
  }

  if (!inFlightMigration) {
    inFlightMigration = execute().finally(() => {
      inFlightMigration = null;
    });
  }

  return inFlightMigration;
}

const KNOWN_R2_PREFIXES =
  '(?:media-library|homepage|samples|samplespages|products|categories|banners|campaign-frames|custom-pages|custom_pages)';
const MEDIA_EXT_REGEX =
  /\.(?:png|jpe?g|webp|gif|svg|avif|bmp|ico|pdf)$/i;
const R2_PROVIDER_URL_REGEX =
  /https?:\/\/[^/\s"'<>()]+(?:\.r2\.dev|\.r2\.cloudflarestorage\.com)\/[^\s"'<>()]+/gi;
const RELATIVE_R2_PREFIX_REGEX = new RegExp(
  `(?:^|[\\s"'(=])(\\/?${KNOWN_R2_PREFIXES}\\/[^\\s"'<>()]+)`,
  'gi'
);

export function extractR2UrlsFromBlocks(
  blocks: CustomPageBlock[] | unknown,
  r2Domain?: string
): string[] {
  const urls = new Set<string>();
  const cleanDomain = r2Domain ? r2Domain.trim().replace(/\/+$/, '') : '';
  const escapedDomain = cleanDomain
    ? cleanDomain.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    : '';
  const r2UrlRegex = escapedDomain
    ? new RegExp(`${escapedDomain}/[^\\s"'<>()]+`, 'gi')
    : null;

  const addCandidate = (raw: string) => {
    const cleanUrl = raw.split(/[?#]/)[0].trim();
    if (cleanUrl) urls.add(cleanUrl);
  };

  const visit = (val: unknown) => {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (!trimmed) return;

      if (r2UrlRegex) {
        const matches = trimmed.match(r2UrlRegex);
        if (matches) {
          for (const m of matches) addCandidate(m);
        }
      } else if (cleanDomain && trimmed.startsWith(cleanDomain + '/')) {
        addCandidate(trimmed.split(/\s/)[0]);
      }

      const providerMatches = trimmed.match(R2_PROVIDER_URL_REGEX);
      if (providerMatches) {
        for (const m of providerMatches) addCandidate(m);
      }

      let relMatch: RegExpExecArray | null;
      RELATIVE_R2_PREFIX_REGEX.lastIndex = 0;
      while ((relMatch = RELATIVE_R2_PREFIX_REGEX.exec(trimmed)) !== null) {
        if (relMatch[1]) {
          addCandidate(relMatch[1]);
        }
      }

      const isStandaloneRelative =
        !trimmed.includes('://') &&
        !trimmed.startsWith('//') &&
        !trimmed.startsWith('data:') &&
        !trimmed.startsWith('mailto:') &&
        !trimmed.startsWith('tel:') &&
        !trimmed.startsWith('#') &&
        !trimmed.includes('<') &&
        !/\s/.test(trimmed);

      if (isStandaloneRelative) {
        const cleanPath = trimmed.split(/[?#]/)[0].replace(/^\/+/, '');
        if (
          cleanPath &&
          (MEDIA_EXT_REGEX.test(cleanPath) ||
            /^\d{12}\.[a-z0-9]+$/i.test(cleanPath) ||
            /\/\d{12}[^/]*\.[a-z0-9]+$/i.test(cleanPath))
        ) {
          addCandidate(trimmed);
        }
      }
      return;
    }
    if (Array.isArray(val)) {
      for (const item of val) visit(item);
      return;
    }
    if (val && typeof val === 'object') {
      for (const v of Object.values(val as Record<string, unknown>)) {
        visit(v);
      }
    }
  };

  visit(blocks);
  return Array.from(urls);
}
