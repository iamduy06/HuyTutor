import type { PagesFunction } from '../_shared/cfTypes';
import { corsHeaders, getOriginInfo } from '../_shared/agentContext';

function buildHeaders(): Headers {
  return corsHeaders({
    'Content-Type': 'application/mcp-server-card+json; charset=utf-8',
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
  const { origin, reverseDns } = getOriginInfo(context.request);

  const payload = {
    $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
    name: `${reverseDns}/catalog-mcp`,
    version: '1.0.0',
    description: 'Read-only catalog, category, pricing and blog discovery for Huy Tutor.',
    remotes: [
      {
        type: 'streamable-http',
        url: `${origin}/mcp`,
      },
    ],
  };

  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: buildHeaders(),
  });
};
