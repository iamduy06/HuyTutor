import React, { useEffect, useState } from 'react';
import { apiClient } from '../../../api/client';
import {
  BlogCategoryItem,
  BlogPostSummary,
  BlogPreviewBlockConfig,
  GiftCrossSellConfig,
  GiftDonateCtaConfig,
  GiftFormEmbedConfig,
} from '../../../types';
import { CustomHtmlBlockEditor } from '../CustomHtmlBlockEditor';
import { NumericInput } from '../../common/NumericInput';
import { R2MultiImageUploader } from '../../media/R2MultiImageUploader';
import { ReorderableProductSelector } from '../../product/ReorderableProductSelector';
import { RichTextBlockInput } from '../RichTextBlockInput';
import { UniversalBlockEditorProps } from './editorTypes';

// =========================================================================
// BlogPreviewBlockEditor: Trình soạn thảo Khối Xem Trước Bài Viết Blog
// =========================================================================
const BlogPreviewBlockEditor: React.FC<{
  blogCfg: BlogPreviewBlockConfig;
  onUpdateConfig: (partial: any) => void;
}> = ({ blogCfg, onUpdateConfig }) => {
  const sourceMode = blogCfg.source_mode || 'latest';
  const layout = blogCfg.layout || 'featured_plus_grid';
  const limit = Math.min(6, Math.max(2, Number(blogCfg.limit) || 3));
  const manualIds = Array.isArray(blogCfg.manual_post_ids) ? blogCfg.manual_post_ids : [];

  const [blogCategories, setBlogCategories] = useState<BlogCategoryItem[]>([]);
  const [availablePosts, setAvailablePosts] = useState<BlogPostSummary[]>([]);
  const [postsById, setPostsById] = useState<Record<string, BlogPostSummary>>({});
  const [loadingPosts, setLoadingPosts] = useState<boolean>(false);
  const [postSearch, setPostSearch] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    apiClient
      .getAdminBlogCategories()
      .catch(() => apiClient.getPublicBlogCategories())
      .then((res) => {
        if (!cancelled && Array.isArray(res?.categories)) {
          setBlogCategories(res.categories);
        }
      })
      .catch(() => {
        // Bỏ qua nếu chưa cấu hình chuyên mục blog
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (sourceMode !== 'manual') return;
    let cancelled = false;
    setLoadingPosts(true);
    apiClient
      .getPublicBlogPosts({
        search: postSearch.trim() || undefined,
        limit: 30,
        page: 1,
      })
      .then((res) => {
        if (cancelled) return;
        const list = Array.isArray(res?.posts) ? res.posts : [];
        setAvailablePosts(list);
        setPostsById((prev) => {
          const next = { ...prev };
          for (const p of list) {
            if (p?.id) next[p.id] = p;
          }
          return next;
        });
      })
      .catch(() => {
        if (!cancelled) setAvailablePosts([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingPosts(false);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceMode, postSearch]);

  useEffect(() => {
    if (sourceMode !== 'manual' || manualIds.length === 0) return;
    const missing = manualIds.filter((id) => !postsById[id]);
    if (missing.length === 0) return;
    let cancelled = false;
    apiClient
      .getPublicBlogPosts({ ids: missing, limit: missing.length })
      .then((res) => {
        if (cancelled || !Array.isArray(res?.posts)) return;
        setPostsById((prev) => {
          const next = { ...prev };
          for (const p of res.posts) {
            if (p?.id) next[p.id] = p;
          }
          return next;
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sourceMode, manualIds, postsById]);

  const handleAddManualPost = (post: BlogPostSummary) => {
    if (manualIds.includes(post.id)) return;
    setPostsById((prev) => ({ ...prev, [post.id]: post }));
    onUpdateConfig({ manual_post_ids: [...manualIds, post.id] });
  };

  const handleRemoveManualPost = (postId: string) => {
    onUpdateConfig({
      manual_post_ids: manualIds.filter((id) => id !== postId),
    });
  };

  const handleMoveManualPost = (index: number, direction: 'up' | 'down') => {
    const target = direction === 'up' ? index - 1 : index + 1;
    if (target < 0 || target >= manualIds.length) return;
    const next = [...manualIds];
    const tmp = next[index];
    next[index] = next[target];
    next[target] = tmp;
    onUpdateConfig({ manual_post_ids: next });
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block font-bold text-gray-700 mb-1">Tiêu đề khối</label>
          <input
            type="text"
            value={blogCfg.title || ''}
            onChange={(e) => onUpdateConfig({ title: e.target.value })}
            className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] focus:outline-none bg-white"
            placeholder="BÀI VIẾT & KINH NGHIỆM MỚI NHẤT"
          />
        </div>
        <div>
          <label className="block font-bold text-gray-700 mb-1">Phụ đề / Mô tả ngắn</label>
          <input
            type="text"
            value={blogCfg.subtitle || ''}
            onChange={(e) => onUpdateConfig({ subtitle: e.target.value })}
            className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] focus:outline-none bg-white"
            placeholder="Chia sẻ phương pháp giảng dạy và ôn luyện hiệu quả..."
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block font-bold text-gray-700 mb-1">Bố cục hiển thị</label>
          <select
            value={layout}
            onChange={(e) =>
              onUpdateConfig({
                layout: e.target.value as 'featured_plus_grid' | 'grid_3col' | 'list_compact',
              })
            }
            className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] focus:outline-none bg-white font-medium"
          >
            <option value="featured_plus_grid">1 Bài lớn đầu khối + Lưới bài bên dưới</option>
            <option value="grid_3col">Lưới 3 cột đồng đều</option>
            <option value="list_compact">Danh sách gọn theo hàng ngang</option>
          </select>
        </div>

        <div>
          <label className="block font-bold text-gray-700 mb-1">Nguồn lấy bài viết</label>
          <select
            value={sourceMode}
            onChange={(e) =>
              onUpdateConfig({
                source_mode: e.target.value as 'latest' | 'featured_only' | 'manual',
              })
            }
            className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] focus:outline-none bg-white font-medium"
          >
            <option value="latest">Bài viết mới xuất bản gần nhất</option>
            <option value="featured_only">Chỉ lấy bài viết được đánh dấu Nổi bật</option>
            <option value="manual">Chọn thủ công từng bài viết cụ thể</option>
          </select>
        </div>
      </div>

      {sourceMode !== 'manual' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Lọc theo chuyên mục Blog</label>
            <select
              value={blogCfg.category_slug || ''}
              onChange={(e) => onUpdateConfig({ category_slug: e.target.value })}
              className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] focus:outline-none bg-white"
            >
              <option value="">Tất cả chuyên mục Blog</option>
              {blogCategories.map((cat) => (
                <option key={cat.id || cat.slug} value={cat.slug}>
                  {cat.name} ({cat.slug})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-bold text-gray-700 mb-1">
              Số lượng bài hiển thị (2 - 6 bài)
            </label>
            <NumericInput
              min={2}
              max={6}
              value={limit}
              fallbackValue={3}
              onValueChange={(val) => onUpdateConfig({ limit: val })}
              className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] focus:outline-none bg-white"
            />
          </div>
        </div>
      ) : (
        <div className="border border-gray-200 rounded-sm p-3 bg-gray-50 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-gray-800">
              Bài viết đã chọn thủ công ({manualIds.length} bài)
            </span>
            <span className="text-[11px] text-gray-500">
              Hiển thị theo đúng thứ tự bên dưới
            </span>
          </div>

          {manualIds.length === 0 ? (
            <div className="border border-dashed border-gray-300 bg-white rounded-sm p-3 text-center text-[11px] text-gray-500">
              Chưa có bài viết nào được chọn. Tìm và bấm chọn bài viết đã xuất bản ở khung bên dưới.
            </div>
          ) : (
            <div className="space-y-1.5">
              {manualIds.map((postId, idx) => {
                const post = postsById[postId];
                return (
                  <div
                    key={postId}
                    className="flex items-center justify-between gap-2 bg-white border border-gray-200 rounded-sm px-2.5 py-1.5"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 rounded-sm bg-[#e60049] text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold text-gray-900 truncate">
                          {post ? post.title : `ID: ${postId}`}
                        </div>
                        {post?.category_name && (
                          <div className="text-[10px] text-gray-500 truncate">
                            {post.category_name} — /blog/{post.slug}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveManualPost(idx, 'up')}
                        className="px-2 py-0.5 border border-gray-300 rounded-sm bg-white text-gray-700 hover:border-[#e60049] disabled:opacity-30 font-bold text-[11px]"
                      >
                        Lên
                      </button>
                      <button
                        type="button"
                        disabled={idx === manualIds.length - 1}
                        onClick={() => handleMoveManualPost(idx, 'down')}
                        className="px-2 py-0.5 border border-gray-300 rounded-sm bg-white text-gray-700 hover:border-[#e60049] disabled:opacity-30 font-bold text-[11px]"
                      >
                        Xuống
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveManualPost(postId)}
                        className="px-2 py-0.5 border border-red-200 rounded-sm bg-white text-red-600 hover:bg-red-50 font-bold text-[11px]"
                      >
                        Xóa
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-2 pt-2 border-t border-gray-200">
            <label className="block font-bold text-gray-700">
              Tìm và thêm bài viết đã xuất bản
            </label>
            <input
              type="text"
              value={postSearch}
              onChange={(e) => setPostSearch(e.target.value)}
              placeholder="Nhập tiêu đề bài viết để tìm kiếm..."
              className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 bg-white focus:border-[#e60049] focus:outline-none"
            />
            <div className="max-h-52 overflow-y-auto divide-y divide-gray-100 bg-white border border-gray-200 rounded-sm">
              {loadingPosts ? (
                <div className="p-3 text-center text-[11px] text-gray-500">
                  Đang tải danh sách bài viết...
                </div>
              ) : availablePosts.length === 0 ? (
                <div className="p-3 text-center text-[11px] text-gray-500">
                  Không tìm thấy bài viết đã xuất bản nào phù hợp.
                </div>
              ) : (
                availablePosts.map((post) => {
                  const isSelected = manualIds.includes(post.id);
                  return (
                    <div
                      key={post.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 hover:bg-pink-50/40"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-gray-900 truncate">{post.title}</div>
                        <div className="text-[10px] text-gray-500 truncate">
                          {post.category_name || 'Chưa phân chuyên mục'} — /blog/{post.slug}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isSelected}
                        onClick={() => handleAddManualPost(post)}
                        className={`px-2.5 py-1 rounded-sm font-bold text-[11px] shrink-0 border transition ${
                          isSelected
                            ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
                            : 'bg-white text-[#e60049] border-pink-200 hover:bg-pink-50 cursor-pointer'
                        }`}
                      >
                        {isSelected ? 'Đã chọn' : '+ Thêm'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tùy chọn hiển thị thành phần thẻ */}
      <div className="border border-gray-200 rounded-sm p-3 bg-gray-50/60 space-y-2">
        <span className="block font-bold text-gray-700">Tùy chọn hiển thị trên thẻ bài viết</span>
        <div className="flex flex-wrap gap-4">
          <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-gray-800">
            <input
              type="checkbox"
              checked={blogCfg.show_excerpt !== false}
              onChange={(e) => onUpdateConfig({ show_excerpt: e.target.checked })}
              className="accent-[#e60049] cursor-pointer"
            />
            <span>Hiển thị mô tả ngắn (Sapo)</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-gray-800">
            <input
              type="checkbox"
              checked={blogCfg.show_date !== false}
              onChange={(e) => onUpdateConfig({ show_date: e.target.checked })}
              className="accent-[#e60049] cursor-pointer"
            />
            <span>Hiển thị ngày đăng & phút đọc</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-gray-800">
            <input
              type="checkbox"
              checked={blogCfg.show_category_badge !== false}
              onChange={(e) => onUpdateConfig({ show_category_badge: e.target.checked })}
              className="accent-[#e60049] cursor-pointer"
            />
            <span>Hiển thị nhãn chuyên mục</span>
          </label>
        </div>
      </div>

      {/* Cấu hình nút CTA xem thêm */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block font-bold text-gray-700 mb-1">Nhãn nút xem thêm</label>
          <input
            type="text"
            value={blogCfg.cta_text ?? 'Xem tất cả bài viết'}
            onChange={(e) => onUpdateConfig({ cta_text: e.target.value })}
            className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] focus:outline-none bg-white"
            placeholder="Xem tất cả bài viết"
          />
        </div>
        <div>
          <label className="block font-bold text-gray-700 mb-1">Đường dẫn nút xem thêm</label>
          <input
            type="text"
            value={blogCfg.cta_link ?? '/blog'}
            onChange={(e) => onUpdateConfig({ cta_link: e.target.value })}
            className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] focus:outline-none bg-white font-mono"
            placeholder="/blog"
          />
        </div>
      </div>
    </div>
  );
};

export const BlogAndGiftEditors: React.FC<UniversalBlockEditorProps> = ({
  block,
  onUpdateConfig,
  allProducts = [],
}) => {
  const cfg = block.config || {};

  // ==========================================
  // KHỐI XEM TRƯỚC BLOG
  // ==========================================
  if (block.type === 'blog_preview') {
    return (
      <BlogPreviewBlockEditor
        blogCfg={(cfg || {}) as BlogPreviewBlockConfig}
        onUpdateConfig={onUpdateConfig}
      />
    );
  }

  // ==========================================
  // KHỐI HTML TÙY BIẾN
  // ==========================================
  if (block.type === 'custom_html') {
    return (
      <CustomHtmlBlockEditor
        config={block.config || {}}
        onChange={(newCfg) => onUpdateConfig(newCfg)}
      />
    );
  }

  // ==========================================
  // KHỐI QUÀ TẶNG: gift_preview_download (Xem thử Watermark & Nút Tải ngay)
  // ==========================================
  if (block.type === 'gift_preview_download') {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Tiêu đề khối quà tặng</label>
            <input
              type="text"
              value={cfg.title || ''}
              onChange={(e) => onUpdateConfig({ title: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white"
              placeholder="Tài liệu quà tặng miễn phí"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Chữ Watermark bảo vệ bản quyền</label>
            <input
              type="text"
              value={cfg.watermark_text || 'TÀI LIỆU QUÀ TẶNG - HUYTUTOR.EDU.VN'}
              onChange={(e) => onUpdateConfig({ watermark_text: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white"
            />
          </div>
        </div>

        <div>
          <label className="block font-bold text-gray-700 mb-1">Link tải về trực tiếp (Google Drive)</label>
          <input
            type="text"
            value={cfg.download_url || ''}
            onChange={(e) => onUpdateConfig({ download_url: e.target.value })}
            className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] bg-white"
            placeholder="Link Google Drive hoặc URL tải về..."
          />
        </div>

        <RichTextBlockInput
          label="Mô tả ngắn"
          value={cfg.subtitle || ''}
          format={cfg.content_format ?? cfg.subtitle_format}
          onChangeValue={(val) => onUpdateConfig({ subtitle: val })}
          onChangeFormat={(fmt) => onUpdateConfig({ content_format: fmt })}
          rows={2}
          placeholder="Nhấn nút bên dưới để tải về miễn phí trọn bộ file Word/PDF."
        />

        <R2MultiImageUploader
          label={`Các trang ảnh đọc thử A4 (${(cfg.preview_images || []).length} trang)`}
          helperText="Kéo thả hoặc chọn nhiều ảnh cùng lúc để tải trực tiếp lên Cloudflare R2."
          images={cfg.preview_images || []}
          onImagesChange={(newImgs) => onUpdateConfig({ preview_images: newImgs })}
          folder="samples/pages"
          aspectRatioHint="Khổ A4 dọc tỉ lệ 1:1.414"
        />
      </div>
    );
  }

  // ==========================================
  // KHỐI GỢI Ý BÁN KÈM QUÀ TẶNG: gift_cross_sell
  // ==========================================
  if (block.type === 'gift_cross_sell') {
    const crossCfg = cfg as GiftCrossSellConfig;
    const selectedIds = crossCfg.product_ids || [];

    return (
      <div className="space-y-4">
        <div>
          <label className="block font-bold text-gray-700 mb-1">Tiêu đề phần bán kèm</label>
          <input
            type="text"
            value={crossCfg.heading || ''}
            onChange={(e) => onUpdateConfig({ heading: e.target.value })}
            className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
            placeholder="Tài liệu trả phí nâng cao đề xuất"
          />
        </div>

        <ReorderableProductSelector
          label={`Chọn & Sắp xếp các sản phẩm bán kèm (${selectedIds.length} đã chọn)`}
          selectedIds={selectedIds}
          allProducts={allProducts}
          onChange={(newOrderedIds) => onUpdateConfig({ product_ids: newOrderedIds })}
          helpText="Thứ tự từ trên xuống dưới tương ứng từ trái qua phải trên khối bán kèm."
        />
      </div>
    );
  }

  // ==========================================
  // KHỐI KÊU GỌI ỦNG HỘ: gift_donate_cta
  // ==========================================
  if (block.type === 'gift_donate_cta') {
    const donateCfg = cfg as GiftDonateCtaConfig;
    return (
      <div className="space-y-4">
        <RichTextBlockInput
          label="Lời kêu gọi ủng hộ (Prompt text)"
          value={donateCfg.prompt_text || ''}
          format={donateCfg.content_format}
          onChangeValue={(val) => onUpdateConfig({ prompt_text: val })}
          onChangeFormat={(fmt) => onUpdateConfig({ content_format: fmt })}
          rows={3}
          placeholder="Nếu tài liệu này hữu ích, bạn có thể ủng hộ tác giả ly cà phê..."
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Chữ trên nút ủng hộ</label>
            <input
              type="text"
              value={donateCfg.button_text || 'Ủng hộ tác giả ☕'}
              onChange={(e) => onUpdateConfig({ button_text: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Đường dẫn liên kết (Target URL)</label>
            <input
              type="text"
              value={donateCfg.target_url || '/donate'}
              onChange={(e) => onUpdateConfig({ target_url: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
              placeholder="/donate"
            />
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // KHỐI NHÚNG FORM QUÀ TẶNG: gift_form_embed
  // ==========================================
  if (block.type === 'gift_form_embed') {
    const formCfg = cfg as GiftFormEmbedConfig;
    return (
      <div className="space-y-4">
        <div>
          <label className="block font-bold text-gray-700 mb-1">Tiêu đề biểu mẫu</label>
          <input
            type="text"
            value={formCfg.form_title || ''}
            onChange={(e) => onUpdateConfig({ form_title: e.target.value })}
            className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
            placeholder="Đăng ký nhận tài liệu quà tặng"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
          <div className="sm:col-span-9">
            <label className="block font-bold text-gray-700 mb-1">Link Google Form nhúng</label>
            <input
              type="text"
              value={formCfg.form_url || ''}
              onChange={(e) => onUpdateConfig({ form_url: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
              placeholder="https://docs.google.com/forms/d/e/.../viewform?embedded=true"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block font-bold text-gray-700 mb-1">Chiều cao khung (px)</label>
            <NumericInput
              min={300}
              max={2000}
              value={formCfg.iframe_height ?? 800}
              fallbackValue={800}
              onValueChange={(val) => onUpdateConfig({ iframe_height: val })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
            />
          </div>
        </div>
      </div>
    );
  }

  return null;
};
