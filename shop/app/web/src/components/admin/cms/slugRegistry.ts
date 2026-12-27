/**
 * HUY TUTOR - CAMPAIGN FRAME SLUG REGISTRY MODULE
 * File: shop/app/web/src/utils/slugRegistry.ts
 *
 * Single Source of Truth for all static & dynamic routes/slugs in web shop.
 * Used by AdminCampaignFrameCms and ProductImageFrame.
 * Tuân thủ quy chuẩn: GEMINI.md & strict-env-urls (không hardcode URL/domain, dùng relative path)
 */

import {
  CategoryItem,
  Product,
  CustomPageItem,
  CampaignSlugMatchMode,
} from '../../../types';

/**
 * Phân nhóm tuyến đường (Slug Groups)
 */
export type SlugGroupKey =
  | 'core'
  | 'category_level1'
  | 'product_level2'
  | 'utility_policy_custom';

interface SlugGroupMeta {
  key: SlugGroupKey;
  title: string;
  badge: string;
  description: string;
}

const SLUG_GROUPS: Record<SlugGroupKey, SlugGroupMeta> = {
  core: {
    key: 'core',
    title: '[NHÓM 1: TUYẾN ĐƯỜNG CỐT LÕI (CORE HUBS)] - Các trung tâm trang chính: Trang chủ, Combo THPT, Flashcard, Tủ sách cá nhân',
    badge: 'Core Hub',
    description: 'Các trung tâm trang chính: Trang chủ, Combo THPT, Flashcard, Tủ sách cá nhân',
  },
  category_level1: {
    key: 'category_level1',
    title: '[NHÓM 2: TRANG DANH MỤC CẤP 1 ĐỘNG (LEVEL-1 CATEGORIES)] - Các trang danh mục cha cấp 1',
    badge: 'Cấp 1',
    description: 'Các trang danh mục cha cấp 1 (THPT, HSG, THCS, Quà tặng, v.v.)',
  },
  product_level2: {
    key: 'product_level2',
    title: '[NHÓM 3: CHI TIẾT SẢN PHẨM CẤP 2 ĐỘNG (LEVEL-2 PRODUCTS)] - Từng trang chi tiết tài liệu/sản phẩm cụ thể',
    badge: 'Cấp 2',
    description: 'Từng trang chi tiết tài liệu/sản phẩm cụ thể trong hệ thống',
  },
  utility_policy_custom: {
    key: 'utility_policy_custom',
    title: '[NHÓM 4: TIỆN ÍCH, CHÍNH SÁCH & TRANG ĐỘNG (UTILITY, POLICIES & CUSTOM)] - Các trang soạn tài liệu, donate, faq, chính sách song ngữ & trang tùy biến',
    badge: 'Tiện ích & CS',
    description: 'Các trang soạn tài liệu, donate, faq, chính sách song ngữ & trang tùy biến',
  },
};

/**
 * Định nghĩa chi tiết của từng Slug Item
 */
export interface SlugItem {
  slug: string;                 // Đường dẫn chuẩn hóa (e.g. '/', '/high-school', '/dieu-khoan-su-dung')
  label: string;                // Tiêu đề hiển thị thân thiện bằng tiếng Việt
  group: SlugGroupKey;          // Nhóm phân loại
  badge: string;                // Huy hiệu hiển thị ('Core Hub', 'Cấp 1', 'Cấp 2', 'Tiện ích', 'Chính sách', 'Trang tuỳ biến')
  aliases: string[];            // Toàn bộ đường dẫn tương thích/song ngữ (khi chọn item này thì kích hoạt tất cả aliases)
  count?: number;               // Số lượng sản phẩm trực thuộc (dành cho Cấp 1)
  productId?: string;           // Mã ID sản phẩm (dành cho Cấp 2)
  categorySlug?: string;        // Slug danh mục cha (dành cho Cấp 2)
  categoryName?: string;        // Tên danh mục cha (dành cho Cấp 2)
  isDynamic?: boolean;          // true: lấy từ database; false: tĩnh từ router
}

/**
 * Danh sách Slug Tuyến đường Cốt lõi tĩnh
 */
const STATIC_CORE_SLUGS: SlugItem[] = [
  {
    slug: '/',
    label: 'Trang chủ (Homepage)',
    group: 'core',
    badge: 'Core Hub',
    aliases: ['/', '/home'],
    isDynamic: false,
  },
  {
    slug: '/combo-thpt',
    label: 'Trang Combo THPT Toàn diện',
    group: 'core',
    badge: 'Core Hub',
    aliases: ['/combo-thpt'],
    isDynamic: false,
  },
  {
    slug: '/flashcard',
    label: 'Phân hệ Flashcard Học tập',
    group: 'core',
    badge: 'Core Hub',
    aliases: ['/flashcard'],
    isDynamic: false,
  },
  {
    slug: '/flashcard/dang-ky',
    label: 'Đăng ký & Báo giá Flashcard',
    group: 'core',
    badge: 'Core Hub',
    aliases: ['/flashcard/dang-ky', '/flashcard/register'],
    isDynamic: false,
  },
  {
    slug: '/my-library',
    label: 'Tủ sách Cá nhân',
    group: 'core',
    badge: 'Core Hub',
    aliases: ['/my-library'],
    isDynamic: false,
  },
  {
    slug: '/blog',
    label: 'Trang Blog & Bài viết',
    group: 'core',
    badge: 'Core Hub',
    aliases: ['/blog'],
    isDynamic: false,
  },
];

/**
 * Danh sách danh mục Cấp 1 mặc định (fallback khi DB chưa load hoặc trống)
 */
const DEFAULT_STATIC_CATEGORIES: { slug: string; name: string }[] = [
  { slug: 'high-school', name: 'Ôn thi THPT Quốc Gia & ĐGNL' },
  { slug: 'gifted-students', name: 'Ôn thi Học sinh giỏi & Chuyên khối' },
  { slug: 'secondary-school', name: 'Tài liệu Cấp 2 THCS cơ bản & nâng cao' },
  { slug: 'gifts', name: 'Tài liệu Quà tặng & Tri ân' },
  { slug: 'do-dung-day-hoc', name: 'Giáo án & Đồ dùng dạy học' },
  { slug: 'other', name: 'Tài liệu khác & Tổng hợp' },
  { slug: 'template', name: 'Biểu mẫu & Template soạn thảo' },
];

/**
 * Trích xuất toàn bộ slug tĩnh & động trong hệ thống theo 4 nhóm chuẩn hóa
 */
function extractAllSlugs(
  categories?: CategoryItem[],
  products?: Product[],
  customPages?: CustomPageItem[]
): SlugItem[] {
  const result: SlugItem[] = [];

  // 1. Nhóm Core Hubs (4 trang tĩnh chính)
  result.push(...STATIC_CORE_SLUGS);

  // 2. Nhóm Category Cấp 1 động (hoặc fallback tĩnh)
  const catList =
    Array.isArray(categories) && categories.length > 0
      ? categories
      : DEFAULT_STATIC_CATEGORIES;

  for (const cat of catList) {
    const rawSlug = (cat.slug || '').replace(/^\/+/, '').replace(/\/+$/, '').trim();
    if (!rawSlug) continue;
    const catPath = `/${rawSlug}`;
    const productCount = Array.isArray(products)
      ? products.filter((p) => {
          const pCat = (p.category_slug || '').replace(/^\/+/, '').replace(/\/+$/, '').trim();
          return pCat === rawSlug;
        }).length
      : 0;

    result.push({
      slug: catPath,
      label: cat.name,
      group: 'category_level1',
      badge: 'Cấp 1',
      aliases: [catPath, `/category/${rawSlug}`],
      count: productCount,
      isDynamic: true,
    });
  }

  // 3. Nhóm Product Cấp 2 động
  if (Array.isArray(products) && products.length > 0) {
    for (const prod of products) {
      const catSlug = (prod.category_slug || '').replace(/^\/+/, '').replace(/\/+$/, '').trim();
      const prodSlug = (prod.slug || '').replace(/^\/+/, '').replace(/\/+$/, '').trim();
      if (!catSlug || !prodSlug) continue;

      const fullPath = `/${catSlug}/${prodSlug}`;
      const prodTitle = prod.title || (prod as any).name || prod.code || 'Sản phẩm';
      result.push({
        slug: fullPath,
        label: prodTitle,
        group: 'product_level2',
        badge: 'Cấp 2',
        aliases: [fullPath, `/${prodSlug}`],
        productId: prod.id,
        categorySlug: catSlug,
        categoryName: prod.category_name,
        isDynamic: true,
      });
    }
  }

  // 4. Nhóm Utility, Policy & Custom Pages (100% động từ DB custom_pages)
  if (Array.isArray(customPages) && customPages.length > 0) {
    for (const cp of customPages) {
      if (cp.is_active === false) continue;
      const rawSlug = (cp.slug || '').replace(/^\/+/, '').replace(/\/+$/, '').trim();
      if (!rawSlug) continue;

      const pagePath = `/${rawSlug}`;
      const aliasPaths = Array.isArray(cp.aliases)
        ? cp.aliases
            .map((a) => (a || '').replace(/^\/+/, '').replace(/\/+$/, '').trim())
            .filter(Boolean)
            .flatMap((a) => [`/${a}`, `/p/${a}`])
        : [];
      result.push({
        slug: pagePath,
        label: cp.title || `Trang /${rawSlug}`,
        group: 'utility_policy_custom',
        badge: 'Trang tùy biến',
        aliases: Array.from(new Set([pagePath, `/p/${rawSlug}`, ...aliasPaths])),
        isDynamic: true,
      });
    }
  }

  return result;
}

/**
 * Tích chọn hoặc bỏ chọn một SlugItem:
 * Tự động đồng bộ toàn bộ aliases của item đó vào applied_slugs
 */
function toggleSlugItem(
  currentApplied: string[],
  item: SlugItem,
  selected: boolean
): string[] {
  const currentSet = new Set(currentApplied || []);
  const targets = [item.slug, ...(item.aliases || [])];

  if (selected) {
    targets.forEach((t) => currentSet.add(t));
  } else {
    targets.forEach((t) => currentSet.delete(t));
  }

  return Array.from(currentSet);
}

/**
 * Kiểm tra xem một SlugItem có đang được chọn hay không:
 * Chỉ cần slug chính hoặc bất kỳ alias nào có trong applied_slugs
 */
function isSlugSelected(
  currentApplied: string[],
  item: SlugItem
): boolean {
  if (!currentApplied || currentApplied.length === 0) return false;
  const currentSet = new Set(currentApplied);
  if (currentSet.has(item.slug)) return true;
  return item.aliases?.some((alias) => currentSet.has(alias)) ?? false;
}

/**
 * Chọn tất cả slug từ danh sách các items được truyền vào
 */
function selectAllSlugs(
  currentApplied: string[],
  items: SlugItem[]
): string[] {
  const currentSet = new Set(currentApplied || []);
  for (const item of items) {
    currentSet.add(item.slug);
    if (item.aliases) {
      item.aliases.forEach((a) => currentSet.add(a));
    }
  }
  return Array.from(currentSet);
}

/**
 * Bỏ chọn tất cả slug từ danh sách items truyền vào
 */
function deselectAllSlugs(
  currentApplied: string[],
  items: SlugItem[]
): string[] {
  const currentSet = new Set(currentApplied || []);
  for (const item of items) {
    currentSet.delete(item.slug);
    if (item.aliases) {
      item.aliases.forEach((a) => currentSet.delete(a));
    }
  }
  return Array.from(currentSet);
}

/**
 * Kiểm tra xem một đường dẫn (rawPath) có khớp với danh sách applied_slugs hay không
 * theo chế độ matchMode: 'exact' | 'include_children'
 */
function isPathMatchingAppliedSlugs(
  rawPath: string,
  appliedSlugs: string[],
  matchMode: CampaignSlugMatchMode = 'exact'
): boolean {
  if (!appliedSlugs || appliedSlugs.length === 0) return false;

  // Chuẩn hóa path: bỏ trailing slash (trừ root '/'), nếu rỗng thì là '/'
  const normalizedPath = rawPath.replace(/\/+$/, '') || '/';
  const appliedSet = new Set(appliedSlugs.map((s) => s.replace(/\/+$/, '') || '/'));

  if (matchMode === 'exact') {
    return appliedSet.has(normalizedPath);
  }

  // matchMode === 'include_children'
  for (const slug of appliedSet) {
    if (slug === '/') {
      if (normalizedPath === '/') return true;
    } else {
      if (normalizedPath === slug || normalizedPath.startsWith(slug + '/')) {
        return true;
      }
    }
  }

  return false;
}

export const slugRegistry = {
  SLUG_GROUPS,
  extractAllSlugs,
  toggleSlugItem,
  isSlugSelected,
  selectAllSlugs,
  deselectAllSlugs,
  isPathMatchingAppliedSlugs,
};
