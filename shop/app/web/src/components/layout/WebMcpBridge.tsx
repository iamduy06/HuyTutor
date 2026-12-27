import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../../context/StoreContext';
import { Product } from '../../types';
import { buildProductUrl } from '../../utils/urlHelper';
import {
  registerWebMcpTools,
  WebMcpToolDefinition,
  WebMcpToolResult,
} from '../../integrations/webMcp';

const DISALLOWED_NAVIGATION_PREFIXES = [
  '/admin',
  '/my-library',
  '/reset-password',
  '/api',
  '/.well-known',
  '/mcp',
];

function createTextResult(
  payload: unknown,
  isError = false
): WebMcpToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    structuredContent: payload,
    ...(isError ? { isError: true } : {}),
  };
}

function sanitizeProductSummary(product: Product) {
  return {
    id: product.id,
    code: product.code,
    title: product.title,
    slug: product.slug,
    category_slug: product.category_slug,
    category_name: product.category_name,
    sub_section: product.sub_section,
    badge_text: product.badge_text,
    short_desc: product.short_desc,
    is_featured: Boolean(product.is_featured),
    is_combo_eligible: Boolean(product.is_combo_eligible),
    is_free: Boolean(product.is_free),
    url: buildProductUrl(product.category_slug, product.slug),
    formats: (product.formats || [])
      .filter((f) => f.is_active !== false)
      .map((f) => ({
        format_code: f.format_code,
        price: Number(f.price) || 0,
        currency: 'VND',
      })),
  };
}

function sanitizeProductDetail(product: Product) {
  return {
    ...sanitizeProductSummary(product),
    specs: Array.isArray(product.specs) ? product.specs : [],
    topics: Array.isArray(product.topics) ? product.topics : [],
    features: Array.isArray(product.features) ? product.features : [],
  };
}

function isSafePathnameCandidate(pathname: string): boolean {
  if (
    !pathname ||
    !pathname.startsWith('/') ||
    pathname.startsWith('//') ||
    /[\u0000-\u001F\u007F\\\s]/.test(pathname) ||
    pathname.includes(':') ||
    pathname.includes('..') ||
    pathname.includes('//')
  ) {
    return false;
  }

  const normalized = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  const isDisallowed = DISALLOWED_NAVIGATION_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
  if (isDisallowed) return false;

  // Storefront public routes only support 0, 1, or 2 path segments
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length > 2) return false;

  return true;
}

function validateSafeStorefrontPath(rawPath: unknown): string | null {
  if (typeof rawPath !== 'string') return null;
  const trimmed = rawPath.trim();
  if (!trimmed) return null;

  // Reject ASCII control characters and backslashes anywhere in target
  if (/[\u0000-\u001F\u007F\\]/.test(trimmed)) return null;

  // Must be a relative path starting with a single '/'
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;

  // Reject any URL scheme (e.g. http:, https:, javascript:, data:)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/i.test(trimmed)) return null;

  const pathname = trimmed.split(/[?#]/)[0];
  if (!isSafePathnameCandidate(pathname)) return null;

  // Reject encoded slashes/backslashes and decode percent-encoding to prevent bypasses like /%61dmin or /%2e%2e/admin
  if (/%(?:2f|5c)/i.test(pathname)) return null;

  let decodedPathname: string;
  try {
    decodedPathname = decodeURIComponent(pathname);
    // Reject double-encoding (e.g. /%2561dmin)
    if (decodeURIComponent(decodedPathname) !== decodedPathname) {
      return null;
    }
  } catch {
    return null;
  }

  if (!isSafePathnameCandidate(decodedPathname)) return null;

  return trimmed;
}

export const WebMcpBridge: React.FC = () => {
  const { products, categories } = useStore();
  const navigate = useNavigate();

  const productsRef = useRef(products);
  const categoriesRef = useRef(categories);
  const navigateRef = useRef(navigate);

  productsRef.current = products;
  categoriesRef.current = categories;
  navigateRef.current = navigate;

  useEffect(() => {
    const controller = new AbortController();

    const tools: WebMcpToolDefinition[] = [
      {
        name: 'search_documents',
        title: 'Search Documents',
        description:
          'Search Huy Tutor English learning documents by keyword, code, or category.',
        annotations: {
          readOnlyHint: true,
          idempotentHint: true,
        },
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description:
                'Search keyword such as THPT, DGNL, Flashcard, or grammar topic.',
            },
            category_slug: {
              type: 'string',
              description:
                'Optional category slug filter (e.g. high-school, secondary-school, gifted-students, gifts).',
            },
            limit: {
              type: 'number',
              description:
                'Maximum number of results to return (1-20, default 10).',
            },
          },
          additionalProperties: false,
        },
        execute: (args) => {
          const query =
            typeof args?.query === 'string'
              ? args.query.trim().toLowerCase()
              : '';
          const categorySlug =
            typeof args?.category_slug === 'string'
              ? args.category_slug.trim().toLowerCase()
              : '';
          const rawLimit =
            typeof args?.limit === 'number' && Number.isFinite(args.limit)
              ? Math.floor(args.limit)
              : 10;
          const limit = Math.min(20, Math.max(1, rawLimit));

          const activeProducts = (productsRef.current || []).filter(
            (p) => p.is_active !== false
          );

          const matched = activeProducts.filter((p) => {
            if (
              categorySlug &&
              (p.category_slug || '').toLowerCase() !== categorySlug
            ) {
              return false;
            }
            if (!query) return true;
            const haystacks = [
              p.title,
              p.code,
              p.slug,
              p.short_desc,
              p.sub_section,
              p.category_name,
              ...(Array.isArray(p.topics) ? p.topics : []),
              ...(Array.isArray(p.features) ? p.features : []),
            ];
            return haystacks.some(
              (val) => typeof val === 'string' && val.toLowerCase().includes(query)
            );
          });

          const items = matched.slice(0, limit).map(sanitizeProductSummary);
          return createTextResult({
            count: matched.length,
            returned: items.length,
            items,
          });
        },
      },
      {
        name: 'list_categories',
        title: 'List Categories',
        description: 'List active document categories on the Huy Tutor storefront.',
        annotations: {
          readOnlyHint: true,
          idempotentHint: true,
        },
        inputSchema: {
          type: 'object',
          properties: {},
          additionalProperties: false,
        },
        execute: () => {
          const activeCategories = [...(categoriesRef.current || [])]
            .filter((c) => c.is_active !== false)
            .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
            .map((c) => ({
              id: c.id,
              slug: c.slug,
              name: c.name,
              description: c.description || '',
              url: `/category/${encodeURIComponent(c.slug)}`,
            }));

          return createTextResult({
            count: activeCategories.length,
            categories: activeCategories,
          });
        },
      },
      {
        name: 'get_document_details',
        title: 'Get Document Details',
        description:
          'Get public details, specs, topics, and active VND format prices for a document by slug or code.',
        annotations: {
          readOnlyHint: true,
          idempotentHint: true,
        },
        inputSchema: {
          type: 'object',
          properties: {
            slug: {
              type: 'string',
              description: 'Document slug or product code.',
            },
            code: {
              type: 'string',
              description: 'Optional document code when slug is omitted.',
            },
          },
          additionalProperties: false,
        },
        execute: (args) => {
          const slug =
            typeof args?.slug === 'string' ? args.slug.trim().toLowerCase() : '';
          const code =
            typeof args?.code === 'string' ? args.code.trim().toLowerCase() : '';

          if (!slug && !code) {
            return createTextResult(
              { error: 'Either slug or code is required.' },
              true
            );
          }

          const activeProducts = (productsRef.current || []).filter(
            (p) => p.is_active !== false
          );

          const found = activeProducts.find((p) => {
            const pSlug = (p.slug || '').toLowerCase();
            const pCode = (p.code || '').toLowerCase();
            if (slug && (pSlug === slug || pCode === slug)) return true;
            if (code && pCode === code) return true;
            return false;
          });

          if (!found) {
            return createTextResult({ error: 'Document not found.' }, true);
          }

          return createTextResult({
            document: sanitizeProductDetail(found),
          });
        },
      },
      {
        name: 'navigate_to_page',
        title: 'Navigate To Page',
        description:
          'Navigate the Huy Tutor storefront to a safe public relative path.',
        annotations: {
          readOnlyHint: true,
          idempotentHint: true,
        },
        inputSchema: {
          type: 'object',
          properties: {
            path: {
              type: 'string',
              description:
                'Safe relative storefront path starting with /, such as /, /blog, /combo-thpt, /flashcard, /category/high-school, or /high-school/<slug>.',
            },
          },
          required: ['path'],
          additionalProperties: false,
        },
        execute: (args) => {
          const safePath = validateSafeStorefrontPath(args?.path);
          if (!safePath) {
            return createTextResult(
              {
                navigated: false,
                error: 'Invalid or disallowed storefront path.',
              },
              true
            );
          }

          navigateRef.current(safePath);
          return createTextResult({
            navigated: true,
            path: safePath,
          });
        },
      },
    ];

    void registerWebMcpTools(tools, controller.signal);

    return () => {
      controller.abort();
    };
  }, []);

  return null;
};
