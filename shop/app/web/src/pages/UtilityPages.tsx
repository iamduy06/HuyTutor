import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useStore } from '../context/StoreContext';
import { apiClient } from '../api/client';
import { IsolatedHtmlBlock } from '../components/IsolatedHtmlBlock';
import { FormattedTextRenderer } from '../components/FormattedTextRenderer';
import { SmartLink } from '../components/SmartLink';
import { CustomPageBlock, CustomPageItem } from '../types';
import { applyDocumentTitle, formatDocumentTitle, resolveBrandName } from '../utils/pageTitle';
import { syncSeoMetaTags } from '../utils/seoMeta';
import { matchUtilityPageBySlug, normalizeSlugLookup } from '../utils/slugLookup';

export { matchUtilityPageBySlug, normalizeSlugLookup };

/**
 * Trang 404 Not Found chuẩn hóa (tuyệt đối không rơi về HomePage hay nội dung hardcode)
 */
export const NotFoundPage: React.FC<{ slug?: string }> = ({ slug }) => {
  const { siteConfigs } = useStore();

  useEffect(() => {
    const brand = resolveBrandName(siteConfigs);
    applyDocumentTitle(brand, siteConfigs?.page_titles?.not_found);
    syncSeoMetaTags({
      title: formatDocumentTitle(brand, siteConfigs?.page_titles?.not_found) || document.title,
      ogType: 'website',
      ogImage: siteConfigs?.footer_brand?.logo_url,
      siteName: brand,
    });
  }, [siteConfigs]);

  return (
    <main className="max-w-[680px] mx-auto px-4 py-16 text-center space-y-5">
      <div className="inline-block bg-pink-50 border border-pink-200 text-[#e60049] text-xs font-black px-3 py-1 rounded-sm uppercase tracking-wider">
        404 — Không tìm thấy trang
      </div>
      <h1 className="text-xl sm:text-2xl font-black text-gray-900 uppercase tracking-wide">
        Trang không tồn tại hoặc đã bị gỡ
      </h1>
      <p className="text-xs text-gray-600 leading-relaxed max-w-md mx-auto">
        {slug
          ? `Đường dẫn "/${normalizeSlugLookup(slug)}" không tồn tại trong hệ thống hoặc hiện đang tạm ẩn.`
          : 'Đường dẫn bạn truy cập không tồn tại trong hệ thống hoặc hiện đang tạm ẩn.'}
      </p>
      <div className="pt-2">
        <SmartLink
          to="/"
          className="inline-block bg-[#e60049] hover:bg-[#cc0041] text-white text-xs font-bold px-6 py-2.5 rounded-sm transition"
        >
          Quay về Trang chủ
        </SmartLink>
      </div>
    </main>
  );
};

/**
 * ============================================================================
 * COMPONENT RENDERER TRANG TÙY BIẾN THỐNG NHẤT THEO KHỐI (CUSTOM PAGE RENDERER)
 * ============================================================================
 */
export interface CustomPageRendererProps {
  page?: CustomPageItem;
  blocks?: CustomPageBlock[];
  title?: string;
  meta_description?: string;
  showHeader?: boolean;
  syncDocumentTitle?: boolean;
}

export const CustomPageRenderer: React.FC<CustomPageRendererProps> = ({
  page,
  blocks,
  title,
  meta_description,
  showHeader,
  syncDocumentTitle = true,
}) => {
  const { siteConfigs } = useStore();
  const [openAccordion, setOpenAccordion] = useState<Record<string, boolean>>({});

  const toggleAccordion = (id: string) => {
    setOpenAccordion((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const effectiveBlocks = useMemo(() => {
    return blocks || page?.blocks || [];
  }, [blocks, page?.blocks]);

  const effectiveTitle = title !== undefined ? title : page?.title;
  const effectiveDescription =
    meta_description !== undefined ? meta_description : page?.meta_description;

  useEffect(() => {
    if (!syncDocumentTitle) return;
    const brand = resolveBrandName(siteConfigs);
    if (effectiveTitle?.trim()) {
      applyDocumentTitle(brand, effectiveTitle.trim());
    }
    syncSeoMetaTags({
      title: effectiveTitle?.trim()
        ? formatDocumentTitle(brand, effectiveTitle.trim()) || document.title
        : document.title,
      description: effectiveDescription?.trim(),
      ogType: 'website',
      ogImage: siteConfigs?.footer_brand?.logo_url,
      siteName: brand,
    });
  }, [syncDocumentTitle, effectiveTitle, effectiveDescription, siteConfigs]);

  const shouldShowHeader =
    showHeader !== undefined
      ? showHeader
      : Boolean(effectiveTitle?.trim() || effectiveDescription?.trim());

  const WrapperTag = shouldShowHeader ? 'main' : 'div';

  return (
    <WrapperTag
      className={
        shouldShowHeader
          ? 'max-w-[1360px] mx-auto px-4 py-10 space-y-8'
          : 'space-y-8'
      }
    >
      {/* HEADER TRANG */}
      {shouldShowHeader && (
        <div className="border-b border-gray-200 pb-5">
          {effectiveTitle && (
            <h1 className="text-xl sm:text-2xl font-black text-[#e60049] uppercase tracking-wide mb-2">
              {effectiveTitle}
            </h1>
          )}
          {effectiveDescription && (
            <p className="text-xs text-gray-600 leading-relaxed max-w-2xl">
              {effectiveDescription}
            </p>
          )}
        </div>
      )}

      {/* DANH SÁCH CÁC KHỐI ĐỘNG */}
      {effectiveBlocks.length === 0 && shouldShowHeader && (
        <div className="py-12 text-center text-xs text-gray-500 bg-gray-50 rounded-sm border border-dashed border-gray-300">
          Nội dung đang được quản trị viên cập nhật.
        </div>
      )}

      <div className="space-y-8">
        {effectiveBlocks
          .filter((block) => block.is_active !== false)
          .map((block) => {
            switch (block.type) {
              case 'banner_hero':
                return (
                  <div
                    key={block.id}
                    className="relative bg-gradient-to-r from-pink-500 to-[#e60049] text-white p-6 sm:p-8 rounded-sm overflow-hidden shadow-sm flex flex-col justify-between"
                  >
                    {block.image_url && (
                      <div className="mb-4">
                        <img
                          src={block.image_url}
                          alt={block.title || 'Banner'}
                          className="w-full max-h-72 object-contain rounded-sm border border-white/20"
                        />
                      </div>
                    )}
                    <div className="relative z-10 space-y-2">
                      {block.title && (
                        <h2 className="text-lg sm:text-xl font-extrabold uppercase">
                          {block.title}
                        </h2>
                      )}
                      {block.subtitle && (
                        <FormattedTextRenderer
                          content={block.subtitle}
                          format={block.subtitle_format}
                          inheritTextColor
                          className="text-xs opacity-90 max-w-xl leading-relaxed"
                        />
                      )}
                      {block.link_url && (
                        <div className="pt-2">
                          <SmartLink
                            to={block.link_url}
                            className="inline-block bg-white text-[#e60049] hover:bg-pink-50 font-extrabold text-xs px-5 py-2 rounded-sm shadow-sm transition"
                          >
                            Xem chi tiết &rarr;
                          </SmartLink>
                        </div>
                      )}
                    </div>
                  </div>
                );

              case 'rich_text':
                return (
                  <div
                    key={block.id}
                    className="bg-white border border-gray-200 p-5 rounded-sm space-y-3"
                  >
                    {block.title && (
                      <h2 className="text-sm font-extrabold text-[#e60049] uppercase">
                        {block.title}
                      </h2>
                    )}
                    {block.subtitle && (
                      <FormattedTextRenderer
                        content={block.subtitle}
                        format={block.subtitle_format}
                        className="text-xs text-gray-500 font-medium"
                      />
                    )}
                    {block.content && (
                      <FormattedTextRenderer
                        content={block.content}
                        format={block.content_format}
                        className="text-xs text-gray-700 leading-relaxed"
                      />
                    )}
                  </div>
                );

              case 'cards_grid':
                return (
                  <div key={block.id} className="space-y-3">
                    {block.title && (
                      <h2 className="text-sm font-extrabold text-[#e60049] uppercase">
                        {block.title}
                      </h2>
                    )}
                    {block.subtitle && (
                      <FormattedTextRenderer
                        content={block.subtitle}
                        format={block.subtitle_format}
                        className="text-xs text-gray-500"
                      />
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                      {(block.items || []).map((item, idx) => (
                        <div
                          key={item.id || idx}
                          className="bg-[#fdfdfd] border border-gray-200 p-4 rounded-sm space-y-2 hover:border-[#e60049] transition"
                        >
                          {item.image_url && (
                            <img
                              src={item.image_url}
                              alt={item.title || 'Minh họa'}
                              className="w-full h-32 object-cover rounded-sm border border-gray-100 mb-2"
                            />
                          )}
                          {item.icon && (
                            <div className="text-base text-[#e60049] font-bold">
                              {item.icon}
                            </div>
                          )}
                          <div className="text-xs font-bold text-gray-900 uppercase">
                            {item.title}
                          </div>
                          {item.desc && (
                            <FormattedTextRenderer
                              content={item.desc}
                              format={item.desc_format}
                              className="text-[11px] text-gray-600 leading-relaxed"
                            />
                          )}
                          {item.link && (
                            <SmartLink
                              to={item.link}
                              className="inline-block text-[11px] font-bold text-[#e60049] hover:underline pt-1"
                            >
                              Khám phá &rarr;
                            </SmartLink>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );

              case 'accordion_faq':
                return (
                  <div key={block.id} className="space-y-3">
                    {block.title && (
                      <h2 className="text-sm font-extrabold text-[#e60049] uppercase">
                        {block.title}
                      </h2>
                    )}
                    {block.subtitle && (
                      <FormattedTextRenderer
                        content={block.subtitle}
                        format={block.subtitle_format}
                        className="text-xs text-gray-500"
                      />
                    )}
                    <div className="space-y-2">
                      {(block.items || []).map((item, idx) => {
                        const isOpen = openAccordion[item.id || String(idx)];
                        return (
                          <div
                            key={item.id || idx}
                            className="bg-white border border-gray-200 rounded-sm overflow-hidden"
                          >
                            <button
                              type="button"
                              onClick={() => toggleAccordion(item.id || String(idx))}
                              className="w-full flex items-center justify-between p-3.5 text-left text-xs font-bold text-gray-800 hover:text-[#e60049] hover:bg-gray-50 transition cursor-pointer"
                            >
                              <span>{item.title}</span>
                              <span className="text-[#e60049] font-mono text-sm ml-2">
                                {isOpen ? '−' : '+'}
                              </span>
                            </button>
                            {isOpen && item.desc && (
                              <FormattedTextRenderer
                                content={item.desc}
                                format={item.desc_format}
                                className="p-3.5 pt-2 text-xs text-gray-600 border-t border-gray-100 bg-gray-50/50 leading-relaxed"
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );

              case 'cta_box':
                return (
                  <div
                    key={block.id}
                    className="bg-white border-2 border-[#e60049] p-6 rounded-sm text-center space-y-3"
                  >
                    {block.title && (
                      <h2 className="text-sm sm:text-base font-black text-[#e60049] uppercase">
                        {block.title}
                      </h2>
                    )}
                    {block.subtitle && (
                      <FormattedTextRenderer
                        content={block.subtitle}
                        format={block.subtitle_format}
                        align="center"
                        className="text-xs text-gray-600 max-w-md mx-auto leading-relaxed"
                      />
                    )}
                    {block.link_url && (
                      <div>
                        <SmartLink
                          to={block.link_url}
                          className="inline-block bg-[#e60049] hover:bg-[#cc0041] text-white text-xs font-bold px-6 py-2 rounded-sm transition"
                        >
                          Hành động ngay &rarr;
                        </SmartLink>
                      </div>
                    )}
                  </div>
                );

              case 'image_only':
                return (
                  <div
                    key={block.id}
                    className="bg-white border border-gray-200 p-4 rounded-sm space-y-2 text-center"
                  >
                    {block.title && (
                      <h2 className="text-xs font-extrabold text-[#e60049] uppercase text-left mb-2">
                        {block.title}
                      </h2>
                    )}
                    {block.image_url ? (
                      block.link_url ? (
                        <SmartLink to={block.link_url} className="block group">
                          <img
                            src={block.image_url}
                            alt={block.caption || block.title || 'Hình ảnh'}
                            className="w-full max-h-[500px] object-contain mx-auto rounded-sm border border-gray-200 group-hover:opacity-95 transition"
                          />
                        </SmartLink>
                      ) : (
                        <img
                          src={block.image_url}
                          alt={block.caption || block.title || 'Hình ảnh'}
                          className="w-full max-h-[500px] object-contain mx-auto rounded-sm border border-gray-200"
                        />
                      )
                    ) : (
                      <div className="py-8 bg-gray-50 border border-dashed border-gray-300 text-xs text-gray-400">
                        Chưa có hình ảnh
                      </div>
                    )}
                    {block.caption && (
                      <FormattedTextRenderer
                        content={block.caption}
                        format={block.caption_format}
                        align="center"
                        className="text-[11px] text-gray-500 italic mt-1"
                      />
                    )}
                  </div>
                );

              case 'custom_html':
                return (
                  <IsolatedHtmlBlock
                    key={block.id}
                    htmlContent={block.html_content}
                    containerMode={block.container_mode || 'boxed'}
                    noPadding={block.no_padding}
                  />
                );

              default:
                return null;
            }
          })}
      </div>
    </WrapperTag>
  );
};

/**
 * ============================================================================
 * TRA CỨU & HIỂN THỊ ĐỘNG TRANG TÙY BIẾN QUA /p/:slug
 * ============================================================================
 */
export const CustomDynamicPageView: React.FC = () => {
  const { slug = '' } = useParams<{ slug: string }>();
  const { utilityPages, isLoading } = useStore();
  const [fetchedPage, setFetchedPage] = useState<CustomPageItem | null>(null);
  const [isFetchingSlug, setIsFetchingSlug] = useState<boolean>(false);
  const [fetchCompletedSlug, setFetchCompletedSlug] = useState<string>('');

  const cleanSlug = normalizeSlugLookup(slug);

  const matchedInStore = useMemo(
    () => matchUtilityPageBySlug(utilityPages, cleanSlug),
    [utilityPages, cleanSlug]
  );

  useEffect(() => {
    setFetchedPage(null);
    if (!cleanSlug || isLoading || matchedInStore) return;

    let cancelled = false;
    setIsFetchingSlug(true);
    apiClient
      .getPublicPageBySlug(cleanSlug)
      .then((res) => {
        if (!cancelled && res?.ok && res.page && res.page.is_active !== false) {
          setFetchedPage(res.page);
        }
      })
      .catch(() => {
        if (!cancelled) setFetchedPage(null);
      })
      .finally(() => {
        if (!cancelled) {
          setIsFetchingSlug(false);
          setFetchCompletedSlug(cleanSlug);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [cleanSlug, isLoading, matchedInStore]);

  if (matchedInStore) {
    return <CustomPageRenderer page={matchedInStore} />;
  }

  if (fetchedPage && matchUtilityPageBySlug([fetchedPage], cleanSlug)) {
    return <CustomPageRenderer page={fetchedPage} />;
  }

  if (isLoading || isFetchingSlug || (cleanSlug && fetchCompletedSlug !== cleanSlug)) {
    return (
      <main className="max-w-[1360px] mx-auto px-4 py-16 text-center text-xs text-gray-500">
        Đang tải nội dung trang...
      </main>
    );
  }

  return <NotFoundPage slug={cleanSlug} />;
};
