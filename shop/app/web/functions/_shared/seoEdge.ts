import type { PagesEnv } from './cfTypes';
import {
  PublicBlockItem,
  PublicBlogPostDetail,
  PublicBlogPostSummary,
  PublicCategory,
  PublicComboRule,
  PublicCustomPage,
  PublicProduct,
  fetchShopPublicJson,
  getApiBaseUrl,
} from './agentContext';

export interface EdgeMenuChild {
  id?: string;
  label?: string;
  url?: string;
  order_index?: number;
  is_active?: boolean;
}

export interface EdgeMenuItem {
  id?: string;
  title?: string;
  slug?: string;
  sort_order?: number;
  is_active?: boolean;
  children?: EdgeMenuChild[];
}

export interface EdgeFooterContentItem {
  id?: string;
  text?: string;
  url?: string;
}

export interface EdgeFooterSection {
  id?: string;
  header?: string;
  header_url?: string;
  items?: EdgeFooterContentItem[];
}

export interface EdgeFooterSocialLink {
  id?: string;
  platform?: string;
  label?: string;
  url?: string;
  is_active?: boolean;
}

export interface EdgeFooterPolicyLink {
  id?: string;
  label?: string;
  url?: string;
  order_index?: number;
  is_active?: boolean;
}

export interface EdgeSiteConfigs {
  footer_brand?: {
    logo_url?: string;
    logo_alt?: string;
    slogan?: string;
    home_url?: string;
  };
  footer_info_sections?: EdgeFooterSection[];
  footer_social_links?: EdgeFooterSocialLink[];
  footer_policy_links?: EdgeFooterPolicyLink[];
  page_titles?: {
    brand_name?: string;
    home?: string;
    blog?: string;
    flashcard_register?: string;
    my_library?: string;
    admin?: string;
    reset_password?: string;
    not_found?: string;
    custom_routes?: Array<{ path?: string; title?: string }>;
  };
  homepage_hero?: {
    mode?: string;
    custom_html?: string;
    custom_image_url?: string;
    image_url?: string;
    subtitle?: string;
    title?: string;
    bullets?: string[];
    is_active?: boolean;
  };
  homepage_top_banner?: {
    mode?: string;
    custom_html?: string;
    custom_image_url?: string;
    image_url?: string;
    header_label?: string;
    tag?: string;
    title?: string;
    subtitle?: string;
    cta_badge?: string;
    link_url?: string;
    books?: Array<{ title?: string; badge?: string; gradient?: string }>;
    is_active?: boolean;
  };
  homepage_bottom_banner?: {
    mode?: string;
    custom_html?: string;
    custom_image_url?: string;
    image_url?: string;
    link_url?: string;
    tag?: string;
    title?: string;
    badge_text?: string;
    books?: Array<{ title?: string; year?: string; gradient?: string }>;
    is_active?: boolean;
  };
  homepage_categories_grid?: {
    title?: string;
    items?: Array<{
      id?: string;
      label?: string;
      to?: string;
      category_slug?: string;
      image_url?: string;
      is_active?: boolean;
    }>;
    is_active?: boolean;
  };
  homepage_section_groups?: {
    sections?: Array<{
      id?: string;
      title?: string;
      is_active?: boolean;
      sort_order?: number;
      items?: Array<{
        id?: string;
        product_id?: string;
        display_title?: string;
        target_url?: string;
        image_url?: string;
        is_active?: boolean;
      }>;
    }>;
    is_active?: boolean;
  };
  homepage_notice_text?: {
    text?: string;
    cta_button_text?: string;
    cta_button_link?: string;
    is_active?: boolean;
  };
  homepage_blocks?: PublicBlockItem[];
  combo_page_blocks?: PublicBlockItem[];
  flashcard_page_blocks?: PublicBlockItem[];
}

export interface EdgeCustomPageBlock {
  id?: string;
  type?: string;
  title?: string;
  subtitle?: string;
  content?: string;
  caption?: string;
  is_active?: boolean;
  items?: Array<{ title?: string; desc?: string; link?: string }>;
}

export interface EdgeCustomPage extends PublicCustomPage {
  blocks?: EdgeCustomPageBlock[];
}

export interface EdgeCatalogInitResponse {
  ok: boolean;
  menus?: EdgeMenuItem[];
  categories?: PublicCategory[];
  comboRules?: PublicComboRule[];
  products?: PublicProduct[];
  customPages?: EdgeCustomPage[];
  siteConfigs?: EdgeSiteConfigs;
}

export interface EdgeBlogPostSummary extends PublicBlogPostSummary {
  cover_image?: string;
  cover_caption?: string;
  is_featured?: boolean;
  meta_title?: string;
  meta_description?: string;
  created_at?: string;
}

export interface EdgeBlogPostDetail extends EdgeBlogPostSummary {
  content_html?: string;
}

interface EdgeBlogListResponse {
  ok: boolean;
  posts?: EdgeBlogPostSummary[];
}

interface EdgeBlogDetailResponse {
  ok: boolean;
  post?: EdgeBlogPostDetail;
}

interface EdgeCategoryDetailResponse {
  ok: boolean;
  category?: PublicCategory;
  products?: PublicProduct[];
}

interface EdgeProductDetailResponse {
  ok: boolean;
  product?: PublicProduct;
}

interface EdgePageDetailResponse {
  ok: boolean;
  page?: EdgeCustomPage;
}

export interface RouteSeoData {
  title: string;
  description: string;
  canonicalUrl: string;
  ogType: 'website' | 'product' | 'article';
  ogImage: string;
  siteName: string;
  jsonLdScript: string;
  rootHtml: string;
}

const DEFAULT_FALLBACK_TITLE = 'Huy Tutor | Tài liệu tiếng Anh chuẩn mực, chi tiết';
const DEFAULT_FALLBACK_DESC =
  'Huy Tutor cung cấp tài liệu tiếng Anh THCS, THPT, HSG, ĐGNL và Flashcard trực tuyến chuẩn mực, chi tiết, bám sát đề thi mới dành cho giáo viên và học sinh.';

const CATALOG_CACHE_TTL_SECONDS = 300;
const DETAIL_CACHE_TTL_SECONDS = 300;
const SWR_STALE_MAX_SECONDS = 86400;
const EDGE_FETCH_TIMEOUT_MS = 3500;

export function normalizeCanonicalPath(pathname: string): string {
  const raw = (pathname || '/').split(/[?#]/)[0].trim();
  if (!raw || raw === '/') {
    return '/';
  }
  const collapsed = raw.replace(/\/+/g, '/').replace(/\/+$/, '').toLowerCase();
  if (!collapsed || collapsed === '/home') {
    return '/';
  }
  return collapsed.startsWith('/') ? collapsed : `/${collapsed}`;
}

const norm = (v: unknown): string => (typeof v === 'string' ? v.trim().toLowerCase() : '');

function getLastPathSegment(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '';
  const cleaned = rawUrl.split('#')[0].split('?')[0].trim().replace(/\/+$/g, '');
  if (!cleaned) return '';
  const parts = cleaned.split('/').filter(Boolean);
  return parts.length > 0 ? parts[parts.length - 1].toLowerCase() : '';
}

export function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escapeAttr(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

function decodeBasicEntities(input: string): string {
  const namedDecoded = input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'");

  return namedDecoded
    .replace(/&#(\d+);/g, (_match, dec) => {
      const cp = Number.parseInt(dec, 10);
      if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
        return '';
      }
      if (cp < 0x20) return ' ';
      return String.fromCodePoint(cp);
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_match, hex) => {
      const cp = Number.parseInt(hex, 16);
      if (!Number.isFinite(cp) || cp <= 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
        return '';
      }
      if (cp < 0x20) return ' ';
      return String.fromCodePoint(cp);
    });
}

function stripMarkdownSyntax(input: string): string {
  return input
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\*\*([\s\S]*?)\*\*/g, '$1')
    .replace(/__([\s\S]*?)__/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/(^|[^\w])_([^_\n]+)_(?=[^\w]|$)/g, '$1$2')
    .replace(/~~([\s\S]*?)~~/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '');
}

export function stripHtmlToText(raw: string): string {
  if (!raw) return '';
  const withoutBlocks = String(raw)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  const decoded = decodeBasicEntities(withoutBlocks);
  const withoutMarkdown = stripMarkdownSyntax(decoded);
  return withoutMarkdown.replace(/\s+/g, ' ').trim();
}

function trimOnWordBoundary(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const slice = text.slice(0, maxLen - 1);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLen * 0.65) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[.,;:\-–—\s]+$/, '')}…`;
}

export function truncateDescription(
  raw: string,
  minLen = 120,
  maxLen = 158,
  contextPad = ''
): string {
  let clean = stripHtmlToText(raw);
  const pad = stripHtmlToText(contextPad);

  if (!clean && pad) {
    clean = pad;
  } else if (clean && clean.length < minLen && pad && !clean.toLowerCase().includes(pad.toLowerCase())) {
    const joined = `${clean.replace(/[.!?…\s]+$/, '')}. ${pad}`;
    clean = joined;
  }

  if (!clean || clean.length < minLen) {
    if (clean && clean.length >= 40) {
      const paddedWithDefault = `${clean.replace(/[.!?…\s]+$/, '')}. ${DEFAULT_FALLBACK_DESC}`;
      return trimOnWordBoundary(paddedWithDefault, maxLen);
    }
    return trimOnWordBoundary(DEFAULT_FALLBACK_DESC, maxLen);
  }

  return trimOnWordBoundary(clean, maxLen);
}

function resolveAbsoluteUrl(rawUrl: string | undefined | null, origin: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    return `${origin}${trimmed}`;
  }
  return '';
}

export function sanitizePublicHref(rawHref: string | undefined | null): string {
  const trimmed = (rawHref || '').trim();
  if (!trimmed) return '#';
  const lower = trimmed.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:')) {
    return '#';
  }
  if (
    trimmed.startsWith('/') ||
    trimmed.startsWith('#') ||
    /^(https?:|mailto:|tel:)/i.test(trimmed)
  ) {
    return trimmed;
  }
  return `/${trimmed.replace(/^\/+/, '')}`;
}

interface SwrCacheEnvelope<T> {
  cachedAt: number;
  data: T;
}

function isSwrCacheEnvelope<T>(val: unknown): val is SwrCacheEnvelope<T> {
  return Boolean(
    val &&
      typeof val === 'object' &&
      typeof (val as SwrCacheEnvelope<T>).cachedAt === 'number' &&
      Number.isFinite((val as SwrCacheEnvelope<T>).cachedAt) &&
      'data' in (val as Record<string, unknown>) &&
      !('ok' in (val as Record<string, unknown>))
  );
}

function buildCacheEnvelopeResponse<T>(data: T): Response {
  const envelope: SwrCacheEnvelope<T> = { cachedAt: Date.now(), data };
  return new Response(JSON.stringify(envelope), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `public, max-age=${SWR_STALE_MAX_SECONDS}`,
    },
  });
}

export async function getCachedJson<T>(
  env: PagesEnv,
  cacheKeyUrl: string,
  apiPath: string,
  ttlSeconds: number,
  waitUntil?: (promise: Promise<unknown>) => void
): Promise<T | null> {
  const apiBaseUrl = getApiBaseUrl(env);
  if (!apiBaseUrl || !apiPath.startsWith('/')) {
    return null;
  }

  const edgeCache = typeof caches !== 'undefined' ? caches.default : undefined;
  let cacheKeyRequest: Request | null = null;

  if (edgeCache) {
    try {
      cacheKeyRequest = new Request(cacheKeyUrl, { method: 'GET' });
      const cached = await edgeCache.match(cacheKeyRequest);
      if (cached && cached.ok) {
        const parsed = (await cached.json()) as unknown;
        if (isSwrCacheEnvelope<T>(parsed)) {
          const ageSeconds = Math.max(0, (Date.now() - parsed.cachedAt) / 1000);
          if (ageSeconds <= ttlSeconds) {
            return parsed.data;
          }

          if (ageSeconds <= SWR_STALE_MAX_SECONDS) {
            const refreshPromise = (async () => {
              const fresh = await fetchShopPublicJson<T>(env, apiPath, EDGE_FETCH_TIMEOUT_MS);
              if (!fresh || !edgeCache || !cacheKeyRequest || ttlSeconds <= 0) {
                return;
              }
              await edgeCache.put(cacheKeyRequest, buildCacheEnvelopeResponse(fresh));
            })().catch(() => {});

            if (waitUntil) {
              waitUntil(refreshPromise);
            }

            return parsed.data;
          }
        } else if (parsed && typeof parsed === 'object') {
          const refreshPromise = (async () => {
            const fresh = await fetchShopPublicJson<T>(env, apiPath, EDGE_FETCH_TIMEOUT_MS);
            if (!fresh || !edgeCache || !cacheKeyRequest || ttlSeconds <= 0) {
              return;
            }
            await edgeCache.put(cacheKeyRequest, buildCacheEnvelopeResponse(fresh));
          })().catch(() => {});

          if (waitUntil) {
            waitUntil(refreshPromise);
          }

          return parsed as T;
        }
      }
    } catch {
      // Fall through to live fetch on cache read error
    }
  }

  const fresh = await fetchShopPublicJson<T>(env, apiPath, EDGE_FETCH_TIMEOUT_MS);
  if (!fresh) {
    return null;
  }

  if (edgeCache && cacheKeyRequest && ttlSeconds > 0) {
    try {
      const putPromise = edgeCache.put(cacheKeyRequest, buildCacheEnvelopeResponse(fresh)).catch(() => {});
      if (waitUntil) {
        waitUntil(putPromise);
      } else {
        await putPromise;
      }
    } catch {
      // Ignore cache put errors cleanly
    }
  }

  return fresh;
}

function resolveBrandName(siteConfigs?: EdgeSiteConfigs): string {
  const configuredBrand = siteConfigs?.page_titles?.brand_name?.trim();
  if (configuredBrand) return configuredBrand;
  const footerBrandAlt = siteConfigs?.footer_brand?.logo_alt?.trim();
  if (footerBrandAlt) return footerBrandAlt;
  return 'Huy Tutor';
}

function formatDocumentTitle(brand: string, pageName?: string | null): string {
  const cleanBrand = (brand || '').trim();
  const cleanPage = (pageName || '').trim();
  if (cleanBrand && cleanPage) return `${cleanBrand} | ${cleanPage}`;
  if (cleanPage) return cleanPage;
  if (cleanBrand) return cleanBrand;
  return DEFAULT_FALLBACK_TITLE;
}

function resolveMenuTitleByPath(menus: EdgeMenuItem[], targetPath: string): string {
  const normalizedTarget = normalizeCanonicalPath(targetPath);
  for (const menu of menus) {
    if (menu?.is_active === false) continue;
    if (menu?.slug && normalizeCanonicalPath(menu.slug) === normalizedTarget && menu.title?.trim()) {
      return menu.title.trim();
    }
  }
  for (const menu of menus) {
    if (menu?.is_active === false || !Array.isArray(menu.children)) continue;
    for (const child of menu.children) {
      if (child?.is_active === false) continue;
      if (child?.url && normalizeCanonicalPath(child.url) === normalizedTarget && child.label?.trim()) {
        return child.label.trim();
      }
    }
  }
  return '';
}

function resolveCustomRouteTitle(siteConfigs: EdgeSiteConfigs | undefined, pathname: string): string {
  const list = siteConfigs?.page_titles?.custom_routes;
  if (!Array.isArray(list)) return '';
  const target = normalizeCanonicalPath(pathname);
  const found = list.find(
    (item) => item?.path?.trim() && item?.title?.trim() && normalizeCanonicalPath(item.path) === target
  );
  return found?.title?.trim() || '';
}

function formatVndPrice(price: number | string): string {
  const num = Number(price);
  if (!Number.isFinite(num) || num <= 0) return '0đ';
  return `${Math.round(num).toLocaleString('vi-VN')}đ`;
}

function safeDecodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

function buildOrganizationSchema(origin: string, brandName: string, siteConfigs?: EdgeSiteConfigs): Record<string, unknown> {
  const logoUrl = resolveAbsoluteUrl(siteConfigs?.footer_brand?.logo_url, origin) || `${origin}/logo.png`;
  const slogan = siteConfigs?.footer_brand?.slogan?.trim() || '';

  const socialLinks = Array.isArray(siteConfigs?.footer_social_links)
    ? siteConfigs.footer_social_links
        .filter((s) => s && s.is_active !== false && s.url && /^https?:\/\//i.test(s.url.trim()))
        .map((s) => s.url!.trim())
    : [];

  let email = '';
  let telephone = '';
  let streetAddress = '';

  const sections = Array.isArray(siteConfigs?.footer_info_sections)
    ? siteConfigs.footer_info_sections
    : [];

  for (const sec of sections) {
    const items = Array.isArray(sec?.items) ? sec.items : [];
    for (const item of items) {
      const rawText = stripHtmlToText(item?.text || '');
      const rawUrl = (item?.url || '').trim();

      if (!email) {
        if (rawUrl.toLowerCase().startsWith('mailto:')) {
          email = rawUrl.slice(7).trim();
        } else {
          const emailMatch = rawText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
          if (emailMatch) email = emailMatch[0];
        }
      }

      if (!telephone) {
        if (rawUrl.toLowerCase().startsWith('tel:')) {
          telephone = rawUrl.slice(4).trim();
        } else if (/hotline|sđt|điện thoại|zalo|liên hệ/i.test(rawText)) {
          const phoneMatch = rawText.match(/(?:\+84|0)[0-9.\s-]{8,13}/);
          if (phoneMatch) telephone = phoneMatch[0].replace(/\s+/g, '');
        }
      }

      if (!streetAddress && /địa chỉ|trụ sở|cơ sở|văn phòng|address/i.test(rawText)) {
        const cleanedAddress = rawText.replace(/^(địa chỉ|trụ sở|cơ sở|văn phòng|address)\s*[:\-–]?\s*/i, '').trim();
        if (cleanedAddress) streetAddress = cleanedAddress;
      }
    }
  }

  const org: Record<string, unknown> = {
    '@type': ['Organization', 'EducationalOrganization', 'LocalBusiness'],
    '@id': `${origin}/#organization`,
    name: brandName,
    url: origin,
    logo: {
      '@type': 'ImageObject',
      url: logoUrl,
    },
    image: logoUrl,
  };

  if (slogan) {
    org.description = slogan;
  }
  if (socialLinks.length > 0) {
    org.sameAs = socialLinks;
  }
  if (email) {
    org.email = email;
  }
  if (telephone) {
    org.telephone = telephone;
  }
  if (streetAddress) {
    org.address = {
      '@type': 'PostalAddress',
      streetAddress,
      addressCountry: 'VN',
    };
  }

  return org;
}

function buildBreadcrumbSchema(
  items: Array<{ name: string; url: string }>
): Record<string, unknown> {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

function renderSharedHeaderHtml(brandName: string, menus: EdgeMenuItem[]): string {
  const activeMenus = (menus || [])
    .filter((m) => m && m.is_active !== false && m.title?.trim() && m.slug?.trim())
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

  const navItems = [
    `<a href="/">${escapeHtml(brandName)}</a>`,
    ...activeMenus.map((m) => {
      const href = sanitizePublicHref(m.slug);
      return `<a href="${escapeAttr(href)}">${escapeHtml(m.title!.trim())}</a>`;
    }),
  ];

  return `<header><nav aria-label="Menu chính">${navItems.join(' ')}</nav></header>`;
}

function renderSharedFooterHtml(siteConfigs?: EdgeSiteConfigs): string {
  const slogan = stripHtmlToText(siteConfigs?.footer_brand?.slogan || '');
  const sections = Array.isArray(siteConfigs?.footer_info_sections)
    ? siteConfigs.footer_info_sections
    : [];
  const policyLinks = Array.isArray(siteConfigs?.footer_policy_links)
    ? siteConfigs.footer_policy_links.filter((p) => p && p.is_active !== false && p.label?.trim())
    : [];
  const socialLinks = Array.isArray(siteConfigs?.footer_social_links)
    ? siteConfigs.footer_social_links.filter((s) => s && s.is_active !== false && s.url?.trim())
    : [];

  const parts: string[] = [];
  if (slogan) {
    parts.push(`<p>${escapeHtml(slogan)}</p>`);
  }

  for (const sec of sections) {
    const secParts: string[] = [];
    if (sec?.header?.trim()) {
      secParts.push(`<p><strong>${escapeHtml(sec.header.trim())}</strong></p>`);
    }
    const items = Array.isArray(sec?.items) ? sec.items : [];
    for (const item of items) {
      const txt = stripHtmlToText(item?.text || '');
      if (!txt) continue;
      if (item?.url?.trim()) {
        secParts.push(`<p><a href="${escapeAttr(sanitizePublicHref(item.url))}">${escapeHtml(txt)}</a></p>`);
      } else {
        secParts.push(`<p>${escapeHtml(txt)}</p>`);
      }
    }
    if (secParts.length > 0) {
      parts.push(`<section>${secParts.join('')}</section>`);
    }
  }

  if (policyLinks.length > 0) {
    const linksHtml = policyLinks
      .map((p) => `<a href="${escapeAttr(sanitizePublicHref(p.url))}">${escapeHtml(p.label!.trim())}</a>`)
      .join(' ');
    parts.push(`<nav aria-label="Chính sách">${linksHtml}</nav>`);
  }

  if (socialLinks.length > 0) {
    const linksHtml = socialLinks
      .map(
        (s) =>
          `<a href="${escapeAttr(sanitizePublicHref(s.url))}">${escapeHtml((s.label || s.platform || 'Social').trim())}</a>`
      )
      .join(' ');
    parts.push(`<nav aria-label="Mạng xã hội">${linksHtml}</nav>`);
  }

  return parts.length > 0 ? `<footer>${parts.join('')}</footer>` : '';
}

function asString(val: unknown): string {
  return typeof val === 'string' ? val : '';
}

function isFreeProduct(product: PublicProduct): boolean {
  return product.is_free === true || norm(product.category_slug) === 'gifts';
}

function getValidOfferFormats(product: PublicProduct) {
  const free = isFreeProduct(product);
  const activeFormats = Array.isArray(product.formats)
    ? product.formats.filter((f) => f && f.is_active !== false)
    : [];
  return activeFormats.filter((f) => {
    const num = Number(f.price);
    if (!Number.isFinite(num)) return false;
    return free ? num >= 0 : num > 0;
  });
}

function renderSpecLi(spec: { label?: unknown; val?: unknown } | null | undefined): string {
  if (!spec) return '';
  const label = stripHtmlToText(typeof spec.label === 'string' ? spec.label : String(spec.label ?? ''));
  const val = stripHtmlToText(typeof spec.val === 'string' ? spec.val : String(spec.val ?? ''));
  if (label && val) {
    return `<li><strong>${escapeHtml(label)}:</strong> ${escapeHtml(val)}</li>`;
  }
  if (label) {
    return `<li>${escapeHtml(label)}</li>`;
  }
  if (val) {
    return `<li>${escapeHtml(val)}</li>`;
  }
  return '';
}

function renderProductArticleHtml(
  product: PublicProduct,
  overrides?: { title?: string; description?: string; href?: string }
): string {
  const categorySlug = (product.category_slug || 'high-school').replace(/^\/+|\/+$/g, '');
  const href = overrides?.href
    ? sanitizePublicHref(overrides.href)
    : `/${encodeURIComponent(categorySlug)}/${encodeURIComponent(product.slug)}`;
  const validFormats = getValidOfferFormats(product);

  const formatLabels = validFormats.map(
    (f) => `${String(f.format_code || '')}: ${formatVndPrice(f.price)}`
  );

  const displayTitle = stripHtmlToText(overrides?.title || product.title) || product.title;
  const displayDesc = stripHtmlToText(overrides?.description || product.short_desc || '');

  const parts = [
    `<h3><a href="${escapeAttr(href)}">${escapeHtml(displayTitle)}</a></h3>`,
  ];
  if (displayDesc) {
    parts.push(`<p>${escapeHtml(displayDesc)}</p>`);
  }
  if (formatLabels.length > 0) {
    parts.push(`<p>Định dạng: ${escapeHtml(formatLabels.join(', '))}</p>`);
  }
  return `<article>${parts.join('')}</article>`;
}

function matchProductForSectionItem(
  allProducts: PublicProduct[],
  item: { product_id?: unknown; id?: unknown; display_title?: unknown; target_url?: unknown }
): PublicProduct | undefined {
  const prodId = asString(item.product_id);
  const itemId = asString(item.id);
  const displayTitle = norm(item.display_title);
  const lastSeg = getLastPathSegment(item.target_url);

  return allProducts.find((p) => {
    if (!p) return false;
    const pSlug = norm(p.slug);
    const pTitle = norm(p.title);
    return Boolean(
      (prodId && (p.id === prodId || p.slug === prodId)) ||
        (itemId && (p.id === itemId || p.slug === itemId || `card_${p.id}` === itemId)) ||
        (displayTitle && pTitle && pTitle === displayTitle) ||
        (lastSeg && pSlug && lastSeg === pSlug)
    );
  });
}

function renderCategoryOtherNavHtml(
  categories: PublicCategory[],
  currentSlug: string
): string {
  const links: string[] = [];
  const seen = new Set<string>();
  const normCurrent = norm(currentSlug);

  for (const cat of categories) {
    if (!cat || cat.is_active === false || !cat.slug) continue;
    const slug = cat.slug.replace(/^\/+|\/+$/g, '');
    if (!slug || norm(slug) === normCurrent) continue;
    const pathKey = `/${norm(slug)}`;
    if (seen.has(pathKey)) continue;
    seen.add(pathKey);
    links.push(
      `<a href="/${escapeAttr(encodeURIComponent(slug))}">${escapeHtml(stripHtmlToText(cat.name) || slug)}</a>`
    );
  }

  if (!seen.has('/combo-thpt') && normCurrent !== 'combo-thpt') {
    seen.add('/combo-thpt');
    links.push('<a href="/combo-thpt">Combo THPT</a>');
  }
  if (!seen.has('/flashcard') && normCurrent !== 'flashcard') {
    seen.add('/flashcard');
    links.push('<a href="/flashcard">Flashcard</a>');
  }

  return links.length > 0 ? `<nav aria-label="Danh mục khác">${links.join(' ')}</nav>` : '';
}

function renderCategoryMainHtml(
  matchedCat: PublicCategory,
  catProducts: PublicProduct[],
  allProducts: PublicProduct[],
  categories: PublicCategory[]
): string {
  const blocks = (Array.isArray(matchedCat.blocks) ? matchedCat.blocks : [])
    .filter((b) => b && b.is_active !== false)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

  const mainParts: string[] = [];
  let hasH1 = false;
  let renderedSectionArticles = false;

  if (blocks.length > 0) {
    for (const block of blocks) {
      const cfg = (block.config || {}) as Record<string, unknown>;
      if (cfg.is_active === false) continue;

      if (block.type === 'category_hero') {
        const heroParts: string[] = [];
        const hTitle = stripHtmlToText(asString(cfg.title)) || stripHtmlToText(matchedCat.name);
        const hSub = stripHtmlToText(asString(cfg.subtitle));
        if (hTitle) {
          heroParts.push(`<h1>${escapeHtml(hTitle)}</h1>`);
          hasH1 = true;
        }
        if (hSub) {
          heroParts.push(`<p>${escapeHtml(hSub)}</p>`);
        }
        if (cfg.anchor_mode === 'manual' && Array.isArray(cfg.custom_anchors)) {
          const anchorLinks = (cfg.custom_anchors as Array<Record<string, unknown>>)
            .filter((a) => a && stripHtmlToText(asString(a.label)))
            .map((a) => {
              const label = stripHtmlToText(asString(a.label));
              const href = sanitizePublicHref(asString(a.target_url));
              return `<a href="${escapeAttr(href)}">${escapeHtml(label)}</a>`;
            });
          if (anchorLinks.length > 0) {
            heroParts.push(`<nav aria-label="Mục lục">${anchorLinks.join(' ')}</nav>`);
          }
        }
        if (heroParts.length > 0) {
          mainParts.push(`<section>${heroParts.join('')}</section>`);
        }
      } else if (block.type === 'category_section') {
        const secTitle = stripHtmlToText(asString(cfg.title));
        const articles: string[] = [];

        if (cfg.mode === 'auto_sub_section' && asString(cfg.sub_section_filter).trim()) {
          const subFilter = norm(cfg.sub_section_filter);
          const matched = catProducts.filter((p) => norm(p.sub_section) === subFilter);
          for (const p of matched) {
            articles.push(renderProductArticleHtml(p));
          }
        } else if (Array.isArray(cfg.items)) {
          for (const rawItem of cfg.items as Array<Record<string, unknown>>) {
            if (!rawItem || rawItem.is_active === false) continue;
            const matchedProd = matchProductForSectionItem(
              catProducts.length > 0 ? [...catProducts, ...allProducts] : allProducts,
              rawItem
            );
            const itemTitle = stripHtmlToText(
              asString(rawItem.display_title) || asString(rawItem.title)
            );
            const itemTag = stripHtmlToText(asString(rawItem.tag_text));
            if (matchedProd) {
              articles.push(
                renderProductArticleHtml(matchedProd, {
                  title: itemTitle || undefined,
                  description: matchedProd.short_desc || itemTag || undefined,
                })
              );
            } else if (itemTitle) {
              const href = sanitizePublicHref(asString(rawItem.target_url));
              const descHtml = itemTag ? `<p>${escapeHtml(itemTag)}</p>` : '';
              articles.push(
                `<article><h3><a href="${escapeAttr(href)}">${escapeHtml(itemTitle)}</a></h3>${descHtml}</article>`
              );
            }
          }
        }

        if (articles.length > 0) {
          renderedSectionArticles = true;
          const headingHtml = secTitle ? `<h2>${escapeHtml(secTitle)}</h2>` : '';
          mainParts.push(`<section>${headingHtml}${articles.join('')}</section>`);
        }
      } else if (block.type === 'category_notice') {
        const nTitle = stripHtmlToText(asString(cfg.title));
        const nContent = stripHtmlToText(asString(cfg.content));
        if (nTitle || nContent) {
          mainParts.push(
            `<section>${nTitle ? `<h3>${escapeHtml(nTitle)}</h3>` : ''}${
              nContent ? `<p>${escapeHtml(nContent)}</p>` : ''
            }</section>`
          );
        }
      } else if (block.type === 'category_banner') {
        const bLabel = stripHtmlToText(asString(cfg.header_label));
        const bLink = asString(cfg.link_url).trim();
        if (bLabel) {
          mainParts.push(
            `<section><h2>${
              bLink
                ? `<a href="${escapeAttr(sanitizePublicHref(bLink))}">${escapeHtml(bLabel)}</a>`
                : escapeHtml(bLabel)
            }</h2></section>`
          );
        }
      } else if (block.type === 'gift_hero_anchors') {
        const gTitle = stripHtmlToText(asString(cfg.title));
        const gSub = stripHtmlToText(asString(cfg.subtitle));
        const anchors = Array.isArray(cfg.anchors)
          ? (cfg.anchors as Array<Record<string, unknown>>)
              .filter((a) => a && stripHtmlToText(asString(a.label)))
              .map((a) => {
                const label = stripHtmlToText(asString(a.label));
                const href = sanitizePublicHref(asString(a.target_url));
                return `<a href="${escapeAttr(href)}">${escapeHtml(label)}</a>`;
              })
          : [];
        const parts: string[] = [];
        if (gTitle) {
          parts.push(`<h1>${escapeHtml(gTitle)}</h1>`);
          hasH1 = true;
        }
        if (gSub) {
          parts.push(`<p>${escapeHtml(gSub)}</p>`);
        }
        if (anchors.length > 0) {
          parts.push(`<nav aria-label="Nhóm quà tặng">${anchors.join(' ')}</nav>`);
        }
        if (parts.length > 0) {
          mainParts.push(`<section>${parts.join('')}</section>`);
        }
      } else if (block.type === 'gift_donate_cta') {
        const pText = stripHtmlToText(asString(cfg.prompt_text));
        const bText = stripHtmlToText(asString(cfg.button_text));
        const tUrl = sanitizePublicHref(asString(cfg.target_url) || '/donate');
        if (pText || bText) {
          mainParts.push(
            `<section>${pText ? `<p>${escapeHtml(pText)}</p>` : ''}${
              bText ? `<p><a href="${escapeAttr(tUrl)}">${escapeHtml(bText)}</a></p>` : ''
            }</section>`
          );
        }
      }
    }
  }

  if (!hasH1) {
    const fallbackIntro: string[] = [`<h1>${escapeHtml(stripHtmlToText(matchedCat.name) || matchedCat.name)}</h1>`];
    if (matchedCat.description) {
      fallbackIntro.push(`<p>${escapeHtml(stripHtmlToText(matchedCat.description))}</p>`);
    }
    mainParts.unshift(`<section>${fallbackIntro.join('')}</section>`);
  }

  if (!renderedSectionArticles && catProducts.length > 0) {
    mainParts.push(`<section>${catProducts.map((p) => renderProductArticleHtml(p)).join('')}</section>`);
  }

  const otherCatsNav = renderCategoryOtherNavHtml(categories, matchedCat.slug);
  if (otherCatsNav) {
    mainParts.push(otherCatsNav);
  }

  return `<main>${mainParts.join('')}</main>`;
}

function renderHomepageBannerHtml(cfg: Record<string, unknown> | undefined): string {
  if (!cfg || cfg.is_active === false) return '';
  if (cfg.mode === 'custom_html') {
    const customText = stripHtmlToText(asString(cfg.custom_html));
    return customText ? `<section><p>${escapeHtml(customText)}</p></section>` : '';
  }

  const parts: string[] = [];
  const headerLabel = stripHtmlToText(asString(cfg.header_label));
  const tag = stripHtmlToText(asString(cfg.tag));
  const title = stripHtmlToText(asString(cfg.title));
  const subtitle = stripHtmlToText(asString(cfg.subtitle));
  const badge = stripHtmlToText(asString(cfg.cta_badge) || asString(cfg.badge_text));
  const linkUrl = asString(cfg.link_url).trim();
  const books = Array.isArray(cfg.books)
    ? (cfg.books as Array<Record<string, unknown>>)
        .map((b) => stripHtmlToText(asString(b?.title)))
        .filter(Boolean)
    : [];

  if (headerLabel) parts.push(`<h2>${escapeHtml(headerLabel)}</h2>`);
  if (tag) parts.push(`<p>${escapeHtml(tag)}</p>`);
  if (title) {
    parts.push(
      linkUrl
        ? `<p><a href="${escapeAttr(sanitizePublicHref(linkUrl))}"><strong>${escapeHtml(title)}</strong></a></p>`
        : `<p><strong>${escapeHtml(title)}</strong></p>`
    );
  }
  if (subtitle) parts.push(`<p>${escapeHtml(subtitle)}</p>`);
  if (badge) parts.push(`<p>${escapeHtml(badge)}</p>`);
  if (books.length > 0) {
    parts.push(`<ul>${books.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`);
  }

  if (parts.length === 0 && linkUrl) {
    const imgUrl = asString(cfg.image_url) || asString(cfg.custom_image_url);
    if (imgUrl.trim()) {
      parts.push(
        `<p><a href="${escapeAttr(sanitizePublicHref(linkUrl))}">${escapeHtml(headerLabel || title || 'Xem chi tiết')}</a></p>`
      );
    }
  }

  return parts.length > 0 ? `<section>${parts.join('')}</section>` : '';
}

function extractBlogBodyHtml(rawHtml: string): string {
  if (!rawHtml) return '';
  const cleaned = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  const blocks: string[] = [];
  const blockRegex = /<(h2|h3|h4|p|li|blockquote)[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = blockRegex.exec(cleaned)) !== null && blocks.length < 40) {
    const tag = match[1].toLowerCase();
    const text = stripHtmlToText(match[2]);
    if (!text) continue;
    const safeTag = tag === 'li' ? 'p' : tag;
    blocks.push(`<${safeTag}>${escapeHtml(text)}</${safeTag}>`);
  }

  if (blocks.length > 0) {
    return blocks.join('');
  }

  const plain = stripHtmlToText(cleaned);
  return plain ? `<p>${escapeHtml(plain.slice(0, 3000))}</p>` : '';
}

function extractCustomPageTextHtml(page: EdgeCustomPage): string {
  const blocks = Array.isArray(page.blocks) ? page.blocks : [];
  const parts: string[] = [];
  for (const block of blocks) {
    if (!block || block.is_active === false) continue;
    if (block.title?.trim()) {
      parts.push(`<h2>${escapeHtml(stripHtmlToText(block.title))}</h2>`);
    }
    if (block.subtitle?.trim()) {
      parts.push(`<p>${escapeHtml(stripHtmlToText(block.subtitle))}</p>`);
    }
    if (block.content?.trim()) {
      parts.push(`<p>${escapeHtml(stripHtmlToText(block.content))}</p>`);
    }
    if (Array.isArray(block.items)) {
      for (const item of block.items) {
        const line = [stripHtmlToText(item?.title || ''), stripHtmlToText(item?.desc || '')]
          .filter(Boolean)
          .join(': ');
        if (line) parts.push(`<p>${escapeHtml(line)}</p>`);
      }
    }
  }
  return parts.join('');
}

export async function resolveRouteSeoData(
  pathname: string,
  origin: string,
  env: PagesEnv,
  waitUntil?: (promise: Promise<unknown>) => void
): Promise<RouteSeoData> {
  const normalizedPath = normalizeCanonicalPath(pathname);
  let canonicalUrl = `${origin}${normalizedPath}`;

  const init = await getCachedJson<EdgeCatalogInitResponse>(
    env,
    `${origin}/__edge-cache/api/catalog/init`,
    '/api/catalog/init',
    CATALOG_CACHE_TTL_SECONDS,
    waitUntil
  );

  const siteConfigs = init?.siteConfigs;
  const menus = Array.isArray(init?.menus) ? init.menus : [];
  const categories = (Array.isArray(init?.categories) ? init.categories : []).filter(
    (c) => c && c.is_active !== false
  );
  const products = (Array.isArray(init?.products) ? init.products : []).filter(
    (p) => p && p.is_active !== false
  );
  const customPages = (Array.isArray(init?.customPages) ? init.customPages : []).filter(
    (p) => p && p.is_active !== false
  );
  const comboRules = (Array.isArray(init?.comboRules) ? init.comboRules : []).filter(
    (r) => r && r.is_active !== false
  );

  const brandName = resolveBrandName(siteConfigs);
  const fallbackLogo =
    resolveAbsoluteUrl(siteConfigs?.footer_brand?.logo_url, origin) || `${origin}/logo.png`;
  const siteSlogan = stripHtmlToText(siteConfigs?.footer_brand?.slogan || '');

  const orgSchema = buildOrganizationSchema(origin, brandName, siteConfigs);
  const websiteSchema: Record<string, unknown> = {
    '@type': 'WebSite',
    '@id': `${origin}/#website`,
    url: origin,
    name: brandName,
    publisher: { '@id': `${origin}/#organization` },
  };
  const graph: Record<string, unknown>[] = [orgSchema, websiteSchema];

  const headerHtml = renderSharedHeaderHtml(brandName, menus);
  const footerHtml = renderSharedFooterHtml(siteConfigs);

  const customRouteTitle = resolveCustomRouteTitle(siteConfigs, normalizedPath);
  const rawSegments = normalizedPath === '/' ? [] : normalizedPath.slice(1).split('/').filter(Boolean);
  const segments: string[] = [];
  for (const seg of rawSegments) {
    const decoded = safeDecodeSegment(seg);
    if (decoded === null) {
      return {
        title: formatDocumentTitle(brandName, siteConfigs?.page_titles?.home),
        description: truncateDescription(siteSlogan || DEFAULT_FALLBACK_DESC),
        canonicalUrl,
        ogType: 'website',
        ogImage: fallbackLogo,
        siteName: brandName,
        jsonLdScript: serializeJsonLd({ '@context': 'https://schema.org', '@graph': graph }),
        rootHtml: `${headerHtml}<main><h1>${escapeHtml(brandName)}</h1></main>${footerHtml}`,
      };
    }
    segments.push(decoded);
  }

  let title = formatDocumentTitle(brandName, customRouteTitle || siteConfigs?.page_titles?.home);
  let description = truncateDescription(siteSlogan, 120, 158, DEFAULT_FALLBACK_DESC);
  let ogType: 'website' | 'product' | 'article' = 'website';
  let ogImage = fallbackLogo;
  let mainHtml = '';

  // 1. Homepage (/ or /home)
  if (normalizedPath === '/') {
    let blocks: PublicBlockItem[] = Array.isArray(siteConfigs?.homepage_blocks)
      ? siteConfigs.homepage_blocks
      : [];

    if (blocks.length === 0) {
      const fallbackBlocks: PublicBlockItem[] = [];
      if (siteConfigs?.homepage_hero) {
        fallbackBlocks.push({
          id: 'hero_auto',
          type: 'hero',
          is_active: siteConfigs.homepage_hero.is_active !== false,
          sort_order: 1,
          config: siteConfigs.homepage_hero as Record<string, unknown>,
        });
      }
      if (siteConfigs?.homepage_top_banner) {
        fallbackBlocks.push({
          id: 'top_banner_auto',
          type: 'top_banner',
          is_active: siteConfigs.homepage_top_banner.is_active !== false,
          sort_order: 2,
          config: siteConfigs.homepage_top_banner as Record<string, unknown>,
        });
      }
      if (siteConfigs?.homepage_categories_grid) {
        fallbackBlocks.push({
          id: 'categories_auto',
          type: 'categories_grid',
          is_active: siteConfigs.homepage_categories_grid.is_active !== false,
          sort_order: 3,
          config: siteConfigs.homepage_categories_grid as Record<string, unknown>,
        });
      }
      if (siteConfigs?.homepage_section_groups) {
        fallbackBlocks.push({
          id: 'sections_auto',
          type: 'section_groups',
          is_active: siteConfigs.homepage_section_groups.is_active !== false,
          sort_order: 4,
          config: siteConfigs.homepage_section_groups as Record<string, unknown>,
        });
      }
      if (siteConfigs?.homepage_notice_text) {
        fallbackBlocks.push({
          id: 'notice_auto',
          type: 'notice_text',
          is_active: siteConfigs.homepage_notice_text.is_active !== false,
          sort_order: 5,
          config: siteConfigs.homepage_notice_text as Record<string, unknown>,
        });
      }
      if (siteConfigs?.homepage_bottom_banner) {
        fallbackBlocks.push({
          id: 'bottom_banner_auto',
          type: 'bottom_banner',
          is_active: siteConfigs.homepage_bottom_banner.is_active !== false,
          sort_order: 6,
          config: siteConfigs.homepage_bottom_banner as Record<string, unknown>,
        });
      }
      blocks = fallbackBlocks;
    }

    const activeBlocks = [...blocks]
      .filter((b) => b && b.is_active !== false)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

    const activeHeroBlock = activeBlocks.find((b) => b.type === 'hero');
    const heroConfig = (activeHeroBlock?.config || siteConfigs?.homepage_hero) as
      | EdgeSiteConfigs['homepage_hero']
      | undefined;

    const heroImg = resolveAbsoluteUrl(
      heroConfig?.custom_image_url || heroConfig?.image_url,
      origin
    );
    if (heroImg) {
      ogImage = heroImg;
    }

    const heroSubtitle = stripHtmlToText(heroConfig?.subtitle || '');
    const heroTitle = stripHtmlToText(heroConfig?.title || '');
    const heroBullets = Array.isArray(heroConfig?.bullets)
      ? heroConfig.bullets.map((b) => stripHtmlToText(b)).filter(Boolean)
      : [];

    const descSeed = [heroSubtitle, heroTitle, ...heroBullets].filter(Boolean).join(' — ');
    description = truncateDescription(descSeed, 120, 158, siteSlogan || DEFAULT_FALLBACK_DESC);

    const mainParts: string[] = [];
    let hasH1 = false;
    let hasCategoriesNav = false;
    let hasSections = false;

    for (const block of activeBlocks) {
      const cfg = (block.config || {}) as Record<string, unknown>;
      if (cfg.is_active === false) continue;

      if (block.type === 'hero') {
        if (cfg.mode === 'custom_html') {
          const customTxt = stripHtmlToText(asString(cfg.custom_html));
          if (customTxt) {
            mainParts.push(`<section><h1>${escapeHtml(brandName)}</h1><p>${escapeHtml(customTxt)}</p></section>`);
            hasH1 = true;
          }
          continue;
        }
        const bSubtitle = stripHtmlToText(asString(cfg.subtitle));
        const bTitle = stripHtmlToText(asString(cfg.title));
        const bBullets = Array.isArray(cfg.bullets)
          ? (cfg.bullets as unknown[]).map((b) => stripHtmlToText(String(b ?? ''))).filter(Boolean)
          : [];
        if (bTitle || bSubtitle || bBullets.length > 0) {
          const heroInner: string[] = [];
          if (bSubtitle) heroInner.push(`<p>${escapeHtml(bSubtitle)}</p>`);
          if (bTitle) {
            heroInner.push(`<h1>${escapeHtml(bTitle)}</h1>`);
            hasH1 = true;
          }
          if (bBullets.length > 0) {
            heroInner.push(
              `<ul>${bBullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`
            );
          }
          mainParts.push(`<section>${heroInner.join('')}</section>`);
        }
      } else if (block.type === 'top_banner' || block.type === 'bottom_banner') {
        const bannerHtml = renderHomepageBannerHtml(cfg);
        if (bannerHtml) {
          mainParts.push(bannerHtml);
        }
      } else if (block.type === 'categories_grid') {
        const gridItems = Array.isArray(cfg.items)
          ? (cfg.items as Array<Record<string, unknown>>).filter(
              (it) => it && it.is_active !== false && stripHtmlToText(asString(it.label))
            )
          : [];
        const gridTitle = stripHtmlToText(asString(cfg.title));
        if (gridItems.length > 0) {
          const links = gridItems
            .map((it) => {
              const label = stripHtmlToText(asString(it.label));
              const href = sanitizePublicHref(asString(it.to) || asString(it.category_slug));
              return `<a href="${escapeAttr(href)}">${escapeHtml(label)}</a>`;
            })
            .join(' ');
          mainParts.push(
            `<section>${gridTitle ? `<h2>${escapeHtml(gridTitle)}</h2>` : ''}<nav aria-label="Danh mục">${links}</nav></section>`
          );
          hasCategoriesNav = true;
        }
      } else if (block.type === 'section_groups') {
        const sections = Array.isArray(cfg.sections)
          ? (cfg.sections as Array<Record<string, unknown>>).filter(
              (s) => s && s.is_active !== false
            )
          : [];
        for (const sec of sections) {
          const secItems = Array.isArray(sec.items)
            ? (sec.items as Array<Record<string, unknown>>).filter(
                (it) => it && it.is_active !== false
              )
            : [];
          const articles: string[] = [];
          for (const item of secItems) {
            const matchedProd = matchProductForSectionItem(products, item);
            const itemTitle = stripHtmlToText(asString(item.display_title));
            if (matchedProd) {
              articles.push(
                renderProductArticleHtml(matchedProd, {
                  title: itemTitle || undefined,
                })
              );
            } else if (itemTitle) {
              const href = sanitizePublicHref(asString(item.target_url));
              articles.push(
                `<article><h3><a href="${escapeAttr(href)}">${escapeHtml(itemTitle)}</a></h3></article>`
              );
            }
          }
          if (articles.length > 0) {
            hasSections = true;
            const secTitle = stripHtmlToText(asString(sec.title));
            mainParts.push(
              `<section>${secTitle ? `<h2>${escapeHtml(secTitle)}</h2>` : ''}${articles.join('')}</section>`
            );
          }
        }
      } else if (block.type === 'notice_text') {
        const noticeText = stripHtmlToText(asString(cfg.text));
        const ctaText = stripHtmlToText(asString(cfg.cta_button_text));
        const ctaLink = sanitizePublicHref(asString(cfg.cta_button_link));
        if (noticeText || ctaText) {
          mainParts.push(
            `<section>${noticeText ? `<p>${escapeHtml(noticeText)}</p>` : ''}${
              ctaText ? `<p><a href="${escapeAttr(ctaLink)}">${escapeHtml(ctaText)}</a></p>` : ''
            }</section>`
          );
        }
      } else if (block.type === 'custom_html') {
        const customText = stripHtmlToText(asString(cfg.html) || asString(cfg.custom_html));
        if (customText) {
          mainParts.push(`<section><p>${escapeHtml(customText)}</p></section>`);
        }
      }
    }

    if (!hasH1) {
      mainParts.unshift(`<section><h1>${escapeHtml(brandName)}</h1></section>`);
    }

    if (!hasCategoriesNav && categories.length > 0) {
      const catLinks = categories
        .map(
          (cat) =>
            `<a href="/${escapeAttr(encodeURIComponent(cat.slug))}">${escapeHtml(stripHtmlToText(cat.name) || cat.name)}</a>`
        )
        .join(' ');
      mainParts.push(`<nav aria-label="Danh mục">${catLinks}</nav>`);
    }

    if (!hasSections && products.length > 0) {
      const articles = products.slice(0, 12).map((p) => renderProductArticleHtml(p)).join('');
      mainParts.push(`<section><h2>Tài liệu nổi bật</h2>${articles}</section>`);
    }

    mainHtml = `<main>${mainParts.join('')}</main>`;
  }
  // 2. Blog index (/blog)
  else if (normalizedPath === '/blog') {
    const blogLabel =
      customRouteTitle ||
      resolveMenuTitleByPath(menus, '/blog') ||
      siteConfigs?.page_titles?.blog?.trim() ||
      'Blog';
    title = formatDocumentTitle(brandName, blogLabel);

    const blogRes = await getCachedJson<EdgeBlogListResponse>(
      env,
      `${origin}/__edge-cache/api/blog?limit=15&page=1`,
      '/api/blog?limit=15&page=1',
      DETAIL_CACHE_TTL_SECONDS,
      waitUntil
    );
    const posts = Array.isArray(blogRes?.posts) ? blogRes.posts : [];
    const postTitles = posts.slice(0, 3).map((p) => p.title).join(', ');
    description = truncateDescription(
      postTitles
        ? `Chuyên trang ${blogLabel} chia sẻ kiến thức và kinh nghiệm học tập: ${postTitles}`
        : `Chuyên trang chia sẻ kiến thức, phương pháp ôn thi THPT, kinh nghiệm giảng dạy và tài liệu học tập chất lượng từ ${brandName}.`,
      120,
      158,
      siteSlogan
    );

    graph.push(
      buildBreadcrumbSchema([
        { name: 'Trang chủ', url: `${origin}/` },
        { name: blogLabel, url: canonicalUrl },
      ])
    );

    const articlesHtml = posts
      .map((post) => {
        const href = `/blog/${encodeURIComponent(post.slug)}`;
        return [
          '<article>',
          `<h2><a href="${escapeAttr(href)}">${escapeHtml(post.title)}</a></h2>`,
          post.category_name ? `<p>${escapeHtml(post.category_name)}</p>` : '',
          post.excerpt ? `<p>${escapeHtml(stripHtmlToText(post.excerpt))}</p>` : '',
          '</article>',
        ].join('');
      })
      .join('');

    mainHtml = `<main><h1>${escapeHtml(blogLabel)}</h1>${articlesHtml}</main>`;
  }
  // 3. Blog detail (/blog/:slug)
  else if (segments.length === 2 && segments[0] === 'blog') {
    const slug = segments[1];
    const blogRes = await getCachedJson<EdgeBlogDetailResponse>(
      env,
      `${origin}/__edge-cache/api/blog/${encodeURIComponent(slug)}`,
      `/api/blog/${encodeURIComponent(slug)}`,
      DETAIL_CACHE_TTL_SECONDS,
      waitUntil
    );
    const post = blogRes?.post;
    if (post) {
      const blogLabel =
        resolveMenuTitleByPath(menus, '/blog') ||
        siteConfigs?.page_titles?.blog?.trim() ||
        'Blog';
      const pageName = blogLabel ? `${blogLabel} - ${post.title}` : post.title;
      title = formatDocumentTitle(brandName, pageName);
      description = truncateDescription(
        post.meta_description || post.excerpt || post.title,
        120,
        158,
        siteSlogan || brandName
      );
      ogType = 'article';
      const cover = resolveAbsoluteUrl(post.cover_image, origin);
      if (cover) ogImage = cover;

      const posting: Record<string, unknown> = {
        '@type': 'BlogPosting',
        headline: post.title,
        description,
        mainEntityOfPage: {
          '@type': 'WebPage',
          '@id': canonicalUrl,
        },
        author: {
          '@type': 'Person',
          name: post.author_name || brandName,
        },
        publisher: { '@id': `${origin}/#organization` },
      };
      if (post.published_at || post.created_at) {
        posting.datePublished = post.published_at || post.created_at;
      }
      if (post.updated_at || post.published_at) {
        posting.dateModified = post.updated_at || post.published_at;
      }
      if (cover) {
        posting.image = cover;
      }
      if (post.category_name) {
        posting.articleSection = post.category_name;
      }

      graph.push(
        posting,
        buildBreadcrumbSchema([
          { name: 'Trang chủ', url: `${origin}/` },
          { name: blogLabel, url: `${origin}/blog` },
          { name: post.title, url: canonicalUrl },
        ])
      );

      const bodyHtml = extractBlogBodyHtml(post.content_html || '');
      mainHtml = [
        '<main><article>',
        `<h1>${escapeHtml(post.title)}</h1>`,
        post.category_name ? `<p>${escapeHtml(post.category_name)}</p>` : '',
        post.published_at ? `<p>${escapeHtml(post.published_at.slice(0, 10))}</p>` : '',
        post.excerpt ? `<p>${escapeHtml(stripHtmlToText(post.excerpt))}</p>` : '',
        bodyHtml,
        '</article></main>',
      ].join('');
    }
  }
  // 4. Combo THPT (/combo-thpt)
  else if (normalizedPath === '/combo-thpt') {
    const comboTitle =
      customRouteTitle || resolveMenuTitleByPath(menus, '/combo-thpt') || 'Combo THPT';
    title = formatDocumentTitle(brandName, comboTitle);

    const comboBlocks = (Array.isArray(siteConfigs?.combo_page_blocks)
      ? siteConfigs.combo_page_blocks
      : []
    ).filter((b) => b && b.is_active !== false);

    const pkgSections: string[] = [];
    const pkgNames: string[] = [];
    for (const block of comboBlocks) {
      const cfg = (block.config || {}) as Record<string, unknown>;
      if (block.type === 'combo_packages' && Array.isArray(cfg.packages)) {
        for (const pkg of cfg.packages as Array<Record<string, unknown>>) {
          const pkgTitle = typeof pkg.title === 'string' ? pkg.title.trim() : '';
          if (!pkgTitle) continue;
          pkgNames.push(pkgTitle);
          const ids = Array.isArray(pkg.product_ids) ? (pkg.product_ids as string[]) : [];
          const itemsHtml = ids
            .map((id) => products.find((p) => p.id === id || p.slug === id))
            .filter((p): p is PublicProduct => Boolean(p))
            .map((p) => `<li>${escapeHtml(p.title)}</li>`)
            .join('');
          const pricings = Array.isArray(pkg.format_pricings)
            ? (pkg.format_pricings as Array<Record<string, unknown>>)
                .filter((fp) => fp && fp.is_enabled && Number(fp.combo_price) > 0)
                .map((fp) => `${String(fp.format_code || '')}: ${formatVndPrice(Number(fp.combo_price))}`)
            : [];
          pkgSections.push(
            [
              '<section>',
              `<h2>${escapeHtml(pkgTitle)}</h2>`,
              pricings.length > 0 ? `<p>${escapeHtml(pricings.join(' · '))}</p>` : '',
              itemsHtml ? `<ul>${itemsHtml}</ul>` : '',
              '</section>',
            ].join('')
          );
        }
      }
    }

    const rulesDesc = comboRules.map((r) => r.name).join(', ');
    description = truncateDescription(
      pkgNames.length > 0
        ? `${comboTitle}: ${pkgNames.join(', ')}`
        : rulesDesc || `${comboTitle} — Gói tài liệu luyện thi THPT ưu đãi từ ${brandName}.`,
      120,
      158,
      siteSlogan
    );

    graph.push(
      buildBreadcrumbSchema([
        { name: 'Trang chủ', url: `${origin}/` },
        { name: comboTitle, url: canonicalUrl },
      ])
    );
    mainHtml = `<main><h1>${escapeHtml(comboTitle)}</h1>${pkgSections.join('')}</main>`;
  }
  // 5. Flashcard (/flashcard, /flashcard/dang-ky, /flashcard/register)
  else if (
    normalizedPath === '/flashcard' ||
    normalizedPath === '/flashcard/dang-ky' ||
    normalizedPath === '/flashcard/register'
  ) {
    const isReg = normalizedPath !== '/flashcard';
    const fcTitle = isReg
      ? customRouteTitle || siteConfigs?.page_titles?.flashcard_register?.trim() || 'Đăng ký Flashcard'
      : customRouteTitle || resolveMenuTitleByPath(menus, '/flashcard') || 'Flashcard';
    title = formatDocumentTitle(brandName, fcTitle);

    const fcBlocks = (Array.isArray(siteConfigs?.flashcard_page_blocks)
      ? siteConfigs.flashcard_page_blocks
      : []
    ).filter((b) => b && b.is_active !== false);

    const heroCfg = fcBlocks.find((b) => b.type === 'flashcard_hero')?.config as
      | Record<string, unknown>
      | undefined;
    const featuresCfg = fcBlocks.find((b) => b.type === 'flashcard_features')?.config as
      | Record<string, unknown>
      | undefined;
    const fcHeroTitle = typeof heroCfg?.title === 'string' ? heroCfg.title.trim() : fcTitle;
    const fcSubtitle = typeof heroCfg?.subtitle === 'string' ? stripHtmlToText(heroCfg.subtitle) : '';
    const fcFeatures = Array.isArray(featuresCfg?.features)
      ? (featuresCfg.features as unknown[]).map((f) => stripHtmlToText(String(f || ''))).filter(Boolean)
      : [];

    description = truncateDescription(
      [fcHeroTitle, fcSubtitle, ...fcFeatures].filter(Boolean).join(' — '),
      120,
      158,
      siteSlogan
    );

    graph.push(
      buildBreadcrumbSchema([
        { name: 'Trang chủ', url: `${origin}/` },
        { name: fcTitle, url: canonicalUrl },
      ])
    );

    mainHtml = [
      '<main>',
      `<h1>${escapeHtml(fcHeroTitle || fcTitle)}</h1>`,
      fcSubtitle ? `<p>${escapeHtml(fcSubtitle)}</p>` : '',
      fcFeatures.length > 0
        ? `<ul>${fcFeatures.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>`
        : '',
      '</main>',
    ].join('');
  }
  // 6. Custom page (/p/:slug)
  else if (segments.length === 2 && segments[0] === 'p') {
    const slug = segments[1];
    const normSlug = norm(slug);
    const matched =
      customPages.find(
        (p) =>
          p &&
          (norm(p.slug) === normSlug ||
            (Array.isArray(p.aliases) && p.aliases.some((a) => norm(a) === normSlug)))
      ) ||
      (
        await getCachedJson<EdgePageDetailResponse>(
          env,
          `${origin}/__edge-cache/api/pages/${encodeURIComponent(slug)}`,
          `/api/pages/${encodeURIComponent(slug)}`,
          DETAIL_CACHE_TTL_SECONDS,
          waitUntil
        )
      )?.page;

    if (matched && matched.is_active !== false) {
      canonicalUrl = `${origin}/${encodeURIComponent(matched.slug)}`;
      title = formatDocumentTitle(brandName, matched.title);
      const blocksHtml = extractCustomPageTextHtml(matched);
      description = truncateDescription(
        matched.meta_description || stripHtmlToText(blocksHtml) || matched.title,
        120,
        158,
        siteSlogan
      );
      graph.push(
        buildBreadcrumbSchema([
          { name: 'Trang chủ', url: `${origin}/` },
          { name: matched.title, url: canonicalUrl },
        ])
      );
      mainHtml = [
        '<main>',
        `<h1>${escapeHtml(matched.title)}</h1>`,
        matched.meta_description ? `<p>${escapeHtml(stripHtmlToText(matched.meta_description))}</p>` : '',
        blocksHtml,
        '</main>',
      ].join('');
    }
  }
  // 7. Category route (/category/:slug)
  else if (segments.length === 2 && segments[0] === 'category') {
    const catSlug = segments[1];
    const normCatSlug = norm(catSlug);
    let matchedCat = categories.find((c) => c && norm(c.slug) === normCatSlug);
    let catProducts = products.filter((p) => p && norm(p.category_slug) === normCatSlug);

    if (!matchedCat) {
      const catRes = await getCachedJson<EdgeCategoryDetailResponse>(
        env,
        `${origin}/__edge-cache/api/catalog/categories/${encodeURIComponent(catSlug)}`,
        `/api/catalog/categories/${encodeURIComponent(catSlug)}`,
        DETAIL_CACHE_TTL_SECONDS,
        waitUntil
      );
      if (catRes?.category && catRes.category.is_active !== false) {
        matchedCat = catRes.category;
        catProducts = (catRes.products || []).filter((p) => p && p.is_active !== false);
      }
    }

    if (matchedCat) {
      const catHeroBlock = (Array.isArray(matchedCat.blocks) ? matchedCat.blocks : []).find(
        (b) => b && b.is_active !== false && b.type === 'category_hero'
      );
      const catHeroSub = stripHtmlToText(asString(catHeroBlock?.config?.subtitle));
      title = formatDocumentTitle(brandName, stripHtmlToText(matchedCat.name) || matchedCat.name);
      description = truncateDescription(
        stripHtmlToText(matchedCat.description) ||
          catHeroSub ||
          `${stripHtmlToText(matchedCat.name)}: ${catProducts.slice(0, 4).map((p) => stripHtmlToText(p.title)).join(', ')}`,
        120,
        158,
        siteSlogan
      );
      graph.push(
        buildBreadcrumbSchema([
          { name: 'Trang chủ', url: `${origin}/` },
          { name: stripHtmlToText(matchedCat.name) || matchedCat.name, url: canonicalUrl },
        ])
      );
      mainHtml = renderCategoryMainHtml(matchedCat, catProducts, products, categories);
    }
  }
  // 8. Product detail (/:categorySlug/:productSlug)
  else if (segments.length === 2) {
    const reqCategorySlug = norm(segments[0]);
    const productSlug = segments[1];
    const reqProductSlug = norm(productSlug);
    let product = products.find((p) => p && norm(p.slug) === reqProductSlug);
    if (!product) {
      const prodRes = await getCachedJson<EdgeProductDetailResponse>(
        env,
        `${origin}/__edge-cache/api/catalog/products/${encodeURIComponent(productSlug)}`,
        `/api/catalog/products/${encodeURIComponent(productSlug)}`,
        DETAIL_CACHE_TTL_SECONDS,
        waitUntil
      );
      if (prodRes?.product && prodRes.product.is_active !== false) {
        product = prodRes.product;
      }
    }

    const catMatches =
      !product?.category_slug || norm(product.category_slug) === reqCategorySlug;

    if (product && catMatches) {
      const catSlug = (product.category_slug || segments[0]).replace(/^\/+|\/+$/g, '');
      const canonicalProductUrl = `${origin}/${encodeURIComponent(catSlug)}/${encodeURIComponent(product.slug)}`;
      canonicalUrl = canonicalProductUrl;

      const sortedDetailBlocks = (Array.isArray(product.detail_blocks) ? product.detail_blocks : [])
        .filter((b) => b && b.is_active !== false)
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

      const heroBlock = sortedDetailBlocks.find(
        (b) => b.type === 'product_hero' && b.config?.is_active !== false
      );
      const heroCfg = (heroBlock?.config || {}) as Record<string, unknown>;
      const introBlock = sortedDetailBlocks.find(
        (b) => b.type === 'product_intro' && b.config?.is_active !== false
      );
      const introCfg = (introBlock?.config || {}) as Record<string, unknown>;

      const cleanTitle = stripHtmlToText(product.title) || product.title;
      const catName = stripHtmlToText(product.category_name || '') || catSlug;
      title = formatDocumentTitle(brandName, cleanTitle);

      const heroSpecs = Array.isArray(heroCfg.specs) && heroCfg.specs.length > 0
        ? (heroCfg.specs as Array<{ label?: unknown; val?: unknown }>)
        : Array.isArray(product.specs)
          ? product.specs
          : [];

      const firstIntroPara = Array.isArray(introCfg.paragraphs)
        ? (introCfg.paragraphs as unknown[])
            .map((p) => stripHtmlToText(String(p ?? '')))
            .find(Boolean) || ''
        : '';

      const introBullets = Array.isArray(introCfg.bullets)
        ? (introCfg.bullets as Array<Record<string, unknown>>)
            .map((b) => stripHtmlToText(asString(b?.text)))
            .filter(Boolean)
        : [];
      const fallbackFeatures = Array.isArray(product.features)
        ? product.features.map((f) => stripHtmlToText(String(f ?? ''))).filter(Boolean)
        : [];
      const featuresSeed = (introBullets.length > 0 ? introBullets : fallbackFeatures).join('. ');

      const specsSeed = heroSpecs
        .map((s) => {
          const l = stripHtmlToText(asString(s?.label));
          const v = stripHtmlToText(asString(s?.val));
          if (l && v) return `${l}: ${v}`;
          return l || v;
        })
        .filter(Boolean)
        .join('. ');

      const descSeed =
        stripHtmlToText(product.short_desc || '') ||
        firstIntroPara ||
        featuresSeed ||
        specsSeed ||
        `${cleanTitle} — ${catName}`;

      description = truncateDescription(descSeed, 120, 158, `${catName} — ${brandName}`);
      ogType = 'product';
      const thumb = resolveAbsoluteUrl(
        asString(heroCfg.image_url).trim() || product.thumbnail_url,
        origin
      );
      if (thumb) ogImage = thumb;

      const offerFormats = getValidOfferFormats(product);
      const offers = offerFormats.map((fmt) => ({
        '@type': 'Offer',
        name: String(fmt.format_code || ''),
        price: Number(fmt.price),
        priceCurrency: 'VND',
        availability: 'https://schema.org/InStock',
        url: canonicalUrl,
      }));

      const productSchema: Record<string, unknown> = {
        '@type': 'Product',
        name: cleanTitle,
        description,
        sku: product.code || product.slug,
        brand: {
          '@type': 'Brand',
          name: brandName,
        },
        url: canonicalUrl,
      };
      if (thumb) productSchema.image = thumb;
      if (product.category_name) productSchema.category = catName;
      if (offers.length > 0) productSchema.offers = offers;

      graph.push(
        productSchema,
        buildBreadcrumbSchema([
          { name: 'Trang chủ', url: `${origin}/` },
          { name: catName, url: `${origin}/${encodeURIComponent(catSlug)}` },
          { name: cleanTitle, url: canonicalUrl },
        ])
      );

      const formatsHtml =
        offerFormats.length > 0
          ? `<ul>${offerFormats
              .map(
                (f) =>
                  `<li>${escapeHtml(String(f.format_code || ''))}: ${escapeHtml(formatVndPrice(f.price))}</li>`
              )
              .join('')}</ul>`
          : '';

      const sameCatRelated = products
        .filter(
          (p) =>
            p &&
            p.is_active !== false &&
            norm(p.category_slug) === norm(catSlug) &&
            norm(p.slug) !== norm(product.slug)
        )
        .slice(0, 6);

      const renderAutoRelatedNav = (headingText: string, limit: number): string => {
        const items = sameCatRelated.slice(0, limit);
        if (items.length === 0) return '';
        const links = items
          .map((rel) => {
            const relCat = (rel.category_slug || catSlug).replace(/^\/+|\/+$/g, '');
            const relHref = `/${encodeURIComponent(relCat)}/${encodeURIComponent(rel.slug)}`;
            return `<li><a href="${escapeAttr(relHref)}">${escapeHtml(stripHtmlToText(rel.title) || rel.title)}</a></li>`;
          })
          .join('');
        return `<nav aria-label="Tài liệu liên quan">${
          headingText ? `<h2>${escapeHtml(headingText)}</h2>` : ''
        }<ul>${links}</ul></nav>`;
      };

      const mainParts: string[] = [
        `<nav aria-label="Breadcrumb"><a href="/">Trang chủ</a> &gt; <a href="/${escapeAttr(encodeURIComponent(catSlug))}">${escapeHtml(catName)}</a> &gt; <span>${escapeHtml(cleanTitle)}</span></nav>`,
      ];

      let renderedHero = false;
      let renderedIntro = false;
      let renderedTopics = false;
      let renderedRelated = false;

      for (const block of sortedDetailBlocks) {
        const cfg = (block.config || {}) as Record<string, unknown>;
        if (cfg.is_active === false) continue;

        if (block.type === 'product_hero') {
          const bTitle = stripHtmlToText(asString(cfg.title)) || cleanTitle;
          const bBadge = stripHtmlToText(asString(cfg.badge_text)) || stripHtmlToText(product.badge_text);
          const bImg = resolveAbsoluteUrl(asString(cfg.image_url).trim() || product.thumbnail_url, origin);
          const bSpecs = Array.isArray(cfg.specs) && cfg.specs.length > 0
            ? (cfg.specs as Array<{ label?: unknown; val?: unknown }>)
            : Array.isArray(product.specs)
              ? product.specs
              : [];
          const specsLis = bSpecs.map(renderSpecLi).filter(Boolean).join('');

          const heroParts: string[] = [`<h1>${escapeHtml(bTitle)}</h1>`];
          if (bBadge) heroParts.push(`<p>${escapeHtml(bBadge)}</p>`);
          if (bImg) {
            heroParts.push(
              `<img src="${escapeAttr(bImg)}" alt="${escapeAttr(bTitle)}" width="320" height="450" />`
            );
          }
          if (formatsHtml) heroParts.push(formatsHtml);
          if (specsLis) heroParts.push(`<ul>${specsLis}</ul>`);
          mainParts.push(`<section>${heroParts.join('')}</section>`);
          renderedHero = true;
        } else if (block.type === 'product_intro') {
          const paras = Array.isArray(cfg.paragraphs)
            ? (cfg.paragraphs as unknown[])
                .map((p) => stripHtmlToText(String(p ?? '')))
                .filter(Boolean)
            : [];
          const bulletsTitle = stripHtmlToText(asString(cfg.bullets_title));
          const bullets = Array.isArray(cfg.bullets)
            ? (cfg.bullets as Array<Record<string, unknown>>)
                .map((b) => stripHtmlToText(asString(b?.text)))
                .filter(Boolean)
            : [];
          if (paras.length > 0 || bulletsTitle || bullets.length > 0) {
            const introParts: string[] = paras.map((p) => `<p>${escapeHtml(p)}</p>`);
            if (bulletsTitle) introParts.push(`<h2>${escapeHtml(bulletsTitle)}</h2>`);
            if (bullets.length > 0) {
              introParts.push(`<ul>${bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`);
            }
            mainParts.push(`<section>${introParts.join('')}</section>`);
            renderedIntro = true;
          }
        } else if (block.type === 'topic_accordion') {
          const secHeading = stripHtmlToText(asString(cfg.section_heading));
          const accordions = Array.isArray(cfg.accordions)
            ? (cfg.accordions as Array<Record<string, unknown>>)
            : [];
          const accParts: string[] = [];
          for (const acc of accordions) {
            if (!acc) continue;
            const accTitle = stripHtmlToText(asString(acc.title));
            const accItems = Array.isArray(acc.items)
              ? (acc.items as unknown[])
                  .map((it) => stripHtmlToText(String(it ?? '')))
                  .filter(Boolean)
              : [];
            if (accTitle) accParts.push(`<h3>${escapeHtml(accTitle)}</h3>`);
            if (accItems.length > 0) {
              accParts.push(`<ul>${accItems.map((it) => `<li>${escapeHtml(it)}</li>`).join('')}</ul>`);
            }
          }
          if (secHeading || accParts.length > 0) {
            mainParts.push(
              `<section>${secHeading ? `<h2>${escapeHtml(secHeading)}</h2>` : ''}${accParts.join('')}</section>`
            );
            renderedTopics = true;
          }
        } else if (block.type === 'sample_groups') {
          const secHeading = stripHtmlToText(asString(cfg.section_heading));
          const groups = (Array.isArray(cfg.groups) ? (cfg.groups as Array<Record<string, unknown>>) : [])
            .filter((g) => g && g.is_active !== false)
            .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
          const groupParts: string[] = [];
          for (const grp of groups) {
            const gTitle = stripHtmlToText(asString(grp.title));
            const gDesc = stripHtmlToText(asString(grp.description));
            if (gTitle) groupParts.push(`<h3>${escapeHtml(gTitle)}</h3>`);
            if (gDesc) groupParts.push(`<p>${escapeHtml(gDesc)}</p>`);
          }
          if (secHeading || groupParts.length > 0) {
            mainParts.push(
              `<section>${secHeading ? `<h2>${escapeHtml(secHeading)}</h2>` : ''}${groupParts.join('')}</section>`
            );
          }
        } else if (block.type === 'bottom_cta') {
          const thankYou = stripHtmlToText(asString(cfg.thank_you_text) || asString(cfg.note_text));
          const subText = stripHtmlToText(asString(cfg.sub_text));
          if (thankYou || subText) {
            mainParts.push(
              `<section>${thankYou ? `<p>${escapeHtml(thankYou)}</p>` : ''}${
                subText ? `<p>${escapeHtml(subText)}</p>` : ''
              }</section>`
            );
          }
        } else if (block.type === 'related_products') {
          const relHeading = stripHtmlToText(asString(cfg.title)) || 'Tài liệu liên quan';
          const maxItems = Math.min(6, Math.max(1, Number(cfg.max_items) || 6));
          let relNavHtml = '';
          if (cfg.mode === 'manual' && Array.isArray(cfg.items)) {
            const manualLis = (cfg.items as Array<Record<string, unknown>>)
              .filter((it) => it && it.is_active !== false && stripHtmlToText(asString(it.display_title)))
              .slice(0, maxItems)
              .map((it) => {
                const itTitle = stripHtmlToText(asString(it.display_title));
                const itHref = sanitizePublicHref(asString(it.target_url));
                return `<li><a href="${escapeAttr(itHref)}">${escapeHtml(itTitle)}</a></li>`;
              })
              .join('');
            if (manualLis) {
              relNavHtml = `<nav aria-label="Tài liệu liên quan"><h2>${escapeHtml(relHeading)}</h2><ul>${manualLis}</ul></nav>`;
            }
          }
          if (!relNavHtml) {
            relNavHtml = renderAutoRelatedNav(relHeading, maxItems);
          }
          if (relNavHtml) {
            mainParts.push(relNavHtml);
            renderedRelated = true;
          }
        } else if (block.type === 'gift_preview_download') {
          const gTitle = stripHtmlToText(asString(cfg.title)) || cleanTitle;
          const gSub = stripHtmlToText(asString(cfg.subtitle)) || stripHtmlToText(product.short_desc || '');
          const gDl = asString(cfg.download_url).trim() || asString(product.download_url).trim();
          const giftParts: string[] = [`<h1>${escapeHtml(gTitle)}</h1>`];
          if (thumb) {
            giftParts.push(
              `<img src="${escapeAttr(thumb)}" alt="${escapeAttr(gTitle)}" width="320" height="450" />`
            );
          }
          if (gSub) giftParts.push(`<p>${escapeHtml(gSub)}</p>`);
          if (gDl) {
            giftParts.push(`<p><a href="${escapeAttr(sanitizePublicHref(gDl))}">Tải ngay</a></p>`);
          }
          mainParts.push(`<section>${giftParts.join('')}</section>`);
          renderedHero = true;
          renderedIntro = true;
        } else if (block.type === 'gift_cross_sell') {
          const cHeading = stripHtmlToText(asString(cfg.heading));
          const targetIds = Array.isArray(cfg.product_ids) ? (cfg.product_ids as string[]) : [];
          const crossProds = (
            targetIds.length > 0
              ? products.filter((p) => targetIds.includes(p.id) || targetIds.includes(p.slug))
              : products.filter((p) => norm(p.category_slug) !== 'gifts').slice(0, 3)
          ).slice(0, 6);
          if (crossProds.length > 0) {
            const itemsHtml = crossProds
              .map((cp) => {
                const cpCat = (cp.category_slug || 'high-school').replace(/^\/+|\/+$/g, '');
                const cpHref = `/${encodeURIComponent(cpCat)}/${encodeURIComponent(cp.slug)}`;
                return `<li><a href="${escapeAttr(cpHref)}">${escapeHtml(stripHtmlToText(cp.title) || cp.title)}</a></li>`;
              })
              .join('');
            mainParts.push(
              `<section>${cHeading ? `<h2>${escapeHtml(cHeading)}</h2>` : ''}<ul>${itemsHtml}</ul></section>`
            );
          }
        } else if (block.type === 'gift_donate_cta') {
          const pText = stripHtmlToText(asString(cfg.prompt_text));
          const bText = stripHtmlToText(asString(cfg.button_text));
          const tUrl = sanitizePublicHref(asString(cfg.target_url) || '/donate');
          if (pText || bText) {
            mainParts.push(
              `<section>${pText ? `<p>${escapeHtml(pText)}</p>` : ''}${
                bText ? `<p><a href="${escapeAttr(tUrl)}">${escapeHtml(bText)}</a></p>` : ''
              }</section>`
            );
          }
        }
      }

      if (!renderedHero) {
        const specsLis = Array.isArray(product.specs)
          ? product.specs.map(renderSpecLi).filter(Boolean).join('')
          : '';
        const heroParts: string[] = [`<h1>${escapeHtml(cleanTitle)}</h1>`];
        if (thumb) {
          heroParts.push(
            `<img src="${escapeAttr(thumb)}" alt="${escapeAttr(cleanTitle)}" width="320" height="450" />`
          );
        }
        if (formatsHtml) heroParts.push(formatsHtml);
        if (specsLis) heroParts.push(`<ul>${specsLis}</ul>`);
        mainParts.push(`<section>${heroParts.join('')}</section>`);
      }

      if (!renderedIntro) {
        const shortDesc = stripHtmlToText(product.short_desc || '');
        const features = Array.isArray(product.features)
          ? product.features.map((f) => stripHtmlToText(String(f ?? ''))).filter(Boolean)
          : [];
        if (shortDesc || features.length > 0) {
          mainParts.push(
            `<section>${shortDesc ? `<p>${escapeHtml(shortDesc)}</p>` : ''}${
              features.length > 0
                ? `<ul>${features.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>`
                : ''
            }</section>`
          );
        }
      }

      if (!renderedTopics && Array.isArray(product.topics)) {
        const topics = product.topics.map((t) => stripHtmlToText(String(t ?? ''))).filter(Boolean);
        if (topics.length > 0) {
          mainParts.push(
            `<section><h2>Danh sách chủ đề</h2><ul>${topics
              .map((t) => `<li>${escapeHtml(t)}</li>`)
              .join('')}</ul></section>`
          );
        }
      }

      if (!renderedRelated) {
        const relHtml = renderAutoRelatedNav('Tài liệu liên quan', 6);
        if (relHtml) mainParts.push(relHtml);
      }

      mainHtml = `<main>${mainParts.join('')}</main>`;
    }
  }
  // 9. Single segment (/:slug -> category or custom page)
  else if (segments.length === 1) {
    const singleSlug = segments[0];
    const normSingleSlug = norm(singleSlug);
    const matchedCat = categories.find((c) => c && norm(c.slug) === normSingleSlug);
    if (matchedCat) {
      const catProducts = products.filter(
        (p) => p && norm(p.category_slug) === norm(matchedCat.slug)
      );
      const catHeroBlock = (Array.isArray(matchedCat.blocks) ? matchedCat.blocks : []).find(
        (b) => b && b.is_active !== false && b.type === 'category_hero'
      );
      const catHeroSub = stripHtmlToText(asString(catHeroBlock?.config?.subtitle));
      title = formatDocumentTitle(brandName, stripHtmlToText(matchedCat.name) || matchedCat.name);
      description = truncateDescription(
        stripHtmlToText(matchedCat.description) ||
          catHeroSub ||
          `${stripHtmlToText(matchedCat.name)}: ${catProducts.slice(0, 4).map((p) => stripHtmlToText(p.title)).join(', ')}`,
        120,
        158,
        siteSlogan
      );
      graph.push(
        buildBreadcrumbSchema([
          { name: 'Trang chủ', url: `${origin}/` },
          { name: stripHtmlToText(matchedCat.name) || matchedCat.name, url: canonicalUrl },
        ])
      );
      mainHtml = renderCategoryMainHtml(matchedCat, catProducts, products, categories);
    } else {
      const matchedPage =
        customPages.find(
          (p) =>
            p &&
            (norm(p.slug) === normSingleSlug ||
              (Array.isArray(p.aliases) && p.aliases.some((a) => norm(a) === normSingleSlug)))
        ) ||
        (
          await getCachedJson<EdgePageDetailResponse>(
            env,
            `${origin}/__edge-cache/api/pages/${encodeURIComponent(singleSlug)}`,
            `/api/pages/${encodeURIComponent(singleSlug)}`,
            DETAIL_CACHE_TTL_SECONDS,
            waitUntil
          )
        )?.page;

      if (matchedPage && matchedPage.is_active !== false) {
        canonicalUrl = `${origin}/${encodeURIComponent(matchedPage.slug)}`;
        title = formatDocumentTitle(brandName, matchedPage.title);
        const blocksHtml = extractCustomPageTextHtml(matchedPage);
        description = truncateDescription(
          matchedPage.meta_description || stripHtmlToText(blocksHtml) || matchedPage.title,
          120,
          158,
          siteSlogan
        );
        graph.push(
          buildBreadcrumbSchema([
            { name: 'Trang chủ', url: `${origin}/` },
            { name: matchedPage.title, url: canonicalUrl },
          ])
        );
        mainHtml = [
          '<main>',
          `<h1>${escapeHtml(matchedPage.title)}</h1>`,
          matchedPage.meta_description
            ? `<p>${escapeHtml(stripHtmlToText(matchedPage.meta_description))}</p>`
            : '',
          blocksHtml,
          '</main>',
        ].join('');
      }
    }
  }

  if (!mainHtml) {
    mainHtml = `<main><h1>${escapeHtml(brandName)}</h1>${siteSlogan ? `<p>${escapeHtml(siteSlogan)}</p>` : ''}</main>`;
  }

  return {
    title,
    description,
    canonicalUrl,
    ogType,
    ogImage,
    siteName: brandName,
    jsonLdScript: serializeJsonLd({
      '@context': 'https://schema.org',
      '@graph': graph,
    }),
    rootHtml: `${headerHtml}${mainHtml}${footerHtml}`,
  };
}
