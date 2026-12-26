import type { PagesFunction } from '../_shared/cfTypes';
import { corsHeaders, getOriginInfo } from '../_shared/agentContext';

function buildHeaders(): Headers {
  return corsHeaders({
    'Content-Type': 'application/ai-catalog+json; charset=utf-8',
    'Cache-Control': 'public, max-age=3600',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
  });
}

export const onRequestOptions: PagesFunction = () => {
  return new Response(null, {
    status: 204,
    headers: corsHeaders({
      'Cache-Control': 'public, max-age=3600',
      'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Accept',
    }),
  });
};

export const onRequestHead: PagesFunction = () => {
  return new Response(null, {
    status: 200,
    headers: buildHeaders(),
  });
};

export const onRequestGet: PagesFunction = (context) => {
  const { origin, hostname } = getOriginInfo(context.request);

  const payload = {
    specVersion: '1.0',
    host: {
      displayName: 'Huy Tutor',
      url: origin,
    },
    entries: [
      {
        id: `urn:air:${hostname}:catalog:mcp`,
        title: 'Huy Tutor Catalog MCP Server',
        description:
          'Streamable HTTP Model Context Protocol server for searching English learning documents, categories, pricing, and blog articles.',
        type: 'application/mcp-server-card+json',
        url: `${origin}/mcp/server-card`,
        representativeQueries: [
          'Search Huy Tutor English documents by keyword or category',
          'List active document categories and exam prep hubs',
          'Get format pricing in VND for a Huy Tutor document',
          'List recent English learning articles on the Huy Tutor blog',
        ],
      },
      {
        id: `urn:air:${hostname}:catalog:openapi`,
        title: 'Huy Tutor Public Catalog & Blog OpenAPI',
        description:
          'OpenAPI 3.1.0 specification covering public read-only catalog, categories, blog posts, custom pages, and edge health endpoints.',
        type: 'application/openapi+json',
        url: `${origin}/openapi.json`,
        representativeQueries: [
          'Inspect public REST API endpoints for Huy Tutor catalog and blog',
          'Fetch active products and VND format pricing via HTTP GET',
          'Check Huy Tutor public API health and schema definitions',
        ],
      },
      {
        id: `urn:air:${hostname}:skills:index`,
        title: 'Huy Tutor Agent Skills Index',
        description:
          'Agent Skills Discovery v0.2.0 manifest with SHA-256 verified SKILL.md guides for browsing the catalog and reading study blog posts.',
        type: 'application/json',
        url: `${origin}/.well-known/agent-skills/index.json`,
        representativeQueries: [
          'Find agent workflow instructions for browsing Huy Tutor documents',
          'Discover how to read Huy Tutor English blog guides',
          'Verify Agent Skills SHA-256 content digests before execution',
        ],
      },
    ],
  };

  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: buildHeaders(),
  });
};
