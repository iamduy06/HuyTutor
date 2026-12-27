import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useStore } from '../../context/StoreContext';
import { apiClient } from '../../api/client';
import { CustomPageItem } from '../../types';
import { fixMalformedSlugUrl, buildProductUrl } from '../../utils/urlHelper';
import { seoService } from '../../seo/seoService';
import {
  CustomPageRenderer,
  NotFoundPage,
} from '../../pages/UtilityPages';

/**
 * Component xử lý điều hướng động cho các đường dẫn 1 cấp (Single Segment /:slug):
 * 1. Đợi isLoading === false trước khi kết luận 404 (tránh flash nhầm khi dữ liệu chưa tải xong)
 * 2. Tra cứu động trang tùy biến/chính sách theo slug hoặc aliases trong DB (utilityPages)
 * 3. Tự động sửa lỗi dính liền slug cấp 1 và cấp 2
 * 4. Tự động điều hướng nếu khớp product slug hoặc category slug
 * 5. Fallback tra cứu trực tiếp GET /api/pages/:slug (tương tự CustomDynamicPageView)
 * 6. Không khớp bất kỳ bản ghi nào -> hiển thị 404 Not Found (tuyệt đối không rơi về HomePage hay nội dung hardcode)
 */
export const SingleSegmentRedirectHandler: React.FC = () => {
  const { singleSegment = '' } = useParams<{ singleSegment: string }>();
  const navigate = useNavigate();
  const { products, categories, utilityPages, isLoading } = useStore();
  const [fetchedPage, setFetchedPage] = useState<CustomPageItem | null>(null);
  const [isFetchingSlug, setIsFetchingSlug] = useState<boolean>(false);
  const [fetchCompletedSlug, setFetchCompletedSlug] = useState<string>('');

  const cleanSlug = seoService.normalizeSlugLookup(singleSegment);

  // 1. Tra cứu động trang tùy biến/chính sách theo slug hoặc aliases
  const matchedCustomPage = useMemo(
    () => seoService.matchUtilityPageBySlug(utilityPages, cleanSlug),
    [utilityPages, cleanSlug]
  );

  // 2. Xác định xem đường dẫn có khớp quy tắc redirect sản phẩm/danh mục không
  const redirectTarget = useMemo(() => {
    if (isLoading || !singleSegment || matchedCustomPage) return null;

    const fixedUrl = fixMalformedSlugUrl(singleSegment);
    if (fixedUrl && fixedUrl !== `/${singleSegment}`) {
      return fixedUrl;
    }

    if (products && products.length > 0) {
      const matchedProd = products.find(
        (p) =>
          p.slug.toLowerCase() === cleanSlug ||
          p.id === cleanSlug ||
          (cleanSlug === 'de-nang-cao-b2-c2' && p.slug === 'dot-pha-b2-c2') ||
          (cleanSlug === 'chotha' && p.slug === '30-de-chot-ha')
      );
      if (matchedProd) {
        return buildProductUrl(matchedProd.category_slug, matchedProd.slug);
      }
    }

    if (categories && categories.length > 0) {
      const matchedCat = categories.find((c) => c.slug.toLowerCase() === cleanSlug);
      if (matchedCat) {
        return `/category/${matchedCat.slug}`;
      }
    }

    return null;
  }, [isLoading, singleSegment, cleanSlug, products, categories, matchedCustomPage]);

  useEffect(() => {
    if (redirectTarget) {
      navigate(redirectTarget, { replace: true });
    }
  }, [redirectTarget, navigate]);

  useEffect(() => {
    setFetchedPage(null);
    if (!cleanSlug || isLoading || matchedCustomPage || redirectTarget) return;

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
  }, [cleanSlug, isLoading, matchedCustomPage, redirectTarget]);

  if (matchedCustomPage) {
    return <CustomPageRenderer page={matchedCustomPage} />;
  }

  if (fetchedPage && seoService.matchUtilityPageBySlug([fetchedPage], cleanSlug)) {
    return <CustomPageRenderer page={fetchedPage} />;
  }

  if (isLoading || redirectTarget || isFetchingSlug || (cleanSlug && fetchCompletedSlug !== cleanSlug)) {
    return (
      <main className="max-w-[860px] mx-auto px-4 py-16 text-center text-xs text-gray-500">
        Đang tải nội dung trang...
      </main>
    );
  }

  return <NotFoundPage slug={cleanSlug} />;
};
