import type { PagesEnv, PagesFunction } from '../_shared/cfTypes';
import {
  corsHeaders,
  fetchShopPublicJson,
  getOriginInfo,
  sanitizePublicProductSummary,
  type CatalogInitResponse,
  type PublicBlogPostSummary,
  type PublicProduct,
} from '../_shared/agentContext';

type JsonRpcId = string | number | null;

interface JsonRpcRequest {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
}

interface McpToolDefinition {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
}

interface McpToolResult {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError: boolean;
}

const SUPPORTED_PROTOCOL_VERSIONS = new Set([
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
]);
const DEFAULT_PROTOCOL_VERSION = '2025-03-26';

const MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: 'search_documents',
    title: 'Search Documents',
    description:
      'Search active Huy Tutor English learning documents by keyword and optional category slug.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        query: {
          type: 'string',
          description: 'Search keyword such as THPT, DGNL, IELTS, vocabulary, or product code.',
        },
        category_slug: {
          type: 'string',
          description: 'Optional category slug to narrow results.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          description: 'Maximum number of matching documents to return (1-50, default 10).',
        },
      },
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'list_categories',
    title: 'List Categories',
    description: 'List active document categories available in the Huy Tutor catalog.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {},
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'get_document_details',
    title: 'Get Document Details',
    description:
      'Retrieve public metadata, specs, topics, active formats, and VND pricing for a document by slug.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['slug'],
      properties: {
        slug: {
          type: 'string',
          description: 'Document slug or code identifier.',
        },
      },
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'list_blog_posts',
    title: 'List Blog Posts',
    description:
      'List published Huy Tutor blog articles with optional search keyword, category slug, and limit (1-50).',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        search: {
          type: 'string',
          description: 'Optional keyword to filter blog posts.',
        },
        category: {
          type: 'string',
          description: 'Optional blog category slug.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 50,
          description: 'Number of posts to return (clamped to 1-50, default 10).',
        },
      },
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
];

function mcpHeaders(contentType?: string): Headers {
  const extra: Record<string, string> = {
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id',
  };
  if (contentType) {
    extra['Content-Type'] = contentType;
  }
  return corsHeaders(extra);
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: mcpHeaders('application/json; charset=utf-8'),
  });
}

function jsonRpcResult(id: JsonRpcId, result: unknown): Response {
  return jsonResponse({ jsonrpc: '2.0', id, result }, 200);
}

function jsonRpcError(
  id: JsonRpcId,
  code: -32700 | -32600 | -32601 | -32602 | -32603,
  message: string,
  httpStatus = 200
): Response {
  return jsonResponse(
    {
      jsonrpc: '2.0',
      id,
      error: { code, message },
    },
    httpStatus
  );
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidJsonRpcId(value: unknown): value is JsonRpcId {
  return typeof value === 'string' || typeof value === 'number' || value === null;
}

function clampInteger(value: unknown, min: number, max: number, fallback: number): number | null {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const truncated = Math.trunc(value);
  return Math.min(max, Math.max(min, truncated));
}

function sanitizeBlogSummary(post: PublicBlogPostSummary, origin: string): Record<string, unknown> {
  return {
    id: post.id,
    slug: post.slug,
    title: post.title,
    excerpt: post.excerpt,
    category_slug: post.category_slug,
    category_name: post.category_name,
    tags: Array.isArray(post.tags) ? post.tags : [],
    author_name: post.author_name,
    reading_time_minutes: Number(post.reading_time_minutes) || 0,
    published_at: post.published_at ?? null,
    updated_at: post.updated_at ?? '',
    url: `${origin}/blog/${encodeURIComponent(post.slug)}`,
  };
}

function buildCapabilitySummary(origin: string, reverseDns: string): Record<string, unknown> {
  return {
    protocol: 'mcp',
    transport: 'streamable-http',
    serverInfo: {
      name: `${reverseDns}/catalog-mcp`,
      title: 'Huy Tutor Catalog MCP',
      version: '1.0.0',
    },
    endpoint: `${origin}/mcp`,
    serverCard: `${origin}/mcp/server-card`,
    capabilities: {
      tools: { listChanged: false },
    },
    tools: MCP_TOOLS,
  };
}

async function handleSearchDocuments(
  args: Record<string, unknown>,
  origin: string,
  env: PagesEnv
): Promise<McpToolResult | 'invalid_params'> {
  if (args.query !== undefined && typeof args.query !== 'string') return 'invalid_params';
  if (args.category_slug !== undefined && typeof args.category_slug !== 'string') {
    return 'invalid_params';
  }
  const limit = clampInteger(args.limit, 1, 50, 10);
  if (limit === null) return 'invalid_params';

  const params = new URLSearchParams();
  if (typeof args.category_slug === 'string' && args.category_slug.trim()) {
    params.set('category', args.category_slug.trim());
  }
  if (typeof args.query === 'string' && args.query.trim()) {
    params.set('search', args.query.trim());
  }
  const qs = params.toString();
  const path = qs ? `/api/catalog/products?${qs}` : '/api/catalog/products';

  const data = await fetchShopPublicJson<{ ok?: boolean; products?: PublicProduct[] }>(env, path);
  if (!data || data.ok === false || !Array.isArray(data.products)) {
    return {
      content: [{ type: 'text', text: 'Catalog service is temporarily unavailable.' }],
      isError: true,
    };
  }

  const documents = data.products
    .filter((product) => product && product.is_active !== false)
    .slice(0, limit)
    .map((product) => sanitizePublicProductSummary(product, origin));

  const payload = { count: documents.length, documents };
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    isError: false,
  };
}

async function handleListCategories(
  _args: Record<string, unknown>,
  origin: string,
  env: PagesEnv
): Promise<McpToolResult> {
  const data = await fetchShopPublicJson<CatalogInitResponse>(env, '/api/catalog/init');
  if (!data || data.ok === false || !Array.isArray(data.categories)) {
    return {
      content: [{ type: 'text', text: 'Catalog service is temporarily unavailable.' }],
      isError: true,
    };
  }

  const categories = data.categories
    .filter((category) => category && category.is_active !== false)
    .sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0))
    .map((category) => ({
      id: category.id,
      name: category.name,
      slug: category.slug,
      description: category.description,
      sort_order: Number(category.sort_order) || 0,
      url: `${origin}/${encodeURIComponent(category.slug)}`,
    }));

  const payload = { count: categories.length, categories };
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    isError: false,
  };
}

async function handleGetDocumentDetails(
  args: Record<string, unknown>,
  origin: string,
  env: PagesEnv
): Promise<McpToolResult | 'invalid_params'> {
  if (typeof args.slug !== 'string' || !args.slug.trim()) {
    return 'invalid_params';
  }
  const slug = args.slug.trim();

  const data = await fetchShopPublicJson<{
    ok?: boolean;
    product?: PublicProduct;
    relatedProducts?: PublicProduct[];
  }>(env, `/api/catalog/products/${encodeURIComponent(slug)}`);

  if (!data || data.ok === false || !data.product || data.product.is_active === false) {
    return {
      content: [{ type: 'text', text: 'Document not found or unavailable.' }],
      isError: true,
    };
  }

  const document = sanitizePublicProductSummary(data.product, origin);
  const relatedDocuments = Array.isArray(data.relatedProducts)
    ? data.relatedProducts
        .filter((item) => item && item.is_active !== false)
        .map((item) => sanitizePublicProductSummary(item, origin))
    : [];

  const payload = { document, relatedDocuments };
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    isError: false,
  };
}

async function handleListBlogPosts(
  args: Record<string, unknown>,
  origin: string,
  env: PagesEnv
): Promise<McpToolResult | 'invalid_params'> {
  if (args.search !== undefined && typeof args.search !== 'string') return 'invalid_params';
  if (args.category !== undefined && typeof args.category !== 'string') return 'invalid_params';
  const limit = clampInteger(args.limit, 1, 50, 10);
  if (limit === null) return 'invalid_params';

  const params = new URLSearchParams();
  params.set('limit', String(limit));
  if (typeof args.search === 'string' && args.search.trim()) {
    params.set('search', args.search.trim());
  }
  if (typeof args.category === 'string' && args.category.trim()) {
    params.set('category', args.category.trim());
  }

  const data = await fetchShopPublicJson<{
    ok?: boolean;
    posts?: PublicBlogPostSummary[];
    pagination?: {
      page?: number;
      limit?: number;
      totalItems?: number;
      totalPages?: number;
    };
  }>(env, `/api/blog?${params.toString()}`);

  if (!data || data.ok === false || !Array.isArray(data.posts)) {
    return {
      content: [{ type: 'text', text: 'Blog service is temporarily unavailable.' }],
      isError: true,
    };
  }

  const posts = data.posts.map((post) => sanitizeBlogSummary(post, origin));
  const payload = {
    count: posts.length,
    posts,
    pagination: data.pagination ?? null,
  };
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    isError: false,
  };
}

export const onRequestOptions: PagesFunction = () => {
  return new Response(null, {
    status: 204,
    headers: mcpHeaders(),
  });
};

export const onRequestHead: PagesFunction = () => {
  return new Response(null, {
    status: 200,
    headers: mcpHeaders('application/json; charset=utf-8'),
  });
};

export const onRequestGet: PagesFunction = (context) => {
  const { origin, reverseDns } = getOriginInfo(context.request);
  return jsonResponse(buildCapabilitySummary(origin, reverseDns), 200);
};

export const onRequestPost: PagesFunction = async (context) => {
  const { origin, reverseDns } = getOriginInfo(context.request);

  let rawBody: unknown;
  try {
    const text = await context.request.text();
    if (!text.trim()) {
      return jsonRpcError(null, -32700, 'Parse error', 400);
    }
    rawBody = JSON.parse(text);
  } catch {
    return jsonRpcError(null, -32700, 'Parse error', 400);
  }

  if (!isPlainObject(rawBody)) {
    return jsonRpcError(null, -32600, 'Invalid Request', 400);
  }

  const body = rawBody as JsonRpcRequest;
  const hasId = Object.prototype.hasOwnProperty.call(body, 'id') && body.id !== undefined;
  const id: JsonRpcId = hasId && isValidJsonRpcId(body.id) ? body.id : null;

  if (body.jsonrpc !== '2.0' || typeof body.method !== 'string' || !body.method.trim()) {
    return jsonRpcError(id, -32600, 'Invalid Request', 400);
  }

  if (hasId && !isValidJsonRpcId(body.id)) {
    return jsonRpcError(null, -32600, 'Invalid Request', 400);
  }

  const method = body.method.trim();

  if (method === 'notifications/initialized' || (!hasId && method.startsWith('notifications/'))) {
    return new Response(null, {
      status: 202,
      headers: mcpHeaders(),
    });
  }

  if (!hasId) {
    return new Response(null, {
      status: 202,
      headers: mcpHeaders(),
    });
  }

  try {
    if (method === 'initialize') {
      let negotiatedVersion = DEFAULT_PROTOCOL_VERSION;
      if (isPlainObject(body.params) && typeof body.params.protocolVersion === 'string') {
        const requested = body.params.protocolVersion.trim();
        if (SUPPORTED_PROTOCOL_VERSIONS.has(requested)) {
          negotiatedVersion = requested;
        }
      }

      return jsonRpcResult(id, {
        protocolVersion: negotiatedVersion,
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: {
          name: `${reverseDns}/catalog-mcp`,
          title: 'Huy Tutor Catalog MCP',
          version: '1.0.0',
        },
      });
    }

    if (method === 'ping') {
      return jsonRpcResult(id, {});
    }

    if (method === 'tools/list') {
      return jsonRpcResult(id, { tools: MCP_TOOLS });
    }

    if (method === 'tools/call') {
      if (!isPlainObject(body.params) || typeof body.params.name !== 'string') {
        return jsonRpcError(id, -32602, 'Invalid params');
      }

      const toolName = body.params.name.trim();
      const rawArgs = body.params.arguments;
      if (rawArgs !== undefined && !isPlainObject(rawArgs)) {
        return jsonRpcError(id, -32602, 'Invalid params');
      }
      const args = (rawArgs ?? {}) as Record<string, unknown>;

      let outcome: McpToolResult | 'invalid_params';
      switch (toolName) {
        case 'search_documents':
          outcome = await handleSearchDocuments(args, origin, context.env);
          break;
        case 'list_categories':
          outcome = await handleListCategories(args, origin, context.env);
          break;
        case 'get_document_details':
          outcome = await handleGetDocumentDetails(args, origin, context.env);
          break;
        case 'list_blog_posts':
          outcome = await handleListBlogPosts(args, origin, context.env);
          break;
        default:
          return jsonRpcError(id, -32602, 'Invalid params');
      }

      if (outcome === 'invalid_params') {
        return jsonRpcError(id, -32602, 'Invalid params');
      }

      return jsonRpcResult(id, outcome);
    }

    return jsonRpcError(id, -32601, 'Method not found');
  } catch {
    return jsonRpcError(id, -32603, 'Internal error');
  }
};
