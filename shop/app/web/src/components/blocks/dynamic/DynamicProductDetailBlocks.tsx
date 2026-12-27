import React, { useEffect, useRef, useState } from 'react';
import { ProductImageFrame } from '../../product/ProductImageFrame';
import { BookCardFrame, BookImageWithShadow } from '../../product/BookCardFrame';
import { seoService } from '../../../seo/seoService';
import {
  BottomCtaBlockConfig,
  formatVnd,
  Product,
  ProductDetailBlockItem,
  ProductHeroBlockConfig,
  ProductIntroBlockConfig,
  RelatedProductCustomCard,
  RelatedProductsBlockConfig,
  SampleGroupsBlockConfig,
  SamplePreviewGroup,
  TopicAccordionBlockConfig,
  UiFormatCode,
} from '../../../types';
import { SmartLink } from '../../layout/SmartLink';
import { FormattedTextRenderer } from '../FormattedTextRenderer';
import { buildProductUrl } from '../../../utils/urlHelper';
import { useAuth } from '../../../context/AuthContext';
import { useStore } from '../../../context/StoreContext';

/**
 * Khởi tạo danh sách các khối (detail_blocks) từ dữ liệu thực tế của sản phẩm
 * nếu sản phẩm chưa từng lưu detail_blocks riêng (Tuyệt đối Zero-Fallback: không bịa dữ liệu mẫu)
 */
export function buildInitialDetailBlocksFromProduct(product: Product): ProductDetailBlockItem[] {
  if (Array.isArray(product.detail_blocks) && product.detail_blocks.length > 0) {
    return [...product.detail_blocks].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  }

  // Tự động nhận diện Chế độ Quà tặng (Free Gift Mode)
  if (product.category_slug === 'gifts' || product.is_free) {
    return [
      {
        id: 'block_gift_preview_dl',
        type: 'gift_preview_download',
        title_label: 'Xem thử Watermark & Nút Tải ngay',
        is_active: true,
        sort_order: 1,
        config: {
          title: product.title || '',
          subtitle: product.short_desc || '',
          download_url: product.download_url || product.sample_pdf_url || '',
          preview_images: product.preview_images || [],
          sample_pdf_url: product.sample_pdf_url || '',
          watermark_text: product.watermark_text || '',
        },
      },
      {
        id: 'block_gift_cross_sell',
        type: 'gift_cross_sell',
        title_label: 'Gợi ý tài liệu có phí bán kèm (Cross-sell)',
        is_active: true,
        sort_order: 2,
        config: {
          heading: '',
          product_ids: product.cross_sell_product_ids || [],
        },
      },
      {
        id: 'block_gift_donate',
        type: 'gift_donate_cta',
        title_label: 'Kêu gọi ủng hộ tác giả (Donate CTA)',
        is_active: true,
        sort_order: 3,
        config: {
          prompt_text: '',
          button_text: '',
          target_url: '/donate',
          is_active: true,
        },
      },
    ];
  }


  const sampleGroups: SamplePreviewGroup[] = [];
  if (product.preview_type === 'pdf' && product.sample_pdf_url?.trim()) {
    sampleGroups.push({
      id: 'grp_pdf_1',
      title: 'Bản đọc thử PDF',
      description: '',
      media_type: 'pdf',
      images: [],
      pdf_url: product.sample_pdf_url,
      watermark_enabled: product.watermark_enabled ?? false,
      watermark_text: product.watermark_text || '',
      is_active: true,
      sort_order: 1,
    });
  } else if (
    product.preview_type !== 'none' &&
    Array.isArray(product.preview_images) &&
    product.preview_images.length > 0
  ) {
    sampleGroups.push({
      id: 'grp_img_1',
      title: 'Demo đề thi',
      description: '',
      media_type: 'images',
      images: [...product.preview_images],
      pdf_url: '',
      watermark_enabled: product.watermark_enabled ?? false,
      watermark_text: product.watermark_text || '',
      is_active: true,
      sort_order: 1,
    });
  }

  const hasTopics = Array.isArray(product.topics) && product.topics.some((t) => t?.trim());
  const hasIntro =
    Boolean(product.short_desc?.trim()) ||
    (Array.isArray(product.features) && product.features.some((f) => f?.trim()));

  return [
    {
      id: 'block_product_hero',
      type: 'product_hero',
      title_label: 'Phần 1: Đầu trang & Mua hàng',
      is_active: true,
      sort_order: 1,
      config: {
        image_mode: 'standalone',
        image_url: product.thumbnail_url || '',
        badge_text: product.badge_text || '',
        cover_tag: product.cover_tag || '',
        title: product.title || '',
        price_override_text: '',
        show_format_selector: true,
        specs: Array.isArray(product.specs) ? [...product.specs] : [],
        primary_cta_text: 'Đặt hàng',
        primary_cta_action: 'buy_now',
        primary_cta_link: '',
        show_add_to_cart_button: true,
        secondary_cta_text: product.is_combo_eligible ? 'Mua combo ưu đãi' : '',
        secondary_cta_link: product.is_combo_eligible ? '/combo-thpt' : '',
        is_active: true,
      } as ProductHeroBlockConfig,
    },
    {
      id: 'block_product_intro',
      type: 'product_intro',
      title_label: 'Phần 2: Giới thiệu & Điểm nổi bật',
      is_active: hasIntro,
      sort_order: 2,
      config: {
        bg_style: 'gray',
        paragraphs: product.short_desc?.trim() ? [product.short_desc.trim()] : [],
        bullets_title: '',
        bullets: Array.isArray(product.features)
          ? product.features
              .filter((f) => f && f.trim())
              .map((f, idx) => ({
                id: `feat_${idx + 1}`,
                text: f,
                is_highlight: idx === 0,
              }))
          : [],
        is_active: true,
      } as ProductIntroBlockConfig,
    },
    {
      id: 'block_topic_accordion',
      type: 'topic_accordion',
      title_label: 'Phần 3: Tiêu đề Xem thử & Danh sách chủ đề',
      is_active: hasTopics || sampleGroups.length > 0,
      sort_order: 3,
      config: {
        section_heading: 'Bản xem thử',
        show_quick_anchor_nav: true,
        accordions: hasTopics
          ? [
              {
                id: 'acc_topics_1',
                title: 'Danh sách chủ đề',
                default_open: true,
                items: product.topics.filter((t) => t && t.trim()),
              },
            ]
          : [],
        is_active: true,
      } as TopicAccordionBlockConfig,
    },
    {
      id: 'block_sample_groups',
      type: 'sample_groups',
      title_label: 'Phần 4: Các nhóm ảnh/PDF Đọc thử',
      is_active: sampleGroups.length > 0,
      sort_order: 4,
      config: {
        groups: sampleGroups,
        is_active: true,
      } as SampleGroupsBlockConfig,
    },
    {
      id: 'block_bottom_cta',
      type: 'bottom_cta',
      title_label: 'Phần 5: Lời cảm ơn & Đặt hàng cuối trang',
      is_active: true,
      sort_order: 5,
      config: {
        thank_you_text: 'Cảm ơn Quý Thầy/Cô và các bạn đã tham khảo tài liệu này!',
        sub_text: '',
        primary_button_text: 'Đặt hàng',
        primary_button_action: 'buy_now',
        primary_button_link: '',
        secondary_link_text: product.is_combo_eligible ? 'Mua combo ưu đãi' : '',
        secondary_link_url: product.is_combo_eligible ? '/combo-thpt' : '',
        is_active: true,
      } as BottomCtaBlockConfig,
    },
    {
      id: 'block_related_products',
      type: 'related_products',
      title_label: 'Phần 6: Sản phẩm gợi ý (Nhiều Thầy/Cô cũng chọn)',
      is_active: true,
      sort_order: 6,
      config: {
        title: 'Nhiều Thầy/Cô cũng chọn',
        mode: 'auto',
        max_items: 3,
        items: [],
        is_active: true,
      } as RelatedProductsBlockConfig,
    },
  ];
}

/**
 * ============================================================================
 * PHẦN 1: KHỐI ĐẦU TRANG & MUA HÀNG (ProductHeroBlock)
 * ============================================================================
 */
export const ProductHeroBlock: React.FC<{
  config?: ProductHeroBlockConfig | null;
  product: Product;
  selectedFormat: UiFormatCode;
  onSelectFormat: (fmt: UiFormatCode) => void;
  onBuyNow: (fmt: UiFormatCode) => void;
  onAddToCart: (fmt: UiFormatCode) => void;
}> = ({ config, product, selectedFormat, onSelectFormat, onBuyNow, onAddToCart }) => {
  const { isItemInLibrary } = useAuth();
  const { checkOwnershipStatus } = useStore();
  if (!config || config.is_active === false) return null;

  const ownershipStatus = checkOwnershipStatus
    ? checkOwnershipStatus(product.slug, selectedFormat)
    : { canPurchase: true, isUpgrade: false };

  const isUpgrade = ownershipStatus.isUpgrade;
  const isBlocked = !ownershipStatus.canPurchase;

  const activeFormats =
    Array.isArray(product.formats) && product.formats.filter((f) => f.is_active).length > 0
      ? product.formats.filter((f) => f.is_active)
      : product.formats || [];

  const currentFormatObj =
    activeFormats.find((f) => f.format_code === selectedFormat) || activeFormats[0];
  const currentPrice = currentFormatObj ? currentFormatObj.price : 0;
  const numCurrentPrice = Number(currentPrice || 0);
  const isFreeGift = numCurrentPrice === 0 || product.category_slug === 'gifts';

  const pdfFormatObj = activeFormats.find((f) => f.format_code === 'PDF');
  const rawPdfPrice = Number(pdfFormatObj?.price || 0);
  const upgradeOffset = isUpgrade ? Math.min(rawPdfPrice, numCurrentPrice) : 0;
  const upgradeAmountToPay = isUpgrade ? Math.max(0, numCurrentPrice - upgradeOffset) : numCurrentPrice;

  const displayTitle = config.title?.trim() || product.title;
  const displayImage = config.image_url?.trim() || product.thumbnail_url;
  const displayBadge = config.badge_text !== undefined ? config.badge_text : product.badge_text;
  const displayCoverTag = config.cover_tag !== undefined ? config.cover_tag : product.cover_tag;
  const coverLines = (displayCoverTag || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const heroAlt = seoService.buildProductImageAlt({
    title: displayTitle,
    tagText: displayCoverTag,
    categoryName: product.category_name,
  });

  const specs = Array.isArray(config.specs)
    ? config.specs.filter((sp) => (sp.label && sp.label.trim()) || (sp.val && sp.val.trim()))
    : [];

  const primaryCtaText = isUpgrade
    ? `Nâng cấp lên Word (${formatVnd(upgradeAmountToPay)})`
    : config.primary_cta_text?.trim() || (isFreeGift ? 'Tải về miễn phí' : 'Đặt hàng');
  const primaryAction = config.primary_cta_action || 'buy_now';

  return (
    <section className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 sm:gap-8 items-start">
        {/* Cột Trái: Hình ảnh tài liệu (Đứng độc lập hoặc Card Box bìa sách 3D) */}
        <div className="md:col-span-5 flex justify-center items-center">
          {config.image_mode === 'card_box' ? (
            <div className="w-full bg-white border border-gray-200 rounded-xl p-5 min-h-[220px] flex flex-col sm:flex-row items-center justify-center gap-5 shadow-2xs relative">
              {displayBadge && (
                <span className="absolute top-3 right-3 bg-[#e60049] text-white text-[10px] font-bold px-2.5 py-0.5 rounded-xs z-10">
                  {displayBadge}
                </span>
              )}
              <div className="flex-1 shrink-0 flex justify-center max-w-full">
                {displayImage ? (
                  <BookImageWithShadow
                    src={displayImage}
                    alt={heroAlt}
                    loading="eager"
                    imgClassName="max-h-[240px] sm:max-h-[280px] max-w-full w-auto object-contain block"
                  />
                ) : null}
              </div>
              {coverLines.length > 0 && (
                <div className="flex-1 min-w-0 w-full sm:w-auto text-left">
                  <p className="text-xs sm:text-[13px] text-gray-700 leading-snug break-words">
                    {coverLines.map((line, i) => (
                      <React.Fragment key={i}>
                        {i === coverLines.length - 1 ? (
                          <strong className="text-gray-900 font-bold block mt-1">{line}</strong>
                        ) : (
                          <span className="block">{line}</span>
                        )}
                      </React.Fragment>
                    ))}
                  </p>
                  <div className="h-[2px] w-16 bg-[#e60049] mt-2.5" />
                </div>
              )}
            </div>
          ) : (
            /* Chế độ mặc định (standalone): Khung hình chuẩn bo tròn 16px, viền xám, đổ bóng & Khung đè Campaign thích ứng */
            displayImage && (
              <div className="w-full flex justify-center">
                <ProductImageFrame
                  src={displayImage}
                  alt={heroAlt}
                  ratioMode={config.ratio_mode || product.image_frame_config?.ratio_mode || 'auto'}
                  presetRatio={config.preset_ratio || product.image_frame_config?.preset_ratio}
                  customRatioW={config.custom_ratio_w || product.image_frame_config?.custom_ratio_w}
                  customRatioH={config.custom_ratio_h || product.image_frame_config?.custom_ratio_h}
                  maxWidthPx={config.max_width_px || product.image_frame_config?.max_width_px || 440}
                  objectFit={config.object_fit || product.image_frame_config?.object_fit || 'contain'}
                  rounded={product.image_frame_config?.border_rounded || '2xl'}
                  showBorder={product.image_frame_config?.show_border !== false}
                  showShadow={product.image_frame_config?.show_shadow !== false}
                  hoverEffect={true}
                  productId={product.id}
                  customCampaignFrameUrl={product.custom_campaign_frame_url}
                  disableCampaignFrame={product.disable_campaign_frame}
                  badgeText={displayBadge}
                  fallbackText="Tài liệu"
                />
              </div>
            )
          )}
        </div>

        {/* Cột Phải: Tiêu đề, Giá bán, Thông số gạch đầu dòng */}
        <div className="md:col-span-7 space-y-3">
          {displayTitle && (
            <h1 className="text-lg sm:text-2xl font-extrabold text-[#e60049] leading-snug">
              {displayTitle}
            </h1>
          )}

          {/* Huy hiệu giá bán */}
          <div className="flex flex-wrap items-center gap-2.5">
            {isUpgrade ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-400 line-through font-bold">
                  {formatVnd(currentPrice)}
                </span>
                <span className="inline-block bg-[#e60049] text-white text-xs sm:text-sm font-extrabold px-3 py-1 rounded-xs shadow-2xs">
                  {formatVnd(upgradeAmountToPay)} (Bù chênh lệch)
                </span>
              </div>
            ) : (
              <span className="inline-block bg-[#e60049] text-white text-xs sm:text-sm font-extrabold px-3 py-1 rounded-xs shadow-2xs">
                {config.price_override_text?.trim()
                  ? config.price_override_text.trim()
                  : isFreeGift
                    ? 'Miễn phí 100%'
                    : formatVnd(currentPrice)}
              </span>
            )}

            {/* Bộ chọn định dạng (nếu có nhiều hơn 1 định dạng đang bật) */}
            {config.show_format_selector !== false && !isFreeGift && activeFormats.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {activeFormats.map((fmt) => {
                  const isSelected = fmt.format_code === selectedFormat;
                  const fmtStatus = checkOwnershipStatus
                    ? checkOwnershipStatus(product.slug, fmt.format_code)
                    : { canPurchase: true, isUpgrade: false };

                  return (
                    <button
                      key={fmt.format_code}
                      type="button"
                      onClick={() => onSelectFormat(fmt.format_code)}
                      className={`px-2.5 py-1 text-[11px] font-bold rounded-xs border transition ${
                        isSelected
                          ? 'bg-pink-50 text-[#e60049] border-[#e60049]'
                          : 'bg-white text-gray-700 border-gray-300 hover:border-[#e60049]'
                      }`}
                    >
                      {fmt.format_code} {fmtStatus.isUpgrade ? '(Nâng cấp)' : `(${formatVnd(fmt.price)})`}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Danh sách thông số gạch đầu dòng */}
          {specs.length > 0 && (
            <ul className="text-xs sm:text-[13px] text-gray-800 space-y-1.5 pt-1 leading-relaxed">
              {specs.map((sp, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="w-1.5 h-1.5 bg-gray-900 rounded-2xs mt-1.5 shrink-0 inline-block" />
                  <span>
                    {sp.label && sp.val ? (
                      <>
                        <strong className="font-bold text-gray-900">{sp.label}:</strong> {sp.val}
                      </>
                    ) : (
                      <span className="font-medium">{sp.val || sp.label}</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Thông báo Nâng cấp định dạng */}
      {isUpgrade && (
        <div className="p-3 bg-pink-50 border border-pink-200 rounded-md flex flex-wrap items-center justify-between gap-3 text-xs text-gray-800">
          <div>
            Bạn đã sở hữu bản <strong>PDF</strong>. Bạn chỉ cần bù thêm{' '}
            <strong className="text-[#e60049]">{formatVnd(upgradeAmountToPay)}</strong> (thay vì giá gốc {formatVnd(currentPrice)}) để nâng cấp lên định dạng <strong>Word</strong>!
          </div>
        </div>
      )}

      {/* Cảnh báo đã sở hữu trong Tủ sách cá nhân (ngăn chặn) */}
      {isBlocked && (
        <div className="p-3 bg-amber-50 border border-amber-300 rounded-md flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 font-semibold">
          <div className="flex items-center gap-2">
            <span className="text-base">⚠️</span>
            <span>{ownershipStatus.errorMessage}</span>
          </div>
          <SmartLink
            to="/my-library"
            className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-3 py-1 rounded text-xs transition"
          >
            Vào Tủ sách tải về ↗
          </SmartLink>
        </div>
      )}

      {/* Cụm Nút Đặt Hàng / Mua Ngay & Link Phụ (Trải rộng chuẩn mẫu huytutor.io.vn) */}
      <div className="space-y-2.5 pt-1">
        {isBlocked ? (
          <div className="block w-full bg-gray-100 border border-gray-300 text-gray-500 font-bold text-xs sm:text-sm py-2.5 rounded-xs text-center">
            {ownershipStatus.errorMessage}
          </div>
        ) : primaryAction === 'custom_link' && config.primary_cta_link?.trim() ? (
          <SmartLink
            to={config.primary_cta_link}
            className="block w-full bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs sm:text-sm py-2.5 rounded-xs text-center transition shadow-xs"
          >
            {primaryCtaText}
          </SmartLink>
        ) : config.show_add_to_cart_button && !isFreeGift ? (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <button
              type="button"
              onClick={() =>
                primaryAction === 'add_to_cart'
                  ? onAddToCart(selectedFormat)
                  : onBuyNow(selectedFormat)
              }
              className="sm:col-span-8 w-full bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs sm:text-sm py-2.5 rounded-xs transition shadow-xs cursor-pointer"
            >
              {primaryCtaText}
            </button>
            <button
              type="button"
              onClick={() => onAddToCart(selectedFormat)}
              className="sm:col-span-4 w-full bg-[#fff0f3] hover:bg-pink-100 text-[#e60049] border border-[#e60049] font-bold text-xs sm:text-sm py-2.5 rounded-xs transition cursor-pointer"
            >
              Thêm vào giỏ hàng
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() =>
              primaryAction === 'add_to_cart'
                ? onAddToCart(selectedFormat)
                : onBuyNow(selectedFormat)
            }
            className="block w-full bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs sm:text-sm py-2.5 rounded-xs text-center transition shadow-xs cursor-pointer"
          >
            {primaryCtaText}
          </button>
        )}

        {config.secondary_cta_text?.trim() && (
          <div className="text-center">
            <SmartLink
              to={config.secondary_cta_link || '/combo-thpt'}
              className="inline-block text-xs sm:text-[13px] font-medium text-gray-700 underline hover:text-[#e60049] transition"
            >
              {config.secondary_cta_text}
            </SmartLink>
          </div>
        )}
      </div>
    </section>
  );
};

/**
 * ============================================================================
 * PHẦN 2: KHỐI GIỚI THIỆU & ĐIỂM NỔI BẬT (ProductIntroBlock)
 * ============================================================================
 */
export const ProductIntroBlock: React.FC<{
  config?: ProductIntroBlockConfig | null;
}> = ({ config }) => {
  if (!config || config.is_active === false) return null;

  const paragraphs = (config.paragraphs || []).filter((p) => p && p.trim());
  const bullets = (config.bullets || []).filter((b) => b && b.text && b.text.trim());

  if (paragraphs.length === 0 && bullets.length === 0) return null;

  const isGray = config.bg_style !== 'white';
  const isPlainContent = !config.content_format || config.content_format === 'plain';
  const mergedText = paragraphs.join('\n\n');

  return (
    <section
      className={
        isGray
          ? 'bg-[#f3f4f6] rounded-xl p-5 sm:p-7 space-y-3.5 text-xs sm:text-[13px] text-gray-800 leading-relaxed'
          : 'py-2 space-y-3.5 text-xs sm:text-[13px] text-gray-800 leading-relaxed border-t border-gray-100 pt-5'
      }
    >
      {paragraphs.length > 0 &&
        (isPlainContent ? (
          paragraphs.map((para, idx) => (
            <FormattedTextRenderer
              key={idx}
              content={para}
              format="plain"
              className="leading-relaxed"
            />
          ))
        ) : (
          <FormattedTextRenderer
            content={mergedText}
            format={config.content_format}
            variant="block"
            className="leading-relaxed"
          />
        ))}

      {config.bullets_title?.trim() && (
        <p className="font-bold text-gray-900 pt-1">{config.bullets_title}</p>
      )}

      {bullets.length > 0 && (
        <ul className="space-y-2 pl-1">
          {bullets.map((b) => (
            <li key={b.id} className="flex items-start gap-2.5">
              <span className="w-1.5 h-1.5 bg-gray-900 rounded-2xs mt-1.5 shrink-0 inline-block" />
              <FormattedTextRenderer
                content={b.text}
                format={config.bullets_format}
                variant="inline"
                inheritTextColor
                className={
                  b.is_highlight ? 'font-bold text-[#e60049]' : 'font-medium text-gray-800'
                }
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

/**
 * ============================================================================
 * PHẦN 3: KHỐI MỤC LỤC XEM THỬ & DANH SÁCH CHỦ ĐỀ THU GỌN (TopicAccordionBlock)
 * ============================================================================
 */
export const TopicAccordionBlock: React.FC<{
  config?: TopicAccordionBlockConfig | null;
}> = ({ config }) => {
  const accordions = (config?.accordions || []).filter(
    (acc) => acc.title?.trim() || (acc.items && acc.items.some((it) => it?.trim()))
  );

  const [openMap, setOpenMap] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    accordions.forEach((acc) => {
      init[acc.id] = acc.default_open !== false;
    });
    return init;
  });

  useEffect(() => {
    const init: Record<string, boolean> = {};
    accordions.forEach((acc) => {
      init[acc.id] = acc.default_open !== false;
    });
    setOpenMap(init);
  }, [config?.accordions]);

  if (!config || config.is_active === false || accordions.length === 0) return null;

  return (
    <section className="space-y-4">
      {/* Accordion danh sách chủ đề - Tiêu đề tới thẳng danh sách chuẩn Ảnh 2 (KHÔNG chứa nút demo đề thi) */}
      {accordions.map((acc) => {
        const isOpen = openMap[acc.id] ?? (acc.default_open !== false);
        const cleanItems = (acc.items || []).filter((it) => it && it.trim());
        const displayTitle = acc.title?.trim() || config.section_heading?.trim() || 'Danh sách chủ đề';

        return (
          <div key={acc.id} className="w-full">
            <button
              type="button"
              onClick={() => setOpenMap((prev) => ({ ...prev, [acc.id]: !isOpen }))}
              className="w-full flex items-center justify-between py-1 text-left group cursor-pointer focus:outline-hidden"
              aria-expanded={isOpen}
            >
              <h2 className="text-base sm:text-lg font-extrabold text-[#e60049] group-hover:opacity-85 transition tracking-tight">
                {displayTitle}
              </h2>
              <span className="text-gray-700 p-1 flex items-center justify-center">
                <svg
                  className={`w-4 h-4 transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 9l-7 7-7-7" />
                </svg>
              </span>
            </button>

            {/* Đường gạch phân cách ngang ngay dưới tiêu đề chuẩn Ảnh 2 */}
            <div className="border-b border-gray-400 my-2" />

            {/* Danh sách chủ đề với dấu gạch vuông ▪ chuẩn Ảnh 2 */}
            {isOpen && cleanItems.length > 0 && (
              <ul className="space-y-2 py-1 pl-1 text-[13px] sm:text-sm text-gray-900 leading-relaxed font-normal">
                {cleanItems.map((line, i) => (
                  <li key={i} className="flex items-start">
                    <span className="inline-block w-1.5 h-1.5 bg-black rounded-none shrink-0 mr-2.5 mt-1.5" />
                    <FormattedTextRenderer
                      content={line}
                      format={config.items_format}
                      variant="inline"
                      className="font-normal text-gray-900"
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </section>
  );
};

/**
 * ============================================================================
 * PHẦN 4: KHỐI CÁC NHÓM ĐỌC THỬ ĐA PHÂN MỤC (SampleGroupsBlock)
 * Hỗ trợ đóng / mở (Collapse / Expand) cả khối lớn lẫn từng nhóm con bên trong!
 * Thanh nút nhảy nhanh [Demo đề thi], [Demo đáp án...] thuộc về khối này.
 * ============================================================================
 */
export const SampleGroupsBlock: React.FC<{
  config?: SampleGroupsBlockConfig | null;
}> = ({ config }) => {
  const activeGroups = (config?.groups || []).filter((g) => g.is_active !== false);

  const [isMasterOpen, setIsMasterOpen] = useState<boolean>(() => config?.default_open !== false);
  const [openMap, setOpenMap] = useState<Record<string, boolean>>(() => {
    const init: Record<string, boolean> = {};
    activeGroups.forEach((g) => {
      init[g.id] = g.default_open !== false;
    });
    return init;
  });

  useEffect(() => {
    setIsMasterOpen(config?.default_open !== false);
    const init: Record<string, boolean> = {};
    activeGroups.forEach((g) => {
      init[g.id] = g.default_open !== false;
    });
    setOpenMap(init);
  }, [config?.default_open, config?.groups]);

  if (!config || config.is_active === false || activeGroups.length === 0) return null;

  const handleToggleMaster = () => {
    const nextMaster = !isMasterOpen;
    setIsMasterOpen(nextMaster);
    const updated: Record<string, boolean> = {};
    activeGroups.forEach((g) => {
      updated[g.id] = nextMaster;
    });
    setOpenMap(updated);
  };

  const handleToggleGroup = (groupId: string) => {
    setOpenMap((prev) => {
      const nextVal = !prev[groupId];
      const updated = { ...prev, [groupId]: nextVal };
      const hasAnyOpen = Object.values(updated).some(Boolean);
      setIsMasterOpen(hasAnyOpen);
      return updated;
    });
  };

  const handleExpandAll = () => {
    setIsMasterOpen(true);
    const updated: Record<string, boolean> = {};
    activeGroups.forEach((g) => {
      updated[g.id] = true;
    });
    setOpenMap(updated);
  };

  const handleCollapseAll = () => {
    setIsMasterOpen(false);
    const updated: Record<string, boolean> = {};
    activeGroups.forEach((g) => {
      updated[g.id] = false;
    });
    setOpenMap(updated);
  };

  const hasMasterHeader = Boolean(config.section_heading?.trim());
  const showControls = config.show_collapse_all_buttons !== false;

  return (
    <div id="khu-vuc-doc-thu" className="space-y-6 select-none">
      {/* Thanh điều khiển khối lớn (Master Bar) nếu có tiêu đề lớn hoặc nút điều khiển */}
      {(hasMasterHeader || showControls) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#e60049] pb-2">
          {hasMasterHeader ? (
            <button
              type="button"
              onClick={handleToggleMaster}
              className="flex items-center gap-2 group text-left cursor-pointer focus:outline-hidden"
              aria-expanded={isMasterOpen}
            >
              <h2 className="text-base sm:text-lg font-extrabold text-[#e60049] group-hover:opacity-85 transition tracking-tight">
                {config.section_heading}
              </h2>
              <span className="text-gray-700">
                <svg
                  className={`w-4 h-4 transition-transform duration-200 ${isMasterOpen ? 'rotate-180' : ''}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 9l-7 7-7-7" />
                </svg>
              </span>
            </button>
          ) : (
            <div />
          )}

          {showControls && (
            <div className="flex items-center gap-3 text-xs font-bold">
              <button
                type="button"
                onClick={handleExpandAll}
                className="text-[#e60049] hover:underline cursor-pointer"
              >
                Mở rộng tất cả ▾
              </button>
              <span className="text-gray-300">|</span>
              <button
                type="button"
                onClick={handleCollapseAll}
                className="text-gray-600 hover:text-gray-900 hover:underline cursor-pointer"
              >
                Thu gọn tất cả ▴
              </button>
            </div>
          )}
        </div>
      )}

      {/* Hiển thị từng nhóm đọc thử bên trong: Chỉ hiển thị khi khối ĐANG MỞ (isMasterOpen === true) */}
      {isMasterOpen && (
        <div className="space-y-8">
          {/* Thanh nút nhảy nhanh: Nằm DƯỚI tiêu đề lớn của khối, tự động ẩn theo khối khi khối đóng */}
          {activeGroups.length > 1 && config.show_quick_anchor_nav !== false && (
            <div className="flex flex-wrap gap-2.5 pb-1">
              {activeGroups.map((grp) => (
                <a
                  key={grp.id}
                  href={`#sample-group-${grp.id}`}
                  onClick={() => {
                    // Tự động mở nhóm đó nếu nhóm đó đang bị thu gọn
                    if (!openMap[grp.id]) {
                      setOpenMap((prev) => ({ ...prev, [grp.id]: true }));
                    }
                  }}
                  className="px-3.5 py-1.5 text-xs font-bold text-[#e60049] bg-[#fff0f3] hover:bg-[#e60049] hover:text-white border border-pink-200 rounded-xs transition shadow-2xs"
                >
                  {grp.title}
                </a>
              ))}
            </div>
          )}

          {activeGroups.map((group) => {
            const cleanImages = (group.images || []).filter((u) => u && u.trim());
            const hasPdf = group.media_type === 'pdf' && Boolean(group.pdf_url?.trim());
            const hasImages = group.media_type === 'images' && cleanImages.length > 0;

            if (!hasPdf && !hasImages) return null;

            const isGroupOpen = openMap[group.id] ?? (group.default_open !== false);

            return (
              <section
                key={group.id}
                id={`sample-group-${group.id}`}
                onContextMenu={(e) => e.preventDefault()}
                className="space-y-3 scroll-mt-20"
              >
                {/* Header nhóm có thể đóng/mở chuẩn Ảnh 2 & Ảnh 3 */}
                {group.title?.trim() && (
                  <div>
                    <button
                      type="button"
                      onClick={() => handleToggleGroup(group.id)}
                      className="w-full flex items-center justify-between py-1 text-left group cursor-pointer focus:outline-hidden"
                      aria-expanded={isGroupOpen}
                    >
                      <div>
                        <h3 className="text-base sm:text-lg font-extrabold text-[#e60049] group-hover:opacity-85 transition tracking-tight">
                          {group.title}
                        </h3>
                        {group.description?.trim() && (
                          <FormattedTextRenderer
                            content={group.description}
                            format={group.description_format}
                            variant="inline"
                            disableLinks={true}
                            className="text-xs text-gray-500 font-normal mt-0.5 block"
                          />
                        )}
                      </div>
                      <span className="text-gray-700 p-1 flex items-center justify-center">
                        <svg
                          className={`w-4 h-4 transition-transform duration-200 ${isGroupOpen ? 'rotate-180' : ''}`}
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 9l-7 7-7-7" />
                        </svg>
                      </span>
                    </button>

                    {/* Đường kẻ ngang phân cách ngay dưới tiêu đề nhóm */}
                    <div className="border-b border-gray-400 my-2" />
                  </div>
                )}

                {/* Nội dung đọc thử (khi nhóm đang mở) */}
                {isGroupOpen && (
                  hasPdf ? (
                    <div className="relative bg-white border border-gray-200 rounded-md overflow-hidden shadow-xs">
                      {group.watermark_enabled && (
                        <div className="watermark-pattern pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden">
                          {group.watermark_text && (
                            <span className="text-[#e60049]/15 font-extrabold text-lg uppercase -rotate-12 tracking-widest text-center px-4">
                              {group.watermark_text}
                            </span>
                          )}
                        </div>
                      )}
                      <iframe
                        src={group.pdf_url}
                        title={group.title || 'Bản đọc thử PDF'}
                        className="w-full h-[680px] border-0"
                      />
                    </div>
                  ) : (
                    <div className="space-y-5">
                      {cleanImages.map((imgUrl, idx) => (
                        <div
                          key={idx}
                          className="relative overflow-hidden rounded-sm shadow-xs border border-gray-200/70 bg-white"
                        >
                          {group.watermark_enabled && (
                            <div className="watermark-pattern pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden">
                              {group.watermark_text && (
                                <span className="text-[#e60049]/10 font-extrabold text-base sm:text-xl uppercase -rotate-12 tracking-widest text-center px-4">
                                  {group.watermark_text}
                                </span>
                              )}
                            </div>
                          )}
                          <img
                            src={imgUrl}
                            alt={`${group.title || 'Trang đọc thử'} - Trang ${idx + 1}`}
                            className="w-full h-auto block pointer-events-none select-none"
                            loading="lazy"
                          />
                        </div>
                      ))}
                    </div>
                  )
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};

/**
 * ============================================================================
 * PHẦN 5: KHỐI LỜI CẢM ƠN & KÊU GỌI ĐẶT HÀNG CUỐI TRANG (BottomCtaBlock)
 * Giao diện chuẩn xác 100% theo mẫu:
 * Dòng chữ cảm ơn màu đen căn trái -> Nút Đặt hàng đỏ hồng toàn chiều rộng ->
 * Nút Mua combo ưu đãi viền đen nền trắng toàn chiều rộng
 * ============================================================================
 */
export const BottomCtaBlock: React.FC<{
  config?: BottomCtaBlockConfig | null;
  selectedFormat: UiFormatCode;
  onBuyNow: (fmt: UiFormatCode) => void;
  onAddToCart: (fmt: UiFormatCode) => void;
}> = ({ config, selectedFormat, onBuyNow, onAddToCart }) => {
  if (!config || config.is_active === false) return null;

  const thankYouText = (config.thank_you_text || (config as any).note_text || 'Cảm ơn Quý Thầy/Cô và các bạn đã tham khảo tài liệu này!').trim();
  const primaryText = (config.primary_button_text || (config as any).btn_title || 'Đặt hàng').trim();
  const secondaryText = (config.secondary_link_text || 'Mua combo ưu đãi').trim();
  const secondaryUrl = (config.secondary_link_url || '/combo-thpt').trim();
  const action = config.primary_button_action || 'buy_now';

  const rafRef = useRef<number | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const isPendingRef = useRef<boolean>(false);

  const clearPendingScroll = () => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    isPendingRef.current = false;
  };

  useEffect(() => {
    return () => {
      clearPendingScroll();
    };
  }, []);

  const handlePrimaryActionClick = () => {
    if (isPendingRef.current) return;

    const triggerPopup = () => {
      if (action === 'add_to_cart') {
        onAddToCart(selectedFormat);
      } else {
        onBuyNow(selectedFormat);
      }
    };

    if (typeof window === 'undefined' || window.scrollY <= 8) {
      triggerPopup();
      return;
    }

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        triggerPopup();
      });
      return;
    }

    isPendingRef.current = true;
    const finishAndOpen = () => {
      clearPendingScroll();
      if (window.scrollY > 0) {
        window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
      }
      triggerPopup();
    };

    window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });

    const watchTop = () => {
      if (window.scrollY <= 8) {
        finishAndOpen();
        return;
      }
      rafRef.current = window.requestAnimationFrame(watchTop);
    };

    rafRef.current = window.requestAnimationFrame(watchTop);
    // Giới hạn tối đa 450ms để kể cả trang rất dài (nhiều ảnh A4) popup vẫn mở ngay trong 1 lần bấm
    timeoutRef.current = window.setTimeout(finishAndOpen, 450);
  };

  return (
    <section className="space-y-2.5 pt-2">
      {/* Dòng chữ cảm ơn (Màu đen, font vừa, căn trái chuẩn Ảnh) */}
      {thankYouText && (
        <FormattedTextRenderer
          content={thankYouText}
          format={config.content_format}
          className="text-xs sm:text-sm font-semibold text-gray-900 text-left leading-normal"
        />
      )}
      {config.sub_text?.trim() && (
        <FormattedTextRenderer
          content={config.sub_text}
          format={config.content_format}
          className="text-xs text-gray-600 leading-relaxed text-left"
        />
      )}

      {/* Nút 1: Đặt hàng (Đỏ hồng toàn chiều rộng, bo góc nhẹ chuẩn Ảnh) */}
      {primaryText && (
        <div>
          {action === 'custom_link' && config.primary_button_link?.trim() ? (
            <SmartLink
              to={config.primary_button_link}
              className="block w-full bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs sm:text-sm py-2.5 rounded-xs text-center transition shadow-2xs"
            >
              {primaryText}
            </SmartLink>
          ) : (
            <button
              type="button"
              onClick={handlePrimaryActionClick}
              className="block w-full bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs sm:text-sm py-2.5 rounded-xs text-center transition shadow-2xs cursor-pointer"
            >
              {primaryText}
            </button>
          )}
        </div>
      )}

      {/* Nút 2: Mua combo ưu đãi (Khung viền đen nền trắng toàn chiều rộng chuẩn Ảnh) */}
      {secondaryText && (
        <div>
          <SmartLink
            to={secondaryUrl}
            className="block w-full bg-white hover:bg-gray-50 border border-gray-900 text-gray-900 font-medium text-xs sm:text-sm py-2.5 rounded-xs text-center transition cursor-pointer"
          >
            {secondaryText}
          </SmartLink>
        </div>
      )}
    </section>
  );
};

/**
 * ============================================================================
 * PHẦN 6: KHỐI TÀI LIỆU GỢI Ý ("Nhiều Thầy/Cô cũng chọn") (RelatedProductsBlock)
 * Giao diện Card đồng bộ 100% với Trang chủ:
 * Hộp trắng chứa ảnh bìa sách + Badge & Tag -> Nút đỏ "Đọc thử" -> Tên sách căn giữa
 * ============================================================================
 */
export const RelatedProductsBlock: React.FC<{
  config?: RelatedProductsBlockConfig | null;
  autoRelatedProducts?: Product[];
  categoryName?: string;
}> = ({ config, autoRelatedProducts = [], categoryName }) => {
  if (!config || config.is_active === false) return null;

  let cards: RelatedProductCustomCard[] = [];

  if (config.mode === 'manual') {
    cards = (config.items || []).filter((it) => it.is_active !== false && it.display_title?.trim());
  } else {
    const limit = config.max_items || 3;
    cards = autoRelatedProducts.slice(0, limit).map((rel) => ({
      id: rel.id,
      display_title: rel.title,
      image_url: rel.thumbnail_url || '',
      badge_text: rel.badge_text || '',
      tag_text: rel.cover_tag || '',
      button_text: 'Đọc thử',
      target_url: buildProductUrl(rel.category_slug, rel.slug),
      is_active: true,
    }));
  }

  if (cards.length === 0) return null;

  return (
    <section className="space-y-4 pt-2">
      {config.title?.trim() && (
        <h2 className="text-[#e60049] font-extrabold text-sm sm:text-base">{config.title}</h2>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
        {cards.map((item) => {
          const matchedRel = autoRelatedProducts.find(
            (rel) =>
              rel.id === item.id ||
              buildProductUrl(rel.category_slug, rel.slug) === item.target_url
          );
          const resolvedAlt = seoService.buildProductImageAlt({
            customAlt: item.image_alt,
            title: item.display_title,
            tagText: item.tag_text,
            categoryName: matchedRel?.category_name || categoryName,
            sectionTitle: config.title,
          });
          return (
            <div key={item.id} className="flex flex-col group">
              {/* Khung cố định chuẩn Trang chủ kèm bóng dẹt mờ phía sau */}
              <BookCardFrame
                src={item.image_url}
                alt={resolvedAlt}
                to={item.target_url}
                fallbackLabel="Chưa có ảnh bìa"
              />

              {/* Nút Đọc thử màu đỏ ngay dưới hộp */}
              <div className="pt-2">
                <SmartLink
                  to={item.target_url}
                  className="w-full bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs py-2 rounded-xs text-center transition block shadow-2xs cursor-pointer"
                >
                  {item.button_text?.trim() || 'Đọc thử'}
                </SmartLink>
              </div>

              {/* Tên tài liệu in đậm căn giữa bên dưới nút Đọc thử */}
              {item.display_title && (
                <div className="pt-1.5 text-center">
                  <SmartLink
                    to={item.target_url}
                    className="text-xs font-bold text-gray-900 hover:text-[#e60049] transition line-clamp-2 leading-relaxed"
                  >
                    {item.display_title}
                  </SmartLink>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};



/**
 * ============================================================================
 * CÁC COMPONENT DÒNG TRANG TẶNG QUÀ CẤP 2 (FREE GIFT DETAIL BLOCKS)
 * ============================================================================
 */

export const GiftPreviewDownloadBlock: React.FC<{
  config?: any;
  product: Product;
}> = ({ config, product }) => {
  const title = config?.title || product.title;
  const subtitle = config?.subtitle || product.short_desc;
  const downloadUrl = config?.download_url || product.download_url || product.sample_pdf_url;
  const images = config?.preview_images?.length > 0 ? config.preview_images : product.preview_images || [];

  return (
    <section className="space-y-6">
      {/* Tiêu đề & Phụ đề chuẩn mẫu Ảnh 3 */}
      <div className="text-center space-y-1">
        <h1 className="text-xl sm:text-2xl font-extrabold text-[#e60049] tracking-tight">
          {title}
        </h1>
        {subtitle && (
          <FormattedTextRenderer
            content={subtitle}
            format={config?.content_format || config?.subtitle_format}
            align="center"
            className="text-xs text-gray-600 font-medium"
          />
        )}
      </div>

      {/* Danh sách các trang xem thử Watermark xếp dọc */}
      <div className="max-w-[720px] mx-auto space-y-6">
        {images.length > 0 ? (
          images.map((imgUrl: string, idx: number) => (
            <div
              key={idx}
              className="relative bg-white border-2 border-red-200 rounded-sm overflow-hidden shadow-md"
            >
              <div className="bg-[#e60049] text-white text-[10px] font-bold py-1 px-3 flex items-center justify-between">
                <span>HUY TUTOR - TÀI LIỆU TIẾNG ANH</span>
                <span>Trang {idx + 1} / {images.length}</span>
              </div>
              <img
                src={imgUrl}
                alt={'Trang ' + (idx + 1)}
                className="w-full h-auto object-contain block select-none pointer-events-none"
              />
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                <span className="text-red-600/15 font-black text-2xl sm:text-3xl uppercase tracking-widest rotate-[-30deg] select-none">
                  {config?.watermark_text || 'TÀI LIỆU ĐỌC THỬ HUY TUTOR'}
                </span>
              </div>
            </div>
          ))
        ) : (
          <div className="bg-white border-2 border-red-200 rounded-sm p-8 text-center text-xs text-gray-500 shadow-sm">
            {product.sample_pdf_url ? (
              <iframe
                src={product.sample_pdf_url}
                title="Bản đọc thử PDF"
                className="w-full h-[600px] border-0"
              />
            ) : (
              'Đang cập nhật các trang đọc thử...'
            )}
          </div>
        )}
      </div>

      {/* Nút to màu đỏ: TẢI NGAY */}
      <div className="max-w-[720px] mx-auto text-center pt-2">
        <a
          href={downloadUrl || '#'}
          target="_blank"
          rel="noreferrer"
          className="inline-block w-full sm:w-auto min-w-[320px] bg-[#e60049] hover:bg-[#cc0041] text-white font-black text-sm uppercase py-3.5 px-8 rounded-sm shadow-md transition transform hover:-translate-y-0.5 tracking-wider text-center"
        >
          Tải ngay
        </a>
      </div>
    </section>
  );
};

export const GiftCrossSellBlock: React.FC<{
  config?: any;
  allProducts?: Product[];
}> = ({ config, allProducts = [] }) => {
  const heading = config?.heading || 'Các bộ đề mới nhất, bám sát form đề thi thật';
  const targetIds: string[] = config?.product_ids || [];

  const crossProducts =
    targetIds.length > 0
      ? allProducts.filter((p) => targetIds.includes(p.id) || targetIds.includes(p.slug))
      : allProducts.filter((p) => p.category_slug !== 'gifts').slice(0, 3);

  if (crossProducts.length === 0) return null;

  return (
    <section className="w-full pt-8 border-t border-gray-100 space-y-4">
      <h2 className="text-center text-xs sm:text-sm font-extrabold text-[#e60049] uppercase">
        {heading}
      </h2>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {crossProducts.map((p) => {
          const targetUrl = buildProductUrl(p.category_slug, p.slug);
          const resolvedAlt = seoService.buildProductImageAlt({
            title: p.title,
            tagText: p.cover_tag,
            categoryName: p.category_name,
          });
          return (
            <div
              key={p.id}
              className="group bg-white border border-gray-200 rounded-md p-3 text-center space-y-2 shadow-2xs hover:border-[#e60049] transition"
            >
              <BookCardFrame
                src={p.thumbnail_url}
                alt={resolvedAlt}
                to={targetUrl}
                paddingClassName="p-3 sm:p-4"
                fallbackLabel="Bìa sách"
                className="mb-2"
              />

              <div className="text-[11px] font-bold text-gray-800 line-clamp-2 min-h-[32px] lg:min-h-[40px]">
                {p.title}
              </div>

              <SmartLink
                to={targetUrl}
                className="block w-full py-1.5 bg-[#e60049] hover:bg-[#cc0041] text-white text-[11px] font-bold rounded-xs transition shadow-2xs"
              >
                Xem chi tiết
              </SmartLink>
            </div>
          );
        })}
      </div>
    </section>
  );
};
