import type { Request, Response } from 'express';
import { supabaseRest } from '../config/db.js';

const FOOTER_CONFIG_KEYS = [
  'footer_brand',
  'footer_info_sections',
  'footer_policy_links',
  'footer_social_links',
] as const;

const GENERIC_ERROR_MESSAGE =
  'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.';

type FooterTextFormat = 'plain' | 'markdown' | 'html';

export interface ShopFooterConfigPayload {
  footer_brand: {
    logo_url?: string;
    logo_alt?: string;
    slogan?: string;
    slogan_format?: FooterTextFormat;
    home_url?: string;
  } | null;
  footer_info_sections: Array<{
    id: string;
    header: string;
    header_url?: string;
    items: Array<{
      id: string;
      text: string;
      text_format?: FooterTextFormat;
      url?: string;
    }>;
  }>;
  footer_policy_links: Array<{
    id: string;
    label: string;
    url: string;
    order_index?: number;
    is_active: boolean;
  }>;
  footer_social_links: Array<{
    id: string;
    platform: string;
    label: string;
    url: string;
    icon: string;
    icon_url?: string;
    is_active: boolean;
  }>;
}

function normalizeFooterPayload(
  raw: Record<string, unknown> | null | undefined
): ShopFooterConfigPayload {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    footer_brand:
      source.footer_brand && typeof source.footer_brand === 'object'
        ? (source.footer_brand as ShopFooterConfigPayload['footer_brand'])
        : null,
    footer_info_sections: Array.isArray(source.footer_info_sections)
      ? (source.footer_info_sections as ShopFooterConfigPayload['footer_info_sections'])
      : [],
    footer_policy_links: Array.isArray(source.footer_policy_links)
      ? (source.footer_policy_links as ShopFooterConfigPayload['footer_policy_links'])
      : [],
    footer_social_links: Array.isArray(source.footer_social_links)
      ? (source.footer_social_links as ShopFooterConfigPayload['footer_social_links'])
      : [],
  };
}

async function fetchFromShopApi(): Promise<ShopFooterConfigPayload | null> {
  const rawShopApiUrl = process.env.SHOP_API_URL;
  if (!rawShopApiUrl) return null;

  const base = rawShopApiUrl.trim().replace(/\/+$/, '');
  if (!base) return null;

  try {
    const res = await fetch(`${base}/api/catalog/footer`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const json = (await res.json()) as { footer?: Record<string, unknown> };
      if (json?.footer) {
        return normalizeFooterPayload(json.footer);
      }
    }
  } catch {
    // Fall through to /api/catalog/init or shared Supabase site_configs
  }

  try {
    const initRes = await fetch(`${base}/api/catalog/init`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    if (initRes.ok) {
      const json = (await initRes.json()) as {
        siteConfigs?: Record<string, unknown>;
      };
      if (json?.siteConfigs) {
        return normalizeFooterPayload(json.siteConfigs);
      }
    }
  } catch {
    // Fall back to shared Supabase site_configs
  }

  return null;
}

export async function getFooterConfig(
  _req: Request,
  res: Response
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');

  try {
    const fromShopApi = await fetchFromShopApi();
    if (fromShopApi) {
      res.status(200).json({ ok: true, footer: fromShopApi });
      return;
    }

    const keysFilter = FOOTER_CONFIG_KEYS.join(',');
    const dbRes = await supabaseRest(
      `site_configs?select=key,value&key=in.(${keysFilter})`,
      { method: 'GET' }
    );

    if (!dbRes.ok) {
      console.error('[FOOTER_CONFIG_ERROR] Supabase status:', dbRes.status);
      res.status(500).json({
        success: false,
        error: {
          code: 'FOOTER_CONFIG_UNAVAILABLE',
          message: GENERIC_ERROR_MESSAGE,
        },
      });
      return;
    }

    const rows = (await dbRes.json()) as Array<{ key?: string; value?: unknown }>;
    const configMap: Record<string, unknown> = {};
    for (const row of Array.isArray(rows) ? rows : []) {
      if (row?.key) {
        configMap[row.key] = row.value;
      }
    }

    res.status(200).json({
      ok: true,
      footer: normalizeFooterPayload(configMap),
    });
  } catch (err) {
    console.error('[FOOTER_CONFIG_ERROR]', err);
    res.status(500).json({
      success: false,
      error: {
        code: 'FOOTER_CONFIG_UNAVAILABLE',
        message: GENERIC_ERROR_MESSAGE,
      },
    });
  }
}
