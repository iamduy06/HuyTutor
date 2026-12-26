import type { PagesFunction } from './_shared/cfTypes';
import {
  acceptsMarkdown,
  buildDiscoveryLinkHeader,
  getOriginInfo,
  renderRouteAsMarkdown,
} from './_shared/agentContext';

const STATIC_EXT_REGEX =
  /\.(js|css|png|jpg|jpeg|webp|gif|svg|woff|woff2|ttf|ico|map|json|xml|txt|md)$/i;

const EXACT_BYPASS_PATHS = new Set([
  '/favicon.png',
  '/logo.png',
  '/robots.txt',
  '/sitemap.xml',
  '/openapi.json',
  '/reset-password',
]);

const PREFIX_BYPASS_PATHS = [
  '/assets/',
  '/.well-known/',
  '/mcp',
  '/docs/',
  '/api/',
  '/admin',
  '/my-library',
  '/reset-password/',
];

function shouldBypassAgentMiddleware(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  if (EXACT_BYPASS_PATHS.has(lower)) {
    return true;
  }

  for (const prefix of PREFIX_BYPASS_PATHS) {
    if (prefix.endsWith('/')) {
      if (lower.startsWith(prefix)) {
        return true;
      }
    } else if (lower === prefix || lower.startsWith(`${prefix}/`)) {
      return true;
    }
  }

  if (STATIC_EXT_REGEX.test(lower)) {
    return true;
  }

  return false;
}

function appendVaryAccept(headers: Headers): void {
  const existing = headers.get('vary');
  if (!existing) {
    headers.set('Vary', 'Accept');
    return;
  }

  const tokens = existing
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);

  if (!tokens.includes('accept') && !tokens.includes('*')) {
    headers.set('Vary', `${existing}, Accept`);
  }
}

export const onRequest: PagesFunction = async (context) => {
  const { request, env } = context;
  const url = new URL(request.url);

  if (shouldBypassAgentMiddleware(url.pathname)) {
    return context.next();
  }

  const method = request.method.toUpperCase();
  const isGetOrHead = method === 'GET' || method === 'HEAD';

  if (isGetOrHead && acceptsMarkdown(request)) {
    const { origin } = getOriginInfo(request);
    const markdown = await renderRouteAsMarkdown(url.pathname, origin, env);
    const headers = new Headers({
      'Content-Type': 'text/markdown; charset=utf-8',
      Vary: 'Accept',
      Link: buildDiscoveryLinkHeader(),
      'Cache-Control': 'public, max-age=300',
    });

    return new Response(method === 'HEAD' ? null : markdown, {
      status: 200,
      headers,
    });
  }

  const upstreamResponse = await context.next();
  const contentType = (upstreamResponse.headers.get('content-type') || '').toLowerCase();

  if (!contentType.includes('text/html')) {
    return upstreamResponse;
  }

  const headers = new Headers(upstreamResponse.headers);
  appendVaryAccept(headers);
  headers.append('Link', buildDiscoveryLinkHeader());

  return new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers,
  });
};
