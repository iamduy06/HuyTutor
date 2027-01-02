import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type {
  SharedFooterConfig,
  SharedFooterFormattedTextProps,
  SharedFooterLinkRenderProps,
} from './types';
import {
  DEFAULT_COPYRIGHT_TEXT,
  resolveFooterAssetUrl,
  resolveFooterHref,
  safeUrlTransform,
} from './utils';
import { SharedFooterText } from './SharedFooterText';

export interface SharedFooterProps {
  config?: SharedFooterConfig | null;
  baseUrl?: string;
  fallbackLogoSrc?: string;
  className?: string;
  containerClassName?: string;
  copyrightText?: string;
  renderLink?: (props: SharedFooterLinkRenderProps) => ReactNode;
  renderFormattedText?: (props: SharedFooterFormattedTextProps) => ReactNode;
}

interface InternalLinkProps {
  rawUrl?: string | null;
  baseUrl?: string;
  className?: string;
  ariaLabel?: string;
  title?: string;
  renderLink?: (props: SharedFooterLinkRenderProps) => ReactNode;
  children: ReactNode;
}

function FooterLink({
  rawUrl,
  baseUrl,
  className,
  ariaLabel,
  title,
  renderLink,
  children,
}: InternalLinkProps) {
  const safeRawUrl = safeUrlTransform(rawUrl || '');
  const { href, external } = resolveFooterHref(safeRawUrl, baseUrl);

  if (renderLink) {
    return (
      <>
        {renderLink({
          rawUrl: safeRawUrl,
          href,
          external,
          className,
          ariaLabel,
          title,
          children,
        })}
      </>
    );
  }

  if (href === '#') {
    return (
      <a
        href="#"
        onClick={(e) => e.preventDefault()}
        className={className}
        aria-label={ariaLabel}
        title={title}
      >
        {children}
      </a>
    );
  }

  if (external) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={className}
        aria-label={ariaLabel}
        title={title}
      >
        {children}
      </a>
    );
  }

  return (
    <a href={href} className={className} aria-label={ariaLabel} title={title}>
      {children}
    </a>
  );
}

export function SharedFooter({
  config = null,
  baseUrl = '',
  fallbackLogoSrc = '',
  className = '',
  containerClassName = 'max-w-[920px]',
  copyrightText = DEFAULT_COPYRIGHT_TEXT,
  renderLink,
  renderFormattedText,
}: SharedFooterProps) {
  const [logoFailed, setLogoFailed] = useState(false);
  const logoImgRef = useRef<HTMLImageElement | null>(null);

  const infoSections = Array.isArray(config?.footer_info_sections)
    ? config.footer_info_sections
    : [];
  const brand = config?.footer_brand;
  const rawLogoUrl = brand?.logo_url || '';

  useEffect(() => {
    setLogoFailed(false);
  }, [rawLogoUrl]);

  const resolvedLogoSrc = resolveFooterAssetUrl(rawLogoUrl, baseUrl);
  const logoSrc = logoFailed ? fallbackLogoSrc : resolvedLogoSrc;

  useEffect(() => {
    const img = logoImgRef.current;
    if (
      img &&
      img.complete &&
      img.naturalWidth === 0 &&
      !logoFailed &&
      resolvedLogoSrc
    ) {
      setLogoFailed(true);
    }
  }, [resolvedLogoSrc, logoFailed]);

  const logoAlt = brand?.logo_alt || '';
  const slogan = brand?.slogan || '';
  const homeUrl = brand?.home_url || '/';

  const policyLinks = Array.isArray(config?.footer_policy_links)
    ? config.footer_policy_links.filter((p) => p?.is_active)
    : [];
  const socialLinks = Array.isArray(config?.footer_social_links)
    ? config.footer_social_links.filter((s) => s?.is_active)
    : [];

  const renderText = (props: SharedFooterFormattedTextProps): ReactNode => {
    if (renderFormattedText) {
      return renderFormattedText(props);
    }
    return <SharedFooterText {...props} baseUrl={baseUrl} />;
  };

  return (
    <footer className={className || undefined}>
      <div className="bg-[#fff0f3] py-10 border-t border-pink-100">
        <div className={`${containerClassName} mx-auto px-4 grid grid-cols-1 md:grid-cols-12 gap-8 items-start`}>
          {/* Cột 1: Logo & Slogan (Đồng bộ động 100% từ site_configs) */}
          <div className="md:col-span-3 flex flex-col items-start gap-1">
            {logoSrc ? (
              <FooterLink
                rawUrl={homeUrl}
                baseUrl={baseUrl}
                ariaLabel={logoAlt || 'Huy Tutor'}
                renderLink={renderLink}
              >
                <img
                  ref={logoImgRef}
                  src={logoSrc}
                  alt={logoAlt || 'Huy Tutor'}
                  width={128}
                  height={32}
                  onError={() => {
                    if (!logoFailed) setLogoFailed(true);
                  }}
                  className="h-8 w-auto object-contain"
                />
              </FooterLink>
            ) : null}
            {slogan
              ? renderText({
                  content: slogan,
                  format: brand?.slogan_format,
                  className: 'text-[10px] text-gray-500 font-medium',
                })
              : null}
          </div>

          {/* Cột 2: Thông tin Header & Content (Đồng bộ động 100% từ site_configs) */}
          <div className="md:col-span-5 text-[11px] text-gray-700 space-y-4 leading-relaxed">
            {infoSections.map((sec, sIdx) => (
              <div key={sec.id || sIdx} className="space-y-1.5">
                {sec.header &&
                  (sec.header_url?.trim() ? (
                    <FooterLink
                      rawUrl={sec.header_url.trim()}
                      baseUrl={baseUrl}
                      renderLink={renderLink}
                      className="font-bold text-gray-900 uppercase hover:text-[#e60049] transition block"
                    >
                      {sec.header}
                    </FooterLink>
                  ) : (
                    <p className="font-bold text-gray-900 uppercase">
                      {sec.header}
                    </p>
                  ))}

                {sec.items?.map((item, iIdx) => {
                  if (!item?.text?.trim()) return null;

                  if (item.url?.trim()) {
                    return (
                      <div key={item.id || iIdx}>
                        <FooterLink
                          rawUrl={item.url.trim()}
                          baseUrl={baseUrl}
                          renderLink={renderLink}
                          className="hover:text-[#e60049] transition hover:underline"
                        >
                          {renderText({
                            content: item.text,
                            format: item.text_format,
                            variant: 'inline',
                            disableLinks: true,
                            inheritTextColor: true,
                          })}
                        </FooterLink>
                      </div>
                    );
                  }

                  return (
                    <div key={item.id || iIdx}>
                      {renderText({
                        content: item.text,
                        format: item.text_format,
                      })}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          {/* Cột 3: Điều khoản & Mạng xã hội (Lấy động từ Bảng Cấu Hình site_configs) */}
          <div className="md:col-span-4 text-[11px] text-gray-700 space-y-2">
            {policyLinks.map((policy) => (
              <div key={policy.id || policy.url}>
                <FooterLink
                  rawUrl={policy.url}
                  baseUrl={baseUrl}
                  renderLink={renderLink}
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
                  (social.icon.startsWith('http') ||
                    social.icon.startsWith('/') ||
                    social.icon.startsWith('data:'))
                    ? social.icon
                    : null);
                const iconSrc = rawIconSrc
                  ? resolveFooterAssetUrl(rawIconSrc, baseUrl)
                  : null;

                return (
                  <FooterLink
                    key={social.id || social.platform}
                    rawUrl={social.url}
                    baseUrl={baseUrl}
                    renderLink={renderLink}
                    ariaLabel={social.label}
                    title={social.label}
                    className={`w-6 h-6 rounded-full flex items-center justify-center transition overflow-hidden shrink-0 ${
                      iconSrc
                        ? 'bg-white border border-gray-200 hover:border-[#e60049] hover:scale-105 shadow-sm'
                        : 'bg-gray-900 text-white hover:bg-[#e60049] text-[11px] font-bold'
                    }`}
                  >
                    {iconSrc ? (
                      <img
                        src={iconSrc}
                        alt={social.label}
                        width={24}
                        height={24}
                        className="w-full h-full object-contain p-0.5"
                      />
                    ) : (
                      social.icon ||
                      (social.platform || '').charAt(0).toUpperCase()
                    )}
                  </FooterLink>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Thanh bản quyền đỏ chuẩn mẫu (Cố định) */}
      <div className="bg-[#e60049] text-white text-center py-2.5 text-[11px] font-medium">
        {copyrightText}
      </div>
    </footer>
  );
}
