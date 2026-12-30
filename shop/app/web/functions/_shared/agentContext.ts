import type { PagesEnv } from './cfTypes';

export interface OriginInfo {
  origin: string;
  hostname: string;
  reverseDns: string;
}

export interface PublicProductFormat {
  format_code: string;
  price: number | string;
  is_active: boolean;
}

export interface PublicProductSpec {
  label: string;
  val: string;
}

export interface PublicBlockItem {
  id?: string;
  type?: string;
  title_label?: string;
  is_active?: boolean;
  sort_order?: number;
  config?: Record<string, unknown>;
}

export interface PublicProduct {
  id: string;
  category_id: string;
  category_slug: string;
  category_name: string;
  sub_section: string;
  code: string;
  title: string;
  slug: string;
  badge_text: string;
  short_desc: string;
  cover_tag: string;
  thumbnail_url: string;
  specs: PublicProductSpec[];
  topics: string[];
  features: string[];
  is_featured: boolean;
  is_combo_eligible: boolean;
  is_active: boolean;
  is_free?: boolean;
  download_url?: string;
  detail_blocks?: PublicBlockItem[];
  formats: PublicProductFormat[];
}

export interface PublicCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  sort_order: number;
  is_active: boolean;
  blocks?: PublicBlockItem[];
}

export interface PublicComboRule {
  id: string;
  name: string;
  min_quantity: number;
  discount_percent: number;
  is_active: boolean;
}

export interface PublicCustomPage {
  id: string;
  slug: string;
  aliases?: string[];
  title: string;
  meta_description?: string;
  is_active: boolean;
  updated_at?: string;
}

export interface CatalogInitResponse {
  ok: boolean;
  categories?: PublicCategory[];
  comboRules?: PublicComboRule[];
  products?: PublicProduct[];
  customPages?: PublicCustomPage[];
}

export interface PublicBlogPostSummary {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  category_slug: string;
  category_name: string;
  tags: string[];
  author_name: string;
  reading_time_minutes: number;
  published_at: string | null;
  updated_at: string;
}

export interface PublicBlogPostDetail extends PublicBlogPostSummary {
  content_html?: string;
  meta_title?: string;
  meta_description?: string;
}

interface CatalogCategoryDetailResponse {
  ok: boolean;
  category?: PublicCategory;
  products?: PublicProduct[];
}

interface CatalogProductDetailResponse {
  ok: boolean;
  product?: PublicProduct;
  relatedProducts?: PublicProduct[];
}

interface PublicPageDetailResponse {
  ok: boolean;
  page?: PublicCustomPage;
}

interface BlogListResponse {
  ok: boolean;
  posts?: PublicBlogPostSummary[];
}

interface BlogPostDetailResponse {
  ok: boolean;
  post?: PublicBlogPostDetail;
}

const OUTBOUND_USER_AGENT = 'HuyTutor-Edge-Pages/1.0';

export function getOriginInfo(request: Request): OriginInfo {
  const url = new URL(request.url);
  const origin = url.origin;
  const hostname = url.hostname;
  const reverseDns = hostname
    .split('.')
    .filter(Boolean)
    .reverse()
    .join('.');

  return { origin, hostname, reverseDns };
}

export function getApiBaseUrl(env: PagesEnv): string {
  if (typeof env.API_BASE_URL !== 'string') {
    return '';
  }
  return env.API_BASE_URL.trim().replace(/\/+$/, '');
}

export async function fetchShopPublicJson<T>(
  env: PagesEnv,
  path: string,
  timeoutMs = 5000
): Promise<T | null> {
  const apiBaseUrl = getApiBaseUrl(env);
  if (!apiBaseUrl || !path.startsWith('/')) {
    return null;
  }

  const controller = new AbortController();
  const timerId = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(`${apiBaseUrl}${path}`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': OUTBOUND_USER_AGENT,
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as T;
    return data ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timerId);
  }
}

export function sanitizePublicProductSummary(
  product: PublicProduct,
  origin: string
): Record<string, unknown> {
  const activeFormats = Array.isArray(product.formats)
    ? product.formats
        .filter((fmt) => fmt && fmt.is_active !== false)
        .map((fmt) => ({
          format_code: String(fmt.format_code || ''),
          price: Number(fmt.price) || 0,
          currency: 'VND',
        }))
    : [];

  const categorySlug = product.category_slug || 'high-school';

  return {
    id: product.id,
    code: product.code,
    title: product.title,
    slug: product.slug,
    category_slug: categorySlug,
    category_name: product.category_name,
    sub_section: product.sub_section,
    badge_text: product.badge_text,
    short_desc: product.short_desc,
    specs: Array.isArray(product.specs)
      ? product.specs.map((spec) => ({
          label: String(spec?.label || ''),
          val: String(spec?.val || ''),
        }))
      : [],
    topics: Array.isArray(product.topics) ? product.topics.map(String) : [],
    features: Array.isArray(product.features) ? product.features.map(String) : [],
    is_featured: Boolean(product.is_featured),
    is_combo_eligible: Boolean(product.is_combo_eligible),
    url: `${origin}/${encodeURIComponent(categorySlug)}/${encodeURIComponent(product.slug)}`,
    formats: activeFormats,
  };
}

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const view = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < view.length; i += 1) {
    hex += view[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function parseQualityParam(parts: string[]): number {
  for (let i = 1; i < parts.length; i += 1) {
    const param = parts[i].trim().toLowerCase();
    if (param.startsWith('q=')) {
      const raw = Number.parseFloat(param.slice(2));
      if (Number.isNaN(raw)) {
        return 0;
      }
      return Math.max(0, Math.min(1, raw));
    }
  }
  return 1;
}

export function acceptsMarkdown(request: Request): boolean {
  const acceptHeader = request.headers.get('accept');
  if (!acceptHeader) {
    return false;
  }

  let markdownQ = -1;
  let htmlQ = 0;

  const ranges = acceptHeader.split(',');
  for (const range of ranges) {
    const parts = range.split(';');
    const mediaType = (parts[0] || '').trim().toLowerCase();
    if (!mediaType) {
      continue;
    }

    const q = parseQualityParam(parts);
    if (mediaType === 'text/markdown') {
      if (q > markdownQ) {
        markdownQ = q;
      }
    } else if (mediaType === 'text/html') {
      if (q > htmlQ) {
        htmlQ = q;
      }
    }
  }

  return markdownQ > 0 && markdownQ >= htmlQ;
}

export function buildDiscoveryLinkHeader(): string {
  return [
    '</.well-known/api-catalog>; rel="api-catalog"',
    '</.well-known/ai-catalog.json>; rel="ai-catalog"',
    '</.well-known/agent-skills/index.json>; rel="https://agentskills.io/rel/index"',
    '</openapi.json>; rel="service-desc"',
    '</docs/api>; rel="service-doc"',
    '</sitemap.xml>; rel="sitemap"',
  ].join(', ');
}

export function corsHeaders(extra?: Record<string, string>): Headers {
  const headers = new Headers();
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Allow-Methods', 'GET, HEAD, POST, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type, Accept, Mcp-Session-Id');
  if (extra) {
    for (const [key, value] of Object.entries(extra)) {
      headers.set(key, value);
    }
  }
  return headers;
}

export function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatVndPrice(price: number | string): string {
  const numeric = Number(price);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return '0 VND';
  }
  return `${numeric.toLocaleString('en-US')} VND`;
}

function formatProductPriceRange(product: PublicProduct): string {
  const prices = Array.isArray(product.formats)
    ? product.formats
        .filter((f) => f && f.is_active !== false)
        .map((f) => Number(f.price))
        .filter((n) => Number.isFinite(n) && n >= 0)
    : [];

  if (prices.length === 0) {
    return 'Contact for pricing';
  }
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  if (min === max) {
    return formatVndPrice(min);
  }
  return `${formatVndPrice(min)} - ${formatVndPrice(max)}`;
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'");
}

function htmlToPlainMarkdown(html: string): string {
  if (!html) {
    return '';
  }

  let output = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n')
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n')
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n')
    .replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, '\n#### $1\n')
    .replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
    .replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*')
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|blockquote|ul|ol|tr)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '');

  output = decodeHtmlEntities(output);

  return output
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function buildFallbackMarkdown(origin: string, note?: string): string {
  const lines = [
    '# Huy Tutor — English Learning Documents & Study Hub',
    '',
  ];

  if (note) {
    lines.push(note, '');
  }

  lines.push(
    'Read-only catalog, categories, VND pricing, and English learning blog resources.',
    '',
    '## Navigation & Machine Endpoints',
    '',
    `- [Home](${origin}/)`,
    `- [Combo THPT](${origin}/combo-thpt)`,
    `- [Flashcard](${origin}/flashcard)`,
    `- [Blog](${origin}/blog)`,
    `- [API Documentation](${origin}/docs/api)`,
    `- [OpenAPI Specification](${origin}/openapi.json)`,
    `- [MCP Server Card](${origin}/mcp/server-card)`,
    `- [API Catalog](${origin}/.well-known/api-catalog)`,
    `- [Agent Skills Index](${origin}/.well-known/agent-skills/index.json)`,
    `- [Sitemap](${origin}/sitemap.xml)`
  );

  return lines.join('\n');
}

function renderProductMarkdown(product: PublicProduct, origin: string): string {
  const categorySlug = product.category_slug || 'high-school';
  const canonicalUrl = `${origin}/${encodeURIComponent(categorySlug)}/${encodeURIComponent(product.slug)}`;
  const activeFormats = Array.isArray(product.formats)
    ? product.formats.filter((f) => f && f.is_active !== false)
    : [];

  const lines: string[] = [
    `# ${product.title}`,
    '',
    `- **Canonical URL**: ${canonicalUrl}`,
    `- **Code**: ${product.code || product.slug}`,
    `- **Category**: [${product.category_name || categorySlug}](${origin}/category/${encodeURIComponent(categorySlug)})`,
  ];

  if (product.badge_text) {
    lines.push(`- **Badge**: ${product.badge_text}`);
  }
  if (product.is_combo_eligible) {
    lines.push(`- **Combo Eligible**: Yes ([View Combo THPT](${origin}/combo-thpt))`);
  }

  if (product.short_desc) {
    lines.push('', '## Description', '', product.short_desc);
  }

  lines.push('', '## Available Formats & Pricing (VND)', '');
  if (activeFormats.length === 0) {
    lines.push('- Pricing unavailable.');
  } else {
    for (const fmt of activeFormats) {
      lines.push(`- **${fmt.format_code}**: ${formatVndPrice(fmt.price)}`);
    }
  }

  if (Array.isArray(product.specs) && product.specs.length > 0) {
    lines.push('', '## Specifications', '');
    for (const spec of product.specs) {
      if (spec?.label || spec?.val) {
        lines.push(`- **${spec.label}**: ${spec.val}`);
      }
    }
  }

  if (Array.isArray(product.topics) && product.topics.length > 0) {
    lines.push('', '## Topics Covered', '');
    for (const topic of product.topics) {
      if (topic) {
        lines.push(`- ${topic}`);
      }
    }
  }

  if (Array.isArray(product.features) && product.features.length > 0) {
    lines.push('', '## Highlights', '');
    for (const feature of product.features) {
      if (feature) {
        lines.push(`- ${feature}`);
      }
    }
  }

  return lines.join('\n');
}

function renderCategoryMarkdown(
  category: PublicCategory,
  products: PublicProduct[],
  origin: string
): string {
  const activeProducts = products.filter((p) => p && p.is_active !== false);
  const lines: string[] = [
    `# ${category.name}`,
    '',
    `- **Canonical URL**: ${origin}/${encodeURIComponent(category.slug)}`,
  ];

  if (category.description) {
    lines.push('', category.description);
  }

  lines.push('', `## Documents (${activeProducts.length})`, '');
  if (activeProducts.length === 0) {
    lines.push('No active documents in this category.');
  } else {
    for (const p of activeProducts) {
      const url = `${origin}/${encodeURIComponent(p.category_slug || category.slug)}/${encodeURIComponent(p.slug)}`;
      const desc = p.short_desc ? ` — ${p.short_desc}` : '';
      lines.push(`- [${p.title}](${url}) (${formatProductPriceRange(p)})${desc}`);
    }
  }

  return lines.join('\n');
}

function renderCustomPageMarkdown(page: PublicCustomPage, origin: string): string {
  const lines: string[] = [
    `# ${page.title}`,
    '',
    `- **Canonical URL**: ${origin}/p/${encodeURIComponent(page.slug)}`,
  ];
  if (page.updated_at) {
    lines.push(`- **Updated**: ${page.updated_at}`);
  }
  if (page.meta_description) {
    lines.push('', page.meta_description);
  }
  lines.push('', `[Back to Huy Tutor](${origin}/)`);
  return lines.join('\n');
}

function safeDecodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

export async function renderRouteAsMarkdown(
  pathname: string,
  origin: string,
  env: PagesEnv
): Promise<string> {
  const normalizedPath = pathname === '/' ? '/' : pathname.replace(/\/+$/, '') || '/';
  const rawSegments = normalizedPath === '/' ? [] : normalizedPath.slice(1).split('/').filter(Boolean);
  const segments: string[] = [];
  for (const rawSegment of rawSegments) {
    const decoded = safeDecodeSegment(rawSegment);
    if (decoded === null) {
      return buildFallbackMarkdown(origin);
    }
    segments.push(decoded);
  }

  // 1. Home route (/ or /home)
  if (normalizedPath === '/' || normalizedPath === '/home') {
    const init = await fetchShopPublicJson<CatalogInitResponse>(env, '/api/catalog/init');
    if (!init || !init.ok) {
      return buildFallbackMarkdown(origin);
    }

    const categories = (init.categories || []).filter((c) => c && c.is_active !== false);
    const products = (init.products || []).filter((p) => p && p.is_active !== false);
    const featured = products.filter((p) => p.is_featured).slice(0, 12);
    const highlighted = featured.length > 0 ? featured : products.slice(0, 12);

    const lines: string[] = [
      '# Huy Tutor — English Learning Documents & Study Hub',
      '',
      `Canonical URL: ${origin}/`,
      '',
      'Curated English exam preparation materials (THPT, DGNL, IELTS/HSG), Word/PDF documents, and interactive Flashcards.',
      '',
      '## Categories',
      '',
    ];

    if (categories.length === 0) {
      lines.push('- No active categories found.');
    } else {
      for (const cat of categories) {
        const desc = cat.description ? ` — ${cat.description}` : '';
        lines.push(`- [${cat.name}](${origin}/${encodeURIComponent(cat.slug)})${desc}`);
      }
    }

    lines.push('', '## Featured Documents', '');
    if (highlighted.length === 0) {
      lines.push('- No active documents found.');
    } else {
      for (const p of highlighted) {
        const url = `${origin}/${encodeURIComponent(p.category_slug || 'high-school')}/${encodeURIComponent(p.slug)}`;
        lines.push(`- [${p.title}](${url}) — ${formatProductPriceRange(p)}`);
      }
    }

    lines.push(
      '',
      '## Hubs & Discovery',
      '',
      `- [Combo THPT](${origin}/combo-thpt)`,
      `- [Flashcard](${origin}/flashcard)`,
      `- [Blog](${origin}/blog)`,
      `- [API Documentation](${origin}/docs/api)`,
      `- [MCP Server Card](${origin}/mcp/server-card)`
    );

    return lines.join('\n');
  }

  // 2. Blog index (/blog)
  if (normalizedPath === '/blog') {
    const res = await fetchShopPublicJson<BlogListResponse>(env, '/api/blog?limit=20');
    const posts = res?.posts || [];
    const lines: string[] = [
      '# Huy Tutor Blog — English Learning Guides & Resources',
      '',
      `Canonical URL: ${origin}/blog`,
      '',
    ];

    if (posts.length === 0) {
      lines.push('No published blog posts available at the moment.');
    } else {
      for (const post of posts) {
        const url = `${origin}/blog/${encodeURIComponent(post.slug)}`;
        const meta = [post.category_name, post.published_at ? post.published_at.slice(0, 10) : '']
          .filter(Boolean)
          .join(' | ');
        lines.push(`- [${post.title}](${url})${meta ? ` (${meta})` : ''}`);
        if (post.excerpt) {
          lines.push(`  ${post.excerpt}`);
        }
      }
    }

    return lines.join('\n');
  }

  // 3. Blog detail (/blog/:slug) — MUST precede generic /:categorySlug/:productSlug
  if (segments.length === 2 && segments[0] === 'blog') {
    const slug = safeDecodeSegment(rawSegments[1]);
    if (slug === null) {
      return buildFallbackMarkdown(origin);
    }
    const res = await fetchShopPublicJson<BlogPostDetailResponse>(
      env,
      `/api/blog/${encodeURIComponent(slug)}`
    );
    const post = res?.post;
    if (!post) {
      return buildFallbackMarkdown(origin, `Requested blog article \`${slug}\` was not found.`);
    }

    const lines: string[] = [
      `# ${post.title}`,
      '',
      `- **Canonical URL**: ${origin}/blog/${encodeURIComponent(post.slug)}`,
    ];
    if (post.author_name) {
      lines.push(`- **Author**: ${post.author_name}`);
    }
    if (post.category_name) {
      lines.push(`- **Category**: ${post.category_name}`);
    }
    if (post.reading_time_minutes) {
      lines.push(`- **Reading Time**: ${post.reading_time_minutes} min`);
    }
    if (post.published_at) {
      lines.push(`- **Published**: ${post.published_at}`);
    }
    if (post.excerpt) {
      lines.push('', `> ${post.excerpt}`);
    }

    const bodyMd = htmlToPlainMarkdown(post.content_html || '');
    if (bodyMd) {
      lines.push('', bodyMd);
    }

    return lines.join('\n');
  }

  // 4. Combo THPT hub (/combo-thpt)
  if (normalizedPath === '/combo-thpt') {
    const init = await fetchShopPublicJson<CatalogInitResponse>(env, '/api/catalog/init');
    const rules = (init?.comboRules || []).filter((r) => r && r.is_active !== false);
    const products = (init?.products || []).filter(
      (p) => p && p.is_active !== false && p.is_combo_eligible
    );

    const lines: string[] = [
      '# Combo THPT — Bundled English Exam Preparation',
      '',
      `Canonical URL: ${origin}/combo-thpt`,
      '',
      '## Active Combo Discount Tiers',
      '',
    ];

    if (rules.length === 0) {
      lines.push('- Combo pricing tiers are loaded dynamically from the catalog.');
    } else {
      for (const rule of rules) {
        lines.push(
          `- **${rule.name}**: Buy at least ${rule.min_quantity} documents for ${rule.discount_percent}% off`
        );
      }
    }

    lines.push('', `## Eligible Documents (${products.length})`, '');
    if (products.length === 0) {
      lines.push('- No combo-eligible documents currently listed.');
    } else {
      for (const p of products) {
        const url = `${origin}/${encodeURIComponent(p.category_slug || 'high-school')}/${encodeURIComponent(p.slug)}`;
        lines.push(`- [${p.title}](${url}) — ${formatProductPriceRange(p)}`);
      }
    }

    return lines.join('\n');
  }

  // 5. Flashcard routes (/flashcard, /flashcard/dang-ky, /flashcard/register)
  // MUST precede generic /:categorySlug/:productSlug
  if (
    normalizedPath === '/flashcard' ||
    normalizedPath === '/flashcard/dang-ky' ||
    normalizedPath === '/flashcard/register'
  ) {
    const init = await fetchShopPublicJson<CatalogInitResponse>(env, '/api/catalog/init');
    const flashcardProducts = (init?.products || []).filter(
      (p) =>
        p &&
        p.is_active !== false &&
        Array.isArray(p.formats) &&
        p.formats.some(
          (f) => f && f.is_active !== false && String(f.format_code).toLowerCase() === 'flashcard'
        )
    );

    const isRegistration =
      normalizedPath === '/flashcard/dang-ky' || normalizedPath === '/flashcard/register';

    const lines: string[] = [
      isRegistration
        ? '# Flashcard Package Registration — Huy Tutor'
        : '# Huy Tutor Flashcards — Vocabulary & Exam Practice Decks',
      '',
      `- **Canonical URL**: ${origin}/flashcard`,
    ];

    if (isRegistration) {
      lines.push(
        `- **Registration Page**: ${origin}${normalizedPath}`,
        '',
        'Interactive Flashcard package registration supports individual and group study plans.'
      );
    }

    lines.push('', `## Available Flashcard Decks (${flashcardProducts.length})`, '');
    if (flashcardProducts.length === 0) {
      lines.push('- No active Flashcard decks listed.');
    } else {
      for (const p of flashcardProducts) {
        const url = `${origin}/${encodeURIComponent(p.category_slug || 'high-school')}/${encodeURIComponent(p.slug)}`;
        const fcFmt = p.formats.find(
          (f) => f && f.is_active !== false && String(f.format_code).toLowerCase() === 'flashcard'
        );
        const priceLabel = fcFmt ? formatVndPrice(fcFmt.price) : formatProductPriceRange(p);
        lines.push(`- [${p.title}](${url}) — Flashcard: ${priceLabel}`);
      }
    }

    return lines.join('\n');
  }

  // 6. Category route (/category/:slug) — MUST precede generic /:categorySlug/:productSlug
  if (segments.length === 2 && segments[0] === 'category') {
    const slug = safeDecodeSegment(rawSegments[1]);
    if (slug === null) {
      return buildFallbackMarkdown(origin);
    }
    const res = await fetchShopPublicJson<CatalogCategoryDetailResponse>(
      env,
      `/api/catalog/categories/${encodeURIComponent(slug)}`
    );
    if (!res?.category || res.category.is_active === false) {
      return buildFallbackMarkdown(origin, `Category \`${slug}\` was not found or is inactive.`);
    }
    return renderCategoryMarkdown(res.category, res.products || [], origin);
  }

  // 7. Custom page route (/p/:slug) — MUST precede generic /:categorySlug/:productSlug
  if (segments.length === 2 && segments[0] === 'p') {
    const slug = safeDecodeSegment(rawSegments[1]);
    if (slug === null) {
      return buildFallbackMarkdown(origin);
    }
    const res = await fetchShopPublicJson<PublicPageDetailResponse>(
      env,
      `/api/pages/${encodeURIComponent(slug)}`
    );
    if (!res?.page || res.page.is_active === false) {
      return buildFallbackMarkdown(origin, `Page \`${slug}\` was not found or is inactive.`);
    }
    return renderCustomPageMarkdown(res.page, origin);
  }

  // 8. Generic product detail route (/:categorySlug/:productSlug)
  if (segments.length === 2) {
    const reqCategorySlug = safeDecodeSegment(rawSegments[0]);
    const productSlug = safeDecodeSegment(rawSegments[1]);
    if (reqCategorySlug === null || productSlug === null) {
      return buildFallbackMarkdown(origin);
    }
    const res = await fetchShopPublicJson<CatalogProductDetailResponse>(
      env,
      `/api/catalog/products/${encodeURIComponent(productSlug)}`
    );
    const product = res?.product;
    const catMatches =
      !product?.category_slug ||
      product.category_slug.trim().toLowerCase() === reqCategorySlug.trim().toLowerCase();
    if (!product || product.is_active === false || !catMatches) {
      return buildFallbackMarkdown(
        origin,
        `Document \`${productSlug}\` was not found or is currently inactive.`
      );
    }
    return renderProductMarkdown(product, origin);
  }

  // 9. Single segment route (/:singleSegment -> category or custom page)
  if (segments.length === 1) {
    const slug = safeDecodeSegment(rawSegments[0]);
    if (slug === null) {
      return buildFallbackMarkdown(origin);
    }
    const catRes = await fetchShopPublicJson<CatalogCategoryDetailResponse>(
      env,
      `/api/catalog/categories/${encodeURIComponent(slug)}`
    );
    if (catRes?.category && catRes.category.is_active !== false) {
      return renderCategoryMarkdown(catRes.category, catRes.products || [], origin);
    }

    const pageRes = await fetchShopPublicJson<PublicPageDetailResponse>(
      env,
      `/api/pages/${encodeURIComponent(slug)}`
    );
    if (pageRes?.page && pageRes.page.is_active !== false) {
      return renderCustomPageMarkdown(pageRes.page, origin);
    }
  }

  // 10. Fallback
  return buildFallbackMarkdown(origin);
}
