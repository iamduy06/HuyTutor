import type { PagesFunction } from './_shared/cfTypes';
import { corsHeaders, getOriginInfo } from './_shared/agentContext';

function buildOpenApiDocument(origin: string): Record<string, unknown> {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Huy Tutor Public Catalog & Content API',
      version: '1.0.0',
      description:
        'Public, read-only HTTP and MCP discovery endpoints for Huy Tutor English learning documents, categories, VND pricing, custom pages, and blog articles.',
    },
    servers: [
      {
        url: origin,
        description: 'Current deployment origin',
      },
    ],
    paths: {
      '/api/health': {
        get: {
          operationId: 'getEdgeHealth',
          summary: 'Check edge and upstream catalog service health',
          responses: {
            '200': {
              description: 'Health check status payload',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      ok: { type: 'boolean' },
                      status: { type: 'string', enum: ['pass', 'degraded'] },
                      edge: { type: 'string' },
                      upstreamConfigured: { type: 'boolean' },
                      upstream: {
                        type: ['object', 'null'],
                        properties: {
                          ok: { type: 'boolean' },
                          service: { type: 'string' },
                        },
                      },
                      timestamp: { type: 'string', format: 'date-time' },
                    },
                    required: ['ok', 'status', 'edge', 'upstreamConfigured', 'timestamp'],
                  },
                },
              },
            },
          },
        },
      },
      '/api/catalog/init': {
        get: {
          operationId: 'getCatalogInit',
          summary: 'Retrieve public catalog bootstrap payload (categories, combo rules, active products, custom pages)',
          responses: {
            '200': {
              description: 'Public catalog initialization object',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      ok: { type: 'boolean' },
                      categories: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/PublicCategory' },
                      },
                      comboRules: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/PublicComboRule' },
                      },
                      products: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/PublicProduct' },
                      },
                      customPages: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/PublicCustomPage' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/api/catalog/products': {
        get: {
          operationId: 'listCatalogProducts',
          summary: 'List or search active public documents',
          parameters: [
            {
              name: 'category',
              in: 'query',
              required: false,
              schema: { type: 'string' },
              description: 'Optional category slug filter',
            },
            {
              name: 'search',
              in: 'query',
              required: false,
              schema: { type: 'string' },
              description: 'Optional keyword search query',
            },
          ],
          responses: {
            '200': {
              description: 'Filtered list of active documents',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      ok: { type: 'boolean' },
                      count: { type: 'integer' },
                      products: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/PublicProduct' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/api/catalog/products/{slug}': {
        get: {
          operationId: 'getCatalogProductBySlug',
          summary: 'Get public metadata, specs, and VND format pricing for a document by slug or code',
          parameters: [
            {
              name: 'slug',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': {
              description: 'Document details and related items',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      ok: { type: 'boolean' },
                      product: { $ref: '#/components/schemas/PublicProduct' },
                      relatedProducts: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/PublicProduct' },
                      },
                    },
                  },
                },
              },
            },
            '404': { description: 'Document not found' },
          },
        },
      },
      '/api/catalog/categories/{slug}': {
        get: {
          operationId: 'getCatalogCategoryBySlug',
          summary: 'Get category metadata and active documents in that category',
          parameters: [
            {
              name: 'slug',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': {
              description: 'Category details and products',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      ok: { type: 'boolean' },
                      category: { $ref: '#/components/schemas/PublicCategory' },
                      products: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/PublicProduct' },
                      },
                    },
                  },
                },
              },
            },
            '404': { description: 'Category not found' },
          },
        },
      },
      '/api/pages': {
        get: {
          operationId: 'listPublicPages',
          summary: 'List active public informational and policy pages',
          responses: {
            '200': {
              description: 'List of active public custom pages',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      ok: { type: 'boolean' },
                      pages: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/PublicCustomPage' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/api/pages/{slug}': {
        get: {
          operationId: 'getPublicPageBySlug',
          summary: 'Get a single active public page by slug or alias',
          parameters: [
            {
              name: 'slug',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': {
              description: 'Public page details',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      ok: { type: 'boolean' },
                      page: { $ref: '#/components/schemas/PublicCustomPage' },
                    },
                  },
                },
              },
            },
            '404': { description: 'Page not found' },
          },
        },
      },
      '/api/blog': {
        get: {
          operationId: 'listPublicBlogPosts',
          summary: 'List published English learning blog posts (up to 50 per page)',
          parameters: [
            { name: 'category', in: 'query', required: false, schema: { type: 'string' } },
            { name: 'tag', in: 'query', required: false, schema: { type: 'string' } },
            { name: 'search', in: 'query', required: false, schema: { type: 'string' } },
            { name: 'featured', in: 'query', required: false, schema: { type: 'boolean' } },
            { name: 'page', in: 'query', required: false, schema: { type: 'integer', minimum: 1 } },
            {
              name: 'limit',
              in: 'query',
              required: false,
              schema: { type: 'integer', minimum: 1, maximum: 50 },
            },
          ],
          responses: {
            '200': {
              description: 'Paginated list of published blog summaries',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      ok: { type: 'boolean' },
                      posts: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/PublicBlogPostSummary' },
                      },
                      pagination: {
                        type: 'object',
                        properties: {
                          page: { type: 'integer' },
                          limit: { type: 'integer' },
                          totalItems: { type: 'integer' },
                          totalPages: { type: 'integer' },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/api/blog/categories': {
        get: {
          operationId: 'listBlogCategories',
          summary: 'List active blog categories',
          responses: {
            '200': {
              description: 'Active blog categories',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      ok: { type: 'boolean' },
                      categories: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/PublicCategory' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      '/api/blog/{slug}': {
        get: {
          operationId: 'getPublicBlogPostBySlug',
          summary: 'Read a published blog post by slug',
          parameters: [
            {
              name: 'slug',
              in: 'path',
              required: true,
              schema: { type: 'string' },
            },
          ],
          responses: {
            '200': {
              description: 'Blog post detail and related posts',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      ok: { type: 'boolean' },
                      post: { $ref: '#/components/schemas/PublicBlogPostDetail' },
                      relatedPosts: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/PublicBlogPostSummary' },
                      },
                    },
                  },
                },
              },
            },
            '404': { description: 'Blog post not found' },
          },
        },
      },
      '/mcp': {
        post: {
          operationId: 'invokeMcpJsonRpc',
          summary: 'Model Context Protocol (Streamable HTTP JSON-RPC 2.0) read-only discovery endpoint',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    jsonrpc: { type: 'string', enum: ['2.0'] },
                    id: { type: ['string', 'integer', 'null'] },
                    method: { type: 'string' },
                    params: { type: 'object' },
                  },
                  required: ['jsonrpc', 'method'],
                },
              },
            },
          },
          responses: {
            '200': { description: 'JSON-RPC 2.0 response payload' },
            '202': { description: 'Notification accepted' },
          },
        },
      },
    },
    components: {
      schemas: {
        PublicProductFormat: {
          type: 'object',
          properties: {
            format_code: { type: 'string' },
            price: { type: 'number' },
            is_active: { type: 'boolean' },
          },
        },
        PublicProduct: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            code: { type: 'string' },
            title: { type: 'string' },
            slug: { type: 'string' },
            category_slug: { type: 'string' },
            category_name: { type: 'string' },
            sub_section: { type: 'string' },
            badge_text: { type: 'string' },
            short_desc: { type: 'string' },
            is_featured: { type: 'boolean' },
            is_combo_eligible: { type: 'boolean' },
            is_active: { type: 'boolean' },
            topics: { type: 'array', items: { type: 'string' } },
            features: { type: 'array', items: { type: 'string' } },
            formats: {
              type: 'array',
              items: { $ref: '#/components/schemas/PublicProductFormat' },
            },
          },
        },
        PublicCategory: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            slug: { type: 'string' },
            description: { type: 'string' },
            sort_order: { type: 'integer' },
            is_active: { type: 'boolean' },
          },
        },
        PublicComboRule: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            min_quantity: { type: 'integer' },
            discount_percent: { type: 'number' },
            is_active: { type: 'boolean' },
          },
        },
        PublicCustomPage: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            slug: { type: 'string' },
            title: { type: 'string' },
            meta_description: { type: 'string' },
            is_active: { type: 'boolean' },
            updated_at: { type: 'string' },
          },
        },
        PublicBlogPostSummary: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            slug: { type: 'string' },
            title: { type: 'string' },
            excerpt: { type: 'string' },
            category_slug: { type: 'string' },
            category_name: { type: 'string' },
            tags: { type: 'array', items: { type: 'string' } },
            author_name: { type: 'string' },
            reading_time_minutes: { type: 'integer' },
            published_at: { type: ['string', 'null'] },
            updated_at: { type: 'string' },
          },
        },
        PublicBlogPostDetail: {
          allOf: [
            { $ref: '#/components/schemas/PublicBlogPostSummary' },
            {
              type: 'object',
              properties: {
                content_html: { type: 'string' },
                meta_title: { type: 'string' },
                meta_description: { type: 'string' },
              },
            },
          ],
        },
      },
    },
  };
}

function createHeaders(): Headers {
  return corsHeaders({
    'Content-Type': 'application/openapi+json; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
  });
}

export const onRequestOptions: PagesFunction = async () => {
  return new Response(null, {
    status: 204,
    headers: corsHeaders({
      'Cache-Control': 'public, max-age=3600',
    }),
  });
};

export const onRequestGet: PagesFunction = async (context) => {
  const { origin } = getOriginInfo(context.request);
  const spec = buildOpenApiDocument(origin);
  return new Response(JSON.stringify(spec, null, 2), {
    status: 200,
    headers: createHeaders(),
  });
};

export const onRequestHead: PagesFunction = async () => {
  return new Response(null, {
    status: 200,
    headers: createHeaders(),
  });
};
