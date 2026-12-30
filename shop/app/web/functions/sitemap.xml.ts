import type { PagesEnv, PagesFunction } from './_shared/cfTypes';
import {
  CatalogInitResponse,
  PublicBlogPostSummary,
  escapeXml,
  fetchShopPublicJson,
  getOriginInfo,
} from './_shared/agentContext';

interface BlogPageResponse {
  ok: boolean;
  posts?: PublicBlogPostSummary[];
  pagination?: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

interface SitemapEntry {
  loc: string;
  lastmod?: string;
  changefreq?: string;
  priority?: string;
}

const RESERVED_SLUGS = new Set([
  'admin',
  'my-library',
  'reset-password',
  'api',
  'mcp',
  'docs',
  '.well-known',
  'assets',
  'robots.txt',
  'sitemap.xml',
  'openapi.json',
]);

const MAX_BLOG_PAGES = 20;
const SITEMAP_FRESH_TTL_SECONDS = 3600;
const SITEMAP_STALE_MAX_SECONDS = 86400;
const SITEMAP_FETCH_TIMEOUT_MS = 3500;

interface SitemapCacheEnvelope {
  cachedAt: number;
  xml: string;
}

async function fetchAllPublicBlogPosts(env: PagesEnv): Promise<PublicBlogPostSummary[]> {
  const firstPage = await fetchShopPublicJson<BlogPageResponse>(
    env,
    '/api/blog?limit=50&page=1',
    SITEMAP_FETCH_TIMEOUT_MS
  );
  if (!firstPage?.ok || !Array.isArray(firstPage.posts)) {
    return [];
  }

  const allPosts: PublicBlogPostSummary[] = [...firstPage.posts];
  const totalPages = Math.min(
    MAX_BLOG_PAGES,
    Math.max(1, Number(firstPage.pagination?.totalPages || 1))
  );

  if (totalPages > 1) {
    const pageRequests: Promise<BlogPageResponse | null>[] = [];
    for (let page = 2; page <= totalPages; page += 1) {
      pageRequests.push(
        fetchShopPublicJson<BlogPageResponse>(
          env,
          `/api/blog?limit=50&page=${page}`,
          SITEMAP_FETCH_TIMEOUT_MS
        )
      );
    }

    const results = await Promise.all(pageRequests);
    for (const res of results) {
      if (res?.ok && Array.isArray(res.posts)) {
        allPosts.push(...res.posts);
      }
    }
  }

  return allPosts;
}

function addEntry(map: Map<string, SitemapEntry>, entry: SitemapEntry): void {
  if (!entry.loc || map.has(entry.loc)) {
    return;
  }
  map.set(entry.loc, entry);
}

function normalizeLastmod(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') {
    return undefined;
  }
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    return undefined;
  }
  return date.toISOString();
}

async function buildSitemapXml(
  origin: string,
  env: PagesEnv
): Promise<{ xml: string; cacheable: boolean }> {
  const entries = new Map<string, SitemapEntry>();

  // Hub routes (always included as safe baseline / fallback)
  addEntry(entries, { loc: `${origin}/`, changefreq: 'daily', priority: '1.0' });
  addEntry(entries, { loc: `${origin}/combo-thpt`, changefreq: 'weekly', priority: '0.8' });
  addEntry(entries, { loc: `${origin}/flashcard`, changefreq: 'weekly', priority: '0.8' });
  addEntry(entries, { loc: `${origin}/blog`, changefreq: 'daily', priority: '0.8' });

  const [catalogInit, blogPosts] = await Promise.all([
    fetchShopPublicJson<CatalogInitResponse>(env, '/api/catalog/init', SITEMAP_FETCH_TIMEOUT_MS),
    fetchAllPublicBlogPosts(env),
  ]);

  const cacheable = catalogInit?.ok === true;

  if (catalogInit?.ok) {
    const categories = Array.isArray(catalogInit.categories) ? catalogInit.categories : [];
    for (const cat of categories) {
      if (!cat || cat.is_active === false || !cat.slug) {
        continue;
      }
      const cleanSlug = cat.slug.replace(/^\/+|\/+$/g, '');
      if (!cleanSlug || RESERVED_SLUGS.has(cleanSlug.toLowerCase())) {
        continue;
      }
      addEntry(entries, {
        loc: `${origin}/${encodeURIComponent(cleanSlug)}`,
        changefreq: 'weekly',
        priority: '0.8',
      });
    }

    const products = Array.isArray(catalogInit.products) ? catalogInit.products : [];
    for (const product of products) {
      if (!product || product.is_active === false || !product.slug) {
        continue;
      }
      const categorySlug = (product.category_slug || 'high-school').replace(/^\/+|\/+$/g, '');
      const productSlug = product.slug.replace(/^\/+|\/+$/g, '');
      if (!productSlug) {
        continue;
      }
      addEntry(entries, {
        loc: `${origin}/${encodeURIComponent(categorySlug)}/${encodeURIComponent(productSlug)}`,
        changefreq: 'weekly',
        priority: '0.9',
      });
    }

    const customPages = Array.isArray(catalogInit.customPages) ? catalogInit.customPages : [];
    for (const page of customPages) {
      if (!page || page.is_active === false || !page.slug) {
        continue;
      }
      const cleanSlug = page.slug.replace(/^\/+|\/+$/g, '');
      if (!cleanSlug || RESERVED_SLUGS.has(cleanSlug.toLowerCase())) {
        continue;
      }
      addEntry(entries, {
        loc: `${origin}/${encodeURIComponent(cleanSlug)}`,
        lastmod: normalizeLastmod(page.updated_at),
        changefreq: 'monthly',
        priority: '0.6',
      });
    }
  }

  for (const post of blogPosts) {
    if (!post || !post.slug) {
      continue;
    }
    const cleanSlug = post.slug.replace(/^\/+|\/+$/g, '');
    if (!cleanSlug) {
      continue;
    }
    addEntry(entries, {
      loc: `${origin}/blog/${encodeURIComponent(cleanSlug)}`,
      lastmod: normalizeLastmod(post.updated_at || post.published_at),
      changefreq: 'weekly',
      priority: '0.7',
    });
  }

  const urlBlocks = Array.from(entries.values()).map((entry) => {
    const parts = [`    <loc>${escapeXml(entry.loc)}</loc>`];
    if (entry.lastmod) {
      parts.push(`    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`);
    }
    if (entry.changefreq) {
      parts.push(`    <changefreq>${escapeXml(entry.changefreq)}</changefreq>`);
    }
    if (entry.priority) {
      parts.push(`    <priority>${escapeXml(entry.priority)}</priority>`);
    }
    return `  <url>\n${parts.join('\n')}\n  </url>`;
  });

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urlBlocks,
    '</urlset>',
    '',
  ].join('\n');

  return { xml, cacheable };
}

const HEADERS = {
  'Content-Type': 'application/xml; charset=utf-8',
  'Cache-Control': 'public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400',
};

function buildBaselineSitemapXml(origin: string): string {
  const baselineEntries: SitemapEntry[] = [
    { loc: `${origin}/`, changefreq: 'daily', priority: '1.0' },
    { loc: `${origin}/combo-thpt`, changefreq: 'weekly', priority: '0.8' },
    { loc: `${origin}/flashcard`, changefreq: 'weekly', priority: '0.8' },
    { loc: `${origin}/blog`, changefreq: 'daily', priority: '0.8' },
  ];

  const urlBlocks = baselineEntries.map((entry) => {
    const parts = [`    <loc>${escapeXml(entry.loc)}</loc>`];
    if (entry.changefreq) parts.push(`    <changefreq>${escapeXml(entry.changefreq)}</changefreq>`);
    if (entry.priority) parts.push(`    <priority>${escapeXml(entry.priority)}</priority>`);
    return `  <url>\n${parts.join('\n')}\n  </url>`;
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urlBlocks,
    '</urlset>',
    '',
  ].join('\n');
}

function isSitemapCacheEnvelope(val: unknown): val is SitemapCacheEnvelope {
  return Boolean(
    val &&
      typeof val === 'object' &&
      typeof (val as SitemapCacheEnvelope).cachedAt === 'number' &&
      Number.isFinite((val as SitemapCacheEnvelope).cachedAt) &&
      typeof (val as SitemapCacheEnvelope).xml === 'string' &&
      (val as SitemapCacheEnvelope).xml.length > 0
  );
}

function createSitemapCacheEntry(xml: string): Response {
  const envelope: SitemapCacheEnvelope = { cachedAt: Date.now(), xml };
  return new Response(JSON.stringify(envelope), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `public, max-age=${SITEMAP_STALE_MAX_SECONDS}`,
    },
  });
}

export const onRequestGet: PagesFunction = async (context) => {
  const { origin } = getOriginInfo(context.request);
  const edgeCache = typeof caches !== 'undefined' ? caches.default : undefined;
  const cacheKeyUrl = `${origin}/__edge-cache/sitemap-swr.json`;
  let cacheKeyRequest: Request | null = null;

  if (edgeCache) {
    try {
      cacheKeyRequest = new Request(cacheKeyUrl, { method: 'GET' });
      const cached = await edgeCache.match(cacheKeyRequest);
      if (cached && cached.ok) {
        const parsed = (await cached.json()) as unknown;
        if (isSitemapCacheEnvelope(parsed)) {
          const ageSeconds = Math.max(0, (Date.now() - parsed.cachedAt) / 1000);
          if (ageSeconds <= SITEMAP_FRESH_TTL_SECONDS) {
            return new Response(parsed.xml, {
              status: 200,
              headers: HEADERS,
            });
          }

          if (ageSeconds <= SITEMAP_STALE_MAX_SECONDS) {
            const refreshPromise = (async () => {
              const refreshed = await buildSitemapXml(origin, context.env);
              if (!refreshed.cacheable || !edgeCache || !cacheKeyRequest) {
                return;
              }
              await edgeCache.put(cacheKeyRequest, createSitemapCacheEntry(refreshed.xml));
            })().catch(() => {});

            if (context.waitUntil) {
              context.waitUntil(refreshPromise);
            }

            return new Response(parsed.xml, {
              status: 200,
              headers: HEADERS,
            });
          }
        }
      }
    } catch {
      // Ignore cache read errors and proceed to live build
    }
  }

  let xml = '';
  let cacheable = false;
  try {
    const result = await buildSitemapXml(origin, context.env);
    xml = result.xml;
    cacheable = result.cacheable;
  } catch {
    xml = buildBaselineSitemapXml(origin);
    cacheable = false;
  }

  const response = new Response(xml, {
    status: 200,
    headers: HEADERS,
  });

  if (cacheable && edgeCache && cacheKeyRequest) {
    try {
      const cacheEntry = createSitemapCacheEntry(xml);
      const putPromise = edgeCache.put(cacheKeyRequest, cacheEntry).catch(() => {});
      if (context.waitUntil) {
        context.waitUntil(putPromise);
      } else {
        await putPromise;
      }
    } catch {
      // Ignore cache write errors
    }
  }

  return response;
};

export const onRequestHead: PagesFunction = async () => {
  return new Response(null, {
    status: 200,
    headers: HEADERS,
  });
};
