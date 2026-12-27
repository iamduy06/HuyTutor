import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiClient } from '../api/client';
import { isExternalUrl, normalizeTargetUrl } from '../components/SmartLink';
import { useStore } from '../context/StoreContext';
import { BlogPostDetail, BlogPostSummary, formatVnd } from '../types';
import {
  BlogTocItem,
  extractHeadingsFromHtml,
  sanitizeBlogHtmlClient,
} from '../utils/blogSanitizer';
import { getClientErrorMessage } from '../utils/errorHandler';
import {
  applyDocumentTitle,
  formatDocumentTitle,
  resolveBlogBaseTitle,
  resolveBrandName,
} from '../utils/pageTitle';
import { ensureEditorialFontsLoaded } from '../utils/editorialFonts';
import { syncSeoMetaTags } from '../utils/seoMeta';
import { buildProductUrl } from '../utils/urlHelper';

function formatBlogDate(dateStr?: string | null): string {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function updateMetaDescription(content: string): void {
  if (typeof document === 'undefined') return;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'description';
    document.head.appendChild(meta);
  }
  meta.content = content;
}

interface BlogArticleHtmlBodyProps {
  html: string;
  containerRef: React.RefObject<HTMLDivElement>;
}

/**
 * Memoized HTML container: strictly depends on `html` and stable `containerRef`.
 * Prevents scroll-driven `activeHeadingId` TOC updates from re-applying
 * `dangerouslySetInnerHTML`, which would wipe hydrated Product CTA cards
 * and reset playing YouTube iframes.
 */
const BlogArticleHtmlBody = React.memo<BlogArticleHtmlBodyProps>(
  ({ html, containerRef }) => (
    <div
      ref={containerRef}
      className="ht-blog-prose ht-blog-prose--reader"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
);

BlogArticleHtmlBody.displayName = 'BlogArticleHtmlBody';

export const BlogDetailPage: React.FC = () => {
  const { slug = '' } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { products, menus, siteConfigs, showToast } = useStore();

  const [post, setPost] = useState<BlogPostDetail | null>(null);
  const [relatedPosts, setRelatedPosts] = useState<BlogPostSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isNotFound, setIsNotFound] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [activeHeadingId, setActiveHeadingId] = useState<string>('');
  const [mobileTocOpen, setMobileTocOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const articleBodyRef = useRef<HTMLDivElement>(null);

  // Load editorial blog fonts lazily when reading an article
  useEffect(() => {
    ensureEditorialFontsLoaded();
  }, []);

  // Post fetch keyed strictly on [slug] (and manual retry nonce) — never depends on `products`
  useEffect(() => {
    const cleanSlug = (slug || '').trim();
    if (!cleanSlug) {
      setPost(null);
      setRelatedPosts([]);
      setIsNotFound(true);
      setErrorMsg(null);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setIsNotFound(false);
    setErrorMsg(null);
    setPost(null);
    setRelatedPosts([]);
    setMobileTocOpen(false);

    apiClient
      .getPublicBlogPostBySlug(cleanSlug)
      .then((res) => {
        if (cancelled) return;
        if (!res?.post) {
          setIsNotFound(true);
          return;
        }
        setPost(res.post);
        setRelatedPosts(Array.isArray(res.relatedPosts) ? res.relatedPosts : []);
      })
      .catch((err: any) => {
        if (cancelled) return;
        if (err?.status === 404) {
          setIsNotFound(true);
        } else {
          setErrorMsg(getClientErrorMessage(err, false));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [slug, reloadNonce]);

  // Dynamic document.title & meta description
  useEffect(() => {
    const brand = resolveBrandName(siteConfigs);
    if (isNotFound) {
      applyDocumentTitle(brand, siteConfigs?.page_titles?.not_found);
      const notFoundDesc = 'Bài viết không tồn tại hoặc hiện đang tạm ẩn trên hệ thống Huy Tutor.';
      updateMetaDescription(notFoundDesc);
      syncSeoMetaTags({
        title: formatDocumentTitle(brand, siteConfigs?.page_titles?.not_found) || document.title,
        description: notFoundDesc,
        ogType: 'website',
        ogImage: siteConfigs?.footer_brand?.logo_url,
        siteName: brand,
      });
      return;
    }
    if (!post) return;

    const blogLabel = resolveBlogBaseTitle(menus, siteConfigs);
    const postTitle = (post.title || '').trim();
    const pageName =
      blogLabel && postTitle
        ? `${blogLabel} - ${postTitle}`
        : postTitle || blogLabel;
    applyDocumentTitle(brand, pageName);

    const effectiveDesc = (post.meta_description || post.excerpt || post.title || '').trim();
    if (effectiveDesc) {
      updateMetaDescription(effectiveDesc);
    }
    syncSeoMetaTags({
      title: formatDocumentTitle(brand, pageName) || document.title,
      description: effectiveDesc,
      ogType: 'article',
      ogImage: post.cover_image || siteConfigs?.footer_brand?.logo_url,
      siteName: brand,
    });
  }, [post, isNotFound, menus, siteConfigs]);

  // Sanitize HTML & extract Auto TOC from H2/H3
  const { htmlWithIds, toc } = useMemo<{
    htmlWithIds: string;
    toc: BlogTocItem[];
  }>(() => {
    if (!post?.content_html) {
      return { htmlWithIds: '', toc: [] };
    }
    const cleanHtml = sanitizeBlogHtmlClient(post.content_html);
    return extractHeadingsFromHtml(cleanHtml);
  }, [post?.content_html]);

  // Hydrate [data-blog-product-cta] cards with live StoreContext.products & SPA navigation
  useEffect(() => {
    const container = articleBodyRef.current;
    if (!container || !htmlWithIds) return;

    const ctaCards = Array.from(
      container.querySelectorAll<HTMLElement>('[data-blog-product-cta]')
    );
    if (ctaCards.length === 0) return;

    const abortController = new AbortController();
    const { signal } = abortController;

    for (const card of ctaCards) {
      const productId = (card.getAttribute('data-product-id') || '').trim();
      const productSlug = (card.getAttribute('data-product-slug') || '').trim();
      const fallbackTitle = (card.getAttribute('data-product-title') || '').trim();
      const fallbackBadge = (card.getAttribute('data-badge-text') || '').trim();
      const fallbackDesc = (card.getAttribute('data-short-desc') || '').trim();
      const fallbackThumb = (card.getAttribute('data-thumbnail-url') || '').trim();
      const fallbackTargetUrl = (card.getAttribute('data-target-url') || '').trim();

      const matchedProduct =
        products.find(
          (p) =>
            p.is_active !== false &&
            ((productId && p.id === productId) || (productSlug && p.slug === productSlug))
        ) ||
        products.find(
          (p) => (productId && p.id === productId) || (productSlug && p.slug === productSlug)
        );

      const resolvedTitle = matchedProduct?.title || fallbackTitle || 'Tài liệu Huy Tutor';
      const resolvedDesc = matchedProduct?.short_desc || fallbackDesc;
      const resolvedThumb = matchedProduct?.thumbnail_url || fallbackThumb;

      let resolvedBadge = fallbackBadge;
      if (matchedProduct) {
        const activePrices = (matchedProduct.formats || [])
          .filter((f) => f.is_active && typeof f.price === 'number' && f.price > 0)
          .map((f) => Number(f.price));
        const minPrice = activePrices.length > 0 ? Math.min(...activePrices) : null;
        const priceLabel = matchedProduct.is_free
          ? 'Miễn phí'
          : minPrice !== null
          ? `Chỉ từ ${formatVnd(minPrice)}`
          : '';
        if (matchedProduct.badge_text && priceLabel) {
          resolvedBadge = `${matchedProduct.badge_text} · ${priceLabel}`;
        } else {
          resolvedBadge = priceLabel || matchedProduct.badge_text || fallbackBadge;
        }
      }

      const rawTargetUrl = matchedProduct
        ? buildProductUrl(matchedProduct.category_slug, matchedProduct.slug)
        : fallbackTargetUrl || (productSlug ? buildProductUrl('high-school', productSlug) : '');

      const safeTargetUrl = normalizeTargetUrl(rawTargetUrl);

      // Sync or construct child structure cleanly via DOM APIs (no untrusted innerHTML)
      let mediaEl = card.querySelector<HTMLElement>('.ht-blog-product-cta__media');
      if (resolvedThumb) {
        if (!mediaEl) {
          mediaEl = document.createElement('div');
          mediaEl.className = 'ht-blog-product-cta__media';
          card.prepend(mediaEl);
        }
        let imgEl = mediaEl.querySelector<HTMLImageElement>('img');
        if (!imgEl) {
          imgEl = document.createElement('img');
          mediaEl.innerHTML = '';
          mediaEl.appendChild(imgEl);
        }
        imgEl.src = resolvedThumb;
        imgEl.alt = resolvedTitle;
        imgEl.loading = 'lazy';
      } else if (mediaEl) {
        mediaEl.remove();
      }

      let bodyEl = card.querySelector<HTMLElement>('.ht-blog-product-cta__body');
      if (!bodyEl) {
        bodyEl = document.createElement('div');
        bodyEl.className = 'ht-blog-product-cta__body';
        card.appendChild(bodyEl);
      }

      let badgeEl = bodyEl.querySelector<HTMLElement>('.ht-blog-product-cta__badge');
      if (resolvedBadge) {
        if (!badgeEl) {
          badgeEl = document.createElement('span');
          badgeEl.className = 'ht-blog-product-cta__badge';
          bodyEl.prepend(badgeEl);
        }
        badgeEl.textContent = resolvedBadge;
      } else if (badgeEl) {
        badgeEl.remove();
      }

      let titleEl = bodyEl.querySelector<HTMLElement>('.ht-blog-product-cta__title');
      if (!titleEl) {
        titleEl = document.createElement('p');
        titleEl.className = 'ht-blog-product-cta__title';
        bodyEl.appendChild(titleEl);
      }
      titleEl.textContent = resolvedTitle;

      let descEl = bodyEl.querySelector<HTMLElement>('.ht-blog-product-cta__desc');
      if (resolvedDesc) {
        if (!descEl) {
          descEl = document.createElement('p');
          descEl.className = 'ht-blog-product-cta__desc';
          bodyEl.appendChild(descEl);
        }
        descEl.textContent = resolvedDesc;
      } else if (descEl) {
        descEl.remove();
      }

      let btnEl = card.querySelector<HTMLAnchorElement>('.ht-blog-product-cta__btn');
      if (!btnEl) {
        btnEl = document.createElement('a');
        btnEl.className = 'ht-blog-product-cta__btn';
        card.appendChild(btnEl);
      }
      if (!btnEl.textContent?.trim()) {
        btnEl.textContent = 'Xem tài liệu';
      }
      btnEl.setAttribute('href', safeTargetUrl && safeTargetUrl !== '#' ? safeTargetUrl : '#');

      card.setAttribute('role', 'link');
      card.setAttribute('tabindex', '0');
      card.setAttribute('aria-label', resolvedTitle);

      const handleNavigate = (e: Event) => {
        if (!safeTargetUrl || safeTargetUrl === '#') {
          e.preventDefault();
          return;
        }
        e.preventDefault();
        if (isExternalUrl(safeTargetUrl)) {
          window.open(safeTargetUrl, '_blank', 'noopener,noreferrer');
        } else {
          navigate(safeTargetUrl);
        }
      };

      card.addEventListener('click', handleNavigate, { signal });
      card.addEventListener(
        'keydown',
        (e: KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            handleNavigate(e);
          }
        },
        { signal }
      );
    }

    return () => {
      abortController.abort();
    };
  }, [htmlWithIds, products, navigate]);

  // Active heading highlight via IntersectionObserver
  useEffect(() => {
    if (toc.length === 0) {
      setActiveHeadingId('');
      return;
    }

    setActiveHeadingId(toc[0].id);

    const container = articleBodyRef.current;
    if (!container || typeof IntersectionObserver === 'undefined') return;

    const headingElements = toc
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => Boolean(el));

    if (headingElements.length === 0) return;

    const visibleIds = new Set<string>();

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            visibleIds.add(entry.target.id);
          } else {
            visibleIds.delete(entry.target.id);
          }
        }

        if (visibleIds.size > 0) {
          const firstVisible = toc.find((item) => visibleIds.has(item.id));
          if (firstVisible) {
            setActiveHeadingId(firstVisible.id);
          }
        }
      },
      {
        rootMargin: '-88px 0px -65% 0px',
        threshold: [0, 1],
      }
    );

    headingElements.forEach((el) => observer.observe(el));

    return () => {
      observer.disconnect();
    };
  }, [htmlWithIds, toc]);

  const handleScrollToHeading = (headingId: string) => {
    const target = document.getElementById(headingId);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveHeadingId(headingId);
    }
    setMobileTocOpen(false);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      showToast('Đã sao chép liên kết bài viết.');
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      showToast('Không thể sao chép liên kết trên trình duyệt này.');
    }
  };

  if (isLoading) {
    return (
      <main className="max-w-[1360px] mx-auto px-4 py-10 space-y-6" aria-busy="true">
        <div className="h-4 w-56 bg-gray-200 rounded-sm animate-pulse" />
        <div className="space-y-3 max-w-3xl animate-pulse">
          <div className="h-5 w-28 bg-gray-200 rounded-sm" />
          <div className="h-9 w-full bg-gray-200 rounded-sm" />
          <div className="h-9 w-3/4 bg-gray-200 rounded-sm" />
          <div className="h-5 w-full bg-gray-100 rounded-sm" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-2">
          <div className="lg:col-span-8 space-y-4 animate-pulse">
            <div className="aspect-[16/9] bg-gray-100 rounded-sm" />
            <div className="h-4 w-full bg-gray-100 rounded-sm" />
            <div className="h-4 w-11/12 bg-gray-100 rounded-sm" />
            <div className="h-4 w-4/5 bg-gray-100 rounded-sm" />
          </div>
          <div className="lg:col-span-4 space-y-4 animate-pulse">
            <div className="h-56 bg-gray-100 rounded-sm" />
          </div>
        </div>
      </main>
    );
  }

  if (isNotFound || (!errorMsg && !post)) {
    return (
      <main className="max-w-[680px] mx-auto px-4 py-16 text-center space-y-5">
        <div className="inline-block bg-pink-50 border border-pink-200 text-[#e60049] text-xs font-extrabold px-3 py-1 rounded-sm uppercase tracking-wider">
          404 — Không tìm thấy bài viết
        </div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-gray-900">
          Không tìm thấy bài viết
        </h1>
        <p className="text-xs sm:text-sm text-gray-600 leading-relaxed max-w-md mx-auto">
          Bài viết bạn đang tìm kiếm có thể đã bị gỡ, đổi đường dẫn hoặc chưa được xuất bản.
        </p>
        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/blog"
            className="inline-block bg-[#e60049] hover:bg-[#c4003e] text-white text-xs font-bold px-6 py-2.5 rounded-sm transition"
          >
            Xem danh sách Blog
          </Link>
          <Link
            to="/"
            className="inline-block bg-white hover:bg-gray-50 text-gray-800 border border-gray-300 text-xs font-bold px-6 py-2.5 rounded-sm transition"
          >
            Quay về Trang chủ
          </Link>
        </div>
      </main>
    );
  }

  if (errorMsg) {
    return (
      <main className="max-w-[680px] mx-auto px-4 py-16 text-center space-y-4">
        <div className="border border-red-200 bg-red-50 p-6 rounded-sm space-y-4">
          <p className="text-xs sm:text-sm font-medium text-red-700">{errorMsg}</p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="bg-[#e60049] hover:bg-[#c4003e] text-white text-xs font-bold px-5 py-2 rounded-sm transition"
            >
              Thử lại
            </button>
            <Link
              to="/blog"
              className="bg-white hover:bg-gray-50 text-gray-800 border border-gray-300 text-xs font-bold px-5 py-2 rounded-sm transition"
            >
              Về trang Blog
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (!post) return null;

  const publishedDate = formatBlogDate(post.published_at || post.created_at);
  const tags = Array.isArray(post.tags) ? post.tags.filter((t) => Boolean(t?.trim())) : [];

  return (
    <main className="max-w-[1360px] mx-auto px-4 py-8 sm:py-10 space-y-7">
      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-2 text-xs text-gray-500"
      >
        <Link to="/" className="hover:text-[#e60049] transition">
          Trang chủ
        </Link>
        <span>/</span>
        <Link to="/blog" className="hover:text-[#e60049] transition">
          Blog
        </Link>
        {post.category_name && (
          <>
            <span>/</span>
            {post.category_slug ? (
              <Link
                to={`/blog?category=${encodeURIComponent(post.category_slug)}`}
                className="hover:text-[#e60049] transition font-medium text-gray-700"
              >
                {post.category_name}
              </Link>
            ) : (
              <span className="font-medium text-gray-700">{post.category_name}</span>
            )}
          </>
        )}
      </nav>

      {/* Article Header */}
      <header className="space-y-4 border-b border-gray-200 pb-6 max-w-4xl">
        <div className="flex flex-wrap items-center gap-2">
          {post.category_name && (
            <Link
              to={
                post.category_slug
                  ? `/blog?category=${encodeURIComponent(post.category_slug)}`
                  : '/blog'
              }
              className="bg-[#e60049] text-white text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-sm hover:bg-[#c4003e] transition"
            >
              {post.category_name}
            </Link>
          )}
          {post.is_featured && (
            <span className="bg-gray-900 text-white text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-sm">
              Bài viết nổi bật
            </span>
          )}
        </div>

        <h1 className="text-2xl sm:text-3xl lg:text-[2.15rem] font-extrabold text-gray-900 leading-tight tracking-tight">
          {post.title}
        </h1>

        {post.excerpt && (
          <p className="text-sm sm:text-base font-semibold text-gray-700 leading-relaxed border-l-4 border-[#e60049] pl-3.5 py-0.5">
            {post.excerpt}
          </p>
        )}

        {/* Metadata Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs text-gray-500">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="inline-flex items-center gap-1.5 font-bold text-gray-800">
              <svg
                className="w-3.5 h-3.5 text-[#e60049]"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                />
              </svg>
              <span>{post.author_name || 'Huy Tutor'}</span>
            </span>

            {publishedDate && (
              <span className="inline-flex items-center gap-1.5">
                <svg
                  className="w-3.5 h-3.5 text-gray-400"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                  />
                </svg>
                <span>{publishedDate}</span>
              </span>
            )}

            <span className="inline-flex items-center gap-1.5">
              <svg
                className="w-3.5 h-3.5 text-gray-400"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              <span>{post.reading_time_minutes || 1} phút đọc</span>
            </span>

            <span className="inline-flex items-center gap-1.5">
              <svg
                className="w-3.5 h-3.5 text-gray-400"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
                />
              </svg>
              <span>{(post.view_count || 0).toLocaleString('vi-VN')} lượt xem</span>
            </span>
          </div>

          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold border border-gray-300 rounded-sm bg-white text-gray-700 hover:border-[#e60049] hover:text-[#e60049] transition"
          >
            <svg
              className="w-3.5 h-3.5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
              />
            </svg>
            <span>{copiedLink ? 'Đã sao chép' : 'Sao chép link'}</span>
          </button>
        </div>
      </header>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Main Article Column */}
        <article className="lg:col-span-8 min-w-0 space-y-6">
          {/* Cover Image & Figcaption */}
          {post.cover_image && (
            <figure className="border border-gray-200 rounded-sm overflow-hidden bg-gray-50">
              <img
                src={post.cover_image}
                alt={post.cover_caption || post.title}
                className="w-full h-auto max-h-[480px] object-cover block"
              />
              {post.cover_caption && (
                <figcaption className="px-4 py-2.5 text-xs text-gray-600 italic text-center bg-gray-50 border-t border-gray-200">
                  {post.cover_caption}
                </figcaption>
              )}
            </figure>
          )}

          {/* Mobile Collapsible Auto TOC */}
          {toc.length > 0 && (
            <div className="lg:hidden border border-gray-200 rounded-sm bg-gray-50">
              <button
                type="button"
                onClick={() => setMobileTocOpen((prev) => !prev)}
                aria-expanded={mobileTocOpen}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left"
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wide text-gray-900">
                    Mục lục bài viết
                  </span>
                  <span className="text-[11px] font-bold bg-pink-50 text-[#e60049] border border-pink-200 px-2 py-0.5 rounded-sm">
                    {toc.length} mục
                  </span>
                </div>
                <svg
                  className={`w-4 h-4 text-gray-600 transition-transform duration-200 ${
                    mobileTocOpen ? 'rotate-180' : ''
                  }`}
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </button>

              {mobileTocOpen && (
                <nav
                  aria-label="Mục lục bài viết"
                  className="px-4 pb-3.5 pt-1 border-t border-gray-200 space-y-1 bg-white"
                >
                  {toc.map((item) => {
                    const isActive = activeHeadingId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleScrollToHeading(item.id)}
                        className={`w-full text-left py-1.5 text-xs transition border-l-2 ${
                          item.level === 3 ? 'pl-5' : 'pl-3'
                        } ${
                          isActive
                            ? 'border-[#e60049] text-[#e60049] font-bold bg-pink-50/40'
                            : 'border-transparent text-gray-700 hover:text-[#e60049] hover:border-gray-300'
                        }`}
                      >
                        {item.text}
                      </button>
                    );
                  })}
                </nav>
              )}
            </div>
          )}

          {/* Sanitized & Memoized Article Body */}
          {htmlWithIds ? (
            <BlogArticleHtmlBody html={htmlWithIds} containerRef={articleBodyRef} />
          ) : (
            <div className="py-10 text-center text-xs text-gray-500 border border-dashed border-gray-300 rounded-sm">
              Nội dung bài viết đang được cập nhật.
            </div>
          )}

          {/* Tags & Footer Actions */}
          <footer className="pt-6 border-t border-gray-200 space-y-5">
            {tags.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-gray-700 uppercase tracking-wide mr-1">
                  Từ khóa:
                </span>
                {tags.map((tag) => (
                  <Link
                    key={tag}
                    to={`/blog?tag=${encodeURIComponent(tag)}`}
                    className="text-xs font-medium bg-gray-100 hover:bg-pink-50 text-gray-700 hover:text-[#e60049] border border-gray-200 hover:border-pink-200 px-2.5 py-1 rounded-sm transition"
                  >
                    #{tag}
                  </Link>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 bg-gray-50 border border-gray-200 p-4 rounded-sm">
              <Link
                to="/blog"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-800 hover:text-[#e60049] transition"
              >
                <svg
                  className="w-3.5 h-3.5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15 19l-7-7 7-7"
                  />
                </svg>
                <span>Quay lại trang Blog</span>
              </Link>

              <button
                type="button"
                onClick={handleCopyLink}
                className="text-xs font-bold text-[#e60049] hover:underline"
              >
                {copiedLink ? 'Đã sao chép liên kết' : 'Chia sẻ bài viết này'}
              </button>
            </div>
          </footer>
        </article>

        {/* Sticky Desktop Sidebar */}
        <aside className="lg:col-span-4 space-y-6 lg:sticky lg:top-20">
          {/* Desktop Auto TOC */}
          {toc.length > 0 && (
            <div className="hidden lg:block border border-gray-200 rounded-sm bg-white">
              <div className="px-4 py-3 border-b border-gray-200 bg-gray-50 flex items-center justify-between gap-2">
                <h2 className="text-xs font-extrabold uppercase tracking-wide text-gray-900">
                  Mục lục bài viết
                </h2>
                <span className="text-[11px] font-bold bg-white text-[#e60049] border border-pink-200 px-2 py-0.5 rounded-sm">
                  {toc.length} mục
                </span>
              </div>
              <nav
                aria-label="Mục lục bài viết"
                className="p-3 space-y-1 max-h-[55vh] overflow-y-auto"
              >
                {toc.map((item) => {
                  const isActive = activeHeadingId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleScrollToHeading(item.id)}
                      className={`w-full text-left py-1.5 pr-2 text-xs leading-snug transition border-l-2 ${
                        item.level === 3 ? 'pl-5' : 'pl-3'
                      } ${
                        isActive
                          ? 'border-[#e60049] text-[#e60049] font-bold bg-pink-50/50'
                          : 'border-transparent text-gray-700 hover:text-[#e60049] hover:border-gray-300'
                      }`}
                    >
                      {item.text}
                    </button>
                  );
                })}
              </nav>
            </div>
          )}

          {/* Related Posts */}
          {relatedPosts.length > 0 && (
            <div className="border border-gray-200 rounded-sm bg-white">
              <div className="px-4 py-3 border-b border-gray-200 bg-gray-50">
                <h2 className="text-xs font-extrabold uppercase tracking-wide text-gray-900">
                  Bài viết cùng chuyên mục
                </h2>
              </div>
              <div className="divide-y divide-gray-100">
                {relatedPosts.map((rel) => {
                  const relDate = formatBlogDate(rel.published_at || rel.created_at);
                  return (
                    <Link
                      key={rel.id}
                      to={`/blog/${rel.slug}`}
                      className="p-3.5 flex items-start gap-3 hover:bg-pink-50/30 transition group"
                    >
                      <div className="w-20 h-14 shrink-0 bg-gray-100 border border-gray-200 rounded-sm overflow-hidden">
                        {rel.cover_image ? (
                          <img
                            src={rel.cover_image}
                            alt={rel.title}
                            loading="lazy"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-[#fff5f7] text-[9px] font-extrabold uppercase text-[#e60049] px-1 text-center">
                            Blog
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <h3 className="text-xs font-bold text-gray-900 group-hover:text-[#e60049] transition line-clamp-2 leading-snug">
                          {rel.title}
                        </h3>
                        <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
                          {relDate && <span>{relDate}</span>}
                          {relDate && <span aria-hidden="true">·</span>}
                          <span>{rel.reading_time_minutes || 1} phút đọc</span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {/* Editorial Hub CTA */}
          <div className="border border-gray-200 border-l-4 border-l-[#e60049] rounded-sm bg-white p-4 space-y-2.5">
            <h2 className="text-xs font-extrabold uppercase tracking-wide text-gray-900">
              Kho tài liệu Huy Tutor
            </h2>
            <p className="text-xs text-gray-600 leading-relaxed">
              Khám phá hệ thống đề thi, chuyên đề bám sát chương trình mới và flashcard ôn luyện thông minh.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link
                to="/high-school"
                className="bg-[#e60049] hover:bg-[#c4003e] text-white text-[11px] font-bold px-3.5 py-2 rounded-sm transition"
              >
                Xem tài liệu THPT
              </Link>
              <Link
                to="/blog"
                className="bg-white hover:bg-gray-50 text-gray-800 border border-gray-300 text-[11px] font-bold px-3.5 py-2 rounded-sm transition"
              >
                Tất cả bài viết
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
};
