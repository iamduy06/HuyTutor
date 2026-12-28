import type { PagesFunction } from './_shared/cfTypes';
import {
  acceptsMarkdown,
  buildDiscoveryLinkHeader,
  getOriginInfo,
  renderRouteAsMarkdown,
} from './_shared/agentContext';
import { escapeAttr, resolveRouteSeoData } from './_shared/seoEdge';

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
  context.passThroughOnException?.();
  const { request, env } = context;
  const url = new URL(request.url);

  if (shouldBypassAgentMiddleware(url.pathname)) {
    return context.next();
  }

  const method = request.method.toUpperCase();
  const isGetOrHead = method === 'GET' || method === 'HEAD';
  const { origin } = getOriginInfo(request);

  if (isGetOrHead && acceptsMarkdown(request)) {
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

  const responseWithHeaders = new Response(upstreamResponse.body, {
    status: upstreamResponse.status,
    statusText: upstreamResponse.statusText,
    headers,
  });

  if (method !== 'GET' || upstreamResponse.status !== 200 || typeof HTMLRewriter !== 'function') {
    return responseWithHeaders;
  }

  try {
    const seo = await resolveRouteSeoData(
      url.pathname,
      origin,
      env,
      context.waitUntil ? (p) => context.waitUntil(p) : undefined
    );

    const headTagsHtml = [
      `<link rel="canonical" href="${escapeAttr(seo.canonicalUrl)}" />`,
      `<meta property="og:type" content="${escapeAttr(seo.ogType)}" />`,
      `<meta property="og:site_name" content="${escapeAttr(seo.siteName)}" />`,
      `<meta property="og:locale" content="vi_VN" />`,
      `<meta property="og:title" content="${escapeAttr(seo.title)}" />`,
      `<meta property="og:description" content="${escapeAttr(seo.description)}" />`,
      `<meta property="og:url" content="${escapeAttr(seo.canonicalUrl)}" />`,
      `<meta property="og:image" content="${escapeAttr(seo.ogImage)}" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
      `<meta name="twitter:title" content="${escapeAttr(seo.title)}" />`,
      `<meta name="twitter:description" content="${escapeAttr(seo.description)}" />`,
      `<meta name="twitter:image" content="${escapeAttr(seo.ogImage)}" />`,
      `<script type="application/ld+json">${seo.jsonLdScript}</script>`,
    ].join('');

    return new HTMLRewriter()
      .on('title', {
        element(el) {
          el.setInnerContent(seo.title);
        },
      })
      .on('meta[name="description"]', {
        element(el) {
          el.setAttribute('content', seo.description);
        },
      })
      .on('link[rel="canonical"]', {
        element(el) {
          el.remove();
        },
      })
      .on('meta[property^="og:"]', {
        element(el) {
          el.remove();
        },
      })
      .on('meta[name^="twitter:"]', {
        element(el) {
          el.remove();
        },
      })
      .on('script[type="application/ld+json"]', {
        element(el) {
          el.remove();
        },
      })
      .on('head', {
        element(el) {
          el.append(headTagsHtml, { html: true });
        },
      })
      .on('div#root', {
        element(el) {
          el.setInnerContent(seo.rootHtml, { html: true });
        },
      })
      .transform(responseWithHeaders);
  } catch {
    return responseWithHeaders;
  }
};
