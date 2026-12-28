import React, { useEffect, useMemo, useState } from 'react';
import { apiClient } from '../../../api/client';
import {
  CategoryItem,
  CategorySectionBlockConfig,
  ComboPackagesBlockConfig,
  HomepageCategoriesGridConfig,
  HomepageCategoryTile,
  HomepageSectionGroup,
  HomepageSectionGroupsConfig,
  HomepageSectionItem,
  Product,
  RelatedProductsBlockConfig,
  UniversalPageContext,
} from '../../../types';
import { seoService } from '../../../seo/seoService';
import { buildProductUrl } from '../../../utils/urlHelper';
import { NumericInput } from '../../common/NumericInput';
import { R2ImageUploader } from '../../media/R2ImageUploader';
import { ReorderableProductSelector } from '../../product/ReorderableProductSelector';
import { UniversalBlockEditorProps } from './editorTypes';

// =========================================================================
// CategoriesGridBlockEditor: Trình soạn thảo Lưới Danh Mục Trang Chủ
// =========================================================================
const CORE_HUB_PAGES = [
  { name: 'Flashcard', slug: 'flashcard', to: '/flashcard', isCore: true },
  { name: 'Combo THPT', slug: 'combo-thpt', to: '/combo-thpt', isCore: true },
];

const CategoriesGridBlockEditor: React.FC<{
  gridCfg: HomepageCategoriesGridConfig;
  onUpdateConfig: (partial: any) => void;
  allCategories?: CategoryItem[];
  context?: UniversalPageContext;
}> = ({ gridCfg, onUpdateConfig, allCategories = [], context }) => {
  const items = Array.isArray(gridCfg.items) ? gridCfg.items : [];

  const initialCategories =
    allCategories && allCategories.length > 0
      ? allCategories
      : context?.allCategories && context.allCategories.length > 0
      ? context.allCategories
      : [];

  const [categoriesList, setCategoriesList] = useState<CategoryItem[]>(initialCategories);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [categorySearchTerm, setCategorySearchTerm] = useState('');

  // Đồng bộ khi props allCategories hoặc context cập nhật
  useEffect(() => {
    if (allCategories && allCategories.length > 0) setCategoriesList(allCategories);
    else if (context?.allCategories && context.allCategories.length > 0) setCategoriesList(context.allCategories);
  }, [allCategories, context?.allCategories]);

  // Fallback nạp từ API getCatalogInit nếu danh mục rỗng
  useEffect(() => {
    if (categoriesList.length === 0) {
      apiClient
        .getCatalogInit()
        .then((res) => {
          if (Array.isArray(res?.categories) && res.categories.length > 0) setCategoriesList(res.categories);
        })
        .catch((err) => console.warn('Lỗi tải danh mục cho bộ chọn CategoriesGrid:', err));
    }
  }, [categoriesList.length]);

  // Tổng hợp danh sách Trang Cấp 1 (CSDL categories + Hub cốt lõi, deduplicate theo slug)
  const availableLevel1Pages = useMemo(() => {
    const list: { id: string; name: string; slug: string; to: string; isCore?: boolean }[] = [];
    const seen = new Set<string>();

    categoriesList.forEach((c) => {
      const slug = (c.slug || '').trim().replace(/^\/+/, '');
      if (!slug || seen.has(slug)) return;
      seen.add(slug);
      list.push({ id: c.id || `cat_${slug}`, name: c.name || slug, slug, to: `/${slug}`, isCore: false });
    });

    CORE_HUB_PAGES.forEach((hub) => {
      const slug = hub.slug.trim().replace(/^\/+/, '');
      if (!seen.has(slug)) {
        seen.add(slug);
        list.push({ id: `hub_${slug}`, name: hub.name, slug, to: hub.to, isCore: true });
      }
    });

    return list;
  }, [categoriesList]);

  // Lọc tìm kiếm theo tên hoặc slug hoặc to
  const filteredLevel1Pages = useMemo(() => {
    if (!categorySearchTerm.trim()) return availableLevel1Pages;
    const term = categorySearchTerm.toLowerCase().trim();
    return availableLevel1Pages.filter(
      (p) =>
        p.name.toLowerCase().includes(term) ||
        p.slug.toLowerCase().includes(term) ||
        p.to.toLowerCase().includes(term)
    );
  }, [availableLevel1Pages, categorySearchTerm]);

  const moveItem = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= items.length) return;
    const next = [...items];
    const temp = next[index];
    next[index] = next[targetIndex];
    next[targetIndex] = temp;
    onUpdateConfig({ items: next });
  };

  const deleteItem = (index: number) => {
    const itemToDelete = items[index];
    if (itemToDelete?.image_url) {
      apiClient.deleteR2File(itemToDelete.image_url).catch(() => {});
    }
    onUpdateConfig({ items: items.filter((_, i) => i !== index) });
  };

  const addCategoryManual = () => {
    const newItem: HomepageCategoryTile = {
      id: `cat_${Date.now()}`,
      category_slug: '',
      label: 'Danh mục mới',
      icon_code: '',
      image_url: '',
      to: '',
      is_active: true,
    };
    onUpdateConfig({ items: [...items, newItem] });
  };

  const handleAddFromLevel1 = (cat: { name: string; slug: string; to: string }) => {
    const newItem: HomepageCategoryTile = {
      id: `cat_${Date.now()}_${cat.slug}`,
      category_slug: cat.slug,
      label: cat.name,
      icon_code: cat.slug,
      image_url: '',
      to: cat.to,
      is_active: true,
    };
    onUpdateConfig({ items: [...items, newItem] });
    setIsPickerOpen(false);
    setCategorySearchTerm('');
  };

  return (
    <div className="space-y-4">
      <div>
        <label className="block font-bold text-gray-700 mb-1">Tiêu đề lưới danh mục</label>
        <input
          type="text"
          value={gridCfg.title || ''}
          onChange={(e) => onUpdateConfig({ title: e.target.value })}
          className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
          placeholder="Danh mục sản phẩm"
        />
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-gray-800">
            Các ô danh mục hiển thị ({items.length} ô):
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setIsPickerOpen(!isPickerOpen);
                setCategorySearchTerm('');
              }}
              className="text-[11px] font-bold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 px-3 py-1 rounded cursor-pointer transition shadow-2xs"
            >
              {isPickerOpen ? '✕ Đóng bộ chọn' : '📂 + Thêm từ Trang Cấp 1 có sẵn'}
            </button>
            <button
              type="button"
              onClick={addCategoryManual}
              className="text-[11px] font-bold text-[#e60049] bg-white hover:bg-pink-50 border border-pink-200 px-3 py-1 rounded cursor-pointer shadow-2xs transition"
            >
              ✏️ + Thêm ô danh mục thủ công
            </button>
          </div>
        </div>

        {/* Collapsible Drawer/Panel: Chọn Trang Cấp 1 có sẵn */}
        {isPickerOpen && (
          <div className="border border-purple-300 bg-purple-50/40 rounded-lg p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-purple-900 uppercase">
                Chọn Trang Cấp 1 để thêm nhanh vào Lưới Danh Mục:
              </span>
              <button
                type="button"
                onClick={() => setIsPickerOpen(false)}
                className="text-gray-500 hover:text-gray-700 font-bold text-xs cursor-pointer"
              >✕ Đóng</button>
            </div>
            <input
              type="text"
              value={categorySearchTerm}
              onChange={(e) => setCategorySearchTerm(e.target.value)}
              placeholder="Gõ tìm kiếm tên danh mục hoặc slug..."
              className="w-full border border-purple-300 rounded px-2.5 py-1.5 bg-white text-xs focus:border-purple-600 focus:outline-hidden"
              autoFocus
            />
            <div className="max-h-60 overflow-y-auto space-y-1 divide-y divide-purple-100 bg-white rounded border border-purple-200 p-2">
              {filteredLevel1Pages.length === 0 ? (
                <div className="text-center py-4 text-xs text-gray-500">
                  Không tìm thấy Trang Cấp 1 nào phù hợp với từ khóa.
                </div>
              ) : (
                filteredLevel1Pages.map((cat) => (
                  <div
                    key={cat.id || cat.slug}
                    onClick={() => handleAddFromLevel1(cat)}
                    className="flex items-center justify-between gap-3 p-2 hover:bg-purple-50 rounded cursor-pointer transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded bg-purple-100 text-purple-700 flex items-center justify-center font-bold text-xs shrink-0">
                        📁
                      </span>
                      <div className="min-w-0">
                        <div className="font-bold text-xs text-gray-900 truncate">
                          {cat.name}
                        </div>
                        <div className="text-[10px] text-gray-500 flex items-center gap-2 mt-0.5">
                          <span className="font-mono bg-gray-100 px-1 rounded">{cat.to}</span>
                          {cat.isCore ? (
                            <span className="bg-amber-100 text-amber-800 text-[10px] px-1.5 py-0.2 rounded font-bold">
                              Trang Hub Cốt Lõi
                            </span>
                          ) : (
                            <span className="bg-blue-50 text-blue-700 text-[10px] px-1.5 py-0.2 rounded font-medium">
                              Danh mục CSDL
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-[#e60049] shrink-0">
                      + Thêm ô này
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        <div className="space-y-4">
          {items.map((it, idx) => (
            <div key={it.id || idx} className="border border-gray-200 rounded-lg p-3 bg-gray-50 space-y-3 text-xs shadow-2xs">
              {/* Header thanh công cụ của từng ô: Thứ tự, Tiêu đề, Đổi chỗ Lên/Xuống, Bật/Tắt, Xóa */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-[#e60049] text-white flex items-center justify-center font-black text-[10px]">
                    {idx + 1}
                  </span>
                  <span className="font-bold text-gray-800 text-xs truncate max-w-[180px]">
                    {it.label || 'Chưa đặt tên'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveItem(idx, 'up')}
                    title="Di chuyển lên trên"
                    className="px-2 py-0.5 border border-gray-300 rounded bg-white text-gray-700 hover:border-[#e60049] disabled:opacity-30 disabled:cursor-not-allowed font-bold"
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    disabled={idx === items.length - 1}
                    onClick={() => moveItem(idx, 'down')}
                    title="Di chuyển xuống dưới"
                    className="px-2 py-0.5 border border-gray-300 rounded bg-white text-gray-700 hover:border-[#e60049] disabled:opacity-30 disabled:cursor-not-allowed font-bold"
                  >
                    ▼
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const next = [...items];
                      next[idx] = { ...next[idx], is_active: next[idx].is_active === false ? true : false };
                      onUpdateConfig({ items: next });
                    }}
                    className={`px-2 py-0.5 rounded font-bold text-[11px] border transition ${
                      it.is_active !== false
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                        : 'bg-gray-100 text-gray-400 border-gray-300'
                    }`}
                  >
                    {it.is_active !== false ? '👁️ Hiển thị' : '🚫 Đang ẩn'}
                  </button>

                  <button
                    type="button"
                    onClick={() => deleteItem(idx)}
                    title="Xóa ô danh mục này"
                    className="text-red-600 hover:text-red-800 font-bold px-2 py-0.5 border border-red-200 rounded hover:bg-red-50 bg-white"
                  >
                    ✕ Xóa
                  </button>
                </div>
              </div>

              {/* Dropdown liên kết nhanh với Trang Cấp 1 */}
              <div className="bg-purple-50/50 border border-purple-200 rounded p-2.5 space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-purple-900 flex items-center gap-1">
                    <span>🔗</span>
                    <span>Liên kết nhanh với Trang Cấp 1:</span>
                  </label>
                  {it.category_slug && (
                    <span className="text-[10px] text-purple-700 font-mono">
                      Slug: {it.category_slug}
                    </span>
                  )}
                </div>
                <select
                  value={
                    availableLevel1Pages.some((p) => p.slug === it.category_slug)
                      ? it.category_slug
                      : ''
                  }
                  onChange={(e) => {
                    const selectedSlug = e.target.value;
                    if (!selectedSlug) return;
                    const found = availableLevel1Pages.find((p) => p.slug === selectedSlug);
                    if (found) {
                      const next = [...items];
                      next[idx] = {
                        ...next[idx],
                        label: found.name,
                        category_slug: found.slug,
                        to: found.to,
                      };
                      onUpdateConfig({ items: next });
                    }
                  }}
                  className="w-full border border-purple-300 rounded px-2.5 py-1.5 bg-white text-xs font-medium text-gray-800 focus:border-purple-600 focus:outline-hidden"
                >
                  <option value="">-- Chọn Trang Cấp 1 để tự động điền Tên, Slug và Đường dẫn --</option>
                  {availableLevel1Pages.map((p) => (
                    <option key={p.id || p.slug} value={p.slug}>
                      {p.name} ({p.to}) {p.isCore ? '[Trang Hub Cốt Lõi]' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Tải ảnh danh mục lên Cloudflare R2 (Bắt buộc 100% ảnh R2) */}
              <div className="pt-1">
                <R2ImageUploader
                  label="Tải ảnh danh mục lên Cloudflare R2 (Bắt buộc)"
                  helperText="Tải ảnh biểu tượng danh mục. Nếu chưa tải ảnh, hệ thống hiển thị ô placeholder trung tính."
                  imageUrl={it.image_url || ''}
                  onUrlChange={(url) => {
                    const next = [...items];
                    next[idx] = { ...next[idx], image_url: url };
                    onUpdateConfig({ items: next });
                  }}
                  folder="homepage/categories"
                  aspectRatioHint="Ảnh vuông 1:1, PNG trong suốt hoặc WebP"
                  maxPreviewHeight="max-h-24"
                  fitMode="contain"
                />
              </div>

              {/* Các trường cấu hình văn bản */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-0.5">Tên hiển thị</label>
                  <input
                    type="text"
                    value={it.label}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx] = { ...next[idx], label: e.target.value };
                      onUpdateConfig({ items: next });
                    }}
                    placeholder="VD: Tài liệu THPT"
                    className="w-full font-bold border border-gray-300 rounded px-2 py-1 bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-0.5">Slug danh mục</label>
                  <input
                    type="text"
                    value={it.category_slug}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx] = { ...next[idx], category_slug: e.target.value };
                      onUpdateConfig({ items: next });
                    }}
                    placeholder="high-school"
                    className="w-full border border-gray-300 rounded px-2 py-1 bg-white font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-0.5">Đường dẫn đích (URL)</label>
                  <input
                    type="text"
                    value={it.to}
                    onChange={(e) => {
                      const next = [...items];
                      next[idx] = { ...next[idx], to: e.target.value };
                      onUpdateConfig({ items: next });
                    }}
                    placeholder="/high-school"
                    className="w-full border border-gray-300 rounded px-2 py-1 bg-white font-mono"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// SectionGroupsBlockEditor: Trình soạn thảo Nhóm Tài Liệu & Sách 3D Trang Chủ
// =========================================================================
const SectionGroupsBlockEditor: React.FC<{
  secCfg: HomepageSectionGroupsConfig;
  onUpdateConfig: (partial: any) => void;
  allProducts: Product[];
  context?: UniversalPageContext;
}> = ({ secCfg, onUpdateConfig, allProducts, context }) => {
  const sections = Array.isArray(secCfg.sections) ? secCfg.sections : [];

  const initialProducts =
    allProducts && allProducts.length > 0
      ? allProducts
      : context?.allProducts && context.allProducts.length > 0
      ? context.allProducts
      : [];

  const [productsList, setProductsList] = useState<Product[]>(initialProducts);
  const [pickingForSectionIndex, setPickingForSectionIndex] = useState<number | null>(null);
  const [productSearchTerm, setProductSearchTerm] = useState('');

  useEffect(() => {
    if (productsList.length === 0) {
      apiClient
        .getCatalogInit()
        .then((res) => {
          if (Array.isArray(res?.products)) setProductsList(res.products);
        })
        .catch((err) => console.warn('Lỗi tải sản phẩm cho bộ chọn:', err));
    }
  }, [productsList.length]);

  const updateSections = (nextSections: HomepageSectionGroup[]) => {
    onUpdateConfig({ sections: nextSections });
  };

  const moveSection = (sIdx: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? sIdx - 1 : sIdx + 1;
    if (targetIdx < 0 || targetIdx >= sections.length) return;
    const next = [...sections];
    const temp = next[sIdx];
    next[sIdx] = next[targetIdx];
    next[targetIdx] = temp;
    updateSections(next);
  };

  const toggleSectionActive = (sIdx: number) => {
    const next = [...sections];
    next[sIdx] = { ...next[sIdx], is_active: next[sIdx].is_active === false ? true : false };
    updateSections(next);
  };

  const deleteSection = (sIdx: number) => {
    const secToDelete = sections[sIdx];
    if (Array.isArray(secToDelete?.items)) {
      secToDelete.items.forEach((it) => {
        if (it.image_url) apiClient.deleteR2File(it.image_url).catch(() => {});
      });
    }
    updateSections(sections.filter((_, i) => i !== sIdx));
  };

  const addSection = () => {
    const newSec: HomepageSectionGroup = {
      id: `sec_${Date.now()}`, title: 'Nhóm tài liệu mới', is_active: true, sort_order: sections.length + 1, items: [],
    };
    updateSections([...sections, newSec]);
  };

  const moveBook = (sIdx: number, iIdx: number, direction: 'up' | 'down') => {
    const sec = sections[sIdx];
    const items = Array.isArray(sec.items) ? [...sec.items] : [];
    const targetIdx = direction === 'up' ? iIdx - 1 : iIdx + 1;
    if (targetIdx < 0 || targetIdx >= items.length) return;
    const temp = items[iIdx];
    items[iIdx] = items[targetIdx];
    items[targetIdx] = temp;
    const nextSections = [...sections];
    nextSections[sIdx] = { ...sec, items };
    updateSections(nextSections);
  };

  const toggleBookActive = (sIdx: number, iIdx: number) => {
    const sec = sections[sIdx];
    const items = Array.isArray(sec.items) ? [...sec.items] : [];
    items[iIdx] = { ...items[iIdx], is_active: items[iIdx].is_active === false ? true : false };
    const nextSections = [...sections];
    nextSections[sIdx] = { ...sec, items };
    updateSections(nextSections);
  };

  const deleteBook = (sIdx: number, iIdx: number) => {
    const sec = sections[sIdx];
    const items = Array.isArray(sec.items) ? [...sec.items] : [];
    const itemToDelete = items[iIdx];
    if (itemToDelete?.image_url) apiClient.deleteR2File(itemToDelete.image_url).catch(() => {});
    const nextSections = [...sections];
    nextSections[sIdx] = { ...sec, items: items.filter((_, i) => i !== iIdx) };
    updateSections(nextSections);
  };

  const updateBook = (sIdx: number, iIdx: number, patch: Partial<HomepageSectionItem>) => {
    const sec = sections[sIdx];
    const items = Array.isArray(sec.items) ? [...sec.items] : [];
    items[iIdx] = { ...items[iIdx], ...patch };
    const nextSections = [...sections];
    nextSections[sIdx] = { ...sec, items };
    updateSections(nextSections);
  };

  const addBookManual = (sIdx: number) => {
    const sec = sections[sIdx];
    const items = Array.isArray(sec.items) ? [...sec.items] : [];
    const newItem: HomepageSectionItem = {
      id: `item_${Date.now()}`,
      display_title: 'Tài liệu mới',
      image_url: '',
      target_url: '/high-school',
      badge_text: '',
      tag_text: '',
      is_active: true,
      sort_order: items.length + 1,
    };
    const nextSections = [...sections];
    nextSections[sIdx] = { ...sec, items: [...items, newItem] };
    updateSections(nextSections);
  };

  const addProductToSection = (sIdx: number, p: Product) => {
    const sec = sections[sIdx];
    const items = Array.isArray(sec.items) ? [...sec.items] : [];
    const targetUrl = buildProductUrl(p.category_slug, p.slug);
    const newItem: HomepageSectionItem = {
      id: `item_${Date.now()}_${p.id || p.slug}`,
      display_title: p.title,
      image_url: p.thumbnail_url || '',
      target_url: targetUrl,
      badge_text: '',
      tag_text: '',
      is_active: true,
      sort_order: items.length + 1,
    };
    (newItem as any).product_id = p.id;
    const nextSections = [...sections];
    nextSections[sIdx] = { ...sec, items: [...items, newItem] };
    updateSections(nextSections);
    setPickingForSectionIndex(null);
    setProductSearchTerm('');
  };

  const filteredProducts = productsList.filter((p) => {
    if (!productSearchTerm.trim()) return true;
    const term = productSearchTerm.toLowerCase();
    return (
      (p.title || '').toLowerCase().includes(term) ||
      (p.code || '').toLowerCase().includes(term) ||
      (p.slug || '').toLowerCase().includes(term) ||
      (p.category_slug || '').toLowerCase().includes(term)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between border-b border-gray-200 pb-3">
        <div>
          <span className="text-xs font-extrabold text-[#e60049] uppercase">
            [NHÓM TÀI LIỆU & SẢN PHẨM] - Quản lý các nhóm chuyên mục nổi bật, bìa sách 3D, nút Đọc thử và liên kết điều hướng
          </span>
          <p className="text-[11px] text-gray-500 mt-0.5">
            Tổng cộng: <strong>{sections.length} nhóm</strong> hiển thị trên trang chủ
          </p>
        </div>
        <button
          type="button"
          onClick={addSection}
          className="text-xs font-bold text-white bg-[#e60049] hover:bg-[#cc0041] px-3.5 py-1.5 rounded-sm cursor-pointer shadow-xs transition"
        >
          + Thêm nhóm chuyên mục
        </button>
      </div>

      {sections.map((sec, sIdx) => {
        const secItems = Array.isArray(sec.items) ? sec.items : [];
        const isSelectorOpen = pickingForSectionIndex === sIdx;

        return (
          <div
            key={sec.id || sIdx}
            className="border-2 border-pink-200 rounded-lg p-4 bg-white space-y-4 shadow-xs"
          >
            {/* Header Nhóm chuyên mục */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-3 bg-pink-50/50 -m-4 mb-3 p-4 rounded-t-lg">
              <div className="flex items-center gap-2.5 flex-1 min-w-[240px]">
                <span className="w-6 h-6 rounded-full bg-[#e60049] text-white flex items-center justify-center font-black text-xs shrink-0">
                  {sIdx + 1}
                </span>
                <input
                  type="text"
                  value={sec.title}
                  onChange={(e) => {
                    const next = [...sections];
                    next[sIdx] = { ...next[sIdx], title: e.target.value };
                    updateSections(next);
                  }}
                  className="font-extrabold text-sm border border-gray-300 rounded px-2.5 py-1 bg-white flex-1 focus:border-[#e60049]"
                  placeholder="Tiêu đề nhóm (VD: TÀI LIỆU LUYỆN THI THPT QUỐC GIA)"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={sIdx === 0}
                  onClick={() => moveSection(sIdx, 'up')}
                  title="Di chuyển nhóm lên trên"
                  className="px-2.5 py-1 border border-gray-300 rounded bg-white text-gray-700 hover:border-[#e60049] disabled:opacity-30 disabled:cursor-not-allowed font-bold text-xs"
                >
                  ▲ Lên
                </button>
                <button
                  type="button"
                  disabled={sIdx === sections.length - 1}
                  onClick={() => moveSection(sIdx, 'down')}
                  title="Di chuyển nhóm xuống dưới"
                  className="px-2.5 py-1 border border-gray-300 rounded bg-white text-gray-700 hover:border-[#e60049] disabled:opacity-30 disabled:cursor-not-allowed font-bold text-xs"
                >
                  ▼ Xuống
                </button>

                <button
                  type="button"
                  onClick={() => toggleSectionActive(sIdx)}
                  className={`px-2.5 py-1 rounded font-bold text-xs border transition ${
                    sec.is_active !== false
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                      : 'bg-gray-100 text-gray-400 border-gray-300'
                  }`}
                >
                  {sec.is_active !== false ? '👁️ Hiển thị' : '🚫 Đang ẩn'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (window.confirm(`Bạn có chắc muốn xóa nhóm "${sec.title || 'này'}" cùng toàn bộ sách bên trong?`)) {
                      deleteSection(sIdx);
                    }
                  }}
                  className="text-red-600 hover:bg-red-50 text-xs font-bold px-2.5 py-1 border border-red-200 rounded bg-white"
                >
                  ✕ Xóa nhóm
                </button>
              </div>
            </div>

            {/* Thanh công cụ thêm sách cho nhóm */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs font-bold text-gray-800">
                Danh sách tài liệu trong nhóm ({secItems.length} tài liệu):
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPickingForSectionIndex(isSelectorOpen ? null : sIdx);
                    setProductSearchTerm('');
                  }}
                  className="text-xs font-bold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 px-3 py-1 rounded transition"
                >
                  {isSelectorOpen ? '✕ Đóng bộ chọn' : '🛒 + Thêm từ sản phẩm có sẵn trong Shop'}
                </button>
                <button
                  type="button"
                  onClick={() => addBookManual(sIdx)}
                  className="text-xs font-bold text-[#e60049] bg-pink-50 hover:bg-pink-100 border border-pink-200 px-3 py-1 rounded transition"
                >
                  ✏️ + Thêm tài liệu tùy biến thủ công
                </button>
              </div>
            </div>

            {/* Drawer / Hộp thoại chọn sản phẩm từ Shop */}
            {isSelectorOpen && (
              <div className="border border-purple-300 bg-purple-50/40 rounded-lg p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-purple-900 uppercase">
                    Chọn sản phẩm để tự động điền thông tin (Tiêu đề, Bìa 3D, Link, Badge, Tag):
                  </span>
                  <button
                    type="button"
                    onClick={() => setPickingForSectionIndex(null)}
                    className="text-gray-500 hover:text-gray-700 font-bold text-xs"
                  >
                    ✕ Đóng
                  </button>
                </div>
                <input
                  type="text"
                  value={productSearchTerm}
                  onChange={(e) => setProductSearchTerm(e.target.value)}
                  placeholder="Gõ tìm kiếm tên sách, mã sản phẩm hoặc slug..."
                  className="w-full border border-purple-300 rounded px-2.5 py-1.5 bg-white text-xs focus:border-purple-600 focus:outline-hidden"
                  autoFocus
                />
                <div className="max-h-60 overflow-y-auto space-y-1.5 divide-y divide-purple-100 bg-white rounded border border-purple-200 p-2">
                  {filteredProducts.length === 0 ? (
                    <div className="text-center py-4 text-xs text-gray-500">
                      Không tìm thấy sản phẩm nào phù hợp với từ khóa.
                    </div>
                  ) : (
                    filteredProducts.map((p) => (
                      <div
                        key={p.id || p.slug}
                        onClick={() => addProductToSection(sIdx, p)}
                        className="flex items-center justify-between gap-3 p-2 hover:bg-purple-50 rounded cursor-pointer transition"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {p.thumbnail_url ? (
                            <img src={p.thumbnail_url} alt="" className="w-9 h-12 object-contain rounded border border-gray-200 shrink-0 bg-white" />
                          ) : (
                            <div className="w-9 h-12 rounded border border-dashed border-gray-300 bg-gray-50 flex items-center justify-center text-[9px] text-gray-400 shrink-0">3D</div>
                          )}
                          <div className="min-w-0">
                            <div className="font-bold text-xs text-gray-900 truncate">{p.title}</div>
                            <div className="text-[10px] text-gray-500 flex items-center gap-2 mt-0.5">
                              <span className="font-mono bg-gray-100 px-1 rounded">{p.slug}</span>
                              {p.cover_tag && <span className="bg-red-50 text-red-600 px-1 rounded font-bold">{p.cover_tag}</span>}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-bold text-[#e60049] shrink-0">+ Chọn sách này</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Danh sách các tài liệu trong nhóm */}
            <div className="space-y-3">
              {secItems.length === 0 ? (
                <div className="text-center py-6 border border-dashed border-gray-300 rounded-md bg-gray-50 text-xs text-gray-500">
                  Nhóm này chưa có tài liệu nào. Bấm <strong>"+ Thêm từ sản phẩm có sẵn"</strong> hoặc <strong>"+ Thêm tài liệu tùy biến"</strong> ở trên để thêm sách.
                </div>
              ) : (
                secItems.map((it, iIdx) => {
                  const matchedProd = productsList.find((p) => {
                    if (!p) return false;
                    if ((it as any).product_id && (it as any).product_id === p.id) return true;
                    if (it.id && (it.id.includes(p.id) || (p.slug && it.id.includes(p.slug)))) return true;
                    if (it.target_url) {
                      const cleanTarget = it.target_url.trim().toLowerCase().replace(/^\/+|\/+$/g, '');
                      const prodUrl = buildProductUrl(p.category_slug, p.slug).trim().toLowerCase().replace(/^\/+|\/+$/g, '');
                      if (cleanTarget === prodUrl) return true;
                      if (p.slug && (cleanTarget === p.slug.toLowerCase() || cleanTarget.endsWith(`/${p.slug.toLowerCase()}`))) return true;
                    }
                    if (it.display_title && p.title && it.display_title.trim().toLowerCase() === p.title.trim().toLowerCase()) return true;
                    return false;
                  });
                  const effectivePreviewImg = (it.image_url || matchedProd?.thumbnail_url || '').trim();

                  return (
                    <div
                      key={it.id || iIdx}
                      className="border border-gray-200 rounded-lg p-3 bg-gray-50/80 space-y-3 text-xs shadow-2xs"
                    >
                      {/* Header Item */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <span className="text-[11px] font-bold text-gray-500">#{iIdx + 1}</span>
                          {effectivePreviewImg ? (
                            <img src={effectivePreviewImg} alt="" className="w-7 h-9 object-contain rounded border border-gray-300 bg-white shrink-0" />
                          ) : (
                            <div className="w-7 h-9 rounded border border-dashed border-gray-300 bg-gray-100 flex items-center justify-center text-[9px] text-gray-400 shrink-0">3D</div>
                          )}
                          <span className="font-bold text-gray-900 truncate">
                            {it.display_title || matchedProd?.title || 'Tài liệu chưa đặt tên'}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={iIdx === 0}
                            onClick={() => moveBook(sIdx, iIdx, 'up')}
                            title="Di chuyển lên trên"
                            className="px-2 py-0.5 border border-gray-300 rounded bg-white text-gray-700 hover:border-[#e60049] disabled:opacity-30 disabled:cursor-not-allowed font-bold"
                          >
                            ▲
                          </button>
                          <button
                            type="button"
                            disabled={iIdx === secItems.length - 1}
                            onClick={() => moveBook(sIdx, iIdx, 'down')}
                            title="Di chuyển xuống dưới"
                            className="px-2 py-0.5 border border-gray-300 rounded bg-white text-gray-700 hover:border-[#e60049] disabled:opacity-30 disabled:cursor-not-allowed font-bold"
                          >
                            ▼
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleBookActive(sIdx, iIdx)}
                            className={`px-2 py-0.5 rounded font-bold text-[11px] border transition ${
                              it.is_active !== false
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                                : 'bg-gray-100 text-gray-400 border-gray-300'
                            }`}
                          >
                            {it.is_active !== false ? '👁️' : '🚫'}
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteBook(sIdx, iIdx)}
                            title="Xóa tài liệu này"
                            className="text-red-600 hover:text-red-800 font-bold px-2 py-0.5 border border-red-200 rounded hover:bg-red-50 bg-white"
                          >
                            ✕ Xóa
                          </button>
                        </div>
                      </div>

                      {/* Chi tiết Item: Grid 2 cột */}
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                        <div className="md:col-span-7 space-y-2">
                          <div>
                            <label className="block text-[11px] font-semibold text-gray-700 mb-0.5">
                              Tên tài liệu hiển thị
                            </label>
                            <input
                              type="text"
                              value={it.display_title}
                              onChange={(e) => updateBook(sIdx, iIdx, { display_title: e.target.value })}
                              placeholder="VD: 30 đề thi thử ngôn ngữ Anh - Đánh giá năng lực Bộ Công an"
                              className="w-full font-bold border border-gray-300 rounded px-2.5 py-1 bg-white focus:border-[#e60049]"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-gray-700 mb-0.5">
                              Đường dẫn điều hướng (URL chi tiết hoặc link ngoài)
                            </label>
                            <input
                              type="text"
                              value={it.target_url}
                              onChange={(e) => updateBook(sIdx, iIdx, { target_url: e.target.value })}
                              placeholder="/high-school/dgnlbca"
                              className="w-full border border-gray-300 rounded px-2.5 py-1 bg-white font-mono text-[11px] focus:border-[#e60049]"
                            />
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-gray-700 mb-0.5">
                              Alt ảnh chuẩn SEO / AI (để trống để tự động sinh)
                            </label>
                            <input
                              type="text"
                              value={it.image_alt || ''}
                              onChange={(e) => updateBook(sIdx, iIdx, { image_alt: e.target.value })}
                              placeholder={seoService.buildProductImageAlt({
                                title: it.display_title || matchedProd?.title,
                                tagText: it.tag_text || matchedProd?.cover_tag,
                                categoryName: matchedProd?.category_name,
                                sectionTitle: sec.title,
                              })}
                              className="w-full border border-gray-300 rounded px-2.5 py-1 bg-white text-[11px] focus:border-[#e60049]"
                            />
                          </div>
                        </div>

                        <div className="md:col-span-5 bg-white border border-gray-200 rounded p-2.5">
                          <R2ImageUploader
                            label="Bìa sách 3D (Cloudflare R2)"
                            helperText="Khuyến nghị ảnh mockup 3D PNG trong suốt hoặc tỉ lệ 3:4. Có nút ✕ đỏ xóa vật lý vĩnh viễn trên R2."
                            imageUrl={it.image_url || ''}
                            onUrlChange={(url) => updateBook(sIdx, iIdx, { image_url: url })}
                            folder="homepage/books"
                            aspectRatioHint="Mockup 3D tỉ lệ 3:4 hoặc 4:5"
                            maxPreviewHeight="max-h-28"
                            fitMode="contain"
                          />
                          {!it.image_url && matchedProd?.thumbnail_url && (
                            <div className="mt-2 p-1.5 bg-blue-50 border border-blue-200 rounded flex items-center gap-2 text-[11px] text-blue-800">
                              <img src={matchedProd.thumbnail_url} alt="" className="w-6 h-8 object-contain rounded bg-white border border-blue-200 shrink-0" />
                              <div className="min-w-0">
                                <span className="font-semibold block truncate">Tự động dùng ảnh Thumbnail</span>
                                <span className="text-[10px] text-blue-600 block truncate">({matchedProd.title})</span>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

// =========================================================================
// CategorySectionBlockEditor: Trình soạn thảo Lưới Tài Liệu (category_section / combo_sections)
// =========================================================================
const CategorySectionBlockEditor: React.FC<{
  secCfg: CategorySectionBlockConfig;
  rawCfg: any;
  allProducts: Product[];
  onUpdateConfig: (partial: any) => void;
}> = ({ secCfg, rawCfg, allProducts, onUpdateConfig }) => {
  const [isAltOpen, setIsAltOpen] = useState(false);

  const existingItems: any[] = Array.isArray(secCfg.items) ? secCfg.items : [];
  const currentSelectedIds: string[] = Array.isArray(secCfg.items)
    ? secCfg.items.map((it: any) => it.product_id || it.id?.replace(/^card_/, '') || it.id)
    : rawCfg?.groups?.[0]?.product_ids || [];

  const handleReorderChange = (newOrderedIds: string[]) => {
    const newItems = newOrderedIds.map((id) => {
      const found = allProducts.find((p) => p.id === id || p.slug === id);
      const prevItem = existingItems.find((it: any) => {
        const itProdId = it.product_id || it.id?.replace(/^card_/, '') || it.id;
        return itProdId === id;
      });

      const baseTitle = prevItem?.display_title || prevItem?.title || found?.title || 'Tài liệu';
      return {
        ...(prevItem || {}),
        id: prevItem?.id || `card_${id}`,
        product_id: id,
        title: baseTitle,
        display_title: baseTitle,
        image_url: prevItem?.image_url || found?.thumbnail_url || '',
        image_alt: prevItem?.image_alt || '',
        badge_tag: prevItem?.badge_tag || found?.cover_tag || 'MỚI',
        badge_text: prevItem?.badge_text ?? found?.badge_text ?? '',
        tag_text: prevItem?.tag_text ?? found?.cover_tag ?? '',
        button_text: prevItem?.button_text || 'Đọc thử',
        image_mode: prevItem?.image_mode || 'standalone',
        target_url:
          prevItem?.target_url ||
          (found ? buildProductUrl(found.category_slug, found.slug) : '#'),
        is_active: prevItem?.is_active !== false,
      };
    });
    onUpdateConfig({ items: newItems, product_ids: newOrderedIds });
  };

  const handleUpdateItemAlt = (idx: number, altValue: string) => {
    const nextItems = existingItems.map((item, i) =>
      i === idx ? { ...item, image_alt: altValue } : item
    );
    onUpdateConfig({ items: nextItems });
  };

  const customAltCount = existingItems.filter((it) => Boolean(it?.image_alt?.trim())).length;

  return (
    <div className="space-y-4">
      <div>
        <label className="block font-bold text-gray-700 mb-1">Tiêu đề nhóm tài liệu</label>
        <input
          type="text"
          value={secCfg.title || rawCfg?.group_header || ''}
          onChange={(e) => onUpdateConfig({ title: e.target.value, group_header: e.target.value })}
          className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
          placeholder="3 Bộ Đề Mới Xuất Bản / Tài Liệu Bổ Trợ"
        />
      </div>

      <ReorderableProductSelector
        label="Chọn & Sắp xếp thứ tự tài liệu trong nhóm (Lưới 3 cột chuẩn)"
        selectedIds={currentSelectedIds}
        allProducts={allProducts}
        onChange={handleReorderChange}
        helpText="Thứ tự từ trên xuống dưới tương ứng từ trái qua phải ngoài trang web. Dùng [▲] [▼] hoặc gõ số để đảo thứ tự."
      />

      {existingItems.length > 0 && (
        <div className="border-t border-gray-200 pt-3">
          <button
            type="button"
            onClick={() => setIsAltOpen((prev) => !prev)}
            className="w-full flex items-center justify-between gap-2 text-left py-1.5 cursor-pointer"
            aria-expanded={isAltOpen}
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="text-[11px] font-extrabold text-[#e60049] uppercase">
                [ALT ẢNH SEO / AI] - Tùy chỉnh mô tả ảnh cho công cụ tìm kiếm &amp; AI (tùy chọn)
              </span>
              <span className="text-[10px] font-bold bg-pink-50 text-[#e60049] px-1.5 py-0.5 rounded-xs">
                {customAltCount}/{existingItems.length} tùy chỉnh
              </span>
            </div>
            <svg
              className={`w-4 h-4 text-gray-500 shrink-0 transition-transform duration-200 ${
                isAltOpen ? 'rotate-180' : ''
              }`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          {isAltOpen && (
            <div className="mt-2 space-y-2.5">
              {existingItems.map((it: any, idx: number) => {
                const prodId = it.product_id || it.id?.replace(/^card_/, '') || it.id;
                const matchedProd = allProducts.find((p) => p.id === prodId || p.slug === prodId);
                const itemTitle = (it.display_title || it.title || matchedProd?.title || 'Tài liệu').trim();
                const autoAlt = seoService.buildProductImageAlt({
                  title: itemTitle,
                  tagText: it.tag_text || matchedProd?.cover_tag,
                  categoryName: matchedProd?.category_name,
                  sectionTitle: secCfg.title,
                });

                return (
                  <div key={it.id || idx} className="space-y-1">
                    <label className="block text-[11px] font-semibold text-gray-700 truncate">
                      {idx + 1}. {itemTitle}
                    </label>
                    <input
                      type="text"
                      value={it.image_alt || ''}
                      onChange={(e) => handleUpdateItemAlt(idx, e.target.value)}
                      placeholder={autoAlt}
                      className="w-full border border-gray-300 rounded px-2.5 py-1.5 bg-white text-[11px] focus:border-[#e60049]"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const CatalogAndComboEditors: React.FC<UniversalBlockEditorProps> = ({
  block,
  onUpdateConfig,
  allProducts = [],
  allCategories = [],
  context,
}) => {
  const cfg = block.config || {};

  // ==========================================
  // KHỐI LƯỚI DANH MỤC TRANG CHỦ: categories_grid
  // ==========================================
  if (block.type === 'categories_grid') {
    return (
      <CategoriesGridBlockEditor
        gridCfg={cfg as HomepageCategoriesGridConfig}
        onUpdateConfig={onUpdateConfig}
        allCategories={allCategories}
        context={context}
      />
    );
  }

  // ==========================================
  // KHỐI CÁC NHÓM CHUYÊN MỤC TRANG CHỦ: section_groups
  // ==========================================
  if (block.type === 'section_groups') {
    return (
      <SectionGroupsBlockEditor
        secCfg={cfg as HomepageSectionGroupsConfig}
        onUpdateConfig={onUpdateConfig}
        allProducts={allProducts}
        context={context}
      />
    );
  }

  // ==========================================
  // 7. LƯỚI TÀI LIỆU (category_section / combo_sections)
  // ==========================================
  if (block.type === 'category_section' || block.type === 'combo_sections') {
    return (
      <CategorySectionBlockEditor
        secCfg={cfg as CategorySectionBlockConfig}
        rawCfg={cfg}
        allProducts={allProducts}
        onUpdateConfig={onUpdateConfig}
      />
    );
  }

  // ==========================================
  // 6. GÓI COMBO (combo_packages)
  // ==========================================
  if (block.type === 'combo_packages') {
    const pkgCfg = cfg as ComboPackagesBlockConfig;
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Tiêu đề nhóm gói</label>
            <input
              type="text"
              value={pkgCfg.section_title || ''}
              onChange={(e) => onUpdateConfig({ section_title: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
              placeholder="Ưu đãi cao nhất"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Mô tả phụ</label>
            <input
              type="text"
              value={pkgCfg.sub_text || ''}
              onChange={(e) => onUpdateConfig({ sub_text: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
              placeholder="Sử dụng ưu đãi thành viên để được giảm thêm..."
            />
          </div>
        </div>

        <div className="bg-gray-50 border border-gray-200 rounded p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="font-bold text-gray-800">
              Danh sách các thẻ gói ({pkgCfg.packages?.length || 0} thẻ)
            </span>
            <button
              type="button"
              onClick={() => {
                const newPkg = {
                  id: `pkg_${Date.now()}`,
                  title: 'Combo Mới',
                  discount_badge: 'GIẢM 20%',
                  format_badge: 'Word + PDF',
                  tag_text: 'HOT',
                  product_ids: [],
                  action_type: 'open_checkout' as const,
                };
                onUpdateConfig({ packages: [...(pkgCfg.packages || []), newPkg] });
              }}
              className="text-xs bg-[#e60049] text-white px-2.5 py-1 rounded font-bold hover:bg-[#cc0041]"
            >
              + Thêm Thẻ Gói
            </button>
          </div>

          <div className="space-y-2">
            {(pkgCfg.packages || []).map((pkg, idx) => (
              <div key={pkg.id || idx} className="bg-white border rounded p-2.5 flex items-center justify-between gap-2">
                <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={pkg.title}
                    onChange={(e) => {
                      const updated = [...pkgCfg.packages];
                      updated[idx] = { ...updated[idx], title: e.target.value };
                      onUpdateConfig({ packages: updated });
                    }}
                    placeholder="Tên gói"
                    className="border rounded px-2 py-1 text-xs"
                  />
                  <input
                    type="text"
                    value={pkg.discount_badge}
                    onChange={(e) => {
                      const updated = [...pkgCfg.packages];
                      updated[idx] = { ...updated[idx], discount_badge: e.target.value };
                      onUpdateConfig({ packages: updated });
                    }}
                    placeholder="Badge (GIẢM 25%)"
                    className="border rounded px-2 py-1 text-xs"
                  />
                  <input
                    type="text"
                    value={pkg.format_badge}
                    onChange={(e) => {
                      const updated = [...pkgCfg.packages];
                      updated[idx] = { ...updated[idx], format_badge: e.target.value };
                      onUpdateConfig({ packages: updated });
                    }}
                    placeholder="Định dạng (Word / PDF)"
                    className="border rounded px-2 py-1 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const updated = pkgCfg.packages.filter((_, i) => i !== idx);
                    onUpdateConfig({ packages: updated });
                  }}
                  className="text-red-500 hover:text-red-700 font-bold px-2 py-1 text-xs"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // KHỐI SẢN PHẨM GỢI Ý: related_products
  // ==========================================
  if (block.type === 'related_products') {
    const relCfg = cfg as RelatedProductsBlockConfig;
    const mode = relCfg.mode || 'auto';
    const manualIds =
      (relCfg as any).product_ids ||
      (relCfg.items || []).map((it: any) => it.product_id || it.id) ||
      [];

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Tiêu đề khối gợi ý</label>
            <input
              type="text"
              value={relCfg.title || ''}
              onChange={(e) => onUpdateConfig({ title: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
              placeholder="Tài liệu liên quan / Bạn có thể thích"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Chế độ chọn sản phẩm</label>
            <select
              value={mode}
              onChange={(e) => onUpdateConfig({ mode: e.target.value as 'auto' | 'manual' })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
            >
              <option value="auto">Tự động (Lấy các sản phẩm cùng chuyên mục)</option>
              <option value="manual">Thủ công (Chỉ định danh sách & thứ tự)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block font-bold text-gray-700 mb-1">Số lượng sản phẩm hiển thị tối đa</label>
          <NumericInput
            min={1}
            max={12}
            value={relCfg.max_items ?? 3}
            fallbackValue={3}
            onValueChange={(val) => onUpdateConfig({ max_items: val })}
            className="w-32 border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
          />
        </div>

        {mode === 'manual' && (
          <ReorderableProductSelector
            label="Chọn & Sắp xếp tài liệu liên quan thủ công"
            selectedIds={manualIds}
            allProducts={allProducts}
            onChange={(newOrderedIds) => {
              const newItems = newOrderedIds.map((id) => {
                const found = allProducts.find((p) => p.id === id || p.slug === id);
                return {
                  id,
                  product_id: id,
                  title: found?.title || 'Tài liệu',
                  image_url: found?.thumbnail_url || '',
                  badge_tag: found?.cover_tag || '',
                  target_url: found ? buildProductUrl(found.category_slug, found.slug) : '#',
                };
              });
              onUpdateConfig({ items: newItems, product_ids: newOrderedIds });
            }}
            helpText="Thứ tự hiển thị trên lưới tài liệu liên quan."
          />
        )}
      </div>
    );
  }

  return null;
};
