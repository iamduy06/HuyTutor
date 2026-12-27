import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiClient } from '../api/client';
import { useStore } from '../context/StoreContext';
import { BlogCategoryItem, BlogPostSummary } from '../types';
import { getClientErrorMessage } from '../utils/errorHandler';
import {
  applyDocumentTitle,
  formatDocumentTitle,
  resolveBlogBaseTitle,
  resolveBrandName,
  resolveCustomRouteTitle,
} from '../utils/pageTitle';
import { syncSeoMetaTags } from '../utils/seoMeta';

const PAGE_SIZE = 9;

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

export const BlogListPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { menus, siteConfigs } = useStore();

  const activeCategory = (searchParams.get('category') || '').trim();
  const activeTag = (searchParams.get('tag') || '').trim();
  const activeSearch = (searchParams.get('q') || '').trim();
  const rawPage = Number(searchParams.get('page') || '1');
  const currentPage = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;

  const [searchInput, setSearchInput] = useState(activeSearch);
  const [categories, setCategories] = useState<BlogCategoryItem[]>([]);
  const [posts, setPosts] = useState<BlogPostSummary[]>([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: PAGE_SIZE,
    totalItems: 0,
    totalPages: 1,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    setSearchInput(activeSearch);
  }, [activeSearch]);

  useEffect(() => {
    let cancelled = false;
    apiClient
      .getPublicBlogCategories()
      .then((res) => {
        if (!cancelled && Array.isArray(res.categories)) {
          setCategories(res.categories);
        }
      })
      .catch(() => {
        // Non-fatal: category bar falls back to "Tất cả"
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setErrorMsg(null);

    apiClient
      .getPublicBlogPosts({
        category: activeCategory || undefined,
        tag: activeTag || undefined,
        search: activeSearch || undefined,
        page: currentPage,
        limit: PAGE_SIZE,
      })
      .then((res) => {
        if (cancelled) return;
        setPosts(Array.isArray(res.posts) ? res.posts : []);
        if (res.pagination) {
          setPagination(res.pagination);
        } else {
          setPagination({
            page: currentPage,
            limit: PAGE_SIZE,
            totalItems: Array.isArray(res.posts) ? res.posts.length : 0,
            totalPages: 1,
          });
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(getClientErrorMessage(err, false));
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeCategory, activeTag, activeSearch, currentPage, reloadNonce]);

  const activeCategoryObj = useMemo(
    () => categories.find((c) => c.slug === activeCategory) || null,
    [categories, activeCategory]
  );

  useEffect(() => {
    const brand = resolveBrandName(siteConfigs);
    const customBlogTitle =
      !activeCategoryObj && !activeTag
        ? resolveCustomRouteTitle(siteConfigs, '/blog')
        : '';
    const blogLabel = resolveBlogBaseTitle(menus, siteConfigs);
    const suffix = activeCategoryObj
      ? activeCategoryObj.name
      : activeTag
      ? `#${activeTag}`
      : '';
    const pageName =
      customBlogTitle ||
      (blogLabel && suffix
        ? `${blogLabel} - ${suffix}`
        : blogLabel || suffix);

    applyDocumentTitle(brand, pageName);

    const desc =
      activeCategoryObj?.description?.trim() ||
      'Chuyên trang chia sẻ kiến thức, phương pháp ôn thi THPT, kinh nghiệm giảng dạy và tài liệu học tập chất lượng từ Huy Tutor.';
    updateMetaDescription(desc);
    syncSeoMetaTags({
      title: formatDocumentTitle(brand, pageName) || document.title,
      description: desc,
      ogType: 'website',
      ogImage: siteConfigs?.footer_brand?.logo_url,
      siteName: brand,
    });
  }, [activeCategoryObj, activeTag, menus, siteConfigs]);

  const updateFilters = (next: {
    category?: string;
    tag?: string;
    q?: string;
    page?: number;
  }) => {
    const params = new URLSearchParams();
    const nextCat = next.category !== undefined ? next.category : activeCategory;
    const nextTag = next.tag !== undefined ? next.tag : activeTag;
    const nextQ = next.q !== undefined ? next.q : activeSearch;
    const nextPage = next.page !== undefined ? next.page : 1;

    if (nextCat) params.set('category', nextCat);
    if (nextTag) params.set('tag', nextTag);
    if (nextQ) params.set('q', nextQ);
    if (nextPage > 1) params.set('page', String(nextPage));

    setSearchParams(params);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateFilters({ q: searchInput.trim(), page: 1 });
  };

  const handleClearFilters = () => {
    setSearchInput('');
    setSearchParams(new URLSearchParams());
  };

  const hasActiveFilters = Boolean(activeCategory || activeTag || activeSearch);
  const showHeroSplit = currentPage === 1 && !hasActiveFilters && posts.length > 0;

  const featuredPost = useMemo(() => {
    if (!showHeroSplit) return null;
    return posts.find((p) => p.is_featured) || posts[0] || null;
  }, [showHeroSplit, posts]);

  const gridPosts = useMemo(() => {
    if (!featuredPost) return posts;
    return posts.filter((p) => p.id !== featuredPost.id);
  }, [posts, featuredPost]);

  const pageNumbers = useMemo(() => {
    const total = Math.max(1, pagination.totalPages || 1);
    const pages: number[] = [];
    const start = Math.max(1, currentPage - 2);
    const end = Math.min(total, currentPage + 2);
    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    return pages;
  }, [pagination.totalPages, currentPage]);

  return (
    <main className="max-w-[1360px] mx-auto px-4 py-8 sm:py-10 space-y-8">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs text-gray-500">
        <Link to="/" className="hover:text-[#e60049] transition">
          Trang chủ
        </Link>
        <span>/</span>
        {activeCategoryObj ? (
          <>
            <Link to="/blog" className="hover:text-[#e60049] transition">
              Blog
            </Link>
            <span>/</span>
            <span className="font-semibold text-gray-800">{activeCategoryObj.name}</span>
          </>
        ) : (
          <span className="font-semibold text-gray-800">Blog</span>
        )}
      </nav>

      {/* Editorial Masthead Header & Search */}
      <header className="border-b-2 border-gray-900 pb-6 flex flex-col md:flex-row md:items-end justify-between gap-5">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-block bg-[#e60049] text-white text-[10px] font-extrabold uppercase tracking-widest px-2.5 py-1 rounded-sm">
            Chuyên trang kiến thức
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight leading-tight">
            {activeCategoryObj ? activeCategoryObj.name : 'Blog & Kinh Nghiệm Học Tập'}
          </h1>
          <p className="text-xs sm:text-sm text-gray-600 leading-relaxed">
            {activeCategoryObj?.description?.trim() ||
              'Phân tích đề thi, phương pháp ôn luyện chuyên sâu và chia sẻ tài liệu thực chiến dành cho học sinh và giáo viên.'}
          </p>
        </div>

        <form onSubmit={handleSearchSubmit} className="w-full md:w-80 shrink-0">
          <div className="flex items-stretch">
            <div className="relative flex-1">
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm kiếm bài viết..."
                aria-label="Tìm kiếm bài viết"
                className="w-full h-10 pl-3 pr-3 text-xs border border-gray-300 border-r-0 rounded-l-sm bg-white text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-[#e60049]"
              />
            </div>
            <button
              type="submit"
              className="h-10 px-4 bg-[#e60049] hover:bg-[#c4003e] text-white text-xs font-bold uppercase tracking-wide rounded-r-sm transition inline-flex items-center gap-1.5 shrink-0"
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
                  d="M21 21l-4.35-4.35m1.85-5.15a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
              <span>Tìm</span>
            </button>
          </div>
        </form>
      </header>

      {/* Dynamic Category Filter Bar */}
      <section aria-label="Bộ lọc chuyên mục" className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => updateFilters({ category: '', tag: '', page: 1 })}
            className={`px-3.5 py-2 text-xs font-bold rounded-sm border transition ${
              !activeCategory
                ? 'bg-[#e60049] text-white border-[#e60049]'
                : 'bg-white text-gray-700 border-gray-200 hover:border-[#e60049] hover:text-[#e60049]'
            }`}
          >
            Tất cả bài viết
          </button>

          {categories.map((cat) => {
            const isSelected = activeCategory === cat.slug;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => updateFilters({ category: cat.slug, page: 1 })}
                className={`px-3.5 py-2 text-xs font-bold rounded-sm border transition inline-flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-[#e60049] text-white border-[#e60049]'
                    : 'bg-white text-gray-700 border-gray-200 hover:border-[#e60049] hover:text-[#e60049]'
                }`}
              >
                <span>{cat.name}</span>
                {typeof cat.post_count === 'number' && cat.post_count > 0 && (
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-sm font-bold ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {cat.post_count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Active Search / Tag Indicator */}
        {hasActiveFilters && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-gray-50 border border-gray-200 px-3.5 py-2.5 rounded-sm text-xs">
            <div className="flex flex-wrap items-center gap-2 text-gray-700">
              <span>Đang lọc:</span>
              {activeCategoryObj && (
                <span className="font-bold text-gray-900 bg-white border border-gray-200 px-2 py-0.5 rounded-sm">
                  Chuyên mục: {activeCategoryObj.name}
                </span>
              )}
              {activeTag && (
                <span className="font-bold text-gray-900 bg-white border border-gray-200 px-2 py-0.5 rounded-sm">
                  Thẻ: #{activeTag}
                </span>
              )}
              {activeSearch && (
                <span className="font-bold text-gray-900 bg-white border border-gray-200 px-2 py-0.5 rounded-sm">
                  Từ khóa: &ldquo;{activeSearch}&rdquo;
                </span>
              )}
              {!isLoading && (
                <span className="text-gray-500">({pagination.totalItems} bài viết)</span>
              )}
            </div>
            <button
              type="button"
              onClick={handleClearFilters}
              className="text-xs font-bold text-[#e60049] hover:underline"
            >
              Xóa bộ lọc
            </button>
          </div>
        )}
      </section>

      {/* Error State (Sanitized for Public View) */}
      {errorMsg && (
        <div className="border border-red-200 bg-red-50 p-6 rounded-sm text-center space-y-3">
          <p className="text-xs sm:text-sm font-medium text-red-700">{errorMsg}</p>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="inline-block bg-[#e60049] hover:bg-[#c4003e] text-white text-xs font-bold px-5 py-2 rounded-sm transition"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {isLoading && !errorMsg && (
        <div className="space-y-6" aria-busy="true">
          <div className="grid grid-cols-1 md:grid-cols-12 border border-gray-200 rounded-sm overflow-hidden animate-pulse">
            <div className="md:col-span-7 bg-gray-100 h-60 sm:h-72" />
            <div className="md:col-span-5 p-6 space-y-3 bg-white">
              <div className="h-4 w-24 bg-gray-200 rounded-sm" />
              <div className="h-7 w-full bg-gray-200 rounded-sm" />
              <div className="h-7 w-3/4 bg-gray-200 rounded-sm" />
              <div className="h-4 w-full bg-gray-100 rounded-sm" />
              <div className="h-4 w-5/6 bg-gray-100 rounded-sm" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((item) => (
              <div
                key={item}
                className="border border-gray-200 rounded-sm overflow-hidden bg-white animate-pulse"
              >
                <div className="aspect-[16/10] bg-gray-100" />
                <div className="p-4 space-y-2.5">
                  <div className="h-3 w-20 bg-gray-200 rounded-sm" />
                  <div className="h-5 w-full bg-gray-200 rounded-sm" />
                  <div className="h-3 w-4/5 bg-gray-100 rounded-sm" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Empty State */}
      {!isLoading && !errorMsg && posts.length === 0 && (
        <div className="border border-dashed border-gray-300 bg-gray-50 rounded-sm py-14 px-4 text-center space-y-3">
          <h2 className="text-base font-extrabold text-gray-900">
            Chưa có bài viết phù hợp
          </h2>
          <p className="text-xs text-gray-600 max-w-md mx-auto">
            {hasActiveFilters
              ? 'Không tìm thấy bài viết nào khớp với bộ lọc hoặc từ khóa hiện tại.'
              : 'Các bài viết chuyên môn đang được biên tập và sẽ sớm được xuất bản.'}
          </p>
          {hasActiveFilters && (
            <div className="pt-1">
              <button
                type="button"
                onClick={handleClearFilters}
                className="bg-[#e60049] hover:bg-[#c4003e] text-white text-xs font-bold px-5 py-2 rounded-sm transition"
              >
                Xem tất cả bài viết
              </button>
            </div>
          )}
        </div>
      )}

      {/* Featured Hero Card (Page 1, Unfiltered) */}
      {!isLoading && !errorMsg && featuredPost && (
        <section aria-label="Bài viết nổi bật">
          <Link
            to={`/blog/${featuredPost.slug}`}
            className="grid grid-cols-1 md:grid-cols-12 border border-gray-200 rounded-sm bg-white hover:border-[#e60049] transition group overflow-hidden"
          >
            <div className="md:col-span-7 bg-gray-100 border-b md:border-b-0 md:border-r border-gray-200 overflow-hidden aspect-[16/10] md:aspect-auto md:min-h-[300px]">
              {featuredPost.cover_image ? (
                <img
                  src={featuredPost.cover_image}
                  alt={featuredPost.title}
                  className="w-full h-full object-cover group-hover:scale-[1.02] transition duration-300"
                />
              ) : (
                <div className="w-full h-full min-h-[240px] bg-gradient-to-br from-[#fff5f7] to-gray-100 flex items-center justify-center p-6 text-center">
                  <span className="text-xs font-extrabold uppercase tracking-widest text-[#e60049]">
                    Huy Tutor Editorial
                  </span>
                </div>
              )}
            </div>

            <div className="md:col-span-5 p-5 sm:p-7 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="bg-[#e60049] text-white text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-sm">
                    Nổi bật
                  </span>
                  {featuredPost.category_name && (
                    <span className="bg-pink-50 text-[#e60049] border border-pink-200 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-sm">
                      {featuredPost.category_name}
                    </span>
                  )}
                </div>

                <h2 className="text-lg sm:text-xl font-extrabold text-gray-900 group-hover:text-[#e60049] transition leading-snug">
                  {featuredPost.title}
                </h2>

                {featuredPost.excerpt && (
                  <p className="text-xs sm:text-sm text-gray-600 leading-relaxed line-clamp-3">
                    {featuredPost.excerpt}
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-3 text-[11px] text-gray-500">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold text-gray-700">
                    {featuredPost.author_name || 'Huy Tutor'}
                  </span>
                  {formatBlogDate(featuredPost.published_at || featuredPost.created_at) && (
                    <span>
                      {formatBlogDate(featuredPost.published_at || featuredPost.created_at)}
                    </span>
                  )}
                  <span>{featuredPost.reading_time_minutes || 1} phút đọc</span>
                </div>

                <span className="inline-flex items-center gap-1 font-bold text-[#e60049] shrink-0">
                  <span>Đọc tiếp</span>
                  <svg
                    className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9 5l7 7-7 7"
                    />
                  </svg>
                </span>
              </div>
            </div>
          </Link>
        </section>
      )}

      {/* 3-Column Article Grid */}
      {!isLoading && !errorMsg && gridPosts.length > 0 && (
        <section aria-label="Danh sách bài viết" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {gridPosts.map((post) => {
            const publishedDate = formatBlogDate(post.published_at || post.created_at);
            return (
              <Link
                key={post.id}
                to={`/blog/${post.slug}`}
                className="border border-gray-200 rounded-sm bg-white hover:border-[#e60049] transition group flex flex-col overflow-hidden"
              >
                <div className="aspect-[16/10] bg-gray-100 border-b border-gray-100 overflow-hidden shrink-0">
                  {post.cover_image ? (
                    <img
                      src={post.cover_image}
                      alt={post.title}
                      loading="lazy"
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition duration-300"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-[#fff5f7] to-gray-100 flex items-center justify-center p-4 text-center">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#e60049]">
                        {post.category_name || 'Huy Tutor Blog'}
                      </span>
                    </div>
                  )}
                </div>

                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {post.category_name && (
                        <span className="bg-pink-50 text-[#e60049] border border-pink-100 text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-sm">
                          {post.category_name}
                        </span>
                      )}
                      {post.is_featured && (
                        <span className="bg-gray-900 text-white text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-sm">
                          Nổi bật
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm sm:text-base font-extrabold text-gray-900 group-hover:text-[#e60049] transition leading-snug line-clamp-2">
                      {post.title}
                    </h3>

                    {post.excerpt && (
                      <p className="text-xs text-gray-600 leading-relaxed line-clamp-3">
                        {post.excerpt}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-gray-100 flex items-center justify-between text-[11px] text-gray-500 gap-2">
                    <span className="truncate font-medium text-gray-700">
                      {post.author_name || 'Huy Tutor'}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      {publishedDate && <span>{publishedDate}</span>}
                      <span aria-hidden="true">·</span>
                      <span>{post.reading_time_minutes || 1} phút</span>
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </section>
      )}

      {/* Pagination */}
      {!isLoading && !errorMsg && pagination.totalPages > 1 && (
        <nav
          aria-label="Phân trang bài viết"
          className="pt-4 border-t border-gray-200 flex items-center justify-center gap-1.5"
        >
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => updateFilters({ page: currentPage - 1 })}
            className="px-3 py-2 text-xs font-bold border border-gray-200 rounded-sm bg-white text-gray-700 hover:border-[#e60049] hover:text-[#e60049] disabled:opacity-40 disabled:pointer-events-none transition"
          >
            Trang trước
          </button>

          {pageNumbers[0] > 1 && (
            <>
              <button
                type="button"
                onClick={() => updateFilters({ page: 1 })}
                className="w-9 h-9 text-xs font-bold border border-gray-200 rounded-sm bg-white text-gray-700 hover:border-[#e60049] hover:text-[#e60049] transition"
              >
                1
              </button>
              {pageNumbers[0] > 2 && <span className="px-1 text-xs text-gray-400">...</span>}
            </>
          )}

          {pageNumbers.map((pageNum) => (
            <button
              key={pageNum}
              type="button"
              onClick={() => updateFilters({ page: pageNum })}
              className={`w-9 h-9 text-xs font-bold border rounded-sm transition ${
                pageNum === currentPage
                  ? 'bg-[#e60049] text-white border-[#e60049]'
                  : 'bg-white text-gray-700 border-gray-200 hover:border-[#e60049] hover:text-[#e60049]'
              }`}
            >
              {pageNum}
            </button>
          ))}

          {pageNumbers[pageNumbers.length - 1] < pagination.totalPages && (
            <>
              {pageNumbers[pageNumbers.length - 1] < pagination.totalPages - 1 && (
                <span className="px-1 text-xs text-gray-400">...</span>
              )}
              <button
                type="button"
                onClick={() => updateFilters({ page: pagination.totalPages })}
                className="w-9 h-9 text-xs font-bold border border-gray-200 rounded-sm bg-white text-gray-700 hover:border-[#e60049] hover:text-[#e60049] transition"
              >
                {pagination.totalPages}
              </button>
            </>
          )}

          <button
            type="button"
            disabled={currentPage >= pagination.totalPages}
            onClick={() => updateFilters({ page: currentPage + 1 })}
            className="px-3 py-2 text-xs font-bold border border-gray-200 rounded-sm bg-white text-gray-700 hover:border-[#e60049] hover:text-[#e60049] disabled:opacity-40 disabled:pointer-events-none transition"
          >
            Trang sau
          </button>
        </nav>
      )}
    </main>
  );
};
