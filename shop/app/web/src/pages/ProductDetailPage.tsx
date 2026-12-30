import React, { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { buildProductUrl } from '../utils/urlHelper';
import { apiClient } from '../api/client';
import { buildInitialDetailBlocksFromProduct } from '../components/blocks/dynamic/DynamicProductDetailBlocks';
import { UniversalBlockRenderer } from '../components/blocks/UniversalBlockRenderer';
import { useStore } from '../context/StoreContext';
import { Product, UiFormatCode } from '../types';
import { analytics } from '../integrations/analytics';
import { seoService } from '../seo/seoService';
import { NotFoundPage } from './UtilityPages';

const FRONTEND_SLUG_ALIAS_MAP: Record<string, string> = {
  chotha: '30-de-chot-ha',
  '30-de-chot-ha': '30-de-chot-ha',
  'de-nang-cao-b2-c2': 'dot-pha-b2-c2',
  'dot-pha-b2-c2': 'dot-pha-b2-c2',
  'de-theo-chu-de-b1-b2': 'thuc-chien-b1-b2',
  'thuc-chien-b1-b2': 'thuc-chien-b1-b2',
  'nen-tang-tot-nghiep-thpt-mon-tieng-anh': 'chuyen-de-nen-tang',
  'chuyen-de-nen-tang': 'chuyen-de-nen-tang',
  sotaytv: 'so-tay-tu-vung',
  'so-tay-tu-vung': 'so-tay-tu-vung',
  'vocabulary-g10': 'tu-vung-10',
  'tu-vung-10': 'tu-vung-10',
  'vocabulary-g11': 'tu-vung-11',
  'tu-vung-11': 'tu-vung-11',
  'vocabulary-g12': 'tu-vung-12',
  'tu-vung-12': 'tu-vung-12',
};

export const ProductDetailPage: React.FC = () => {
  const { categorySlug = '', productSlug = '' } = useParams<{
    categorySlug: string;
    productSlug: string;
  }>();
  const navigate = useNavigate();

  const { products, siteConfigs, isLoading: storeLoading, openFormatModal } = useStore();

  // Tự động chuẩn hóa nếu người dùng truy cập qua tiền tố cũ (tai-lieu, san-pham, catalog)
  useEffect(() => {
    if (categorySlug === 'tai-lieu' || categorySlug === 'san-pham' || categorySlug === 'catalog') {
      navigate(buildProductUrl('high-school', productSlug), { replace: true });
    }
  }, [categorySlug, productSlug, navigate]);
  const [remoteProduct, setRemoteProduct] = useState<Product | null>(null);
  const [relatedProducts, setRelatedProducts] = useState<Product[]>([]);
  const [selectedFormat, setSelectedFormat] = useState<UiFormatCode>('Word');
  const [fetchDone, setFetchDone] = useState<boolean>(false);

  const resolvedSlug = FRONTEND_SLUG_ALIAS_MAP[productSlug] || productSlug;

  const product = useMemo(() => {
    return (
      remoteProduct ||
      products.find(
        (p) =>
          p.slug === resolvedSlug ||
          p.slug === productSlug ||
          p.id === productSlug
      ) ||
      null
    );
  }, [remoteProduct, products, resolvedSlug, productSlug]);

  useEffect(() => {
    setRemoteProduct(null);
    if (!productSlug) {
      setFetchDone(true);
      return;
    }

    let cancelled = false;
    setFetchDone(false);

    apiClient
      .getProductDetail(productSlug)
      .then((res) => {
        if (cancelled) return;
        setRemoteProduct(res.product);
        setRelatedProducts(res.relatedProducts);
        const firstActive =
          res.product.formats.find((f) => f.is_active) || res.product.formats[0];
        if (firstActive) {
          setSelectedFormat(firstActive.format_code);
        }
      })
      .catch(() => {
        if (cancelled) return;
        const localMatch = products.find(
          (p) => p.slug === resolvedSlug || p.slug === productSlug
        );
        if (localMatch) {
          const firstActive =
            localMatch.formats.find((f) => f.is_active) || localMatch.formats[0];
          if (firstActive) setSelectedFormat(firstActive.format_code);
          setRelatedProducts(
            products
              .filter(
                (p) =>
                  p.category_slug === localMatch.category_slug &&
                  p.slug !== localMatch.slug
              )
              .slice(0, 3)
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setFetchDone(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [productSlug, resolvedSlug, products]);

  const activeBlocks = useMemo(() => {
    if (!product) return [];
    const allBlocks = buildInitialDetailBlocksFromProduct(product);
    return allBlocks.filter((b) => b.is_active !== false);
  }, [product]);

  useEffect(() => {
    if (!product?.title) return;

    const introParagraph = (() => {
      const blocks = Array.isArray(product.detail_blocks)
        ? [...product.detail_blocks]
            .filter((b) => b && b.is_active !== false && b.type === 'product_intro')
            .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
        : [];
      for (const block of blocks) {
        const paragraphs = Array.isArray(block?.config?.paragraphs)
          ? block.config.paragraphs
          : [];
        for (const p of paragraphs) {
          if (typeof p === 'string' && seoService.normalizeSeoDescription(p)) {
            return p;
          }
        }
      }
      return '';
    })();

    const joinedFeatures = Array.isArray(product.features)
      ? product.features
          .map((f) => seoService.normalizeSeoDescription(f))
          .filter(Boolean)
          .join(', ')
      : '';

    const joinedSpecs = Array.isArray(product.specs)
      ? product.specs
          .map((s) => {
            const label = seoService.normalizeSeoDescription(s?.label);
            const val = seoService.normalizeSeoDescription(s?.val);
            if (label && val) return `${label}: ${val}`;
            return label || val;
          })
          .filter(Boolean)
          .join(', ')
      : '';

    const categoryFallback = product.category_name?.trim()
      ? `${product.title} — ${product.category_name.trim()}`
      : product.title;

    const productDesc =
      (seoService.normalizeSeoDescription(product.short_desc) ? product.short_desc : '') ||
      introParagraph ||
      joinedFeatures ||
      joinedSpecs ||
      categoryFallback;

    const brand = seoService.resolveBrandName(siteConfigs);
    seoService.applyDocumentTitle(brand, product.title);
    seoService.syncSeoMetaTags({
      title: seoService.formatDocumentTitle(brand, product.title) || document.title,
      description: seoService.normalizeSeoDescription(
        productDesc,
        siteConfigs?.footer_brand?.slogan
      ),
      ogType: 'product',
      ogImage: product.thumbnail_url || siteConfigs?.footer_brand?.logo_url,
      siteName: brand,
    });
  }, [product, siteConfigs]);

  useEffect(() => {
    if (product) {
      const activeFormatObj =
        product.formats?.find((f) => f.format_code === selectedFormat) ||
        product.formats?.[0];
      const price = typeof activeFormatObj?.price === 'number' ? activeFormatObj.price : 0;
      analytics.trackViewItem(product, selectedFormat || activeFormatObj?.format_code, price);
    }
  }, [product?.id]);

  if (!product) {
    if (!fetchDone || storeLoading) {
      return (
        <main className="max-w-[1360px] mx-auto px-4 py-14 text-center">
          <p className="text-xs text-gray-500">Đang tải thông tin tài liệu...</p>
        </main>
      );
    }
    return <NotFoundPage slug={`${categorySlug}/${productSlug}`} />;
  }

  return (
    <main className="max-w-[1360px] mx-auto px-4 py-8 sm:py-10 space-y-8 sm:space-y-10">
      <UniversalBlockRenderer
        blocks={activeBlocks}
        context={{
          pageType: 'product_detail',
          product,
          allProducts: relatedProducts.length > 0 ? relatedProducts : products,
        }}
        selectedFormat={selectedFormat}
        onSelectFormat={setSelectedFormat}
        onBuyNow={(fmt) => openFormatModal(product, 'buy_now', fmt)}
        onAddToCart={(fmt) => openFormatModal(product, 'add_to_cart', fmt)}
      />
    </main>
  );
};
