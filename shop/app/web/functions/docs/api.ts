import type { PagesFunction } from '../_shared/cfTypes';
import { corsHeaders, getOriginInfo } from '../_shared/agentContext';

function buildApiDocsMarkdown(origin: string): string {
  return [
    '# Huy Tutor — Public Read-Only Agent & Developer API Documentation',
    '',
    `Base Origin: \`${origin}\``,
    '',
    'This interface provides strictly public, read-only access to Huy Tutor English learning documents, categories, VND pricing, informational pages, and published blog posts.',
    '',
    '## Discovery Endpoints',
    '',
    `- **API Catalog (RFC 9727)**: \`${origin}/.well-known/api-catalog\``,
    `- **ARD Capability Manifest**: \`${origin}/.well-known/ai-catalog.json\``,
    `- **Agent Skills Index (v0.2.0)**: \`${origin}/.well-known/agent-skills/index.json\``,
    `- **OpenAPI 3.1 Specification**: \`${origin}/openapi.json\``,
    `- **MCP Server Card (SEP-2127)**: \`${origin}/mcp/server-card\``,
    `- **MCP Streamable HTTP**: \`${origin}/mcp\``,
    `- **Health Status**: \`${origin}/api/health\``,
    `- **Sitemap**: \`${origin}/sitemap.xml\``,
    '',
    '## Content Negotiation (Markdown for Agents)',
    '',
    'Any public storefront route supports `Accept: text/markdown` on `GET` and `HEAD` requests to return clean Markdown instead of HTML:',
    '',
    '```http',
    'GET /combo-thpt HTTP/1.1',
    'Accept: text/markdown',
    '```',
    '',
    '## Public Catalog Endpoints',
    '',
    '- `GET /api/catalog/init` — Returns active categories, combo rules, active documents, and active custom pages.',
    '- `GET /api/catalog/products?category={slug}&search={query}` — Filters active documents by category slug or keyword.',
    '- `GET /api/catalog/products/{slug}` — Fetches document details, specifications, and VND format pricing (`Word`, `PDF`, `Flashcard`, etc.).',
    '- `GET /api/catalog/categories/{slug}` — Fetches category metadata and active documents.',
    '- `GET /api/pages` and `GET /api/pages/{slug}` — Fetches active informational and policy pages.',
    '',
    '## Public Blog Endpoints',
    '',
    '- `GET /api/blog?category={slug}&tag={tag}&search={query}&page={n}&limit={1..50}` — Paginated list of published blog posts (upstream clamps `limit` to 50).',
    '- `GET /api/blog/categories` — Lists active blog categories.',
    '- `GET /api/blog/{slug}` — Retrieves a published blog article.',
    '',
    '## Model Context Protocol (MCP)',
    '',
    `Send JSON-RPC 2.0 requests via \`POST ${origin}/mcp\` with \`Content-Type: application/json\`.`,
    'Available read-only tools:',
    '',
    '1. `search_documents` — Search active documents by keyword or category slug.',
    '2. `list_categories` — List active document categories.',
    '3. `get_document_details` — Inspect full public details and VND pricing for a document slug.',
    '4. `list_blog_posts` — Search or list published English learning blog articles.',
    '',
  ].join('\n');
}

function createHeaders(): Headers {
  return corsHeaders({
    'Content-Type': 'text/markdown; charset=utf-8',
    Vary: 'Accept',
    'Cache-Control': 'public, max-age=3600',
  });
}

export const onRequestOptions: PagesFunction = async () => {
  return new Response(null, {
    status: 204,
    headers: corsHeaders({
      Vary: 'Accept',
      'Cache-Control': 'public, max-age=3600',
    }),
  });
};

export const onRequestGet: PagesFunction = async (context) => {
  const { origin } = getOriginInfo(context.request);
  return new Response(buildApiDocsMarkdown(origin), {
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
