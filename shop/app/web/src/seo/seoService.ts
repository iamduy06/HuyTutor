import { CustomPageItem, MenuItem, SiteConfigs } from '../types';

interface BuildProductImageAltParams {
  customAlt?: string | null;
  title?: string | null;
  tagText?: string | null;
  categoryName?: string | null;
  sectionTitle?: string | null;
  brandName?: string;
  maxLength?: number;
}

interface SpaSeoMetaPayload {
  title?: string;
  description?: string;
  pathname?: string;
  ogType?: 'website' | 'product' | 'article';
  ogImage?: string;
  siteName?: string;
}

const GENERIC_SECTION_TITLES = new Set([
  'tài liệu trọng tâm',
  'nhiều thầy/cô cũng chọn',
  'tài liệu mới',
  'nhóm tài liệu mới',
]);

function cleanText(raw?: string | null): string {
  if (!raw) return '';
  return String(raw).replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
}

function decodeHtmlEntities(input: string): string {
  const namedMap: Record<string, string> = {
    nbsp: ' ',
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    ndash: '–',
    mdash: '—',
    hellip: '…',
    lsquo: '‘',
    rsquo: '’',
    ldquo: '“',
    rdquo: '”',
  };

  // Decode named entities first so double-encoded entities like &amp;#9662; become &#9662;
  const afterNamed = input.replace(/&([a-zA-Z]+);/g, (match, name) => {
    const key = String(name).toLowerCase();
    return key in namedMap ? namedMap[key] : match;
  });

  // Decode decimal and hexadecimal numeric entities
  return afterNamed
    .replace(/&#(\d+);/g, (match, dec) => {
      const cp = Number.parseInt(dec, 10);
      if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
        return match;
      }
      return String.fromCodePoint(cp);
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (match, hex) => {
      const cp = Number.parseInt(hex, 16);
      if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
        return match;
      }
      return String.fromCodePoint(cp);
    });
}

function stripHtmlAndMarkdown(raw?: string | null): string {
  if (!raw) return '';
  let text = String(raw);

  // Remove <script> and <style> blocks, then strip remaining HTML tags
  text = text
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');

  // Decode HTML entities (including double-encoded numeric entities)
  text = decodeHtmlEntities(text);

  // Strip Markdown image/link syntax before emphasis markers
  text = text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');

  // Strip line-start Markdown headings, blockquotes, and list markers
  text = text
    .replace(/^[ \t]*(?:#{1,6}[ \t]+|>[ \t]+|[-*+][ \t]+|\d+\.[ \t]+)/gm, '')
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```[^\n]*\n?|```/g, ' '))
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([\s\S]+?)\*\*/g, '$1')
    .replace(/__([\s\S]+?)__/g, '$1')
    .replace(/~~([\s\S]+?)~~/g, '$1')
    .replace(/\*([^*\n]+?)\*/g, '$1')
    .replace(/(^|[^\w])_([^_\n]+?)_(?=[^\w]|$)/g, '$1$2');

  return text.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
}

export function normalizeSeoDescription(
  raw?: string | null,
  fallback?: string | null,
  maxLen = 158
): string {
  let cleaned = stripHtmlAndMarkdown(raw);
  if (!cleaned && fallback) {
    cleaned = stripHtmlAndMarkdown(fallback);
  }
  if (!cleaned) return '';

  const limit = Number.isFinite(maxLen) && maxLen > 1 ? Math.floor(maxLen) : 158;
  if (cleaned.length <= limit) return cleaned;

  const sliced = cleaned.slice(0, limit - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(limit * 0.65) ? sliced.slice(0, lastSpace) : sliced;
  const trimmedCut = cut.replace(/[.,;:\-–—\s]+$/, '').trim();
  return trimmedCut ? `${trimmedCut}…` : `${sliced.trim()}…`;
}

function truncateAtWordBoundary(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const sliced = text.slice(0, maxLen).trim();
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > Math.floor(maxLen * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return cut.replace(/[-–—|,;:\s]+$/, '').trim();
}

/**
 * Tạo chuỗi alt chuẩn SEO & AI crawler giàu ngữ nghĩa cho hình ảnh sản phẩm/tài liệu.
 * Ưu tiên alt tùy chỉnh từ Admin CMS; nếu để trống sẽ tự động ghép từ dữ liệu thật.
 */
function buildProductImageAlt(params: BuildProductImageAltParams): string {
  const {
    customAlt,
    title,
    tagText,
    categoryName,
    sectionTitle,
    brandName = 'Huy Tutor',
    maxLength = 150,
  } = params || {};

  const cleanedCustom = cleanText(customAlt);
  if (cleanedCustom) {
    return cleanedCustom;
  }

  const cleanedBrand = cleanText(brandName) || 'Huy Tutor';
  const parts: string[] = [];

  const cleanedTitle = cleanText(title);
  if (cleanedTitle) {
    parts.push(cleanedTitle);
  }

  const currentJoinedLower = () => parts.join(' ').toLowerCase();

  const cleanedTag = cleanText(tagText);
  if (cleanedTag && !currentJoinedLower().includes(cleanedTag.toLowerCase())) {
    parts.push(cleanedTag);
  }

  const cleanedCategory = cleanText(categoryName);
  const cleanedSection = cleanText(sectionTitle);

  if (cleanedCategory && !currentJoinedLower().includes(cleanedCategory.toLowerCase())) {
    parts.push(cleanedCategory);
  } else if (
    cleanedSection &&
    !GENERIC_SECTION_TITLES.has(cleanedSection.toLowerCase()) &&
    !currentJoinedLower().includes(cleanedSection.toLowerCase())
  ) {
    parts.push(cleanedSection);
  }

  if (parts.length === 0) {
    return `Tài liệu Tiếng Anh ${cleanedBrand}`;
  }

  const body = parts.join(' - ');
  const hasBrand = body.toLowerCase().includes(cleanedBrand.toLowerCase());
  const suffix = hasBrand ? '' : ` | ${cleanedBrand}`;

  const fullText = `${body}${suffix}`;
  if (fullText.length <= maxLength) {
    return fullText;
  }

  if (suffix) {
    const allowedBodyLen = maxLength - suffix.length;
    if (allowedBodyLen >= 30) {
      return `${truncateAtWordBoundary(body, allowedBodyLen)}${suffix}`;
    }
  }

  return truncateAtWordBoundary(fullText, maxLength);
}

function normalizePath(pathname: string): string {
  const raw = (pathname || '/').split(/[?#]/)[0].trim();
  if (!raw || raw === '/') return '/';
  const collapsed = raw.replace(/\/+/g, '/').replace(/\/+$/, '').toLowerCase();
  if (!collapsed || collapsed === '/home') return '/';
  return collapsed.startsWith('/') ? collapsed : `/${collapsed}`;
}

function upsertMetaByName(name: string, content: string): void {
  if (!content) return;
  let meta = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = name;
    document.head.appendChild(meta);
  }
  meta.content = content;
}

function upsertMetaByProperty(property: string, content: string): void {
  if (!content) return;
  let meta = document.querySelector<HTMLMetaElement>(`meta[property="${property}"]`);
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('property', property);
    document.head.appendChild(meta);
  }
  meta.content = content;
}

function upsertCanonical(href: string): void {
  if (!href) return;
  let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'canonical';
    document.head.appendChild(link);
  }
  link.href = href;
}

function resolveAbsoluteAssetUrl(rawUrl?: string | null): string {
  const trimmed = (rawUrl || '').trim();
  if (typeof window === 'undefined') return '';
  const origin = window.location.origin;
  if (!trimmed) return `${origin}/logo.png`;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return `${origin}${trimmed}`;
  return `${origin}/logo.png`;
}

function syncSeoMetaTags(payload: SpaSeoMetaPayload): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const origin = window.location.origin;
  const cleanPath = normalizePath(payload.pathname || window.location.pathname);
  const canonicalUrl = `${origin}${cleanPath}`;

  const effectiveTitle = cleanText(payload.title || document.title || '');
  const existingDesc =
    document.querySelector<HTMLMetaElement>('meta[name="description"]')?.content || '';
  const effectiveDescription = normalizeSeoDescription(payload.description, existingDesc, 158);
  const effectiveImage = resolveAbsoluteAssetUrl(payload.ogImage);
  const effectiveType = payload.ogType || 'website';

  upsertCanonical(canonicalUrl);

  if (effectiveDescription) {
    upsertMetaByName('description', effectiveDescription);
    upsertMetaByProperty('og:description', effectiveDescription);
    upsertMetaByName('twitter:description', effectiveDescription);
  }

  if (effectiveTitle) {
    upsertMetaByProperty('og:title', effectiveTitle);
    upsertMetaByName('twitter:title', effectiveTitle);
  }

  if (payload.siteName?.trim()) {
    upsertMetaByProperty('og:site_name', payload.siteName.trim());
  }

  upsertMetaByProperty('og:type', effectiveType);
  upsertMetaByProperty('og:url', canonicalUrl);
  upsertMetaByProperty('og:image', effectiveImage);

  upsertMetaByName('twitter:card', 'summary_large_image');
  upsertMetaByName('twitter:image', effectiveImage);
}

function normalizeRoutePath(pathname?: string | null): string {
  const raw = (pathname || '').split(/[?#]/)[0].trim().toLowerCase();
  if (!raw || raw === '/') return '/';
  const collapsed = raw.replace(/\/+/g, '/').replace(/\/+$/, '');
  if (!collapsed) return '/';
  return collapsed.startsWith('/') ? collapsed : `/${collapsed}`;
}

function resolveBrandName(siteConfigs?: SiteConfigs): string {
  const configuredBrand = siteConfigs?.page_titles?.brand_name?.trim();
  if (configuredBrand) return configuredBrand;
  const footerBrandAlt = siteConfigs?.footer_brand?.logo_alt?.trim();
  if (footerBrandAlt) return footerBrandAlt;
  return '';
}

function formatDocumentTitle(brand: string, pageName?: string | null): string {
  const cleanBrand = (brand || '').trim();
  const cleanPage = (pageName || '').trim();

  if (cleanBrand && cleanPage) {
    return `${cleanBrand} | ${cleanPage}`;
  }
  if (cleanPage) {
    return cleanPage;
  }
  if (cleanBrand) {
    return cleanBrand;
  }
  return '';
}

function applyDocumentTitle(brand: string, pageName?: string | null): void {
  if (typeof document === 'undefined') return;
  const formatted = formatDocumentTitle(brand, pageName);
  if (formatted) {
    document.title = formatted;
  }
}

function resolveMenuTitleByPath(menus: MenuItem[], targetPath: string): string {
  if (!Array.isArray(menus) || menus.length === 0) return '';
  const normalizedTarget = normalizeRoutePath(targetPath);

  const exactMatch = menus.find(
    (m) => m.is_active !== false && normalizeRoutePath(m.slug) === normalizedTarget
  );
  if (exactMatch?.title?.trim()) {
    return exactMatch.title.trim();
  }

  for (const menu of menus) {
    if (menu.is_active === false || !Array.isArray(menu.children)) continue;
    const childMatch = menu.children.find(
      (c) => c.is_active !== false && normalizeRoutePath(c.url) === normalizedTarget
    );
    if (childMatch?.label?.trim()) {
      return childMatch.label.trim();
    }
  }

  return '';
}

function resolveHomepageGridLabelByPath(
  siteConfigs: SiteConfigs | undefined,
  targetPath: string
): string {
  const items = siteConfigs?.homepage_categories_grid?.items;
  if (!Array.isArray(items) || items.length === 0) return '';
  const normalizedTarget = normalizeRoutePath(targetPath);
  const matched = items.find(
    (item) => item.is_active !== false && normalizeRoutePath(item.to) === normalizedTarget
  );
  return matched?.label?.trim() || '';
}

function resolveBlogBaseTitle(menus: MenuItem[], siteConfigs?: SiteConfigs): string {
  const menuTitle = resolveMenuTitleByPath(menus, '/blog');
  if (menuTitle) return menuTitle;
  return siteConfigs?.page_titles?.blog?.trim() || '';
}

function resolveCustomRouteTitle(
  siteConfigs: SiteConfigs | undefined,
  pathname: string
): string {
  const customRoutes = siteConfigs?.page_titles?.custom_routes;
  if (!Array.isArray(customRoutes) || customRoutes.length === 0) return '';
  const normalizedTarget = normalizeRoutePath(pathname);
  const matched = customRoutes.find(
    (item) =>
      Boolean(item?.path?.trim()) &&
      Boolean(item?.title?.trim()) &&
      normalizeRoutePath(item.path) === normalizedTarget
  );
  return matched?.title?.trim() || '';
}

function normalizeSlugLookup(raw?: string | null): string {
  if (!raw) return '';
  return raw.toLowerCase().trim().replace(/^\/+|\/+$/g, '');
}

function matchUtilityPageBySlug(
  pages: CustomPageItem[],
  rawSlug?: string | null
): CustomPageItem | null {
  const cleanSlug = normalizeSlugLookup(rawSlug);
  if (!cleanSlug || !Array.isArray(pages)) return null;
  return (
    pages.find((p) => {
      if (p.is_active === false) return false;
      if (normalizeSlugLookup(p.slug) === cleanSlug) return true;
      if (Array.isArray(p.aliases)) {
        return p.aliases.some((alias) => normalizeSlugLookup(alias) === cleanSlug);
      }
      return false;
    }) || null
  );
}

export const seoService = {
  buildProductImageAlt,
  normalizeSeoDescription,
  resolveAbsoluteAssetUrl,
  syncSeoMetaTags,
  normalizeRoutePath,
  resolveBrandName,
  formatDocumentTitle,
  applyDocumentTitle,
  resolveMenuTitleByPath,
  resolveHomepageGridLabelByPath,
  resolveBlogBaseTitle,
  resolveCustomRouteTitle,
  normalizeSlugLookup,
  matchUtilityPageBySlug,
};
