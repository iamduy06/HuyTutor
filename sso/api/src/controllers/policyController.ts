import type { Request, Response } from 'express';
import { supabaseRest } from '../config/db.js';

export interface PolicyLinkSummary {
  slug: string;
  title: string;
  url: string;
}

export interface PolicyLinksPayload {
  terms: PolicyLinkSummary;
  privacy: PolicyLinkSummary;
  policies: PolicyLinkSummary[];
}

interface PolicyCandidate {
  slug: string;
  title: string;
  aliases: string[];
  rawUrl: string;
  order: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const GENERIC_ERROR_MESSAGE =
  'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.';

let cachedPayload: { data: PolicyLinksPayload; expiresAt: number } | null = null;

function normalizeSlug(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^\/+|\/+$/g, '');
}

function getShopBaseUrl(): string {
  return (process.env.SHOP_URL || '').trim().replace(/\/+$/, '');
}

function buildPolicyUrl(shopBase: string, rawPathOrSlug: string): string {
  const trimmed = String(rawPathOrSlug || '').trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const cleanSlug = normalizeSlug(trimmed);
  if (!cleanSlug) return shopBase || '/';
  return shopBase ? `${shopBase}/${cleanSlug}` : `/${cleanSlug}`;
}

function normalizeTextForMatch(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase();
}

function candidateMatches(candidate: PolicyCandidate, keywords: string[]): boolean {
  const haystack = [
    candidate.slug,
    candidate.rawUrl,
    candidate.title,
    ...candidate.aliases,
  ]
    .map(normalizeTextForMatch)
    .join(' ');
  return keywords.some((kw) => haystack.includes(kw));
}

async function resolvePolicyLinksFromDb(): Promise<PolicyLinksPayload> {
  const shopBase = getShopBaseUrl();

  const [pagesRes, configRes] = await Promise.all([
    supabaseRest(
      'custom_pages?select=slug,title,aliases,is_active,sort_order&is_active=eq.true&order=sort_order.asc',
      { method: 'GET' }
    ),
    supabaseRest('site_configs?select=key,value&key=eq.footer_policy_links', {
      method: 'GET',
    }),
  ]);

  const candidates: PolicyCandidate[] = [];
  const seenKeys = new Set<string>();

  if (configRes.ok) {
    const configRows = (await configRes.json()) as Array<{ key?: string; value?: unknown }>;
    const rawLinks = Array.isArray(configRows?.[0]?.value) ? configRows[0].value : [];
    const activeFooterLinks = rawLinks
      .filter((item: any) => item && item.is_active !== false && (item.url || item.slug))
      .sort((a: any, b: any) => (Number(a.order_index) || 0) - (Number(b.order_index) || 0));

    for (const item of activeFooterLinks) {
      const rawUrl = String(item.url || item.slug || '').trim();
      const slug = /^https?:\/\//i.test(rawUrl) ? normalizeSlug(item.slug || '') : normalizeSlug(rawUrl);
      const dedupeKey = (slug || rawUrl).toLowerCase();
      if (!dedupeKey || seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      candidates.push({
        slug,
        title: String(item.label || item.title || slug).trim(),
        aliases: [],
        rawUrl,
        order: Number(item.order_index) || 0,
      });
    }
  }

  if (pagesRes.ok) {
    const pageRows = (await pagesRes.json()) as Array<{
      slug?: string;
      title?: string;
      aliases?: unknown;
      sort_order?: number;
    }>;

    for (const page of Array.isArray(pageRows) ? pageRows : []) {
      const slug = normalizeSlug(String(page.slug || ''));
      if (!slug) continue;
      const dedupeKey = slug.toLowerCase();
      const aliases = Array.isArray(page.aliases)
        ? page.aliases.map((a) => normalizeSlug(String(a))).filter(Boolean)
        : [];
      const existing = candidates.find((c) => c.slug.toLowerCase() === dedupeKey);
      if (existing) {
        existing.aliases = aliases;
        if (!existing.title && page.title) {
          existing.title = String(page.title).trim();
        }
        continue;
      }
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      candidates.push({
        slug,
        title: String(page.title || slug).trim(),
        aliases,
        rawUrl: slug,
        order: 1000 + (Number(page.sort_order) || 0),
      });
    }
  }

  const policies: PolicyLinkSummary[] = candidates.map((c) => ({
    slug: c.slug,
    title: c.title,
    url: buildPolicyUrl(shopBase, c.rawUrl || c.slug),
  }));

  const privacyMatch = candidates.find((c) =>
    candidateMatches(c, ['bao-mat', 'bao mat', 'privacy'])
  );

  const termsMatch =
    candidates.find((c) =>
      candidateMatches(c, ['dieu-khoan', 'dieu khoan', 'terms'])
    ) ||
    candidates.find((c) =>
      candidateMatches(c, ['ban-quyen', 'ban quyen', 'copyright'])
    );

  const privacy: PolicyLinkSummary = privacyMatch
    ? {
        slug: privacyMatch.slug,
        title: privacyMatch.title,
        url: buildPolicyUrl(shopBase, privacyMatch.rawUrl || privacyMatch.slug),
      }
    : {
        slug: 'chinh-sach-bao-mat',
        title: 'Chính sách bảo mật',
        url: buildPolicyUrl(shopBase, 'chinh-sach-bao-mat'),
      };

  const terms: PolicyLinkSummary = termsMatch
    ? {
        slug: termsMatch.slug,
        title: termsMatch.title,
        url: buildPolicyUrl(shopBase, termsMatch.rawUrl || termsMatch.slug),
      }
    : {
        slug: 'chinh-sach-ban-quyen',
        title: 'Điều khoản sử dụng',
        url: buildPolicyUrl(shopBase, 'chinh-sach-ban-quyen'),
      };

  return {
    terms,
    privacy,
    policies,
  };
}

export async function getPolicyLinks(_req: Request, res: Response): Promise<void> {
  try {
    const now = Date.now();
    if (cachedPayload && cachedPayload.expiresAt > now) {
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({ success: true, ...cachedPayload.data });
      return;
    }

    const payload = await resolvePolicyLinksFromDb();
    cachedPayload = {
      data: payload,
      expiresAt: now + CACHE_TTL_MS,
    };

    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ success: true, ...payload });
  } catch (err) {
    console.error('[POLICY_LINKS_ERROR]', err);
    res.status(500).json({
      success: false,
      error: {
        code: 'POLICY_LINKS_UNAVAILABLE',
        message: GENERIC_ERROR_MESSAGE,
      },
    });
  }
}
