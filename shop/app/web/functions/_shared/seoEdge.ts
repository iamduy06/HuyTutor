import type { PagesEnv } from './cfTypes';
import {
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
    custom_image_url?: string;
    image_url?: string;
    subtitle?: string;
    title?: string;
    bullets?: string[];
    is_active?: boolean;
  };
  homepage_top_banner?: {
    mode?: string;
    custom_image_url?: string;
    image_url?: string;
    header_label?: string;
    title?: string;
    subtitle?: string;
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
  homepage_blocks?: Array<{
    id?: string;
    type?: string;
    title_label?: string;
    is_active?: boolean;
    sort_order?: number;
    config?: Record<string, unknown>;
  }>;
  combo_page_blocks?: Array<{
    id?: string;
    type?: string;
    title_label?: string;
    is_active?: boolean;
    sort_order?: number;
    config?: Record<string, unknown>;
  }>;
  flashcard_page_blocks?: Array<{
    id?: string;
    type?: string;
    title_label?: string;
    is_active?: boolean;
    sort_order?: number;
    config?: Record<string, unknown>;
  }>;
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
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'");
}

export function stripHtmlToText(raw: string): string {
  if (!raw) return '';
  const withoutBlocks = String(raw)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeBasicEntities(withoutBlocks).replace(/\s+/g, ' ').trim();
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

function sanitizePublicHref(rawHref: string | undefined | null): string {
  const trimmed = (rawHref || '').trim();
  if (!trimmed) return '#';
  const lower = trimmed.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:')) {
    return '#';
  }
  if (trimmed.startsWith('/') || trimmed.startsWith('#') || /^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `/${trimmed.replace(/^\/+/, '')}`;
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
        return (await cached.json()) as T;
      }
    } catch {
      cacheKeyRequest = null;
    }
  }

  const fresh = await fetchShopPublicJson<T>(env, apiPath);
  if (!fresh) {
    return null;
  }

  if (edgeCache && cacheKeyRequest && ttlSeconds > 0) {
    try {
      const responseToCache = new Response(JSON.stringify(fresh), {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': `public, max-age=${ttlSeconds}`,
        },
      });
      const putPromise = edgeCache.put(cacheKeyRequest, responseToCache);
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

function renderProductArticleHtml(product: PublicProduct): string {
  const categorySlug = (product.category_slug || 'high-school').replace(/^\/+|\/+$/g, '');
  const href = `/${encodeURIComponent(categorySlug)}/${encodeURIComponent(product.slug)}`;
  const activeFormats = Array.isArray(product.formats)
    ? product.formats.filter((f) => f && f.is_active !== false)
    : [];

  const formatLabels = activeFormats.map(
    (f) => `${String(f.format_code || '')}: ${formatVndPrice(f.price)}`
  );

  const parts = [
    `<h3><a href="${escapeAttr(href)}">${escapeHtml(product.title)}</a></h3>`,
  ];
  if (product.short_desc?.trim()) {
    parts.push(`<p>${escapeHtml(stripHtmlToText(product.short_desc))}</p>`);
  }
  if (formatLabels.length > 0) {
    parts.push(`<p>Định dạng: ${escapeHtml(formatLabels.join(', '))}</p>`);
  }
  return `<article>${parts.join('')}</article>`;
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
  const canonicalUrl = `${origin}${normalizedPath}`;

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
    const blocks = Array.isArray(siteConfigs?.homepage_blocks) ? siteConfigs.homepage_blocks : [];
    const activeHeroBlock = blocks.find((b) => b && b.is_active !== false && b.type === 'hero');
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
    if (heroTitle || heroSubtitle || heroBullets.length > 0) {
      const heroInner: string[] = [];
      if (heroSubtitle) heroInner.push(`<p>${escapeHtml(heroSubtitle)}</p>`);
      if (heroTitle) heroInner.push(`<h1>${escapeHtml(heroTitle)}</h1>`);
      if (heroBullets.length > 0) {
        heroInner.push(
          `<ul>${heroBullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`
        );
      }
      mainParts.push(`<section>${heroInner.join('')}</section>`);
    } else {
      mainParts.push(`<section><h1>${escapeHtml(brandName)}</h1></section>`);
    }

    if (categories.length > 0) {
      const catLinks = categories
        .map(
          (cat) =>
            `<a href="/${escapeAttr(encodeURIComponent(cat.slug))}">${escapeHtml(cat.name)}</a>`
        )
        .join(' ');
      mainParts.push(`<nav aria-label="Danh mục">${catLinks}</nav>`);
    }

    const activeSectionBlock = blocks.find(
      (b) => b && b.is_active !== false && b.type === 'section_groups'
    );
    const sectionConfig = (activeSectionBlock?.config ||
      siteConfigs?.homepage_section_groups) as
      | EdgeSiteConfigs['homepage_section_groups']
      | undefined;

    const sections = Array.isArray(sectionConfig?.sections)
      ? sectionConfig.sections.filter((s) => s && s.is_active !== false)
      : [];

    if (sections.length > 0) {
      for (const sec of sections) {
        const secItems = Array.isArray(sec.items)
          ? sec.items.filter((it) => it && it.is_active !== false)
          : [];
        const articles: string[] = [];
        for (const item of secItems) {
          const matchedProd = products.find((p) => {
            if (!p) return false;
            const pSlug = norm(p.slug);
            const pTitle = norm(p.title);
            const lastSeg = getLastPathSegment(item.target_url);
            return Boolean(
              (item.product_id && (p.id === item.product_id || p.slug === item.product_id)) ||
                (item.display_title && pTitle && pTitle === norm(item.display_title)) ||
                (lastSeg && pSlug && lastSeg === pSlug)
            );
          });
          if (matchedProd) {
            articles.push(renderProductArticleHtml(matchedProd));
          } else if (item.display_title?.trim()) {
            const href = sanitizePublicHref(item.target_url);
            articles.push(
              `<article><h3><a href="${escapeAttr(href)}">${escapeHtml(item.display_title.trim())}</a></h3></article>`
            );
          }
        }
        if (articles.length > 0) {
          const secTitle = sec.title?.trim() ? `<h2>${escapeHtml(sec.title.trim())}</h2>` : '';
          mainParts.push(`<section>${secTitle}${articles.join('')}</section>`);
        }
      }
    } else if (products.length > 0) {
      const articles = products.slice(0, 12).map(renderProductArticleHtml).join('');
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
      title = formatDocumentTitle(brandName, matchedCat.name);
      description = truncateDescription(
        matchedCat.description ||
          `${matchedCat.name}: ${catProducts.slice(0, 4).map((p) => p.title).join(', ')}`,
        120,
        158,
        siteSlogan
      );
      graph.push(
        buildBreadcrumbSchema([
          { name: 'Trang chủ', url: `${origin}/` },
          { name: matchedCat.name, url: canonicalUrl },
        ])
      );
      mainHtml = [
        '<main>',
        `<h1>${escapeHtml(matchedCat.name)}</h1>`,
        matchedCat.description ? `<p>${escapeHtml(stripHtmlToText(matchedCat.description))}</p>` : '',
        `<section>${catProducts.map(renderProductArticleHtml).join('')}</section>`,
        '</main>',
      ].join('');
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
      title = formatDocumentTitle(brandName, product.title);
      description = truncateDescription(
        product.short_desc || product.title,
        120,
        158,
        `${product.category_name || ''} — ${brandName}`
      );
      ogType = 'product';
      const thumb = resolveAbsoluteUrl(product.thumbnail_url, origin);
      if (thumb) ogImage = thumb;

      const activeFormats = Array.isArray(product.formats)
        ? product.formats.filter((f) => f && f.is_active !== false)
        : [];
      const offers = activeFormats.map((fmt) => ({
        '@type': 'Offer',
        name: String(fmt.format_code || ''),
        price: Number(fmt.price) || 0,
        priceCurrency: 'VND',
        availability: 'https://schema.org/InStock',
        url: canonicalUrl,
      }));

      const productSchema: Record<string, unknown> = {
        '@type': 'Product',
        name: product.title,
        description,
        sku: product.code || product.slug,
        brand: {
          '@type': 'Brand',
          name: brandName,
        },
        url: canonicalUrl,
      };
      if (thumb) productSchema.image = thumb;
      if (product.category_name) productSchema.category = product.category_name;
      if (offers.length > 0) productSchema.offers = offers;

      const catName = product.category_name || catSlug;

      graph.push(
        productSchema,
        buildBreadcrumbSchema([
          { name: 'Trang chủ', url: `${origin}/` },
          { name: catName, url: `${origin}/${encodeURIComponent(catSlug)}` },
          { name: product.title, url: canonicalUrl },
        ])
      );

      const specsHtml = Array.isArray(product.specs) && product.specs.length > 0
        ? `<ul>${product.specs
            .filter((s) => s?.label || s?.val)
            .map((s) => `<li><strong>${escapeHtml(String(s.label || ''))}:</strong> ${escapeHtml(String(s.val || ''))}</li>`)
            .join('')}</ul>`
        : '';

      const formatsHtml = activeFormats.length > 0
        ? `<ul>${activeFormats
            .map((f) => `<li>${escapeHtml(String(f.format_code || ''))}: ${escapeHtml(formatVndPrice(f.price))}</li>`)
            .join('')}</ul>`
        : '';

      mainHtml = [
        '<main>',
        `<nav aria-label="Breadcrumb"><a href="/">Trang chủ</a> &gt; <a href="/${escapeAttr(encodeURIComponent(catSlug))}">${escapeHtml(catName)}</a> &gt; <span>${escapeHtml(product.title)}</span></nav>`,
        `<h1>${escapeHtml(product.title)}</h1>`,
        product.short_desc ? `<p>${escapeHtml(stripHtmlToText(product.short_desc))}</p>` : '',
        formatsHtml,
        specsHtml,
        '</main>',
      ].join('');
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
      title = formatDocumentTitle(brandName, matchedCat.name);
      description = truncateDescription(
        matchedCat.description ||
          `${matchedCat.name}: ${catProducts.slice(0, 4).map((p) => p.title).join(', ')}`,
        120,
        158,
        siteSlogan
      );
      graph.push(
        buildBreadcrumbSchema([
          { name: 'Trang chủ', url: `${origin}/` },
          { name: matchedCat.name, url: canonicalUrl },
        ])
      );
      mainHtml = [
        '<main>',
        `<h1>${escapeHtml(matchedCat.name)}</h1>`,
        matchedCat.description ? `<p>${escapeHtml(stripHtmlToText(matchedCat.description))}</p>` : '',
        `<section>${catProducts.map(renderProductArticleHtml).join('')}</section>`,
        '</main>',
      ].join('');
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
