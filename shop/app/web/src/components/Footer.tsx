import React from 'react';
import { useStore } from '../context/StoreContext';
import { SmartLink } from './SmartLink';
import { FormattedTextRenderer } from './FormattedTextRenderer';

export const Footer: React.FC = () => {
  const { siteConfigs } = useStore();
  const infoSections = siteConfigs?.footer_info_sections || [];
  const brand = siteConfigs?.footer_brand;
  const logoSrc = brand?.logo_url || '';
  const logoAlt = brand?.logo_alt || '';
  const slogan = brand?.slogan || '';
  const homeUrl = brand?.home_url || '/';

  const policyLinks = siteConfigs?.footer_policy_links?.filter((p) => p.is_active) || [];
  const socialLinks = siteConfigs?.footer_social_links?.filter((s) => s.is_active) || [];

  return (
    <footer className="mt-14">
      <div className="bg-[#fff0f3] py-10 px-4 border-t border-pink-100">
        <div className="max-w-[920px] mx-auto grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          {/* Cột 1: Logo & Slogan (Đồng bộ động 100% từ site_configs) */}
          <div className="md:col-span-3 flex flex-col items-start gap-1">
            {logoSrc ? (
              <SmartLink to={homeUrl} aria-label={logoAlt || 'Huy Tutor'}>
                <img
                  src={logoSrc}
                  alt={logoAlt || 'Huy Tutor'}
                  className="h-8 w-auto object-contain"
                />
              </SmartLink>
            ) : null}
            {slogan && (
              <FormattedTextRenderer
                content={slogan}
                format={brand?.slogan_format}
                className="text-[10px] text-gray-500 font-medium"
              />
            )}
          </div>

          {/* Cột 2: Thông tin Header & Content (Đồng bộ động 100% từ site_configs) */}
          <div className="md:col-span-5 text-[11px] text-gray-700 space-y-4 leading-relaxed">
            {Array.isArray(infoSections) &&
              infoSections.map((sec, sIdx) => (
                <div key={sec.id || sIdx} className="space-y-1.5">
                  {sec.header && (
                    sec.header_url?.trim() ? (
                      <a
                        href={sec.header_url.trim()}
                        target={sec.header_url.startsWith('http') ? '_blank' : undefined}
                        rel="noreferrer"
                        className="font-bold text-gray-900 uppercase hover:text-[#e60049] transition block"
                      >
                        {sec.header}
                      </a>
                    ) : (
                      <p className="font-bold text-gray-900 uppercase">{sec.header}</p>
                    )
                  )}

                  {sec.items?.map((item, iIdx) => {
                    if (!item?.text?.trim()) return null;

                    if (item.url?.trim()) {
                      return (
                        <div key={item.id || iIdx}>
                          <a
                            href={item.url.trim()}
                            target={item.url.startsWith('http') ? '_blank' : undefined}
                            rel="noreferrer"
                            className="hover:text-[#e60049] transition hover:underline"
                          >
                            <FormattedTextRenderer
                              content={item.text}
                              format={item.text_format}
                              variant="inline"
                              disableLinks={true}
                              inheritTextColor={true}
                            />
                          </a>
                        </div>
                      );
                    }

                    return (
                      <FormattedTextRenderer
                        key={item.id || iIdx}
                        content={item.text}
                        format={item.text_format}
                      />
                    );
                  })}
                </div>
              ))}
          </div>

          {/* Cột 3: Điều khoản & Mạng xã hội (Lấy động từ Bảng Cấu Hình site_configs) */}
          <div className="md:col-span-4 text-[11px] text-gray-700 space-y-2">
            {policyLinks.map((policy) => (
              <div key={policy.id || policy.url}>
                <SmartLink to={policy.url} className="hover:text-[#e60049] transition">
                  {policy.label}
                </SmartLink>
              </div>
            ))}
            <div className="flex items-center gap-2 pt-1">
              {socialLinks.map((social) => {
                const iconSrc =
                  social.icon_url ||
                  (social.icon && (social.icon.startsWith('http') || social.icon.startsWith('/') || social.icon.startsWith('data:'))
                    ? social.icon
                    : null);
                return (
                  <a
                    key={social.id || social.platform}
                    href={social.url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={social.label}
                    title={social.label}
                    className={`w-6 h-6 rounded-full flex items-center justify-center transition overflow-hidden shrink-0 ${iconSrc
                        ? 'bg-white border border-gray-200 hover:border-[#e60049] hover:scale-105 shadow-2xs'
                        : 'bg-gray-900 text-white hover:bg-[#e60049] text-[11px] font-bold'
                      }`}
                  >
                    {iconSrc ? (
                      <img
                        src={iconSrc}
                        alt={social.label}
                        className="w-full h-full object-contain p-0.5"
                      />
                    ) : (
                      social.icon || social.platform.charAt(0).toUpperCase()
                    )}
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Thanh bản quyền đỏ chuẩn mẫu (Cố định) */}
      <div className="bg-[#e60049] text-white text-center py-2.5 text-[11px] font-medium">
        © Bản quyền thuộc về Huy Tutor. Mọi quyền được bảo lưu.
      </div>
    </footer>
  );
};
