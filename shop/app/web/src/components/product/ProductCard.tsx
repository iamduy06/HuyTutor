import React from 'react';
import { Product } from '../../types';
import { SmartLink } from '../layout/SmartLink';
import { buildProductUrl } from '../../utils/urlHelper';
import { ProductImageFrame } from './ProductImageFrame';
import { BookCardFrame, BookImageWithShadow } from './BookCardFrame';
import { seoService } from '../../seo/seoService';

export const ProductCard: React.FC<{ product: Product }> = ({ product }) => {
  const detailUrl = buildProductUrl(product.category_slug, product.slug);
  const coverLines = product.cover_tag
    ? product.cover_tag.split('\n').map((l) => l.trim()).filter(Boolean)
    : [];

  const hasTag = coverLines.length > 0;
  const cfg = product.image_frame_config;
  const hasCustomFrameOverride = Boolean(cfg || product.custom_campaign_frame_url);
  const cardAlt = seoService.buildProductImageAlt({
    title: product.title,
    tagText: product.cover_tag,
    categoryName: product.category_name,
  });

  return (
    <div className="product-card flex flex-col group">
      {/* Khung phía trên: Khung cố định chuẩn Trang chủ kèm bóng dẹt mờ phía sau & alt SEO/AI */}
      {!hasTag ? (
        hasCustomFrameOverride ? (
          <SmartLink to={detailUrl} aria-label={cardAlt} className="block mb-2 relative">
            <ProductImageFrame
              src={product.thumbnail_url}
              alt={cardAlt}
              ratioMode={cfg?.ratio_mode || 'preset'}
              presetRatio={cfg?.preset_ratio || '3:4'}
              customRatioW={cfg?.custom_ratio_w}
              customRatioH={cfg?.custom_ratio_h}
              maxWidthPx={cfg?.max_width_px}
              objectFit={cfg?.object_fit || 'contain'}
              rounded={cfg?.border_rounded || '2xl'}
              showBorder={cfg?.show_border !== false}
              showShadow={cfg?.show_shadow !== false}
              hoverEffect={true}
              productId={product.id}
              customCampaignFrameUrl={product.custom_campaign_frame_url}
              disableCampaignFrame={product.disable_campaign_frame}
              badgeText={product.badge_text}
              fallbackText="Tài liệu"
            />
          </SmartLink>
        ) : (
          <BookCardFrame
            src={product.thumbnail_url}
            alt={cardAlt}
            to={detailUrl}
            badgeText={product.badge_text}
            fallbackLabel="Tài liệu"
            className="mb-2"
          />
        )
      ) : (
        <SmartLink to={detailUrl} aria-label={cardAlt} className="block mb-2 relative">
          {/* Chế độ Split View (Thumbnail bên trái + Text Cover Tag bên phải) */}
          <div className="bg-white border border-gray-200/60 rounded-lg p-4 sm:p-5 w-full aspect-[16/10] flex items-center justify-between gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-gray-300/80 transition ht-book-frame">
            {product.badge_text && (
              <span className="absolute top-2.5 right-2.5 z-20 bg-[#e60049] text-white text-[10px] font-bold px-2.5 py-0.5 rounded-xs shadow-xs">
                {product.badge_text}
              </span>
            )}

            {/* Thumbnail với bóng dẹt mờ phía sau */}
            <div className="w-[45%] h-full shrink-0 flex items-center justify-center">
              {product.thumbnail_url ? (
                <BookImageWithShadow
                  src={product.thumbnail_url}
                  alt={cardAlt}
                  stageClassName="h-full"
                  imgClassName="h-full max-h-full max-w-full w-auto object-contain block"
                />
              ) : (
                <div className="w-20 h-28 bg-gray-100 rounded border border-dashed flex items-center justify-center text-gray-400 font-bold text-[11px]">
                  Tài liệu
                </div>
              )}
            </div>

            {/* Cover Tag bên phải kèm gạch chân đỏ */}
            <div className="w-[55%] pl-1 text-left">
              <p className="text-[11px] text-gray-600 leading-snug line-clamp-4">
                {coverLines.map((line, idx) => (
                  <React.Fragment key={idx}>
                    {idx === coverLines.length - 1 ? (
                      <strong className="text-gray-900 font-bold">{line}</strong>
                    ) : (
                      line
                    )}
                    {idx < coverLines.length - 1 && <br />}
                  </React.Fragment>
                ))}
              </p>
              <div className="h-[2px] w-12 bg-[#e60049] mt-2" />
            </div>
          </div>
        </SmartLink>
      )}

      {/* Nút Đọc thử: bo nhẹ rounded-xs, màu đỏ thương hiệu */}
      <SmartLink
        to={detailUrl}
        className="w-full bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-[12px] py-1.5 rounded-xs text-center transition mb-2 shadow-xs group-hover:bg-[#cc0041]"
      >
        Đọc thử
      </SmartLink>

      {/* Tên tài liệu căn giữa */}
      <h3 className="text-[12px] font-bold text-gray-900 text-center leading-snug px-1 line-clamp-2">
        <SmartLink to={detailUrl} className="hover:text-[#e60049] transition">
          {product.title}
        </SmartLink>
      </h3>
    </div>
  );
};
