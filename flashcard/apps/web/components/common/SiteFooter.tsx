"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useBranding } from "@/components/common/BrandingContext";
import {
  normalizeFooterConfig,
  resolveShopAssetUrl,
  resolveShopHref,
  type ShopFooterConfig,
} from "@/lib/footerConfig";

interface SiteFooterProps {
  initialConfig?: ShopFooterConfig | null;
  shopUrl?: string;
}

interface FooterLinkProps {
  rawUrl?: string | null;
  shopUrl?: string;
  className?: string;
  "aria-label"?: string;
  children: React.ReactNode;
}

function FooterLink({
  rawUrl,
  shopUrl,
  className,
  "aria-label": ariaLabel,
  children,
}: FooterLinkProps) {
  const { href, external } = resolveShopHref(rawUrl, shopUrl);

  if (href === "#") {
    return (
      <a
        href="#"
        onClick={(e) => e.preventDefault()}
        className={className}
        aria-label={ariaLabel}
      >
        {children}
      </a>
    );
  }

  if (external || /^(mailto:|tel:)/i.test(href)) {
    return (
      <a
        href={href}
        target={external ? "_blank" : undefined}
        rel={external ? "noopener noreferrer" : undefined}
        className={className}
        aria-label={ariaLabel}
      >
        {children}
      </a>
    );
  }

  return (
    <Link href={href} className={className} aria-label={ariaLabel}>
      {children}
    </Link>
  );
}

export function SiteFooter({ initialConfig = null, shopUrl = "" }: SiteFooterProps) {
  const { branding } = useBranding();
  const [config, setConfig] = useState<ShopFooterConfig | null>(initialConfig);
  const [logoFailed, setLogoFailed] = useState(false);
  const logoImgRef = useRef<HTMLImageElement | null>(null);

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

  const rawLogoUrl = config?.footer_brand?.logo_url || "";
  useEffect(() => {
    setLogoFailed(false);
  }, [rawLogoUrl]);

  const infoSections = config?.footer_info_sections || [];
  const brand = config?.footer_brand;
  const resolvedLogoSrc = resolveShopAssetUrl(brand?.logo_url, shopUrl);
  const logoSrc = logoFailed ? "/brand/logo.png" : resolvedLogoSrc;

  useEffect(() => {
    const img = logoImgRef.current;
    if (img && img.complete && img.naturalWidth === 0 && !logoFailed && resolvedLogoSrc) {
      setLogoFailed(true);
    }
  }, [resolvedLogoSrc, logoFailed]);

  if (branding && branding.allow_custom_branding && branding.show_footer === false) {
    return null;
  }

  const logoAlt = brand?.logo_alt || "";
  const slogan = brand?.slogan || "";
  const homeUrl = brand?.home_url || "/";

  const policyLinks = config?.footer_policy_links?.filter((p) => p?.is_active) || [];
  const socialLinks = config?.footer_social_links?.filter((s) => s?.is_active) || [];

  return (
    <footer className="w-full">
      <div className="bg-[#fff0f3] py-10 px-4 border-t border-pink-100">
        <div className="max-w-[920px] mx-auto grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          {/* Cột 1: Logo & Slogan (Đồng bộ động 100% từ Shop site_configs) */}
          <div className="md:col-span-3 flex flex-col items-start gap-1">
            {logoSrc ? (
              <FooterLink rawUrl={homeUrl} shopUrl={shopUrl} aria-label={logoAlt || "Huy Tutor"}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  ref={logoImgRef}
                  src={logoSrc}
                  alt={logoAlt || "Huy Tutor"}
                  onError={() => {
                    if (!logoFailed) setLogoFailed(true);
                  }}
                  className="h-8 w-auto object-contain"
                />
              </FooterLink>
            ) : null}
            {slogan ? (
              <div className="text-[10px] text-gray-500 font-medium">{slogan}</div>
            ) : null}
          </div>

          {/* Cột 2: Thông tin Header & Content (Đồng bộ động 100% từ Shop site_configs) */}
          <div className="md:col-span-5 text-[11px] text-gray-700 space-y-4 leading-relaxed">
            {Array.isArray(infoSections) &&
              infoSections.map((sec, sIdx) => (
                <div key={sec.id || sIdx} className="space-y-1.5">
                  {sec.header &&
                    (sec.header_url?.trim() ? (
                      <FooterLink
                        rawUrl={sec.header_url}
                        shopUrl={shopUrl}
                        className="font-bold text-gray-900 uppercase hover:text-[#e60049] transition block"
                      >
                        {sec.header}
                      </FooterLink>
                    ) : (
                      <p className="font-bold text-gray-900 uppercase">{sec.header}</p>
                    ))}

                  {sec.items?.map((item, iIdx) => {
                    if (!item?.text?.trim()) return null;

                    if (item.url?.trim()) {
                      return (
                        <div key={item.id || iIdx}>
                          <FooterLink
                            rawUrl={item.url}
                            shopUrl={shopUrl}
                            className="hover:text-[#e60049] transition hover:underline"
                          >
                            {item.text}
                          </FooterLink>
                        </div>
                      );
                    }

                    return <p key={item.id || iIdx}>{item.text}</p>;
                  })}
                </div>
              ))}
          </div>

          {/* Cột 3: Điều khoản & Mạng xã hội (Đồng bộ động 100% từ Shop site_configs) */}
          <div className="md:col-span-4 text-[11px] text-gray-700 space-y-2">
            {policyLinks.map((policy) => (
              <div key={policy.id || policy.url}>
                <FooterLink
                  rawUrl={policy.url}
                  shopUrl={shopUrl}
                  className="hover:text-[#e60049] transition"
                >
                  {policy.label}
                </FooterLink>
              </div>
            ))}
            <div className="flex items-center gap-2 pt-1">
              {socialLinks.map((social) => {
                const rawIconSrc =
                  social.icon_url ||
                  (social.icon &&
                  (social.icon.startsWith("http") ||
                    social.icon.startsWith("/") ||
                    social.icon.startsWith("data:"))
                    ? social.icon
                    : null);
                const iconSrc = rawIconSrc ? resolveShopAssetUrl(rawIconSrc, shopUrl) : null;
                const { href, external } = resolveShopHref(social.url, shopUrl);

                return (
                  <a
                    key={social.id || social.platform}
                    href={href}
                    target={external ? "_blank" : undefined}
                    rel={external ? "noopener noreferrer" : undefined}
                    onClick={href === "#" ? (e) => e.preventDefault() : undefined}
                    aria-label={social.label}
                    title={social.label}
                    className={`w-6 h-6 rounded-full flex items-center justify-center transition overflow-hidden shrink-0 ${
                      iconSrc
                        ? "bg-white border border-gray-200 hover:border-[#e60049] hover:scale-105 shadow-sm"
                        : "bg-gray-900 text-white hover:bg-[#e60049] text-[11px] font-bold"
                    }`}
                  >
                    {iconSrc ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={iconSrc}
                        alt={social.label}
                        className="w-full h-full object-contain p-0.5"
                      />
                    ) : (
                      social.icon || (social.platform || "").charAt(0).toUpperCase()
                    )}
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Thanh bản quyền đỏ chuẩn mẫu */}
      <div className="bg-[#e60049] text-white text-center py-2.5 text-[11px] font-medium">
        © Bản quyền thuộc về Huy Tutor. Mọi quyền được bảo lưu.
      </div>
    </footer>
  );
}
