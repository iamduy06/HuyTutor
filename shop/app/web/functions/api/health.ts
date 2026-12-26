import type { PagesFunction } from '../_shared/cfTypes';
import {
  corsHeaders,
  fetchShopPublicJson,
  getApiBaseUrl,
} from '../_shared/agentContext';

interface UpstreamHealthResponse {
  ok?: boolean;
  service?: string;
}

function createHealthHeaders(): Headers {
  return corsHeaders({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
}

export const onRequestOptions: PagesFunction = async () => {
  return new Response(null, {
    status: 204,
    headers: corsHeaders({
      'Cache-Control': 'no-store',
    }),
  });
};

export const onRequestGet: PagesFunction = async (context) => {
  const apiBaseUrl = getApiBaseUrl(context.env);
  const upstream = apiBaseUrl
    ? await fetchShopPublicJson<UpstreamHealthResponse>(context.env, '/health', 4000)
    : null;

  const isHealthy = Boolean(upstream && upstream.ok);

  const payload = {
    ok: true,
    status: isHealthy ? 'pass' : 'degraded',
    edge: 'cloudflare-pages',
    upstreamConfigured: Boolean(apiBaseUrl),
    upstream: isHealthy
      ? {
          ok: true,
          service: upstream?.service || 'huytutor-api',
        }
      : null,
    timestamp: new Date().toISOString(),
  };

  return new Response(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: createHealthHeaders(),
  });
};

export const onRequestHead: PagesFunction = async () => {
  return new Response(null, {
    status: 200,
    headers: createHealthHeaders(),
  });
};
