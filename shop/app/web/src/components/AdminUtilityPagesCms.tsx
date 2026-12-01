import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import {
  CustomBlockType,
  CustomPageBlock,
  CustomPageBlockItem,
  CustomPageItem,
} from '../types';
import { CustomPageRenderer } from '../pages/UtilityPages';
import { R2ImageUploader } from './R2ImageUploader';
import { CustomHtmlBlockEditor } from './CustomHtmlBlockEditor';
import { getClientErrorMessage } from '../utils/errorHandler';

const STRICT_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function toAsciiSlug(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function normalizeStrictSlugInput(raw: string): string {
  return raw.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
}

function parseStrictAliasesInput(rawText: string): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  for (const token of rawText.split(',')) {
    if (!token.trim()) continue;
    const clean = normalizeStrictSlugInput(token);
    if (!seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  return result;
}

function validateAliasesTokens(
  aliases: string[] | undefined,
  rawInput?: string
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();

  if (typeof rawInput === 'string') {
    for (const token of rawInput.split(',')) {
      if (!token.trim()) continue;
      const clean = normalizeStrictSlugInput(token);
      if (!STRICT_SLUG_REGEX.test(clean)) {
        throw new Error(
          `Slug phụ "${clean || token.trim()}" không hợp lệ. Chỉ cho phép chữ thường không dấu (a-z), chữ số (0-9) và dấu gạch ngang (-) ở giữa.`
        );
      }
      if (!seen.has(clean)) {
        seen.add(clean);
        result.push(clean);
      }
    }
    return result;
  }

  for (const item of aliases || []) {
    if (typeof item !== 'string' || !item.trim()) continue;
    const clean = normalizeStrictSlugInput(item);
    if (!STRICT_SLUG_REGEX.test(clean)) {
      throw new Error(
        `Slug phụ "${clean || item.trim()}" không hợp lệ. Chỉ cho phép chữ thường không dấu (a-z), chữ số (0-9) và dấu gạch ngang (-) ở giữa.`
      );
    }
    if (!seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  return result;
}

function createBlankPageDraft(nextOrder: number): CustomPageItem {
  return {
    id: '',
    title: '',
    slug: '',
    aliases: [],
    meta_description: '',
    is_active: true,
    blocks: [],
    sort_order: nextOrder,
  };
}

const BLOCK_TYPE_LABELS: Record<CustomBlockType, { title: string; desc: string }> = {
  image_only: {
    title: 'KHỐI CHỈ HÌNH ẢNH',
    desc: 'Hiển thị hình ảnh từ Cloudflare R2 kèm chú thích và liên kết tùy chọn',
  },
  banner_hero: {
    title: 'KHỐI BANNER HERO',
    desc: 'Banner nổi bật đầu trang với tiêu đề, mô tả, ảnh nền và nút điều hướng',
  },
  rich_text: {
    title: 'KHỐI VĂN BẢN',
    desc: 'Nội dung điều khoản, hướng dẫn hoặc đoạn văn bản có tiêu đề',
  },
  cards_grid: {
    title: 'KHỐI LƯỚI THẺ',
    desc: 'Hiển thị danh sách thẻ tính năng, cam kết hoặc quyền lợi theo dạng lưới',
  },
  accordion_faq: {
    title: 'KHỐI FAQ ACCORDION',
    desc: 'Danh sách câu hỏi và câu trả lời đóng/mở trực quan',
  },
  cta_box: {
    title: 'KHỐI KÊU GỌI HÀNH ĐỘNG (CTA)',
    desc: 'Hộp thông điệp nổi bật kèm nút chuyển hướng người dùng',
  },
  custom_html: {
    title: 'KHỐI HTML TÙY BIẾN',
    desc: 'Soạn thảo HTML/CSS cô lập an toàn trong Shadow DOM, hỗ trợ chèn ảnh R2',
  },
};

// ============================================================================
// COMPONENT: QUẢN LÝ KHỐI ĐỘNG TÙY BIẾN (UNIFIED CUSTOM PAGE BLOCKS MANAGER)
// ============================================================================
interface CustomPageBlocksManagerProps {
  blocks: CustomPageBlock[];
  onChange: (blocks: CustomPageBlock[]) => void;
  folder?: string;
}

const CustomPageBlocksManager: React.FC<CustomPageBlocksManagerProps> = ({
  blocks,
  onChange,
  folder = 'custom_pages',
}) => {
  const { showToast } = useStore();
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});

  const toggleExpand = (blockId: string) => {
    setExpandedMap((prev) => ({
      ...prev,
      [blockId]: !prev[blockId],
    }));
  };

  const handleAddBlock = (type: CustomBlockType) => {
    const newId = `blk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newBlock: CustomPageBlock = {
      id: newId,
      type,
      title:
        type === 'image_only'
          ? 'Hình ảnh minh họa'
          : type === 'banner_hero'
            ? 'Banner nổi bật'
            : type === 'rich_text'
              ? 'Đoạn văn bản'
              : type === 'cards_grid'
                ? 'Lưới tính năng'
                : type === 'accordion_faq'
                  ? 'Câu hỏi thường gặp'
                  : type === 'custom_html'
                    ? 'Mã HTML tùy biến'
                    : 'Kêu gọi hành động',
      subtitle: '',
      content: '',
      image_url: '',
      link_url: '',
      caption: '',
      items:
        type === 'cards_grid' || type === 'accordion_faq'
          ? [
              {
                id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                title: type === 'accordion_faq' ? 'Câu hỏi mới?' : 'Mục 1',
                desc:
                  type === 'accordion_faq'
                    ? 'Câu trả lời chi tiết'
                    : 'Mô tả chi tiết mục 1',
                icon: type === 'cards_grid' ? '★' : '',
                link: '',
              },
            ]
          : undefined,
      is_active: true,
      html_content:
        type === 'custom_html'
          ? '<div style="padding: 16px; text-align: center;">\n  <h3>Nội dung HTML tùy biến</h3>\n</div>'
          : undefined,
      container_mode: type === 'custom_html' ? 'boxed' : undefined,
      no_padding: type === 'custom_html' ? false : undefined,
      admin_label: type === 'custom_html' ? 'Khối HTML tùy biến' : undefined,
    };

    onChange([...blocks, newBlock]);
    setExpandedMap((prev) => ({ ...prev, [newId]: true }));
    showToast(`Đã thêm khối [${type}] thành công.`);
  };

  const handleUpdateBlockField = (
    index: number,
    field: keyof CustomPageBlock,
    value: any
  ) => {
    const updated = [...blocks];
    updated[index] = { ...updated[index], [field]: value };
    onChange(updated);
  };

  const handleUpdateBlockFull = (index: number, updatedBlock: CustomPageBlock) => {
    const updated = [...blocks];
    updated[index] = updatedBlock;
    onChange(updated);
  };

  const handleRemoveBlock = (index: number) => {
    const updated = blocks.filter((_, i) => i !== index);
    onChange(updated);
    showToast('Đã xóa khối nội dung.');
  };

  const handleMoveBlock = (index: number, direction: 'up' | 'down') => {
    const newIndex = direction === 'up' ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= blocks.length) return;
    const updated = [...blocks];
    const temp = updated[index];
    updated[index] = updated[newIndex];
    updated[newIndex] = temp;
    onChange(updated);
  };

  return (
    <div className="space-y-3">
      {/* HEADER & THANH CÔNG CỤ THÊM KHỐI MỚI */}
      <div className="bg-gray-50 border border-gray-200 p-3.5 rounded-sm space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-black text-[#e60049] uppercase tracking-wide">
              [TRÌNH DỰNG KHỐI NỘI DUNG (BLOCKS)] - Thêm, sắp xếp và tùy chỉnh các khối hiển thị động của trang
            </div>
          </div>
          <span className="text-[10px] font-bold px-2 py-0.5 bg-white border border-gray-200 text-gray-700 rounded-sm">
            {blocks.length} khối
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => handleAddBlock('image_only')}
            className="px-2.5 py-1 bg-white hover:bg-pink-50 border border-[#e60049] text-[#e60049] text-[11px] font-bold rounded-sm transition cursor-pointer"
          >
            + Khối Ảnh (image_only)
          </button>
          <button
            type="button"
            onClick={() => handleAddBlock('banner_hero')}
            className="px-2.5 py-1 bg-white hover:bg-gray-100 border border-gray-300 text-gray-800 text-[11px] font-bold rounded-sm transition cursor-pointer"
          >
            + Khối Banner Hero
          </button>
          <button
            type="button"
            onClick={() => handleAddBlock('rich_text')}
            className="px-2.5 py-1 bg-white hover:bg-gray-100 border border-gray-300 text-gray-800 text-[11px] font-bold rounded-sm transition cursor-pointer"
          >
            + Khối Văn bản
          </button>
          <button
            type="button"
            onClick={() => handleAddBlock('cards_grid')}
            className="px-2.5 py-1 bg-white hover:bg-gray-100 border border-gray-300 text-gray-800 text-[11px] font-bold rounded-sm transition cursor-pointer"
          >
            + Khối Lưới thẻ
          </button>
          <button
            type="button"
            onClick={() => handleAddBlock('accordion_faq')}
            className="px-2.5 py-1 bg-white hover:bg-gray-100 border border-gray-300 text-gray-800 text-[11px] font-bold rounded-sm transition cursor-pointer"
          >
            + Khối FAQ Accordion
          </button>
          <button
            type="button"
            onClick={() => handleAddBlock('cta_box')}
            className="px-2.5 py-1 bg-white hover:bg-gray-100 border border-gray-300 text-gray-800 text-[11px] font-bold rounded-sm transition cursor-pointer"
          >
            + Khối Kêu gọi CTA
          </button>
          <button
            type="button"
            onClick={() => handleAddBlock('custom_html')}
            className="px-2.5 py-1 bg-white hover:bg-pink-50 border border-[#e60049] text-[#e60049] text-[11px] font-bold rounded-sm transition cursor-pointer"
          >
            + Khối HTML Tùy Biến (custom_html)
          </button>
        </div>
      </div>

      {/* DANH SÁCH CÁC KHỐI ĐÃ TẠO */}
      {blocks.length === 0 ? (
        <div className="py-8 text-center text-xs text-gray-500 bg-gray-50 border border-dashed border-gray-300 rounded-sm">
          Trang chưa có khối nội dung nào. Chọn một loại khối ở thanh công cụ phía trên để bắt đầu dựng trang.
        </div>
      ) : (
        <div className="space-y-2.5">
          {blocks.map((block, bIdx) => {
            const blockKey = block.id || `idx_${bIdx}`;
            const isExpanded = Boolean(expandedMap[blockKey]);
            const blockMeta = BLOCK_TYPE_LABELS[block.type] || {
              title: String(block.type).toUpperCase(),
              desc: '',
            };
            const summaryLabel =
              block.admin_label || block.title || block.caption || 'Chưa đặt tiêu đề';

            return (
              <div
                key={blockKey}
                className="bg-white border border-gray-200 rounded-sm overflow-hidden"
              >
                {/* THANH TIÊU ĐỀ KHỐI HỖ TRỢ ĐÓNG/MỞ VỚI CHEVRON SVG */}
                <div
                  onClick={() => toggleExpand(blockKey)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      toggleExpand(blockKey);
                    }
                  }}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 bg-gray-50/70 hover:bg-gray-100/80 transition cursor-pointer select-none"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-sm bg-pink-100 text-[#e60049] shrink-0">
                      {block.type}
                    </span>
                    <span className="text-xs font-bold text-gray-900 truncate">
                      Khối #{bIdx + 1}: {summaryLabel}
                    </span>
                    {block.is_active === false && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 bg-gray-200 text-gray-600 rounded-sm">
                        Đang ẩn
                      </span>
                    )}
                  </div>

                  <div
                    className="flex items-center gap-2 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <label className="flex items-center gap-1 cursor-pointer text-[10px] text-gray-700 font-bold">
                      <input
                        type="checkbox"
                        checked={block.is_active !== false}
                        onChange={(e) =>
                          handleUpdateBlockField(bIdx, 'is_active', e.target.checked)
                        }
                        className="w-3.5 h-3.5 accent-[#e60049] rounded-sm"
                      />
                      <span>Kích hoạt</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleMoveBlock(bIdx, 'up')}
                      disabled={bIdx === 0}
                      className="px-2 py-0.5 text-[10px] bg-white border border-gray-300 hover:bg-gray-100 disabled:opacity-30 rounded-sm cursor-pointer"
                      title="Di chuyển lên"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveBlock(bIdx, 'down')}
                      disabled={bIdx === blocks.length - 1}
                      className="px-2 py-0.5 text-[10px] bg-white border border-gray-300 hover:bg-gray-100 disabled:opacity-30 rounded-sm cursor-pointer"
                      title="Di chuyển xuống"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveBlock(bIdx)}
                      className="px-2 py-0.5 text-[10px] bg-red-50 border border-red-200 text-red-600 hover:bg-red-100 rounded-sm font-bold cursor-pointer"
                    >
                      Xóa
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleExpand(blockKey)}
                      className="p-1 text-gray-600 hover:text-[#e60049] cursor-pointer"
                      aria-label={isExpanded ? 'Thu gọn khối' : 'Mở rộng khối'}
                    >
                      <svg
                        className={`w-4 h-4 transition-transform duration-200 ${
                          isExpanded ? 'rotate-180' : ''
                        }`}
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M19 9l-7 7-7-7"
                        />
                      </svg>
                    </button>
                  </div>
                </div>

                {/* NỘI DUNG BIÊN TẬP KHỐI */}
                {isExpanded && (
                  <div className="p-3.5 border-t border-gray-200 space-y-3 bg-white">
                    <div className="text-[11px] font-bold text-[#e60049]">
                      [{blockMeta.title}] - {blockMeta.desc}
                    </div>

                    {/* 1. IMAGE_ONLY */}
                    {block.type === 'image_only' && (
                      <div className="space-y-3">
                        <R2ImageUploader
                          label="Hình ảnh hiển thị (Cloudflare R2)"
                          helperText="Định dạng PNG, JPG, WEBP. Tên file 12 chữ số YYMMDDHHmmss. Nhấn nút ✕ góc trên phải để xóa vĩnh viễn trên R2."
                          imageUrl={block.image_url}
                          onUrlChange={(url) =>
                            handleUpdateBlockField(bIdx, 'image_url', url)
                          }
                          folder={folder}
                        />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                              Tiêu đề khối (tùy chọn)
                            </label>
                            <input
                              type="text"
                              value={block.title || ''}
                              onChange={(e) =>
                                handleUpdateBlockField(bIdx, 'title', e.target.value)
                              }
                              className="w-full text-xs border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                              Chú thích hình ảnh (Caption)
                            </label>
                            <input
                              type="text"
                              value={block.caption || ''}
                              onChange={(e) =>
                                handleUpdateBlockField(bIdx, 'caption', e.target.value)
                              }
                              className="w-full text-xs border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                            Liên kết khi bấm vào ảnh (tùy chọn)
                          </label>
                          <input
                            type="text"
                            value={block.link_url || ''}
                            onChange={(e) =>
                              handleUpdateBlockField(bIdx, 'link_url', e.target.value)
                            }
                            className="w-full text-xs border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                            placeholder="/combo-thpt hoặc https://..."
                          />
                        </div>
                      </div>
                    )}

                    {/* 2. BANNER_HERO */}
                    {block.type === 'banner_hero' && (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                              Tiêu đề Banner
                            </label>
                            <input
                              type="text"
                              value={block.title || ''}
                              onChange={(e) =>
                                handleUpdateBlockField(bIdx, 'title', e.target.value)
                              }
                              className="w-full text-xs border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                              Liên kết nút bấm
                            </label>
                            <input
                              type="text"
                              value={block.link_url || ''}
                              onChange={(e) =>
                                handleUpdateBlockField(bIdx, 'link_url', e.target.value)
                              }
                              className="w-full text-xs border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                              placeholder="/high-school"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                            Mô tả phụ
                          </label>
                          <textarea
                            rows={2}
                            value={block.subtitle || ''}
                            onChange={(e) =>
                              handleUpdateBlockField(bIdx, 'subtitle', e.target.value)
                            }
                            className="w-full text-xs border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                          />
                        </div>
                        <R2ImageUploader
                          label="Ảnh nền Banner (tùy chọn)"
                          helperText="Tải ảnh lên R2 làm banner phụ"
                          imageUrl={block.image_url}
                          onUrlChange={(url) =>
                            handleUpdateBlockField(bIdx, 'image_url', url)
                          }
                          folder={folder}
                        />
                      </div>
                    )}

                    {/* 3. RICH_TEXT */}
                    {block.type === 'rich_text' && (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                              Tiêu đề khối
                            </label>
                            <input
                              type="text"
                              value={block.title || ''}
                              onChange={(e) =>
                                handleUpdateBlockField(bIdx, 'title', e.target.value)
                              }
                              className="w-full text-xs border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                              Tiêu đề phụ
                            </label>
                            <input
                              type="text"
                              value={block.subtitle || ''}
                              onChange={(e) =>
                                handleUpdateBlockField(bIdx, 'subtitle', e.target.value)
                              }
                              className="w-full text-xs border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                            Nội dung văn bản
                          </label>
                          <textarea
                            rows={5}
                            value={block.content || ''}
                            onChange={(e) =>
                              handleUpdateBlockField(bIdx, 'content', e.target.value)
                            }
                            className="w-full text-xs border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                            placeholder="Nhập nội dung văn bản..."
                          />
                        </div>
                      </div>
                    )}

                    {/* 4. CARDS_GRID */}
                    {block.type === 'cards_grid' && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                              Tiêu đề lưới thẻ
                            </label>
                            <input
                              type="text"
                              value={block.title || ''}
                              onChange={(e) =>
                                handleUpdateBlockField(bIdx, 'title', e.target.value)
                              }
                              className="w-full text-xs border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                              Mô tả phụ
                            </label>
                            <input
                              type="text"
                              value={block.subtitle || ''}
                              onChange={(e) =>
                                handleUpdateBlockField(bIdx, 'subtitle', e.target.value)
                              }
                              className="w-full text-xs border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                            />
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-gray-600 uppercase">
                              Danh sách thẻ ({(block.items || []).length})
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const newItem: CustomPageBlockItem = {
                                  id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                                  title: 'Thẻ mới',
                                  desc: 'Mô tả ngắn gọn',
                                  icon: '★',
                                  link: '',
                                };
                                handleUpdateBlockField(bIdx, 'items', [
                                  ...(block.items || []),
                                  newItem,
                                ]);
                              }}
                              className="px-2.5 py-1 text-[10px] bg-[#e60049] text-white font-bold rounded-sm cursor-pointer"
                            >
                              + Thêm thẻ
                            </button>
                          </div>

                          {(block.items || []).map((item, itIdx) => (
                            <div
                              key={item.id || itIdx}
                              className="bg-gray-50 border border-gray-200 p-2.5 rounded-sm space-y-1.5"
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-bold text-gray-700">
                                  Thẻ #{itIdx + 1}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const updatedItems = (block.items || []).filter(
                                      (_, i) => i !== itIdx
                                    );
                                    handleUpdateBlockField(bIdx, 'items', updatedItems);
                                  }}
                                  className="text-[10px] text-red-600 font-bold hover:underline cursor-pointer"
                                >
                                  Xóa
                                </button>
                              </div>
                              <div className="grid grid-cols-4 gap-2">
                                <input
                                  type="text"
                                  placeholder="Ký hiệu (★, ✓)"
                                  value={item.icon || ''}
                                  onChange={(e) => {
                                    const updated = [...(block.items || [])];
                                    updated[itIdx] = {
                                      ...updated[itIdx],
                                      icon: e.target.value,
                                    };
                                    handleUpdateBlockField(bIdx, 'items', updated);
                                  }}
                                  className="text-xs border border-gray-300 rounded-sm px-2 py-1 outline-none text-center bg-white"
                                />
                                <input
                                  type="text"
                                  placeholder="Tiêu đề thẻ"
                                  value={item.title}
                                  onChange={(e) => {
                                    const updated = [...(block.items || [])];
                                    updated[itIdx] = {
                                      ...updated[itIdx],
                                      title: e.target.value,
                                    };
                                    handleUpdateBlockField(bIdx, 'items', updated);
                                  }}
                                  className="col-span-3 text-xs border border-gray-300 rounded-sm px-2 py-1 outline-none bg-white"
                                />
                              </div>
                              <textarea
                                rows={2}
                                placeholder="Mô tả thẻ"
                                value={item.desc || ''}
                                onChange={(e) => {
                                  const updated = [...(block.items || [])];
                                  updated[itIdx] = {
                                    ...updated[itIdx],
                                    desc: e.target.value,
                                  };
                                  handleUpdateBlockField(bIdx, 'items', updated);
                                }}
                                className="w-full text-xs border border-gray-300 rounded-sm px-2 py-1 outline-none bg-white"
                              />
                              <input
                                type="text"
                                placeholder="Đường dẫn liên kết (tùy chọn)"
                                value={item.link || ''}
                                onChange={(e) => {
                                  const updated = [...(block.items || [])];
                                  updated[itIdx] = {
                                    ...updated[itIdx],
                                    link: e.target.value,
                                  };
                                  handleUpdateBlockField(bIdx, 'items', updated);
                                }}
                                className="w-full text-xs border border-gray-300 rounded-sm px-2 py-1 outline-none bg-white"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 5. ACCORDION_FAQ */}
                    {block.type === 'accordion_faq' && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                              Tiêu đề khối FAQ
                            </label>
                            <input
                              type="text"
                              value={block.title || ''}
                              onChange={(e) =>
                                handleUpdateBlockField(bIdx, 'title', e.target.value)
                              }
                              className="w-full text-xs border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                              Mô tả phụ
                            </label>
                            <input
                              type="text"
                              value={block.subtitle || ''}
                              onChange={(e) =>
                                handleUpdateBlockField(bIdx, 'subtitle', e.target.value)
                              }
                              className="w-full text-xs border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                            />
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-bold text-gray-600 uppercase">
                              Danh sách câu hỏi ({(block.items || []).length})
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const newItem: CustomPageBlockItem = {
                                  id: `faq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                                  title: 'Câu hỏi mới?',
                                  desc: 'Câu trả lời chi tiết',
                                };
                                handleUpdateBlockField(bIdx, 'items', [
                                  ...(block.items || []),
                                  newItem,
                                ]);
                              }}
                              className="px-2.5 py-1 text-[10px] bg-[#e60049] text-white font-bold rounded-sm cursor-pointer"
                            >
                              + Thêm câu hỏi
                            </button>
                          </div>

                          {(block.items || []).map((item, itIdx) => (
                            <div
                              key={item.id || itIdx}
                              className="bg-gray-50 border border-gray-200 p-2.5 rounded-sm space-y-1.5"
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-bold text-gray-700">
                                  Mục #{itIdx + 1}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const updatedItems = (block.items || []).filter(
                                      (_, i) => i !== itIdx
                                    );
                                    handleUpdateBlockField(bIdx, 'items', updatedItems);
                                  }}
                                  className="text-[10px] text-red-600 font-bold hover:underline cursor-pointer"
                                >
                                  Xóa
                                </button>
                              </div>
                              <input
                                type="text"
                                placeholder="Câu hỏi?"
                                value={item.title}
                                onChange={(e) => {
                                  const updated = [...(block.items || [])];
                                  updated[itIdx] = {
                                    ...updated[itIdx],
                                    title: e.target.value,
                                  };
                                  handleUpdateBlockField(bIdx, 'items', updated);
                                }}
                                className="w-full text-xs border border-gray-300 rounded-sm px-2 py-1 outline-none bg-white"
                              />
                              <textarea
                                rows={2}
                                placeholder="Câu trả lời"
                                value={item.desc || ''}
                                onChange={(e) => {
                                  const updated = [...(block.items || [])];
                                  updated[itIdx] = {
                                    ...updated[itIdx],
                                    desc: e.target.value,
                                  };
                                  handleUpdateBlockField(bIdx, 'items', updated);
                                }}
                                className="w-full text-xs border border-gray-300 rounded-sm px-2 py-1 outline-none bg-white"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 6. CTA_BOX */}
                    {block.type === 'cta_box' && (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                              Tiêu đề CTA
                            </label>
                            <input
                              type="text"
                              value={block.title || ''}
                              onChange={(e) =>
                                handleUpdateBlockField(bIdx, 'title', e.target.value)
                              }
                              className="w-full text-xs border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                              Liên kết nút hành động
                            </label>
                            <input
                              type="text"
                              value={block.link_url || ''}
                              onChange={(e) =>
                                handleUpdateBlockField(bIdx, 'link_url', e.target.value)
                              }
                              className="w-full text-xs border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                              placeholder="/combo-thpt"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-gray-600 mb-0.5">
                            Thông điệp phụ
                          </label>
                          <textarea
                            rows={2}
                            value={block.subtitle || ''}
                            onChange={(e) =>
                              handleUpdateBlockField(bIdx, 'subtitle', e.target.value)
                            }
                            className="w-full text-xs border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                          />
                        </div>
                      </div>
                    )}

                    {/* 7. CUSTOM_HTML */}
                    {block.type === 'custom_html' && (
                      <CustomHtmlBlockEditor
                        config={{
                          html_content: block.html_content || '',
                          container_mode: block.container_mode || 'boxed',
                          no_padding: block.no_padding,
                          admin_label: block.admin_label || block.title,
                        }}
                        onChange={(newCfg) => {
                          handleUpdateBlockFull(bIdx, {
                            ...block,
                            html_content: newCfg.html_content,
                            container_mode: newCfg.container_mode,
                            no_padding: newCfg.no_padding,
                            admin_label: newCfg.admin_label,
                            title: newCfg.admin_label || block.title,
                          });
                        }}
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// COMPONENT CHÍNH: ADMIN UTILITY PAGES CMS (100% ĐỘNG TỪ DB + 1 TAB TẠO MỚI)
// ============================================================================
export const AdminUtilityPagesCms: React.FC = () => {
  const {
    adminUtilityPages,
    refreshAdminUtilityPages,
    createUtilityPage,
    updateUtilityPage,
    deleteUtilityPage,
    showToast,
  } = useStore();

  const [isLoadingPages, setIsLoadingPages] = useState<boolean>(true);
  const [activeTabId, setActiveTabId] = useState<string | 'create_new'>('create_new');
  const [draftsById, setDraftsById] = useState<Record<string, CustomPageItem>>({});
  const [newPageDraft, setNewPageDraft] = useState<CustomPageItem>(() =>
    createBlankPageDraft(1)
  );
  const [aliasesInputById, setAliasesInputById] = useState<Record<string, string>>({});
  const [slugEditedInCreate, setSlugEditedInCreate] = useState<boolean>(false);

  const [showLivePreview, setShowLivePreview] = useState<boolean>(false);
  const [previewViewport, setPreviewViewport] = useState<
    'desktop' | 'tablet' | 'mobile'
  >('desktop');

  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);

  // Tải toàn bộ trang từ DB khi vào CMS
  useEffect(() => {
    let mounted = true;
    setIsLoadingPages(true);
    setAdminError(null);
    refreshAdminUtilityPages()
      .then((loaded) => {
        if (!mounted) return;
        if (loaded.length > 0) {
          setActiveTabId((prev) =>
            prev !== 'create_new' && loaded.some((p) => p.id === prev)
              ? prev
              : loaded[0].id
          );
        } else {
          setActiveTabId('create_new');
        }
        setNewPageDraft((prev) => ({
          ...prev,
          sort_order: loaded.length + 1,
        }));
      })
      .catch((err) => {
        if (!mounted) return;
        const msg = getClientErrorMessage(err, true);
        setAdminError(msg);
        showToast(msg);
      })
      .finally(() => {
        if (mounted) setIsLoadingPages(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  // Đồng bộ activeTabId khi danh sách DB thay đổi (ví dụ sau xóa trang)
  useEffect(() => {
    if (isLoadingPages) return;
    if (activeTabId !== 'create_new') {
      const stillExists = adminUtilityPages.some((p) => p.id === activeTabId);
      if (!stillExists) {
        setActiveTabId(adminUtilityPages[0]?.id || 'create_new');
      }
    }
  }, [adminUtilityPages, activeTabId, isLoadingPages]);

  const currentExistingPage = useMemo(() => {
    if (activeTabId === 'create_new') return null;
    return adminUtilityPages.find((p) => p.id === activeTabId) || null;
  }, [adminUtilityPages, activeTabId]);

  const activeDraft: CustomPageItem = useMemo(() => {
    if (activeTabId === 'create_new' || !currentExistingPage) {
      return newPageDraft;
    }
    return draftsById[currentExistingPage.id] || currentExistingPage;
  }, [activeTabId, currentExistingPage, draftsById, newPageDraft]);

  const activeAliasesText = useMemo(() => {
    const key = activeTabId === 'create_new' ? 'create_new' : activeDraft.id;
    if (aliasesInputById[key] !== undefined) {
      return aliasesInputById[key];
    }
    return Array.isArray(activeDraft.aliases) ? activeDraft.aliases.join(', ') : '';
  }, [activeTabId, activeDraft, aliasesInputById]);

  const dirtyPageIds = useMemo(() => Object.keys(draftsById), [draftsById]);

  const updateCurrentDraft = (updater: (prev: CustomPageItem) => CustomPageItem) => {
    setAdminError(null);
    if (activeTabId === 'create_new' || !currentExistingPage) {
      setNewPageDraft((prev) => updater(prev));
      return;
    }
    setDraftsById((prev) => {
      const base = prev[currentExistingPage.id] || currentExistingPage;
      return {
        ...prev,
        [currentExistingPage.id]: updater(base),
      };
    });
  };

  const handleSelectExistingTab = (pageId: string) => {
    setConfirmDeleteId(null);
    setAdminError(null);
    setActiveTabId(pageId);
  };

  const handleSelectCreateTab = () => {
    setConfirmDeleteId(null);
    setAdminError(null);
    setActiveTabId('create_new');
  };

  const handleAliasesChange = (rawText: string) => {
    const key = activeTabId === 'create_new' ? 'create_new' : activeDraft.id;
    setAliasesInputById((prev) => ({ ...prev, [key]: rawText }));
    const parsedAliases = parseStrictAliasesInput(rawText);
    updateCurrentDraft((prev) => ({
      ...prev,
      aliases: parsedAliases,
    }));
  };

  const handleSaveCurrentTab = async () => {
    setAdminError(null);
    setIsSaving(true);
    try {
      if (activeTabId === 'create_new' || !currentExistingPage) {
        const normalizedSlug = normalizeStrictSlugInput(newPageDraft.slug);
        if (!STRICT_SLUG_REGEX.test(normalizedSlug)) {
          throw new Error(
            'Slug không hợp lệ. Chỉ cho phép chữ thường không dấu (a-z), chữ số (0-9) và dấu gạch ngang (-) ở giữa.'
          );
        }
        const validatedAliases = validateAliasesTokens(
          newPageDraft.aliases,
          aliasesInputById.create_new
        );
        const created = await createUtilityPage({
          title: newPageDraft.title,
          slug: normalizedSlug,
          aliases: validatedAliases,
          meta_description: newPageDraft.meta_description || '',
          is_active: newPageDraft.is_active !== false,
          blocks: newPageDraft.blocks || [],
          sort_order: newPageDraft.sort_order ?? adminUtilityPages.length + 1,
        });
        setNewPageDraft(createBlankPageDraft(adminUtilityPages.length + 2));
        setSlugEditedInCreate(false);
        setAliasesInputById((prev) => {
          const next = { ...prev };
          delete next.create_new;
          return next;
        });
        setActiveTabId(created.id);
        showToast(`Đã tạo trang "${created.title}" (/${created.slug}) thành công.`);
      } else {
        const toSave = draftsById[currentExistingPage.id] || currentExistingPage;
        const normalizedSlug = normalizeStrictSlugInput(toSave.slug);
        if (!STRICT_SLUG_REGEX.test(normalizedSlug)) {
          throw new Error(
            'Slug không hợp lệ. Chỉ cho phép chữ thường không dấu (a-z), chữ số (0-9) và dấu gạch ngang (-) ở giữa.'
          );
        }
        const validatedAliases = validateAliasesTokens(
          toSave.aliases,
          aliasesInputById[currentExistingPage.id]
        );
        const updated = await updateUtilityPage(currentExistingPage.id, {
          title: toSave.title,
          slug: normalizedSlug,
          aliases: validatedAliases,
          meta_description: toSave.meta_description || '',
          is_active: toSave.is_active !== false,
          blocks: toSave.blocks || [],
          sort_order: toSave.sort_order ?? 0,
        });
        setDraftsById((prev) => {
          const next = { ...prev };
          delete next[currentExistingPage.id];
          return next;
        });
        setAliasesInputById((prev) => {
          const next = { ...prev };
          delete next[currentExistingPage.id];
          return next;
        });
        showToast(`Đã lưu trang "${updated.title}" (/${updated.slug}) thành công.`);
      }
    } catch (err: any) {
      const msg = getClientErrorMessage(err, true);
      setAdminError(msg);
      showToast(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveAll = async () => {
    setAdminError(null);
    setIsSaving(true);
    try {
      let savedCount = 0;

      for (const pageId of dirtyPageIds) {
        const draft = draftsById[pageId];
        if (!draft) continue;
        const normalizedSlug = normalizeStrictSlugInput(draft.slug);
        if (!STRICT_SLUG_REGEX.test(normalizedSlug)) {
          throw new Error(
            `Slug trang "${draft.title || draft.slug || pageId}" không hợp lệ. Chỉ cho phép chữ thường không dấu (a-z), chữ số (0-9) và dấu gạch ngang (-) ở giữa.`
          );
        }
        const validatedAliases = validateAliasesTokens(
          draft.aliases,
          aliasesInputById[pageId]
        );
        await updateUtilityPage(pageId, {
          title: draft.title,
          slug: normalizedSlug,
          aliases: validatedAliases,
          meta_description: draft.meta_description || '',
          is_active: draft.is_active !== false,
          blocks: draft.blocks || [],
          sort_order: draft.sort_order ?? 0,
        });
        setDraftsById((prev) => {
          const next = { ...prev };
          delete next[pageId];
          return next;
        });
        setAliasesInputById((prev) => {
          const next = { ...prev };
          delete next[pageId];
          return next;
        });
        savedCount += 1;
      }

      if (
        activeTabId === 'create_new' &&
        (newPageDraft.title.trim() || newPageDraft.slug.trim())
      ) {
        const normalizedSlug = normalizeStrictSlugInput(newPageDraft.slug);
        if (!STRICT_SLUG_REGEX.test(normalizedSlug)) {
          throw new Error(
            'Slug trang mới không hợp lệ. Chỉ cho phép chữ thường không dấu (a-z), chữ số (0-9) và dấu gạch ngang (-) ở giữa.'
          );
        }
        const validatedAliases = validateAliasesTokens(
          newPageDraft.aliases,
          aliasesInputById.create_new
        );
        const created = await createUtilityPage({
          title: newPageDraft.title,
          slug: normalizedSlug,
          aliases: validatedAliases,
          meta_description: newPageDraft.meta_description || '',
          is_active: newPageDraft.is_active !== false,
          blocks: newPageDraft.blocks || [],
          sort_order: newPageDraft.sort_order ?? adminUtilityPages.length + 1,
        });
        setNewPageDraft(createBlankPageDraft(adminUtilityPages.length + 2));
        setSlugEditedInCreate(false);
        setAliasesInputById((prev) => {
          const next = { ...prev };
          delete next.create_new;
          return next;
        });
        setActiveTabId(created.id);
        savedCount += 1;
      }

      if (savedCount === 0) {
        await handleSaveCurrentTab();
        return;
      }
      showToast(`Đã lưu đồng bộ ${savedCount} trang lên cơ sở dữ liệu thành công.`);
    } catch (err: any) {
      const msg = getClientErrorMessage(err, true);
      setAdminError(msg);
      showToast(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDeletePage = async (pageId: string) => {
    setAdminError(null);
    setIsDeleting(true);
    try {
      const target = adminUtilityPages.find((p) => p.id === pageId);
      await deleteUtilityPage(pageId);
      setDraftsById((prev) => {
        const next = { ...prev };
        delete next[pageId];
        return next;
      });
      setAliasesInputById((prev) => {
        const next = { ...prev };
        delete next[pageId];
        return next;
      });
      setConfirmDeleteId(null);

      const remaining = adminUtilityPages.filter((p) => p.id !== pageId);
      setActiveTabId(remaining[0]?.id || 'create_new');
      showToast(
        `Đã xóa trang "${target?.title || pageId}" khỏi cơ sở dữ liệu.`
      );
    } catch (err: any) {
      const msg = getClientErrorMessage(err, true);
      setAdminError(msg);
      showToast(msg);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* HEADER CHÍNH CHUẨN [TITLE KHỐI] - [MÔ TẢ] */}
      <div className="bg-white border border-gray-200 p-4 rounded-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-black text-[#e60049] uppercase tracking-wide">
            [TRÌNH QUẢN TRỊ UTILITY PAGES &amp; LIVE PREVIEW CMS] - Quản lý động toàn bộ trang tiện ích &amp; chính sách theo khối (Blocks)
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Mỗi trang được lưu trữ độc lập trong cơ sở dữ liệu, dùng chung trình dựng khối thống nhất và xem trước trực tiếp theo thời gian thực.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowLivePreview(!showLivePreview)}
            className={`px-3 py-1.5 text-xs font-bold rounded-sm border transition cursor-pointer ${
              showLivePreview
                ? 'bg-emerald-50 border-emerald-500 text-emerald-700'
                : 'bg-gray-50 border-gray-300 text-gray-700 hover:bg-gray-100'
            }`}
          >
            {showLivePreview ? 'Đang BẬT Live Preview' : 'Đang TẮT Live Preview'}
          </button>

          <button
            type="button"
            onClick={handleSaveCurrentTab}
            disabled={isSaving || isLoadingPages}
            className="px-3.5 py-1.5 bg-gray-900 hover:bg-black text-white text-xs font-bold rounded-sm transition disabled:opacity-50 cursor-pointer"
          >
            {isSaving
              ? 'Đang lưu...'
              : activeTabId === 'create_new'
                ? 'Tạo trang & Lưu'
                : 'Lưu trang này'}
          </button>

          <button
            type="button"
            onClick={handleSaveAll}
            disabled={isSaving || isLoadingPages}
            className="px-4 py-1.5 bg-[#e60049] hover:bg-[#cc0041] text-white text-xs font-bold rounded-sm transition disabled:opacity-50 cursor-pointer"
          >
            Lưu tất cả{dirtyPageIds.length > 0 ? ` (${dirtyPageIds.length})` : ''}
          </button>
        </div>
      </div>

      {/* THÔNG BÁO LỖI CHI TIẾT TẠI /ADMIN (GEMINI.MD §4) */}
      {adminError && (
        <div className="bg-red-50 border border-red-300 text-red-800 px-4 py-3 rounded-sm text-xs flex items-start justify-between gap-3">
          <div className="font-mono break-all">
            <strong>Lỗi quản trị:</strong> {adminError}
          </div>
          <button
            type="button"
            onClick={() => setAdminError(null)}
            className="text-red-600 font-bold hover:underline shrink-0 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* THANH TAB NGANG ĐỘNG THEO DB + ĐÚNG 1 TAB TẠO MỚI */}
      <div className="bg-white border border-gray-200 p-2 rounded-sm flex items-center gap-1.5 overflow-x-auto">
        {isLoadingPages ? (
          <span className="px-3 py-1.5 text-xs text-gray-500">
            Đang tải danh sách trang từ cơ sở dữ liệu...
          </span>
        ) : (
          <>
            {adminUtilityPages.map((page) => {
              const draft = draftsById[page.id];
              const displayTitle = (draft?.title ?? page.title) || page.slug;
              const isActiveTab = activeTabId === page.id;
              const isPageVisible = (draft?.is_active ?? page.is_active) !== false;
              const isDirty = Boolean(draft);

              return (
                <button
                  key={page.id}
                  type="button"
                  onClick={() => handleSelectExistingTab(page.id)}
                  className={`px-3 py-1.5 text-xs font-bold rounded-sm whitespace-nowrap transition flex items-center gap-1.5 border cursor-pointer ${
                    isActiveTab
                      ? 'bg-[#e60049] text-white border-[#e60049]'
                      : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                  }`}
                >
                  <span>{displayTitle}</span>
                  {!isPageVisible && (
                    <span
                      className={`text-[9px] px-1 py-0.2 rounded-sm uppercase ${
                        isActiveTab
                          ? 'bg-white/20 text-white'
                          : 'bg-gray-200 text-gray-600'
                      }`}
                    >
                      Ẩn
                    </span>
                  )}
                  {isDirty && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isActiveTab ? 'bg-yellow-200' : 'bg-[#e60049]'
                      }`}
                      title="Có thay đổi chưa lưu"
                    />
                  )}
                </button>
              );
            })}

            {/* ĐÚNG 1 TAB TẠO MỚI */}
            <button
              type="button"
              onClick={handleSelectCreateTab}
              className={`px-3 py-1.5 text-xs font-bold rounded-sm whitespace-nowrap transition border cursor-pointer ${
                activeTabId === 'create_new'
                  ? 'bg-gray-900 text-white border-gray-900'
                  : 'bg-pink-50 text-[#e60049] border-pink-200 hover:bg-pink-100'
              }`}
            >
              + Tạo trang mới
            </button>
          </>
        )}
      </div>

      {/* GIAO DIỆN CHIA ĐÔI (BIÊN TẬP THỐNG NHẤT + LIVE PREVIEW) */}
      <div
        className={`grid gap-4 ${
          showLivePreview ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'
        }`}
      >
        {/* CỘT TRÁI: TRÌNH BIÊN TẬP METADATA & BLOCKS THỐNG NHẤT */}
        <div className="bg-white border border-gray-200 p-4 rounded-sm space-y-4">
          {/* TIÊU ĐỀ KHỐI TRANG HIỆN TẠI */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-3">
            <div>
              <div className="text-xs font-black text-[#e60049] uppercase tracking-wide">
                {activeTabId === 'create_new'
                  ? '[TẠO TRANG TÙY BIẾN MỚI] - Thiết lập thông tin định tuyến và các khối nội dung mới'
                  : `[${(activeDraft.title || activeDraft.slug).toUpperCase()}] - Chỉnh sửa thông tin trang và các khối nội dung động (/${activeDraft.slug})`}
              </div>
            </div>

            {activeTabId !== 'create_new' && currentExistingPage && (
              <div className="flex items-center gap-2">
                {confirmDeleteId === currentExistingPage.id ? (
                  <div className="flex items-center gap-1.5 bg-red-50 border border-red-200 px-2.5 py-1 rounded-sm">
                    <span className="text-[11px] font-bold text-red-700">
                      Xác nhận xóa trang này?
                    </span>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => handleConfirmDeletePage(currentExistingPage.id)}
                      className="px-2 py-0.5 bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold rounded-sm cursor-pointer disabled:opacity-50"
                    >
                      {isDeleting ? 'Đang xóa...' : 'Xóa vĩnh viễn'}
                    </button>
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2 py-0.5 bg-white border border-gray-300 text-gray-700 text-[11px] font-bold rounded-sm cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(currentExistingPage.id)}
                    className="px-2.5 py-1 text-[11px] font-bold text-red-600 bg-red-50 hover:bg-red-100 border border-red-200 rounded-sm cursor-pointer"
                  >
                    Xóa trang này
                  </button>
                )}
              </div>
            )}
          </div>

          {/* THÔNG TIN METADATA ĐỒNG NHẤT */}
          <div className="bg-gray-50 border border-gray-200 p-3.5 rounded-sm space-y-3">
            <div className="text-[11px] font-black text-gray-800 uppercase">
              [THÔNG TIN CẤU HÌNH TRANG] - Tiêu đề hiển thị, đường dẫn slug công khai và trạng thái
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Tiêu đề trang (H1) <span className="text-[#e60049]">*</span>
                </label>
                <input
                  type="text"
                  value={activeDraft.title}
                  onChange={(e) => {
                    const nextTitle = e.target.value;
                    updateCurrentDraft((prev) => ({
                      ...prev,
                      title: nextTitle,
                      slug:
                        activeTabId === 'create_new' && !slugEditedInCreate
                          ? toAsciiSlug(nextTitle)
                          : prev.slug,
                    }));
                  }}
                  className="w-full text-xs border border-gray-300 rounded-sm px-3 py-1.5 bg-white outline-none focus:border-[#e60049]"
                  placeholder="Ví dụ: Chính sách bảo mật"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  URL Slug công khai (/{activeDraft.slug || 'duong-dan'}) <span className="text-[#e60049]">*</span>
                </label>
                <input
                  type="text"
                  value={activeDraft.slug}
                  onChange={(e) => {
                    if (activeTabId === 'create_new') {
                      setSlugEditedInCreate(true);
                    }
                    const clean = e.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9-]+/g, '-');
                    updateCurrentDraft((prev) => ({
                      ...prev,
                      slug: clean,
                    }));
                  }}
                  onBlur={() => {
                    const normalized = normalizeStrictSlugInput(activeDraft.slug);
                    if (normalized !== activeDraft.slug) {
                      updateCurrentDraft((prev) => ({
                        ...prev,
                        slug: normalized,
                      }));
                    }
                  }}
                  className="w-full text-xs border border-gray-300 rounded-sm px-3 py-1.5 bg-white outline-none focus:border-[#e60049] font-mono"
                  placeholder="chinh-sach-bao-mat"
                />
                {activeDraft.slug && (
                  <p
                    className={`text-[10px] mt-1 font-mono ${
                      STRICT_SLUG_REGEX.test(activeDraft.slug)
                        ? 'text-gray-500'
                        : 'text-red-600 font-bold'
                    }`}
                  >
                    {STRICT_SLUG_REGEX.test(activeDraft.slug)
                      ? `Đường dẫn: /${activeDraft.slug} hoặc /p/${activeDraft.slug}`
                      : 'Slug không hợp lệ: không được bắt đầu/kết thúc bằng dấu "-" hoặc chứa "--" liên tiếp.'}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Slug phụ / Aliases (tùy chọn, cách nhau dấu phẩy)
                </label>
                <input
                  type="text"
                  value={activeAliasesText}
                  onChange={(e) => handleAliasesChange(e.target.value)}
                  className="w-full text-xs border border-gray-300 rounded-sm px-3 py-1.5 bg-white outline-none focus:border-[#e60049] font-mono"
                  placeholder="Để trống hoặc nhập các slug phụ, ví dụ: chinh-sach-bao-mat"
                />
                {activeAliasesText.trim() &&
                  activeAliasesText
                    .split(',')
                    .some(
                      (token) =>
                        token.trim().length > 0 &&
                        !STRICT_SLUG_REGEX.test(normalizeStrictSlugInput(token))
                    ) && (
                    <p className="text-[10px] mt-1 font-mono text-red-600 font-bold">
                      Slug phụ không hợp lệ: chỉ cho phép chữ thường (a-z), số (0-9) và dấu "-" ở giữa.
                    </p>
                  )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Thứ tự hiển thị
                </label>
                <input
                  type="number"
                  value={activeDraft.sort_order ?? 0}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    updateCurrentDraft((prev) => ({
                      ...prev,
                      sort_order: Number.isFinite(num) ? Math.round(num) : 0,
                    }));
                  }}
                  className="w-full text-xs border border-gray-300 rounded-sm px-3 py-1.5 bg-white outline-none focus:border-[#e60049]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-gray-700 mb-1">
                Mô tả tóm tắt / SEO Meta Description
              </label>
              <textarea
                rows={2}
                value={activeDraft.meta_description || ''}
                onChange={(e) =>
                  updateCurrentDraft((prev) => ({
                    ...prev,
                    meta_description: e.target.value,
                  }))
                }
                className="w-full text-xs border border-gray-300 rounded-sm px-3 py-1.5 bg-white outline-none focus:border-[#e60049]"
                placeholder="Mô tả ngắn gọn nội dung của trang..."
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 text-xs font-bold text-gray-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={activeDraft.is_active !== false}
                  onChange={(e) =>
                    updateCurrentDraft((prev) => ({
                      ...prev,
                      is_active: e.target.checked,
                    }))
                  }
                  className="w-4 h-4 accent-[#e60049] rounded-sm"
                />
                <span>Công khai trang (Cho phép khách truy cập qua đường dẫn công khai)</span>
              </label>
            </div>
          </div>

          {/* TRÌNH QUẢN LÝ KHỐI ĐỘNG THỐNG NHẤT */}
          <CustomPageBlocksManager
            blocks={activeDraft.blocks || []}
            onChange={(nextBlocks) =>
              updateCurrentDraft((prev) => ({
                ...prev,
                blocks: nextBlocks,
              }))
            }
            folder="custom_pages"
          />
        </div>

        {/* CỘT PHẢI: LIVE PREVIEW TRỰC TIẾP */}
        {showLivePreview && (
          <div className="bg-gray-100 border border-gray-300 rounded-sm flex flex-col overflow-hidden sticky top-4 max-h-[85vh]">
            <div className="bg-gray-900 text-white px-3.5 py-2.5 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wide">
                  [LIVE PREVIEW] - Xem trước giao diện hiển thị thực tế
                </span>
              </div>

              <div className="flex items-center gap-1 bg-gray-800 p-0.5 rounded-sm">
                <button
                  type="button"
                  onClick={() => setPreviewViewport('desktop')}
                  className={`px-2 py-0.5 text-[10px] font-bold rounded-sm transition cursor-pointer ${
                    previewViewport === 'desktop'
                      ? 'bg-[#e60049] text-white'
                      : 'text-gray-300 hover:text-white'
                  }`}
                >
                  Desktop
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport('tablet')}
                  className={`px-2 py-0.5 text-[10px] font-bold rounded-sm transition cursor-pointer ${
                    previewViewport === 'tablet'
                      ? 'bg-[#e60049] text-white'
                      : 'text-gray-300 hover:text-white'
                  }`}
                >
                  Tablet (768px)
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport('mobile')}
                  className={`px-2 py-0.5 text-[10px] font-bold rounded-sm transition cursor-pointer ${
                    previewViewport === 'mobile'
                      ? 'bg-[#e60049] text-white'
                      : 'text-gray-300 hover:text-white'
                  }`}
                >
                  Mobile (375px)
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 bg-gray-200/70 flex justify-center items-start">
              <div
                className="bg-white border border-gray-200 transition-all duration-300 overflow-x-hidden min-h-[420px]"
                style={{
                  width:
                    previewViewport === 'desktop'
                      ? '100%'
                      : previewViewport === 'tablet'
                        ? '768px'
                        : '375px',
                  maxWidth: '100%',
                }}
              >
                <CustomPageRenderer page={activeDraft} />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
