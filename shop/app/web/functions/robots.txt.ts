import type { PagesFunction } from './_shared/cfTypes';
import { getOriginInfo } from './_shared/agentContext';

function buildRobotsTxt(origin: string): string {
  return [
    '# Huy Tutor crawl policy & AI Content Signals',
    'Content-Signal: ai-train=no, search=yes, ai-input=yes',
    '',
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /my-library',
    'Disallow: /reset-password',
    'Disallow: /api/',
    '',
    '# AI Search crawlers (allowed for AI answers & citations)',
    'User-agent: OAI-SearchBot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /my-library',
    'Disallow: /reset-password',
    'Disallow: /api/',
    '',
    'User-agent: Claude-SearchBot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /my-library',
    'Disallow: /reset-password',
    'Disallow: /api/',
    '',
    'User-agent: PerplexityBot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /my-library',
    'Disallow: /reset-password',
    'Disallow: /api/',
    '',
    '# AI Training crawlers (blocked from model training)',
    'User-agent: GPTBot',
    'Disallow: /',
    '',
    'User-agent: ClaudeBot',
    'Disallow: /',
    '',
    'User-agent: Google-Extended',
    'Disallow: /',
    '',
    'User-agent: CCBot',
    'Disallow: /',
    '',
    'User-agent: Bytespider',
    'Disallow: /',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

const HEADERS = {
  'Content-Type': 'text/plain; charset=utf-8',
  'Cache-Control': 'public, max-age=3600',
};

export const onRequestGet: PagesFunction = async (context) => {
  const { origin } = getOriginInfo(context.request);
  return new Response(buildRobotsTxt(origin), {
    status: 200,
    headers: HEADERS,
  });
};

export const onRequestHead: PagesFunction = async () => {
  return new Response(null, {
    status: 200,
    headers: HEADERS,
  });
};
