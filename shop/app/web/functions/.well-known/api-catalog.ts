import type { PagesFunction } from '../_shared/cfTypes';
import { corsHeaders, getOriginInfo } from '../_shared/agentContext';

function buildHeaders(): Headers {
  return corsHeaders({
    'Content-Type': 'application/linkset+json; charset=utf-8',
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
  const { origin } = getOriginInfo(context.request);

  const payload = {
    linkset: [
      {
        anchor: `${origin}/api`,
        'service-desc': [
          {
            href: `${origin}/openapi.json`,
            type: 'application/openapi+json',
          },
        ],
        'service-doc': [
          {
            href: `${origin}/docs/api`,
            type: 'text/markdown',
          },
        ],
        status: [
          {
            href: `${origin}/api/health`,
            type: 'application/json',
          },
        ],
      },
    ],
  };

  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: buildHeaders(),
  });
};
