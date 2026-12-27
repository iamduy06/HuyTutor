import React, { useEffect, useMemo, useState } from 'react';
import { apiClient } from '../../../api/client';
import { BlogListParams, BlogPostSummary, BlogPreviewBlockConfig } from '../../../types';
import { SmartLink } from '../../layout/SmartLink';

const BLOG_PREVIEW_CACHE_TTL_MS = 60_000;
const blogPreviewCache = new Map<
  string,
  { posts: BlogPostSummary[]; fetchedAt: number }
>();

function formatBlogDate(dateStr?: string | null): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return '';
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

function clampLimit(rawLimit?: number): number {
  const num = Number(rawLimit);
  if (!Number.isFinite(num)) return 3;
  return Math.min(6, Math.max(2, Math.round(num)));
}

function normalizeManualIds(ids?: string[]): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of ids) {
    const id = typeof raw === 'string' ? raw.trim() : '';
    if (id && !seen.has(id)) {
      seen.add(id);
      cleaned.push(id);
    }
  }
  return cleaned;
}

export const DynamicBlogPreviewBlock: React.FC<{
  config?: BlogPreviewBlockConfig | null;
}> = ({ config }) => {
  const isActive = Boolean(config && config.is_active !== false);
  const sourceMode = config?.source_mode || 'latest';
  const layout = config?.layout || 'featured_plus_grid';
  const categorySlug = (config?.category_slug || '').trim();
  const limit = clampLimit(config?.limit);
  const manualIds = useMemo(
    () => normalizeManualIds(config?.manual_post_ids),
    [config?.manual_post_ids]
  );

  const isManualEmpty = sourceMode === 'manual' && manualIds.length === 0;

  const queryKey = useMemo(() => {
    if (!isActive || isManualEmpty) return '';
    if (sourceMode === 'manual') {
      return JSON.stringify({
        source_mode: 'manual',
        ids: manualIds,
      });
    }
    return JSON.stringify({
      source_mode: sourceMode,
      category: categorySlug,
      featured: sourceMode === 'featured_only',
      limit,
    });
  }, [isActive, isManualEmpty, sourceMode, manualIds, categorySlug, limit]);

  const [posts, setPosts] = useState<BlogPostSummary[]>(() => {
    if (!queryKey) return [];
    const cached = blogPreviewCache.get(queryKey);
    if (cached && Date.now() - cached.fetchedAt < BLOG_PREVIEW_CACHE_TTL_MS) {
      return cached.posts;
    }
    return [];
  });
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    if (!isActive || isManualEmpty || !queryKey) {
      setPosts([]);
      setLoading(false);
      return;
    }

    const cached = blogPreviewCache.get(queryKey);
    if (cached && Date.now() - cached.fetchedAt < BLOG_PREVIEW_CACHE_TTL_MS) {
      setPosts(cached.posts);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    const params: BlogListParams =
      sourceMode === 'manual'
        ? {
            ids: manualIds,
            limit: manualIds.length,
          }
        : {
            category: categorySlug || undefined,
            featured: sourceMode === 'featured_only' ? true : undefined,
            limit,
            page: 1,
          };

    apiClient
      .getPublicBlogPosts(params)
      .then((res) => {
        if (cancelled) return;
        let fetched = Array.isArray(res?.posts) ? res.posts : [];

        if (sourceMode === 'manual') {
          const byId = new Map<string, BlogPostSummary>();
          for (const p of fetched) {
            if (p?.id) byId.set(p.id, p);
          }
          fetched = manualIds
            .map((id) => byId.get(id))
            .filter((p): p is BlogPostSummary => Boolean(p));
        } else {
          fetched = fetched.slice(0, limit);
        }

        blogPreviewCache.set(queryKey, {
          posts: fetched,
          fetchedAt: Date.now(),
        });
        setPosts(fetched);
      })
      .catch(() => {
        if (cancelled) return;
        setPosts([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isActive, isManualEmpty, queryKey, sourceMode, manualIds, categorySlug, limit]);

  if (!isActive) return null;

  const isAdminPreview =
    typeof window !== 'undefined' && window.location.pathname.startsWith('/admin');

  if (loading && posts.length === 0) {
    if (!isAdminPreview) return null;
    return (
      <section className="max-w-[1360px] mx-auto px-4 py-6">
        <div className="border border-gray-200 bg-gray-50 rounded-sm p-5 text-center text-xs text-gray-500">
          Đang tải danh sách bài viết Blog...
        </div>
      </section>
    );
  }

  if (posts.length === 0) {
    if (!isAdminPreview) return null;
    return (
      <section className="max-w-[1360px] mx-auto px-4 py-4">
        <div className="border border-dashed border-gray-300 bg-gray-50 rounded-sm p-5 text-center space-y-1">
          <div className="text-xs font-extrabold uppercase tracking-wide text-[#e60049]">
            {config?.title || 'KHỐI XEM TRƯỚC BLOG'}
          </div>
          <p className="text-xs text-gray-600">
            {isManualEmpty
              ? 'Chế độ chọn thủ công chưa có bài viết nào được chọn. Khối sẽ tự ẩn trên trang công khai cho đến khi bạn chọn bài viết.'
              : 'Chưa có bài viết đã xuất bản nào khớp với bộ lọc hiện tại. Khối sẽ tự ẩn trên trang công khai cho đến khi có bài viết phù hợp.'}
          </p>
        </div>
      </section>
    );
  }

  const title = (config?.title || 'BÀI VIẾT & KINH NGHIỆM MỚI NHẤT').trim();
  const subtitle = (config?.subtitle || '').trim();
  const showExcerpt = config?.show_excerpt !== false;
  const showDate = config?.show_date !== false;
  const showCategoryBadge = config?.show_category_badge !== false;
  const ctaText = (config?.cta_text || 'Xem tất cả bài viết').trim();
  const ctaLink = (config?.cta_link || '/blog').trim() || '/blog';

  const renderPostMeta = (post: BlogPostSummary) => {
    const dateLabel = showDate ? formatBlogDate(post.published_at || post.created_at) : '';
    const hasCategory = showCategoryBadge && Boolean(post.category_name);
    if (!hasCategory && !dateLabel) return null;

    return (
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-500">
        {hasCategory && (
          <span className="inline-block bg-pink-50 text-[#e60049] border border-pink-200 font-bold px-2 py-0.5 rounded-sm uppercase tracking-wide text-[10px]">
            {post.category_name}
          </span>
        )}
        {dateLabel && <span>{dateLabel}</span>}
        {post.reading_time_minutes > 0 && (
          <span>• {post.reading_time_minutes} phút đọc</span>
        )}
      </div>
    );
  };

  const renderCover = (post: BlogPostSummary, aspectClass: string) => {
    if (post.cover_image) {
      return (
        <div className={`${aspectClass} w-full overflow-hidden bg-gray-100 border-b border-gray-100`}>
          <img
            src={post.cover_image}
            alt={post.title}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200 block"
            loading="lazy"
          />
        </div>
      );
    }

    return (
      <div
        className={`${aspectClass} w-full bg-gray-100 border-b border-gray-100 flex items-center justify-center text-[11px] font-bold uppercase tracking-wider text-gray-400`}
      >
        Huy Tutor Blog
      </div>
    );
  };

  return (
    <section className="max-w-[1360px] mx-auto px-4 py-6">
      {/* Header khối */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-gray-200 pb-3 mb-5">
        <div>
          <h2 className="text-base sm:text-xl font-extrabold text-[#e60049] uppercase tracking-tight">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs sm:text-sm text-gray-600 mt-1">{subtitle}</p>
          )}
        </div>

        {ctaText && (
          <SmartLink
            to={ctaLink}
            className="text-xs font-bold text-[#e60049] hover:text-[#b8003a] border border-[#e60049] hover:bg-pink-50 px-3 py-1.5 rounded-sm transition shrink-0"
          >
            {ctaText} →
          </SmartLink>
        )}
      </div>

      {/* Layout 1: Featured + Grid */}
      {layout === 'featured_plus_grid' && (
        <div className="space-y-5">
          {(() => {
            const [leadPost, ...restPosts] = posts;
            return (
              <>
                <article className="group border border-gray-200 bg-white rounded-sm overflow-hidden hover:border-[#e60049] transition">
                  <SmartLink
                    to={`/blog/${leadPost.slug}`}
                    className="grid grid-cols-1 md:grid-cols-12 items-stretch"
                  >
                    <div className="md:col-span-6 bg-gray-100 overflow-hidden">
                      {leadPost.cover_image ? (
                        <img
                          src={leadPost.cover_image}
                          alt={leadPost.title}
                          className="w-full h-full min-h-[210px] max-h-[300px] object-cover group-hover:scale-[1.02] transition-transform duration-200 block"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full min-h-[210px] flex items-center justify-center text-xs font-bold uppercase tracking-wider text-gray-400">
                          Huy Tutor Blog
                        </div>
                      )}
                    </div>
                    <div className="md:col-span-6 p-5 flex flex-col justify-between space-y-3">
                      <div className="space-y-2.5">
                        {renderPostMeta(leadPost)}
                        <h3 className="text-base sm:text-xl font-extrabold text-gray-900 group-hover:text-[#e60049] transition leading-snug line-clamp-2">
                          {leadPost.title}
                        </h3>
                        {showExcerpt && leadPost.excerpt && (
                          <p className="text-xs sm:text-sm text-gray-600 leading-relaxed line-clamp-3">
                            {leadPost.excerpt}
                          </p>
                        )}
                      </div>
                      <span className="text-xs font-bold text-[#e60049] inline-flex items-center gap-1 pt-1">
                        Đọc bài viết →
                      </span>
                    </div>
                  </SmartLink>
                </article>

                {restPosts.length > 0 && (
                  <div
                    className={`grid grid-cols-1 sm:grid-cols-2 ${
                      restPosts.length >= 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'
                    } gap-4`}
                  >
                    {restPosts.map((post) => (
                      <article
                        key={post.id || post.slug}
                        className="group border border-gray-200 bg-white rounded-sm overflow-hidden hover:border-[#e60049] transition flex flex-col"
                      >
                        <SmartLink to={`/blog/${post.slug}`} className="flex flex-col h-full">
                          {renderCover(post, 'aspect-[16/10]')}
                          <div className="p-4 flex flex-col flex-1 justify-between space-y-2.5">
                            <div className="space-y-2">
                              {renderPostMeta(post)}
                              <h3 className="text-sm sm:text-base font-extrabold text-gray-900 group-hover:text-[#e60049] transition leading-snug line-clamp-2">
                                {post.title}
                              </h3>
                              {showExcerpt && post.excerpt && (
                                <p className="text-xs text-gray-600 leading-relaxed line-clamp-2">
                                  {post.excerpt}
                                </p>
                              )}
                            </div>
                            <span className="text-[11px] font-bold text-[#e60049] pt-1">
                              Đọc tiếp →
                            </span>
                          </div>
                        </SmartLink>
                      </article>
                    ))}
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}

      {/* Layout 2: Grid 3 Columns */}
      {layout === 'grid_3col' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {posts.map((post) => (
            <article
              key={post.id || post.slug}
              className="group border border-gray-200 bg-white rounded-sm overflow-hidden hover:border-[#e60049] transition flex flex-col"
            >
              <SmartLink to={`/blog/${post.slug}`} className="flex flex-col h-full">
                {renderCover(post, 'aspect-[16/10]')}
                <div className="p-4 flex flex-col flex-1 justify-between space-y-2.5">
                  <div className="space-y-2">
                    {renderPostMeta(post)}
                    <h3 className="text-sm sm:text-base font-extrabold text-gray-900 group-hover:text-[#e60049] transition leading-snug line-clamp-2">
                      {post.title}
                    </h3>
                    {showExcerpt && post.excerpt && (
                      <p className="text-xs text-gray-600 leading-relaxed line-clamp-3">
                        {post.excerpt}
                      </p>
                    )}
                  </div>
                  <span className="text-[11px] font-bold text-[#e60049] pt-1">
                    Đọc tiếp →
                  </span>
                </div>
              </SmartLink>
            </article>
          ))}
        </div>
      )}

      {/* Layout 3: Compact Editorial List */}
      {layout === 'list_compact' && (
        <div className="divide-y divide-gray-200 border border-gray-200 bg-white rounded-sm">
          {posts.map((post) => (
            <article
              key={post.id || post.slug}
              className="group p-3.5 sm:p-4 hover:bg-pink-50/30 transition"
            >
              <SmartLink
                to={`/blog/${post.slug}`}
                className="flex flex-col sm:flex-row items-start gap-4"
              >
                <div className="w-full sm:w-44 aspect-[16/10] bg-gray-100 border border-gray-200 rounded-sm overflow-hidden shrink-0">
                  {post.cover_image ? (
                    <img
                      src={post.cover_image}
                      alt={post.title}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200 block"
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[10px] font-bold uppercase text-gray-400">
                      Huy Tutor Blog
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-1.5">
                  {renderPostMeta(post)}
                  <h3 className="text-sm sm:text-base font-extrabold text-gray-900 group-hover:text-[#e60049] transition leading-snug line-clamp-2">
                    {post.title}
                  </h3>
                  {showExcerpt && post.excerpt && (
                    <p className="text-xs text-gray-600 leading-relaxed line-clamp-2">
                      {post.excerpt}
                    </p>
                  )}
                </div>
              </SmartLink>
            </article>
          ))}
        </div>
      )}
    </section>
  );
};
