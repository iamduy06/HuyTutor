import { getApiUrl } from "@/lib/apiUrl";
import {
  normalizeFooterConfig,
  resolveFooterAssetUrl as resolveShopAssetUrl,
  resolveFooterHref as resolveShopHref,
} from "@shared/footer/utils";
import type {
  FooterBlockSection,
  FooterBrandConfig,
  FooterContentItem,
  FooterPolicyLink,
  FooterSocialLink,
  SharedFooterConfig as ShopFooterConfig,
  TextContentFormat,
} from "@shared/footer/types";

export { normalizeFooterConfig, resolveShopAssetUrl, resolveShopHref };
export type {
  FooterBlockSection,
  FooterBrandConfig,
  FooterContentItem,
  FooterPolicyLink,
  FooterSocialLink,
  ShopFooterConfig,
  TextContentFormat,
};

export async function fetchShopFooterConfig(): Promise<ShopFooterConfig | null> {
  const rawShopApiUrl = process.env.SHOP_API_URL;
  if (rawShopApiUrl) {
    const cleanShopApi = rawShopApiUrl.trim().replace(/\/+$/, "");
    if (cleanShopApi) {
      try {
        const res = await fetch(`${cleanShopApi}/api/catalog/footer`, {
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        });
        if (res.ok) {
          const json = (await res.json()) as { footer?: unknown };
          if (json?.footer) {
            return normalizeFooterConfig(json.footer);
          }
        }
      } catch {
        // Fall through to /api/catalog/init or Flashcard API
      }

      try {
        const initRes = await fetch(`${cleanShopApi}/api/catalog/init`, {
          cache: "no-store",
          signal: AbortSignal.timeout(5000),
        });
        if (initRes.ok) {
          const json = (await initRes.json()) as { siteConfigs?: unknown };
          if (json?.siteConfigs) {
            return normalizeFooterConfig(json.siteConfigs);
          }
        }
      } catch {
        // Fall through to Flashcard API
      }
    }
  }

  const apiUrl = getApiUrl();
  if (!apiUrl) return null;

  try {
    const res = await fetch(`${apiUrl}/site-configs/footer`, {
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { footer?: unknown };
    if (!json?.footer) return null;
    return normalizeFooterConfig(json.footer);
  } catch {
    return null;
  }
}
