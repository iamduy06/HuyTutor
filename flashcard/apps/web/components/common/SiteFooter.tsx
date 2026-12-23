"use client";

import { useEffect, useState } from "react";
import { SharedFooter } from "@shared/footer";
import { useBranding } from "@/components/common/BrandingContext";
import {
  normalizeFooterConfig,
  type ShopFooterConfig,
} from "@/lib/footerConfig";

interface SiteFooterProps {
  initialConfig?: ShopFooterConfig | null;
  shopUrl?: string;
}

export function SiteFooter({ initialConfig = null, shopUrl = "" }: SiteFooterProps) {
  const { branding } = useBranding();
  const [config, setConfig] = useState<ShopFooterConfig | null>(initialConfig);

  useEffect(() => {
    if (initialConfig) {
      setConfig(initialConfig);
    }
  }, [initialConfig]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/site-configs/footer", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.footer) {
          setConfig(normalizeFooterConfig(data.footer));
        }
      })
      .catch(() => {
        // Keep initialConfig when client refresh fails
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (branding && branding.allow_custom_branding && branding.show_footer === false) {
    return null;
  }

  return (
    <SharedFooter
      config={config}
      baseUrl={shopUrl}
      fallbackLogoSrc="/brand/logo.png"
      className="w-full"
    />
  );
}
