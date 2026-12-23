"use client";

import { useEffect, useState } from "react";
import { SharedFooter, normalizeFooterConfig } from "@shared/footer";
import type { SharedFooterConfig } from "@shared/footer";

interface SsoFooterProps {
  shopUrl?: string;
}

export function SsoFooter({ shopUrl = "" }: SsoFooterProps) {
  const [config, setConfig] = useState<SharedFooterConfig | null>(null);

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
        // Keep empty config silently when client refresh fails
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <SharedFooter
      config={config}
      baseUrl={shopUrl}
      fallbackLogoSrc="/logo.png"
      className="w-full"
    />
  );
}
