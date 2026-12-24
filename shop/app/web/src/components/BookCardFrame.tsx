import React from 'react';
import { SmartLink } from './SmartLink';

export interface BookImageWithShadowProps {
  src?: string;
  alt: string;
  imgClassName?: string;
  stageClassName?: string;
  showShadow?: boolean;
  loading?: 'lazy' | 'eager';
}

/**
 * Hiển thị ảnh bìa sách/tài liệu kèm lớp bóng dẹt mờ đổ chếch ra sau.
 * - Hoạt động tự nhiên cho cả ảnh PNG tách nền (bám viền sách 3D)
 *   lẫn ảnh nguyên tấm có nền xám/trắng.
 * - Lớp ảnh bóng luôn có alt="" + aria-hidden="true" + role="presentation"
 *   để bot tìm kiếm / AI và trình đọc màn hình không nhận trùng ảnh.
 */
export const BookImageWithShadow: React.FC<BookImageWithShadowProps> = ({
  src,
  alt,
  imgClassName = 'h-full max-h-full max-w-full w-auto object-contain mx-auto block',
  stageClassName = '',
  showShadow = true,
  loading = 'lazy',
}) => {
  const cleanSrc = src?.trim();
  const [isLandscapeBanner, setIsLandscapeBanner] = React.useState(false);

  React.useEffect(() => {
    setIsLandscapeBanner(false);
  }, [cleanSrc]);

  if (!cleanSrc) return null;

  return (
    <span className={`ht-book-stage ${stageClassName}`}>
      {showShadow && !isLandscapeBanner && (
        <img
          src={cleanSrc}
          alt=""
          aria-hidden="true"
          role="presentation"
          loading={loading}
          decoding="async"
          className="ht-book-back-shadow w-full h-full object-contain block"
        />
      )}
      <img
        src={cleanSrc}
        alt={alt}
        title={alt}
        loading={loading}
        decoding="async"
        onLoad={(e) => {
          const img = e.currentTarget;
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            setIsLandscapeBanner(img.naturalWidth > img.naturalHeight * 1.15);
          }
        }}
        className={`ht-book-img ${imgClassName}`}
      />
    </span>
  );
};

export interface BookCardFrameProps {
  src?: string;
  alt: string;
  to?: string;
  heightClassName?: string;
  imgHeightClassName?: string;
  paddingClassName?: string;
  className?: string;
  badgeText?: string;
  fallbackLabel?: string;
  showShadow?: boolean;
  loading?: 'lazy' | 'eager';
}

/**
 * Khung ảnh sản phẩm cố định dùng chung toàn hệ thống (Trang chủ, Trang cấp 1,
 * Trang Combo THPT, Trang chi tiết / Sản phẩm gợi ý, Gift cross-sell, ProductCard).
 * Khung cố định kích thước chuẩn với overflow-hidden: ảnh chỉ scale bên trong khung.
 */
export const BookCardFrame: React.FC<BookCardFrameProps> = ({
  src,
  alt,
  to,
  heightClassName = 'w-full aspect-[16/10]',
  imgHeightClassName = 'h-full',
  paddingClassName = 'p-4 sm:p-5',
  className = '',
  badgeText,
  fallbackLabel = 'Bìa 3D',
  showShadow = true,
  loading = 'lazy',
}) => {
  const cleanSrc = src?.trim();
  const imgClassName = `${imgHeightClassName} max-h-full max-w-full w-auto object-contain mx-auto block`;

  const innerContent = cleanSrc ? (
    <BookImageWithShadow
      src={cleanSrc}
      alt={alt}
      stageClassName="h-full"
      imgClassName={imgClassName}
      showShadow={showShadow}
      loading={loading}
    />
  ) : (
    <div className="h-full aspect-[2/3] max-h-44 bg-gray-50 rounded border border-dashed border-gray-300 flex flex-col items-center justify-center text-gray-400 font-bold text-xs p-2 text-center">
      <svg
        className="w-6 h-6 mb-1 text-gray-300"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
          d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"
        />
      </svg>
      <span>{fallbackLabel}</span>
    </div>
  );

  return (
    <div
      className={`bg-white rounded-lg border border-gray-200/60 ${paddingClassName} ${heightClassName} flex items-center justify-center shadow-[0_1px_2px_rgba(15,23,42,0.03)] hover:border-gray-300/80 transition ht-book-frame ${className}`}
    >
      {badgeText && (
        <span className="absolute top-2.5 right-2.5 z-20 bg-[#e60049] text-white text-[10px] font-bold px-2 py-0.5 rounded-xs shadow-xs pointer-events-none">
          {badgeText}
        </span>
      )}

      {to ? (
        <SmartLink
          to={to}
          aria-label={alt}
          className="w-full h-full flex items-center justify-center"
        >
          {innerContent}
        </SmartLink>
      ) : (
        <div className="w-full h-full flex items-center justify-center">
          {innerContent}
        </div>
      )}
    </div>
  );
};
