import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiClient } from '../../../api/client';
import { useStore } from '../../../context/StoreContext';
import { NumericInput } from '../../common/NumericInput';
import {
  BlogCategoryItem,
  BlogPostPayload,
  BlogPostStatus,
  BlogPostSummary,
} from '../../../types';
import { blogSanitizer } from '../../blog/blogSanitizer';
import { getClientErrorMessage } from '../../../utils/errorHandler';
import { BlogRichEditor, BlogRichEditorValue } from '../../blog/BlogRichEditor';
import { R2ImageUploader } from '../../media/R2ImageUploader';

interface PostFormState {
  id?: string;
  title: string;
  slug: string;
  excerpt: string;
  cover_image: string;
  cover_caption: string;
  category_slug: string;
  category_name: string;
  tagsText: string;
  author_name: string;
  content_json: Record<string, any>;
  content_html: string;
  status: BlogPostStatus;
  is_featured: boolean;
  reading_time_minutes: number;
  meta_title: string;
  meta_description: string;
  published_at: string | null;
}

function createEmptyPostForm(): PostFormState {
  return {
    title: '',
    slug: '',
    excerpt: '',
    cover_image: '',
    cover_caption: '',
    category_slug: '',
    category_name: '',
    tagsText: '',
    author_name: 'Huy Tutor',
    content_json: { type: 'doc', content: [] },
    content_html: '',
    status: 'draft',
    is_featured: false,
    reading_time_minutes: 1,
    meta_title: '',
    meta_description: '',
    published_at: null,
  };
}

interface CategoryFormState {
  id?: string;
  name: string;
  slug: string;
  description: string;
  sort_order: number;
  is_active: boolean;
}

function createEmptyCategoryForm(nextOrder = 0): CategoryFormState {
  return {
    name: '',
    slug: '',
    description: '',
    sort_order: nextOrder,
    is_active: true,
  };
}

const ChevronIcon: React.FC<{ expanded: boolean }> = ({ expanded }) => (
  <svg
    className={`w-4 h-4 text-gray-700 transition-transform duration-200 shrink-0 ${
      expanded ? 'rotate-180' : ''
    }`}
    fill="none"
    viewBox="0 0 24 24"
    stroke="currentColor"
  >
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 9l-7 7-7-7" />
  </svg>
);

export const AdminBlogCms: React.FC = () => {
  const { showToast } = useStore();

  // Categories State
  const [categories, setCategories] = useState<BlogCategoryItem[]>([]);
  const [isCategoriesExpanded, setIsCategoriesExpanded] = useState(false);
  const [catForm, setCatForm] = useState<CategoryFormState>(() => createEmptyCategoryForm(0));
  const [catSlugManuallyEdited, setCatSlugManuallyEdited] = useState(false);
  const [savingCategory, setSavingCategory] = useState(false);
  const [categoryToDelete, setCategoryToDelete] = useState<BlogCategoryItem | null>(null);
  const [deletingCategory, setDeletingCategory] = useState(false);

  // Posts List State
  const [posts, setPosts] = useState<BlogPostSummary[]>([]);
  const [isListExpanded, setIsListExpanded] = useState(true);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | BlogPostStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [postToDelete, setPostToDelete] = useState<BlogPostSummary | null>(null);
  const [deletingPost, setDeletingPost] = useState(false);

  // Editor Mode State
  const [viewMode, setViewMode] = useState<'list' | 'editor'>('list');
  const [postForm, setPostForm] = useState<PostFormState>(() => createEmptyPostForm());
  const [editorInstanceKey, setEditorInstanceKey] = useState<string>('new-0');
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(false);
  const [isSeoExpanded, setIsSeoExpanded] = useState(false);
  const [loadingPostDetail, setLoadingPostDetail] = useState(false);
  const [savingPost, setSavingPost] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Live Preview Modal
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const previewContainerRef = useRef<HTMLDivElement>(null);

  const loadCategories = useCallback(async () => {
    try {
      const res = await apiClient.getAdminBlogCategories();
      setCategories(res.categories || []);
    } catch (err: any) {
      const msg = getClientErrorMessage(err, true);
      setErrorBanner(msg);
      showToast(msg);
    }
  }, [showToast]);

  const loadPosts = useCallback(async () => {
    setLoadingPosts(true);
    try {
      const res = await apiClient.getAdminBlogPosts({
        status: statusFilter,
        category: categoryFilter || undefined,
        search: searchQuery.trim() || undefined,
        page,
        limit: 15,
      });
      setPosts(res.posts || []);
      setTotalPages(res.pagination?.totalPages || 1);
      setTotalItems(res.pagination?.totalItems || 0);
    } catch (err: any) {
      const msg = getClientErrorMessage(err, true);
      setErrorBanner(msg);
      showToast(msg);
    } finally {
      setLoadingPosts(false);
    }
  }, [statusFilter, categoryFilter, searchQuery, page, showToast]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

  // =========================================================================
  // CATEGORY CRUD
  // =========================================================================
  const handleResetCategoryForm = () => {
    setCatForm(createEmptyCategoryForm(categories.length));
    setCatSlugManuallyEdited(false);
  };

  const handleEditCategory = (cat: BlogCategoryItem) => {
    setCatForm({
      id: cat.id,
      name: cat.name,
      slug: cat.slug,
      description: cat.description || '',
      sort_order: cat.sort_order ?? 0,
      is_active: cat.is_active !== false,
    });
    setCatSlugManuallyEdited(true);
    setIsCategoriesExpanded(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    const trimmedName = catForm.name.trim();
    const finalSlug = blogSanitizer.toBlogSlug(catForm.slug || trimmedName);
    if (!trimmedName || !finalSlug) {
      const msg = 'Vui lòng nhập Tên chuyên mục và Slug hợp lệ.';
      setErrorBanner(msg);
      showToast(msg);
      return;
    }

    setSavingCategory(true);
    try {
      const payload = {
        name: trimmedName,
        slug: finalSlug,
        description: catForm.description.trim(),
        sort_order: Number(catForm.sort_order) || 0,
        is_active: catForm.is_active,
      };
      if (catForm.id) {
        await apiClient.updateAdminBlogCategory(catForm.id, payload);
        showToast(`Đã cập nhật chuyên mục "${trimmedName}".`);
      } else {
        await apiClient.createAdminBlogCategory(payload);
        showToast(`Đã thêm chuyên mục "${trimmedName}".`);
      }
      handleResetCategoryForm();
      await loadCategories();
      await loadPosts();
    } catch (err: any) {
      const msg = getClientErrorMessage(err, true);
      setErrorBanner(msg);
      showToast(msg);
    } finally {
      setSavingCategory(false);
    }
  };

  const handleConfirmDeleteCategory = async () => {
    if (!categoryToDelete) return;
    setDeletingCategory(true);
    setErrorBanner(null);
    try {
      await apiClient.deleteAdminBlogCategory(categoryToDelete.id);
      showToast(`Đã xóa chuyên mục "${categoryToDelete.name}".`);
      if (catForm.id === categoryToDelete.id) {
        handleResetCategoryForm();
      }
      setCategoryToDelete(null);
      await loadCategories();
      await loadPosts();
    } catch (err: any) {
      const msg = getClientErrorMessage(err, true);
      setErrorBanner(msg);
      showToast(msg);
    } finally {
      setDeletingCategory(false);
    }
  };

  // =========================================================================
  // POST EDITOR & CRUD
  // =========================================================================
  const handleStartNewPost = () => {
    setErrorBanner(null);
    setPostForm(createEmptyPostForm());
    setSlugManuallyEdited(false);
    setIsSeoExpanded(false);
    setEditorInstanceKey(`new-${Date.now()}`);
    setViewMode('editor');
  };

  const handleStartEditPost = async (summary: BlogPostSummary) => {
    setErrorBanner(null);
    setLoadingPostDetail(true);
    try {
      const res = await apiClient.getAdminBlogPostById(summary.id);
      const detail = res.post;
      setPostForm({
        id: detail.id,
        title: detail.title || '',
        slug: detail.slug || '',
        excerpt: detail.excerpt || '',
        cover_image: detail.cover_image || '',
        cover_caption: detail.cover_caption || '',
        category_slug: detail.category_slug || '',
        category_name: detail.category_name || '',
        tagsText: Array.isArray(detail.tags) ? detail.tags.join(', ') : '',
        author_name: detail.author_name || 'Huy Tutor',
        content_json: detail.content_json || { type: 'doc', content: [] },
        content_html: detail.content_html || '',
        status: detail.status || 'draft',
        is_featured: Boolean(detail.is_featured),
        reading_time_minutes: detail.reading_time_minutes || 1,
        meta_title: detail.meta_title || '',
        meta_description: detail.meta_description || '',
        published_at: detail.published_at || null,
      });
      setSlugManuallyEdited(true);
      setIsSeoExpanded(false);
      setEditorInstanceKey(`edit-${detail.id}-${Date.now()}`);
      setViewMode('editor');
    } catch (err: any) {
      const msg = getClientErrorMessage(err, true);
      setErrorBanner(msg);
      showToast(msg);
    } finally {
      setLoadingPostDetail(false);
    }
  };

  const handleEditorContentChange = useCallback((val: BlogRichEditorValue) => {
    setPostForm((prev) => ({
      ...prev,
      content_json: val.content_json,
      content_html: val.content_html,
      reading_time_minutes: val.reading_time_minutes,
    }));
  }, []);

  const handleSavePost = async (overrideStatus?: BlogPostStatus) => {
    setErrorBanner(null);
    const title = postForm.title.trim();
    if (!title) {
      const msg = 'Vui lòng nhập Tiêu đề bài viết.';
      setErrorBanner(msg);
      showToast(msg);
      return;
    }

    const finalSlug = blogSanitizer.toBlogSlug(postForm.slug || title);
    if (!finalSlug) {
      const msg = 'Slug đường dẫn bài viết không hợp lệ.';
      setErrorBanner(msg);
      showToast(msg);
      return;
    }

    const nextStatus = overrideStatus || postForm.status;
    const matchedCat = categories.find((c) => c.slug === postForm.category_slug);
    const parsedTags = postForm.tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const payload: BlogPostPayload = {
      title,
      slug: finalSlug,
      excerpt: postForm.excerpt.trim(),
      cover_image: postForm.cover_image.trim(),
      cover_caption: postForm.cover_caption.trim(),
      category_slug: postForm.category_slug,
      category_name: postForm.category_slug ? matchedCat?.name || postForm.category_name : '',
      tags: parsedTags,
      author_name: postForm.author_name.trim() || 'Huy Tutor',
      content_json: postForm.content_json,
      content_html: postForm.content_html,
      status: nextStatus,
      is_featured: postForm.is_featured,
      meta_title: postForm.meta_title.trim(),
      meta_description: postForm.meta_description.trim(),
      published_at:
        nextStatus === 'published'
          ? postForm.published_at || new Date().toISOString()
          : postForm.published_at,
    };

    setSavingPost(true);
    try {
      const res = postForm.id
        ? await apiClient.updateAdminBlogPost(postForm.id, payload)
        : await apiClient.createAdminBlogPost(payload);

      const saved = res.post;
      setPostForm({
        id: saved.id,
        title: saved.title,
        slug: saved.slug,
        excerpt: saved.excerpt,
        cover_image: saved.cover_image,
        cover_caption: saved.cover_caption,
        category_slug: saved.category_slug,
        category_name: saved.category_name,
        tagsText: Array.isArray(saved.tags) ? saved.tags.join(', ') : '',
        author_name: saved.author_name,
        content_json: saved.content_json,
        content_html: saved.content_html,
        status: saved.status,
        is_featured: saved.is_featured,
        reading_time_minutes: saved.reading_time_minutes,
        meta_title: saved.meta_title,
        meta_description: saved.meta_description,
        published_at: saved.published_at,
      });
      setSlugManuallyEdited(true);
      showToast(
        nextStatus === 'published'
          ? `Đã xuất bản bài viết "${saved.title}" thành công.`
          : `Đã lưu bản nháp bài viết "${saved.title}".`
      );
      await loadPosts();
      await loadCategories();
    } catch (err: any) {
      const msg = getClientErrorMessage(err, true);
      setErrorBanner(msg);
      showToast(msg);
    } finally {
      setSavingPost(false);
    }
  };

  const handleToggleFeaturedQuick = async (post: BlogPostSummary) => {
    setErrorBanner(null);
    try {
      const nextVal = !post.is_featured;
      await apiClient.updateAdminBlogPost(post.id, { is_featured: nextVal });
      setPosts((prev) =>
        prev.map((item) => (item.id === post.id ? { ...item, is_featured: nextVal } : item))
      );
      showToast(
        nextVal
          ? `Đã đánh dấu nổi bật bài viết "${post.title}".`
          : `Đã bỏ nổi bật bài viết "${post.title}".`
      );
    } catch (err: any) {
      const msg = getClientErrorMessage(err, true);
      setErrorBanner(msg);
      showToast(msg);
    }
  };

  const handleConfirmDeletePost = async () => {
    if (!postToDelete) return;
    setDeletingPost(true);
    setErrorBanner(null);
    try {
      await apiClient.deleteAdminBlogPost(postToDelete.id);
      showToast(`Đã xóa bài viết "${postToDelete.title}".`);
      if (postForm.id === postToDelete.id) {
        setPostForm(createEmptyPostForm());
        setViewMode('list');
      }
      setPostToDelete(null);
      await loadPosts();
      await loadCategories();
    } catch (err: any) {
      const msg = getClientErrorMessage(err, true);
      setErrorBanner(msg);
      showToast(msg);
    } finally {
      setDeletingPost(false);
    }
  };

  // Live Preview Processing (using blogSanitizer + .ht-blog-prose directly)
  const previewData = useMemo(() => {
    if (!isPreviewOpen) {
      return { htmlWithIds: '', toc: [] };
    }
    const cleanHtml = blogSanitizer.sanitizeBlogHtmlClient(postForm.content_html || '');
    return blogSanitizer.extractHeadingsFromHtml(cleanHtml);
  }, [isPreviewOpen, postForm.content_html]);

  return (
    <div className="space-y-5">
      {/* Error Banner (Chi tiết kỹ thuật cho Admin) */}
      {errorBanner && (
        <div className="bg-red-50 border border-red-300 rounded-sm p-3.5 flex items-start justify-between gap-3 text-xs text-red-800">
          <div>
            <strong className="uppercase font-black block mb-0.5">Chi tiết lỗi hệ thống Blog CMS:</strong>
            <span className="font-mono break-words">{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-red-700 font-bold px-1.5 cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>
      )}

      {/* BLOCK 1 (Mặc định thu gọn): QUẢN LÝ CHUYÊN MỤC BLOG */}
      <div className="bg-white border border-gray-200 rounded-sm overflow-hidden">
        <div
          onClick={() => setIsCategoriesExpanded((prev) => !prev)}
          className="p-4 flex items-center justify-between gap-3 cursor-pointer select-none hover:bg-gray-50 transition"
          role="button"
          aria-expanded={isCategoriesExpanded}
        >
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-sm bg-gray-800 text-white shrink-0">
              CHUYÊN MỤC
            </span>
            <h2 className="text-xs sm:text-sm font-black text-gray-900 uppercase">
              [QUẢN LÝ CHUYÊN MỤC BLOG] - Thêm, sửa, sắp xếp chuyên mục bài viết
            </h2>
            <span className="px-2 py-0.5 text-[11px] font-bold bg-pink-50 text-[#e60049] border border-pink-200 rounded-sm shrink-0">
              {categories.length} chuyên mục
            </span>
          </div>
          <ChevronIcon expanded={isCategoriesExpanded} />
        </div>

        {isCategoriesExpanded && (
          <div className="p-4 pt-3 border-t border-gray-200 space-y-4">
            {/* Form Thêm / Sửa Chuyên mục */}
            <form
              onSubmit={handleSaveCategory}
              className="bg-gray-50 border border-gray-200 rounded-sm p-3.5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end text-xs"
            >
              <div className="md:col-span-3">
                <label className="block font-bold text-gray-700 mb-1">Tên chuyên mục *</label>
                <input
                  type="text"
                  value={catForm.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    setCatForm((prev) => ({
                      ...prev,
                      name,
                      slug: catSlugManuallyEdited ? prev.slug : blogSanitizer.toBlogSlug(name),
                    }));
                  }}
                  placeholder="Ví dụ: Kinh nghiệm ôn thi"
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 bg-white outline-none focus:border-[#e60049]"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block font-bold text-gray-700 mb-1">Slug chuyên mục *</label>
                <input
                  type="text"
                  value={catForm.slug}
                  onChange={(e) => {
                    setCatSlugManuallyEdited(true);
                    setCatForm((prev) => ({ ...prev, slug: e.target.value }));
                  }}
                  placeholder="kinh-nghiem-on-thi"
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 bg-white font-mono outline-none focus:border-[#e60049]"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block font-bold text-gray-700 mb-1">Mô tả ngắn</label>
                <input
                  type="text"
                  value={catForm.description}
                  onChange={(e) => setCatForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="Mô tả nội dung chuyên mục"
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 bg-white outline-none focus:border-[#e60049]"
                />
              </div>

              <div className="md:col-span-1">
                <label className="block font-bold text-gray-700 mb-1">Thứ tự</label>
                <NumericInput
                  value={catForm.sort_order}
                  fallbackValue={0}
                  onValueChange={(val) =>
                    setCatForm((prev) => ({ ...prev, sort_order: val }))
                  }
                  className="w-full border border-gray-300 rounded-sm px-2 py-1.5 bg-white outline-none focus:border-[#e60049]"
                />
              </div>

              <div className="md:col-span-2 flex items-center gap-2">
                <label className="flex items-center gap-1.5 font-bold text-gray-700 cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={catForm.is_active}
                    onChange={(e) =>
                      setCatForm((prev) => ({ ...prev, is_active: e.target.checked }))
                    }
                    className="accent-[#e60049] w-3.5 h-3.5"
                  />
                  Hiển thị
                </label>
                <button
                  type="submit"
                  disabled={savingCategory}
                  className="flex-1 bg-[#e60049] hover:bg-[#c4003e] text-white font-bold px-3 py-1.5 rounded-sm cursor-pointer disabled:opacity-50"
                >
                  {savingCategory ? 'Đang lưu...' : catForm.id ? 'Cập nhật' : 'Thêm mới'}
                </button>
                {catForm.id && (
                  <button
                    type="button"
                    onClick={handleResetCategoryForm}
                    className="px-2.5 py-1.5 border border-gray-300 bg-white hover:bg-gray-100 text-gray-700 font-bold rounded-sm cursor-pointer"
                  >
                    Hủy
                  </button>
                )}
              </div>
            </form>

            {/* Bảng danh sách Chuyên mục */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse border border-gray-200">
                <thead>
                  <tr className="bg-gray-100 text-gray-800 font-bold">
                    <th className="border border-gray-200 p-2 text-center w-16">Thứ tự</th>
                    <th className="border border-gray-200 p-2 text-left">Tên chuyên mục</th>
                    <th className="border border-gray-200 p-2 text-left">Slug</th>
                    <th className="border border-gray-200 p-2 text-center w-24">Bài viết</th>
                    <th className="border border-gray-200 p-2 text-center w-28">Trạng thái</th>
                    <th className="border border-gray-200 p-2 text-center w-36">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {categories.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="border border-gray-200 p-4 text-center text-gray-500">
                        Chưa có chuyên mục blog nào. Hãy thêm chuyên mục đầu tiên ở biểu mẫu trên.
                      </td>
                    </tr>
                  ) : (
                    categories.map((cat) => (
                      <tr key={cat.id} className="hover:bg-gray-50">
                        <td className="border border-gray-200 p-2 text-center font-mono">
                          {cat.sort_order}
                        </td>
                        <td className="border border-gray-200 p-2">
                          <div className="font-bold text-gray-900">{cat.name}</div>
                          {cat.description && (
                            <div className="text-[11px] text-gray-500">{cat.description}</div>
                          )}
                        </td>
                        <td className="border border-gray-200 p-2 font-mono text-gray-700">
                          {cat.slug}
                        </td>
                        <td className="border border-gray-200 p-2 text-center font-bold">
                          {cat.post_count ?? 0}
                        </td>
                        <td className="border border-gray-200 p-2 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 text-[10px] font-bold rounded-sm ${
                              cat.is_active
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-gray-200 text-gray-600'
                            }`}
                          >
                            {cat.is_active ? 'Đang bật' : 'Đang ẩn'}
                          </span>
                        </td>
                        <td className="border border-gray-200 p-2 text-center">
                          <div className="flex items-center justify-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleEditCategory(cat)}
                              className="px-2 py-1 text-[11px] font-bold border border-gray-300 rounded-sm bg-white hover:border-[#e60049] hover:text-[#e60049] cursor-pointer"
                            >
                              Sửa
                            </button>
                            <button
                              type="button"
                              onClick={() => setCategoryToDelete(cat)}
                              className="px-2 py-1 text-[11px] font-bold border border-red-200 rounded-sm bg-red-50 hover:bg-red-600 text-red-700 hover:text-white cursor-pointer"
                            >
                              Xóa
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* VIEW MODE 1: DANH SÁCH BÀI VIẾT BLOG */}
      {viewMode === 'list' && (
        <div className="bg-white border border-gray-200 rounded-sm overflow-hidden">
          <div
            onClick={() => setIsListExpanded((prev) => !prev)}
            className="p-4 flex items-center justify-between gap-3 cursor-pointer select-none hover:bg-gray-50 transition"
            role="button"
            aria-expanded={isListExpanded}
          >
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-sm bg-[#e60049] text-white shrink-0">
                BÀI VIẾT
              </span>
              <h2 className="text-xs sm:text-sm font-black text-gray-900 uppercase">
                [DANH SÁCH BÀI VIẾT BLOG] - Tìm kiếm, lọc theo trạng thái/chuyên mục và thao tác nhanh
              </h2>
              <span className="px-2 py-0.5 text-[11px] font-bold bg-gray-100 text-gray-700 border border-gray-200 rounded-sm shrink-0">
                {totalItems} bài viết
              </span>
            </div>
            <ChevronIcon expanded={isListExpanded} />
          </div>

          {isListExpanded && (
            <div className="p-4 pt-3 border-t border-gray-200 space-y-4">
              {/* Filter & Create Row */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Tìm theo tiêu đề hoặc slug bài viết..."
                    className="w-full sm:w-64 text-xs border border-gray-300 rounded-sm px-3 py-1.5 outline-none focus:border-[#e60049]"
                  />

                  <select
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value as 'all' | BlogPostStatus);
                      setPage(1);
                    }}
                    className="text-xs border border-gray-300 rounded-sm px-2.5 py-1.5 bg-white outline-none focus:border-[#e60049]"
                  >
                    <option value="all">Tất cả trạng thái</option>
                    <option value="published">Đã xuất bản</option>
                    <option value="draft">Bản nháp</option>
                  </select>

                  <select
                    value={categoryFilter}
                    onChange={(e) => {
                      setCategoryFilter(e.target.value);
                      setPage(1);
                    }}
                    className="text-xs border border-gray-300 rounded-sm px-2.5 py-1.5 bg-white outline-none focus:border-[#e60049]"
                  >
                    <option value="">Tất cả chuyên mục</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.slug}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleStartNewPost}
                  className="bg-[#e60049] hover:bg-[#c4003e] text-white font-bold text-xs px-4 py-2 rounded-sm transition cursor-pointer shrink-0"
                >
                  + Viết bài mới
                </button>
              </div>

              {/* Posts Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse border border-gray-200">
                  <thead>
                    <tr className="bg-gray-100 text-gray-800 font-bold">
                      <th className="border border-gray-200 p-2.5 text-left">Bài viết</th>
                      <th className="border border-gray-200 p-2.5 text-left w-40">Chuyên mục</th>
                      <th className="border border-gray-200 p-2.5 text-center w-28">Trạng thái</th>
                      <th className="border border-gray-200 p-2.5 text-center w-24">Nổi bật</th>
                      <th className="border border-gray-200 p-2.5 text-center w-24">Lượt xem</th>
                      <th className="border border-gray-200 p-2.5 text-center w-48">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadingPosts || loadingPostDetail ? (
                      <tr>
                        <td colSpan={6} className="border border-gray-200 p-8 text-center text-gray-500">
                          Đang tải danh sách bài viết...
                        </td>
                      </tr>
                    ) : posts.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="border border-gray-200 p-8 text-center text-gray-500">
                          Chưa có bài viết nào phù hợp với bộ lọc hiện tại.
                        </td>
                      </tr>
                    ) : (
                      posts.map((post) => (
                        <tr key={post.id} className="hover:bg-gray-50">
                          <td className="border border-gray-200 p-2.5">
                            <div className="flex items-center gap-3">
                              {post.cover_image ? (
                                <img
                                  src={post.cover_image}
                                  alt={post.title}
                                  className="w-16 h-10 object-cover border border-gray-200 rounded-xs shrink-0"
                                />
                              ) : (
                                <div className="w-16 h-10 bg-gray-100 border border-gray-200 rounded-xs shrink-0 flex items-center justify-center text-[10px] text-gray-400">
                                  No img
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="font-bold text-gray-900 line-clamp-1">{post.title}</div>
                                <div className="text-[11px] font-mono text-gray-500 truncate">
                                  /blog/{post.slug} • {post.reading_time_minutes || 1} phút đọc
                                </div>
                              </div>
                            </div>
                          </td>

                          <td className="border border-gray-200 p-2.5">
                            {post.category_name || post.category_slug ? (
                              <span className="inline-block px-2 py-0.5 text-[11px] font-bold bg-gray-100 text-gray-800 rounded-sm">
                                {post.category_name || post.category_slug}
                              </span>
                            ) : (
                              <span className="text-gray-400">Chưa phân loại</span>
                            )}
                          </td>

                          <td className="border border-gray-200 p-2.5 text-center">
                            <span
                              className={`inline-block px-2 py-0.5 text-[10px] font-bold rounded-sm ${
                                post.status === 'published'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {post.status === 'published' ? 'Đã xuất bản' : 'Bản nháp'}
                            </span>
                          </td>

                          <td className="border border-gray-200 p-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => handleToggleFeaturedQuick(post)}
                              className={`px-2 py-0.5 text-[10px] font-bold border rounded-sm cursor-pointer transition ${
                                post.is_featured
                                  ? 'bg-[#e60049] text-white border-[#e60049]'
                                  : 'bg-white text-gray-600 border-gray-300 hover:border-[#e60049]'
                              }`}
                            >
                              {post.is_featured ? 'Nổi bật' : 'Thường'}
                            </button>
                          </td>

                          <td className="border border-gray-200 p-2.5 text-center font-mono font-bold text-gray-700">
                            {post.view_count || 0}
                          </td>

                          <td className="border border-gray-200 p-2.5 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleStartEditPost(post)}
                                className="px-2.5 py-1 text-[11px] font-bold border border-gray-300 rounded-sm bg-white hover:border-[#e60049] hover:text-[#e60049] cursor-pointer"
                              >
                                Sửa
                              </button>
                              {post.status === 'published' && (
                                <a
                                  href={`/blog/${post.slug}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1 text-[11px] font-bold border border-gray-300 rounded-sm bg-white hover:bg-gray-100 text-gray-700"
                                >
                                  Xem
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => setPostToDelete(post)}
                                className="px-2.5 py-1 text-[11px] font-bold border border-red-200 rounded-sm bg-red-50 hover:bg-red-600 text-red-700 hover:text-white cursor-pointer"
                              >
                                Xóa
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-2 border-t border-gray-100 text-xs">
                  <span className="text-gray-600">
                    Trang <strong>{page}</strong> / {totalPages} (Tổng {totalItems} bài)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1 font-bold border border-gray-300 rounded-sm bg-white hover:bg-gray-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      Trước
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="px-3 py-1 font-bold border border-gray-300 rounded-sm bg-white hover:bg-gray-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    >
                      Sau
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* VIEW MODE 2: SOẠN THẢO / CHỈNH SỬA BÀI VIẾT */}
      {viewMode === 'editor' && (
        <div className="space-y-4">
          {/* Action Header Bar */}
          <div className="bg-white border border-gray-200 rounded-sm p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-sm bg-[#e60049] text-white">
                  {postForm.id ? 'CHỈNH SỬA' : 'VIẾT BÀI MỚI'}
                </span>
                <h2 className="text-xs sm:text-sm font-black text-gray-900 uppercase">
                  [SOẠN THẢO BÀI VIẾT BLOG] - Trình biên tập báo chí Tiptap, ảnh R2, video YouTube &amp; thẻ tài liệu
                </h2>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className="px-3 py-1.5 text-xs font-bold border border-gray-300 rounded-sm bg-white hover:bg-gray-100 text-gray-700 cursor-pointer"
              >
                Quay lại danh sách
              </button>
              <button
                type="button"
                onClick={() => setIsPreviewOpen(true)}
                className="px-3 py-1.5 text-xs font-bold border border-gray-800 rounded-sm bg-white hover:bg-gray-900 hover:text-white text-gray-900 transition cursor-pointer"
              >
                Xem trước bài viết
              </button>
              <button
                type="button"
                disabled={savingPost}
                onClick={() => handleSavePost('draft')}
                className="px-3.5 py-1.5 text-xs font-bold border border-gray-300 rounded-sm bg-gray-100 hover:bg-gray-200 text-gray-800 cursor-pointer disabled:opacity-50"
              >
                {savingPost ? 'Đang lưu...' : 'Lưu bản nháp'}
              </button>
              <button
                type="button"
                disabled={savingPost}
                onClick={() => handleSavePost('published')}
                className="px-4 py-1.5 text-xs font-bold rounded-sm bg-[#e60049] hover:bg-[#c4003e] text-white cursor-pointer disabled:opacity-50"
              >
                {savingPost ? 'Đang lưu...' : 'Xuất bản bài viết'}
              </button>
            </div>
          </div>

          {/* 2-Column Layout (8 Left / 4 Right) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT 8 COLS: Title, Sapo, Rich Editor */}
            <div className="lg:col-span-8 space-y-4">
              <div className="bg-white border border-gray-200 rounded-sm p-4 space-y-3">
                <div>
                  <label className="block text-xs font-bold text-gray-800 mb-1">
                    Tiêu đề bài viết (H1) *
                  </label>
                  <input
                    type="text"
                    value={postForm.title}
                    onChange={(e) => {
                      const nextTitle = e.target.value;
                      setPostForm((prev) => ({
                        ...prev,
                        title: nextTitle,
                        slug: slugManuallyEdited ? prev.slug : blogSanitizer.toBlogSlug(nextTitle),
                      }));
                    }}
                    placeholder="Nhập tiêu đề bài viết chuẩn báo chí..."
                    className="w-full border border-gray-300 rounded-sm px-3 py-2 text-sm font-bold text-gray-900 outline-none focus:border-[#e60049]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-800 mb-1">
                    Mô tả ngắn / Sapo mở đầu bài viết
                  </label>
                  <textarea
                    rows={3}
                    value={postForm.excerpt}
                    onChange={(e) =>
                      setPostForm((prev) => ({ ...prev, excerpt: e.target.value }))
                    }
                    placeholder="Đoạn tóm tắt thu hút người đọc ngay dưới tiêu đề..."
                    className="w-full border border-gray-300 rounded-sm px-3 py-2 text-xs text-gray-800 outline-none focus:border-[#e60049]"
                  />
                </div>
              </div>

              <BlogRichEditor
                editorKey={editorInstanceKey}
                initialJson={postForm.content_json}
                initialHtml={postForm.content_html}
                onChange={handleEditorContentChange}
              />
            </div>

            {/* RIGHT 4 COLS: Publish, Cover, Metadata, SEO */}
            <div className="lg:col-span-4 space-y-4">
              {/* Block: Trạng thái & Đường dẫn */}
              <div className="bg-white border border-gray-200 rounded-sm p-4 space-y-3 text-xs">
                <div className="border-b border-gray-100 pb-2">
                  <h3 className="font-black text-gray-900 uppercase">
                    [THÔNG TIN XUẤT BẢN] - Trạng thái, chuyên mục &amp; slug
                  </h3>
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">Trạng thái bài viết</label>
                  <select
                    value={postForm.status}
                    onChange={(e) =>
                      setPostForm((prev) => ({
                        ...prev,
                        status: e.target.value as BlogPostStatus,
                      }))
                    }
                    className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 bg-white font-bold outline-none focus:border-[#e60049]"
                  >
                    <option value="draft">Bản nháp (Chưa hiển thị công khai)</option>
                    <option value="published">Đã xuất bản (Hiển thị trên /blog)</option>
                  </select>
                </div>

                <label className="flex items-center gap-2 font-bold text-gray-800 bg-gray-50 border border-gray-200 rounded-sm p-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={postForm.is_featured}
                    onChange={(e) =>
                      setPostForm((prev) => ({ ...prev, is_featured: e.target.checked }))
                    }
                    className="accent-[#e60049] w-4 h-4"
                  />
                  <span>Ghim làm bài viết Nổi bật (Hero / Bộ lọc)</span>
                </label>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-gray-700">Đường dẫn bài viết *</label>
                    <button
                      type="button"
                      onClick={() => {
                        setSlugManuallyEdited(false);
                        setPostForm((prev) => ({ ...prev, slug: blogSanitizer.toBlogSlug(prev.title) }));
                      }}
                      className="text-[11px] font-bold text-[#e60049] hover:underline cursor-pointer"
                    >
                      Tạo từ tiêu đề
                    </button>
                  </div>
                  <div className="flex items-center border border-gray-300 rounded-sm overflow-hidden focus-within:border-[#e60049]">
                    <span className="px-2 py-1.5 bg-gray-100 text-gray-600 font-mono border-r border-gray-300 shrink-0">
                      /blog/
                    </span>
                    <input
                      type="text"
                      value={postForm.slug}
                      onChange={(e) => {
                        setSlugManuallyEdited(true);
                        setPostForm((prev) => ({ ...prev, slug: e.target.value }));
                      }}
                      placeholder="duong-dan-bai-viet"
                      className="w-full px-2.5 py-1.5 font-mono text-gray-900 outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">Chuyên mục</label>
                  <select
                    value={postForm.category_slug}
                    onChange={(e) => {
                      const nextSlug = e.target.value;
                      const matched = categories.find((c) => c.slug === nextSlug);
                      setPostForm((prev) => ({
                        ...prev,
                        category_slug: nextSlug,
                        category_name: matched?.name || '',
                      }));
                    }}
                    className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 bg-white outline-none focus:border-[#e60049]"
                  >
                    <option value="">-- Chưa chọn chuyên mục --</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.slug}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">Tác giả</label>
                  <input
                    type="text"
                    value={postForm.author_name}
                    onChange={(e) =>
                      setPostForm((prev) => ({ ...prev, author_name: e.target.value }))
                    }
                    placeholder="Huy Tutor"
                    className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-gray-700 mb-1">
                    Thẻ gắn bài (phân cách bằng dấu phẩy)
                  </label>
                  <input
                    type="text"
                    value={postForm.tagsText}
                    onChange={(e) =>
                      setPostForm((prev) => ({ ...prev, tagsText: e.target.value }))
                    }
                    placeholder="tiếng anh thpt, luyện đề, từ vựng"
                    className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                  />
                </div>
              </div>

              {/* Block: Ảnh bìa bài viết (R2) */}
              <div className="bg-white border border-gray-200 rounded-sm p-4 space-y-3 text-xs">
                <div className="border-b border-gray-100 pb-2">
                  <h3 className="font-black text-gray-900 uppercase">
                    [ẢNH BÌA BÀI VIẾT] - Lưu trữ thư mục blog/ trên Cloudflare R2
                  </h3>
                </div>

                <R2ImageUploader
                  imageUrl={postForm.cover_image}
                  onUrlChange={(url) => setPostForm((prev) => ({ ...prev, cover_image: url }))}
                  folder="blog"
                  aspectRatioHint="16:9 hoặc 3:2"
                  maxPreviewHeight="max-h-44"
                  fitMode="cover"
                  successUploadToast="Đã tải ảnh bìa bài viết lên thư mục blog/ R2."
                  successDeleteToast="Đã xóa ảnh bìa khỏi Cloudflare R2."
                />

                <div>
                  <label className="block font-bold text-gray-700 mb-1">Chú thích ảnh bìa</label>
                  <input
                    type="text"
                    value={postForm.cover_caption}
                    onChange={(e) =>
                      setPostForm((prev) => ({ ...prev, cover_caption: e.target.value }))
                    }
                    placeholder="Chú thích nguồn hoặc nội dung ảnh bìa (tùy chọn)"
                    className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                  />
                </div>
              </div>

              {/* Block: SEO & Meta (Collapsible) */}
              <div className="bg-white border border-gray-200 rounded-sm overflow-hidden text-xs">
                <div
                  onClick={() => setIsSeoExpanded((prev) => !prev)}
                  className="p-3.5 flex items-center justify-between gap-2 cursor-pointer select-none hover:bg-gray-50 transition"
                  role="button"
                  aria-expanded={isSeoExpanded}
                >
                  <div className="min-w-0">
                    <h3 className="font-black text-gray-900 uppercase">
                      [CẤU HÌNH SEO &amp; META] - Tiêu đề &amp; mô tả tìm kiếm
                    </h3>
                  </div>
                  <ChevronIcon expanded={isSeoExpanded} />
                </div>

                {isSeoExpanded && (
                  <div className="p-3.5 pt-2 border-t border-gray-200 space-y-3">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Meta Title</label>
                      <input
                        type="text"
                        value={postForm.meta_title}
                        onChange={(e) =>
                          setPostForm((prev) => ({ ...prev, meta_title: e.target.value }))
                        }
                        placeholder="Mặc định dùng Tiêu đề bài viết nếu để trống"
                        className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">
                        Meta Description
                      </label>
                      <textarea
                        rows={3}
                        value={postForm.meta_description}
                        onChange={(e) =>
                          setPostForm((prev) => ({ ...prev, meta_description: e.target.value }))
                        }
                        placeholder="Mặc định dùng Sapo nếu để trống (khuyến nghị 140-160 ký tự)"
                        className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Xác nhận Xóa Chuyên mục */}
      {categoryToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white border border-gray-300 rounded-sm shadow-xl max-w-md w-full overflow-hidden">
            <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
              <h4 className="text-xs font-black uppercase text-gray-900">
                [XÁC NHẬN XÓA CHUYÊN MỤC] - Thao tác xóa dữ liệu chuyên mục Blog
              </h4>
              <button
                type="button"
                disabled={deletingCategory}
                onClick={() => setCategoryToDelete(null)}
                className="text-gray-500 hover:text-gray-900 font-bold text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-4 text-xs text-gray-700 space-y-2">
              <p>
                Bạn có chắc chắn muốn xóa chuyên mục <strong>{categoryToDelete.name}</strong> (
                <code>{categoryToDelete.slug}</code>)?
              </p>
              <p className="text-[11px] text-gray-500">
                Các bài viết thuộc chuyên mục này sẽ không bị xóa nhưng sẽ cần gán lại chuyên mục mới.
              </p>
            </div>
            <div className="px-4 py-3 bg-gray-50 border-t border-gray-200 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingCategory}
                onClick={() => setCategoryToDelete(null)}
                className="px-3 py-1.5 text-xs font-bold border border-gray-300 rounded-sm bg-white hover:bg-gray-100 text-gray-700 cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={deletingCategory}
                onClick={handleConfirmDeleteCategory}
                className="px-4 py-1.5 text-xs font-bold rounded-sm bg-red-600 hover:bg-red-700 text-white cursor-pointer disabled:opacity-50"
              >
                {deletingCategory ? 'Đang xóa...' : 'Xác nhận xóa'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Xác nhận Xóa Bài viết */}
      {postToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white border border-gray-300 rounded-sm shadow-xl max-w-md w-full overflow-hidden">
            <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
              <h4 className="text-xs font-black uppercase text-gray-900">
                [XÁC NHẬN XÓA BÀI VIẾT] - Thao tác xóa vĩnh viễn bài viết Blog
              </h4>
              <button
                type="button"
                disabled={deletingPost}
                onClick={() => setPostToDelete(null)}
                className="text-gray-500 hover:text-gray-900 font-bold text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-4 text-xs text-gray-700 space-y-2">
              <p>
                Bạn có chắc chắn muốn xóa bài viết <strong>{postToDelete.title}</strong> (
                <code>/blog/{postToDelete.slug}</code>)?
              </p>
              <p className="text-[11px] text-red-600 font-semibold">
                Hành động này không thể hoàn tác trên cơ sở dữ liệu.
              </p>
            </div>
            <div className="px-4 py-3 bg-gray-50 border-t border-gray-200 flex justify-end gap-2">
              <button
                type="button"
                disabled={deletingPost}
                onClick={() => setPostToDelete(null)}
                className="px-3 py-1.5 text-xs font-bold border border-gray-300 rounded-sm bg-white hover:bg-gray-100 text-gray-700 cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={deletingPost}
                onClick={handleConfirmDeletePost}
                className="px-4 py-1.5 text-xs font-bold rounded-sm bg-red-600 hover:bg-red-700 text-white cursor-pointer disabled:opacity-50"
              >
                {deletingPost ? 'Đang xóa...' : 'Xác nhận xóa'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Xem Trước Bài Viết (Editorial Reader Style + Auto TOC) */}
      {isPreviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-5">
          <div className="bg-white border border-gray-300 rounded-sm shadow-2xl max-w-6xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between gap-3">
              <div>
                <h4 className="text-xs font-black uppercase text-gray-900">
                  [XEM TRƯỚC BÀI VIẾT] - Mô phỏng giao diện người đọc chuẩn báo chí &amp; Mục lục tự động
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setIsPreviewOpen(false)}
                className="px-3 py-1 text-xs font-bold border border-gray-300 rounded-sm bg-white hover:bg-gray-100 text-gray-800 cursor-pointer"
              >
                Đóng xem trước
              </button>
            </div>

            <div ref={previewContainerRef} className="flex-1 overflow-y-auto p-5 sm:p-8 bg-white">
              <div className="max-w-[1040px] mx-auto">
                {/* Article Header */}
                <header className="mb-6 pb-5 border-b border-gray-200">
                  {postForm.category_name && (
                    <span className="inline-block text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-1 bg-[#fff5f7] text-[#e60049] border border-pink-200 rounded-sm mb-3">
                      {postForm.category_name}
                    </span>
                  )}
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 leading-tight mb-3">
                    {postForm.title || 'Tiêu đề bài viết chưa nhập'}
                  </h1>
                  {postForm.excerpt && (
                    <p className="text-base font-semibold text-gray-700 leading-relaxed mb-4">
                      {postForm.excerpt}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
                    <span>
                      Tác giả: <strong className="text-gray-800">{postForm.author_name || 'Huy Tutor'}</strong>
                    </span>
                    <span>•</span>
                    <span>{postForm.reading_time_minutes || 1} phút đọc</span>
                    <span>•</span>
                    <span className="font-mono">/blog/{postForm.slug || '...'}</span>
                  </div>
                </header>

                {postForm.cover_image && (
                  <figure className="mb-8">
                    <img
                      src={postForm.cover_image}
                      alt={postForm.title}
                      className="w-full max-h-[440px] object-cover border border-gray-200"
                    />
                    {postForm.cover_caption && (
                      <figcaption className="mt-2 text-xs text-gray-500 text-center italic">
                        {postForm.cover_caption}
                      </figcaption>
                    )}
                  </figure>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                  <div className="lg:col-span-8 min-w-0">
                    <div
                      className="ht-blog-prose ht-blog-prose--reader"
                      dangerouslySetInnerHTML={{ __html: previewData.htmlWithIds }}
                    />
                  </div>

                  <aside className="lg:col-span-4 lg:sticky lg:top-4 border border-gray-200 bg-gray-50 p-4 rounded-sm">
                    <h5 className="text-xs font-black uppercase tracking-wide text-gray-900 pb-2 mb-3 border-b border-gray-200">
                      Mục lục bài viết
                    </h5>
                    {previewData.toc.length === 0 ? (
                      <p className="text-xs text-gray-500">
                        Chưa có tiêu đề H2 hoặc H3 nào trong bài viết để tạo mục lục tự động.
                      </p>
                    ) : (
                      <nav className="space-y-1.5">
                        {previewData.toc.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              const targetEl = previewContainerRef.current?.querySelector(
                                `#${CSS.escape(item.id)}`
                              );
                              targetEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                            }}
                            className={`block w-full text-left text-xs hover:text-[#e60049] transition cursor-pointer ${
                              item.level === 3
                                ? 'pl-3 text-gray-600'
                                : 'font-bold text-gray-800'
                            }`}
                          >
                            {item.text}
                          </button>
                        ))}
                      </nav>
                    )}
                  </aside>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
