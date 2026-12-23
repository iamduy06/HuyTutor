import { Router } from 'express';
import type { Request, Response } from 'express';
import { getAdminClient } from '../config/supabase.js';

const router = Router();

const FOOTER_CONFIG_KEYS = [
  'footer_brand',
  'footer_info_sections',
  'footer_policy_links',
  'footer_social_links',
] as const;

export interface ShopFooterConfigPayload {
  footer_brand: {
    logo_url?: string;
    logo_alt?: string;
    slogan?: string;
    slogan_format?: 'plain' | 'markdown' | 'html';
    home_url?: string;
  } | null;
  footer_info_sections: Array<{
    id: string;
    header: string;
    header_url?: string;
    items: Array<{
      id: string;
      text: string;
      text_format?: 'plain' | 'markdown' | 'html';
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

function normalizeFooterPayload(raw: Record<string, any> | null | undefined): ShopFooterConfigPayload {
  const source = raw || {};
  return {
    footer_brand:
      source.footer_brand && typeof source.footer_brand === 'object' ? source.footer_brand : null,
    footer_info_sections: Array.isArray(source.footer_info_sections)
      ? source.footer_info_sections
      : [],
    footer_policy_links: Array.isArray(source.footer_policy_links)
      ? source.footer_policy_links
      : [],
    footer_social_links: Array.isArray(source.footer_social_links)
      ? source.footer_social_links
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
      const json = (await res.json()) as { footer?: Record<string, any> };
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
      const json = (await initRes.json()) as { siteConfigs?: Record<string, any> };
      if (json?.siteConfigs) {
        return normalizeFooterPayload(json.siteConfigs);
      }
    }
  } catch {
    // Fall back to shared Supabase site_configs
  }

  return null;
}

// GET /site-configs/footer - Public Shop-synced footer configuration
router.get('/site-configs/footer', async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');

  const fromShopApi = await fetchFromShopApi();
  if (fromShopApi) {
    return res.status(200).json({ footer: fromShopApi });
  }

  const admin = getAdminClient();
  const { data, error } = await admin
    .from('site_configs')
    .select('key, value')
    .in('key', [...FOOTER_CONFIG_KEYS]);

  if (error) {
    return res.status(500).json({
      success: false,
      error: {
        code: 'DATABASE_ERROR',
        message: 'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.',
      },
    });
  }

  const configMap: Record<string, any> = {};
  for (const row of data ?? []) {
    if (row?.key) {
      configMap[row.key] = row.value;
    }
  }

  return res.status(200).json({
    footer: normalizeFooterPayload(configMap),
  });
});

export default router;
