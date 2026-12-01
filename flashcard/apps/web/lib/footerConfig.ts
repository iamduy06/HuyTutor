import { getApiUrl } from "@/lib/apiUrl";

export interface FooterContentItem {
  id: string;
  text: string;
  url?: string;
}

export interface FooterBlockSection {
  id: string;
  header: string;
  header_url?: string;
  items: FooterContentItem[];
}

export interface FooterBrandConfig {
  logo_url?: string;
  logo_alt?: string;
  slogan?: string;
  home_url?: string;
}

export interface FooterPolicyLink {
  id: string;
  label: string;
  url: string;
  order_index?: number;
  is_active: boolean;
}

export interface FooterSocialLink {
  id: string;
  platform: string;
  label: string;
  url: string;
  icon: string;
  icon_url?: string;
  is_active: boolean;
}

export interface ShopFooterConfig {
  footer_brand?: FooterBrandConfig | null;
  footer_info_sections?: FooterBlockSection[];
  footer_policy_links?: FooterPolicyLink[];
  footer_social_links?: FooterSocialLink[];
}

export function normalizeFooterConfig(raw: unknown): ShopFooterConfig {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawBrand =
    source.footer_brand && typeof source.footer_brand === "object"
      ? (source.footer_brand as FooterBrandConfig)
      : null;

  return {
    footer_brand: rawBrand,
    footer_info_sections: Array.isArray(source.footer_info_sections)
      ? (source.footer_info_sections as FooterBlockSection[])
      : [],
    footer_policy_links: Array.isArray(source.footer_policy_links)
      ? (source.footer_policy_links as FooterPolicyLink[])
      : [],
    footer_social_links: Array.isArray(source.footer_social_links)
      ? (source.footer_social_links as FooterSocialLink[])
      : [],
  };
}

export function resolveShopHref(
  rawUrl?: string | null,
  shopUrl?: string | null
): { href: string; external: boolean } {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed || trimmed === "#") {
    return { href: "#", external: false };
  }

  if (/^www\./i.test(trimmed)) {
    return { href: `https://${trimmed}`, external: true };
  }

  if (/^(mailto:|tel:)/i.test(trimmed)) {
    return { href: trimmed, external: false };
  }

  if (/^(https?:)?\/\//i.test(trimmed)) {
    return { href: trimmed, external: true };
  }

  const normalizedPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  const cleanShopUrl = (shopUrl || "").trim().replace(/\/+$/, "");
  if (cleanShopUrl) {
    return {
      href: normalizedPath === "/" ? `${cleanShopUrl}/` : `${cleanShopUrl}${normalizedPath}`,
      external: true,
    };
  }

  return { href: normalizedPath, external: false };
}

export function resolveShopAssetUrl(
  rawUrl?: string | null,
  shopUrl?: string | null
): string {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return "";

  if (/^(https?:)?\/\//i.test(trimmed) || /^data:/i.test(trimmed)) {
    return trimmed;
  }

  const normalizedPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  const cleanShopUrl = (shopUrl || "").trim().replace(/\/+$/, "");
  if (cleanShopUrl) {
    return `${cleanShopUrl}${normalizedPath}`;
  }

  return normalizedPath;
}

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
