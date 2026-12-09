import React, { useMemo, useState } from 'react';
import { CategoryItem, Product, formatVnd } from '../../types';

export interface ProductSlugGroup {
  slug: string;
  name: string;
  sortOrder: number;
  products: Product[];
  isOrphanGroup?: boolean;
}

export interface AdminProductCatalogAccordionProps {
  products: Product[];
  categories: CategoryItem[];
  loading: boolean;
  editingProductId?: string;
  editingProductSlug?: string;
  editingProductTitle?: string;
  isExpanded: boolean;
  onToggleExpanded: () => void;
  onCreateNewProduct: (presetCategorySlug?: string) => void;
  onSelectProductToEdit: (product: Product) => void;
  onOpenDetailCms: (productSlug: string) => void;
  onDeleteProduct: (product: Product) => void;
}

export function normalizeLevel1Slug(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/^\/+|\/+$/g, '').toLowerCase();
}

export function groupProductsByLevel1Slug(
  products: Product[],
  categories: CategoryItem[],
  includeEmptyCategories = true
): ProductSlugGroup[] {
  const sortedCategories = [...(categories || [])].sort(
    (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)
  );

  const groupMap = new Map<string, ProductSlugGroup>();

  sortedCategories.forEach((cat, idx) => {
    const normalizedSlug = normalizeLevel1Slug(cat.slug);
    if (!normalizedSlug || groupMap.has(normalizedSlug)) return;

    groupMap.set(normalizedSlug, {
      slug: normalizedSlug,
      name: (cat.name || normalizedSlug).trim(),
      sortOrder: typeof cat.sort_order === 'number' ? cat.sort_order : idx,
      products: [],
      isOrphanGroup: false,
    });
  });

  let orphanCounter = 0;

  (products || []).forEach((prod) => {
    const normalizedProdSlug = normalizeLevel1Slug(prod.category_slug);
    const groupKey = normalizedProdSlug || 'uncategorized';

    let targetGroup = groupMap.get(groupKey);
    if (!targetGroup) {
      const isUncategorized = groupKey === 'uncategorized';
      targetGroup = {
        slug: groupKey,
        name: isUncategorized
          ? 'Chưa phân loại'
          : prod.category_name?.trim() || groupKey,
        sortOrder: 10_000 + orphanCounter++,
        products: [],
        isOrphanGroup: true,
      };
      groupMap.set(groupKey, targetGroup);
    }

    targetGroup.products.push(prod);
  });

  const groups = Array.from(groupMap.values()).sort(
    (a, b) => a.sortOrder - b.sortOrder
  );

  return includeEmptyCategories
    ? groups
    : groups.filter((group) => group.products.length > 0);
}

export function filterProductSlugGroups(
  groups: ProductSlugGroup[],
  rawQuery: string
): { groups: ProductSlugGroup[]; matchedCount: number } {
  const query = rawQuery.trim().toLowerCase();
  if (!query) {
    const matchedCount = groups.reduce((sum, g) => sum + g.products.length, 0);
    return { groups, matchedCount };
  }

  let matchedCount = 0;
  const filteredGroups: ProductSlugGroup[] = [];

  for (const group of groups) {
    const groupMatches =
      group.slug.toLowerCase().includes(query) ||
      group.name.toLowerCase().includes(query);

    const matchingProducts = groupMatches
      ? group.products
      : group.products.filter((prod) => {
          const haystacks = [
            prod.title,
            prod.code,
            prod.slug,
            prod.category_slug,
            prod.category_name,
            prod.sub_section,
          ];
          return haystacks.some(
            (val) => typeof val === 'string' && val.toLowerCase().includes(query)
          );
        });

    if (matchingProducts.length > 0) {
      matchedCount += matchingProducts.length;
      filteredGroups.push({
        ...group,
        products: matchingProducts,
      });
    }
  }

  return { groups: filteredGroups, matchedCount };
}

function ChevronIcon({ expanded }: { expanded: boolean }) {
  return (
    <span className="text-gray-700 p-1 flex items-center justify-center shrink-0">
      <svg
        className={`w-4 h-4 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2.2}
          d="M19 9l-7 7-7-7"
        />
      </svg>
    </span>
  );
}

function handleToggleKeyDown(
  e: React.KeyboardEvent<HTMLElement>,
  action: () => void
) {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    action();
  }
}

export const AdminProductCatalogAccordion: React.FC<AdminProductCatalogAccordionProps> = ({
  products,
  categories,
  loading,
  editingProductId,
  editingProductSlug,
  editingProductTitle,
  isExpanded,
  onToggleExpanded,
  onCreateNewProduct,
  onSelectProductToEdit,
  onOpenDetailCms,
  onDeleteProduct,
}) => {
  // Toàn bộ các nhóm trang cấp 1 (slug 1) mặc định thu gọn
  const [expandedSlugGroups, setExpandedSlugGroups] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');

  const allGroups = useMemo(
    () => groupProductsByLevel1Slug(products, categories, true),
    [products, categories]
  );

  const isSearching = searchQuery.trim().length > 0;
  const { groups: displayedGroups, matchedCount } = useMemo(
    () => filterProductSlugGroups(allGroups, searchQuery),
    [allGroups, searchQuery]
  );

  const toggleSlugGroup = (slug: string) => {
    setExpandedSlugGroups((prev) => ({
      ...prev,
      [slug]: !prev[slug],
    }));
  };

  const handleExpandAllGroups = () => {
    const nextState: Record<string, boolean> = {};
    displayedGroups.forEach((group) => {
      nextState[group.slug] = true;
    });
    setExpandedSlugGroups(nextState);
  };

  const handleCollapseAllGroups = () => {
    setExpandedSlugGroups({});
  };

  const editingLabel = (editingProductTitle || editingProductSlug || '').trim();

  return (
    <div className="w-full bg-white border border-gray-200 rounded-sm shadow-xs overflow-hidden">
      {/* TẦNG 1: THANH TIÊU ĐỀ KHO TÀI LIỆU (FULL-WIDTH, MẶC ĐỊNH COLLAPSE) */}
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isExpanded}
        onClick={onToggleExpanded}
        onKeyDown={(e) => handleToggleKeyDown(e, onToggleExpanded)}
        className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 cursor-pointer select-none hover:bg-gray-50/80 transition"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-sm bg-gray-800 text-white shrink-0">
              DANH SÁCH
            </span>
            <h2 className="text-xs sm:text-sm font-black text-gray-900 uppercase">
              [KHO TÀI LIỆU] - [DANH SÁCH SẢN PHẨM PHÂN NHÓM THEO TRANG CẤP 1]
            </h2>
            <span className="px-2 py-0.5 text-[11px] font-bold bg-gray-100 text-gray-700 border border-gray-200 rounded-sm shrink-0">
              {products.length} tài liệu
            </span>
            <span className="px-2 py-0.5 text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 rounded-sm shrink-0">
              {allGroups.length} trang cấp 1
            </span>
            {editingProductId && editingLabel && (
              <span
                title={editingLabel}
                className="px-2 py-0.5 text-[11px] font-bold bg-[#fff5f7] text-[#e60049] border border-[#e60049]/30 rounded-sm max-w-[260px] truncate"
              >
                Đang sửa: {editingLabel}
              </span>
            )}
          </div>
          <p className="text-[11px] text-gray-500 mt-1">
            Bấm để mở/thu gọn danh sách tài liệu theo từng trang cấp 1 (slug 1). Chọn sản phẩm để biên tập toàn màn hình bên dưới.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onCreateNewProduct();
            }}
            className="bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-[11px] px-3 py-1.5 rounded-sm shadow-xs transition cursor-pointer"
          >
            + Thêm tài liệu mới
          </button>
          <ChevronIcon expanded={isExpanded} />
        </div>
      </div>

      {/* TẦNG 2: DANH SÁCH CÁC NHÓM TRANG SLUG 1 (MỖI NHÓM MẶC ĐỊNH COLLAPSE) */}
      {isExpanded && (
        <div className="border-t border-gray-200 bg-gray-50/40 p-4 space-y-3">
          {loading ? (
            <div className="text-xs text-gray-500 py-8 text-center">
              Đang tải dữ liệu...
            </div>
          ) : (
            <>
              {/* Thanh tìm kiếm & điều khiển mở/thu gọn tất cả nhóm */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="relative flex-1 max-w-xl">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm nhanh theo tên tài liệu, mã sách, slug hoặc nhóm con..."
                    className="w-full bg-white border border-gray-300 rounded-sm pl-3 pr-8 py-1.5 text-xs focus:outline-none focus:border-[#e60049]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Xóa từ khóa tìm kiếm"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 text-xs font-bold cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {isSearching && (
                    <span className="text-[11px] font-semibold text-gray-600">
                      Tìm thấy <strong className="text-[#e60049]">{matchedCount}</strong> tài liệu
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleExpandAllGroups}
                    disabled={displayedGroups.length === 0}
                    className="px-2.5 py-1.5 bg-white hover:bg-gray-100 disabled:opacity-50 text-gray-700 border border-gray-300 text-[11px] font-bold rounded-sm transition cursor-pointer"
                  >
                    Mở tất cả nhóm
                  </button>
                  <button
                    type="button"
                    onClick={handleCollapseAllGroups}
                    disabled={displayedGroups.length === 0}
                    className="px-2.5 py-1.5 bg-white hover:bg-gray-100 disabled:opacity-50 text-gray-700 border border-gray-300 text-[11px] font-bold rounded-sm transition cursor-pointer"
                  >
                    Thu gọn tất cả
                  </button>
                </div>
              </div>

              {displayedGroups.length === 0 ? (
                <div className="bg-white border border-gray-200 rounded-sm p-6 text-center text-xs text-gray-500">
                  {isSearching
                    ? `Không tìm thấy tài liệu nào khớp với "${searchQuery.trim()}".`
                    : 'Chưa có trang cấp 1 hoặc tài liệu nào trong cơ sở dữ liệu.'}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {displayedGroups.map((group) => {
                    const isGroupExpanded = isSearching
                      ? true
                      : !!expandedSlugGroups[group.slug];
                    const hasEditingProductInGroup = Boolean(
                      editingProductId &&
                        editingProductSlug &&
                        group.products.some((p) => p.slug === editingProductSlug)
                    );

                    return (
                      <div
                        key={group.slug}
                        className="bg-white border border-gray-200 rounded-sm overflow-hidden"
                      >
                        <div
                          role="button"
                          tabIndex={0}
                          aria-expanded={isGroupExpanded}
                          onClick={() => {
                            if (!isSearching) {
                              toggleSlugGroup(group.slug);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (!isSearching) {
                              handleToggleKeyDown(e, () => toggleSlugGroup(group.slug));
                            }
                          }}
                          className={`px-3.5 py-2.5 flex items-center justify-between gap-2 select-none transition ${
                            isSearching ? 'cursor-default' : 'cursor-pointer hover:bg-gray-50'
                          } ${isGroupExpanded ? 'bg-gray-50/70' : 'bg-white'}`}
                        >
                          <div className="flex items-center gap-2 flex-wrap min-w-0">
                            <code
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-sm shrink-0 ${
                                group.isOrphanGroup
                                  ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                  : 'bg-gray-800 text-white'
                              }`}
                            >
                              /{group.slug}
                            </code>
                            <span className="text-xs font-extrabold text-gray-900 uppercase">
                              {group.name}
                            </span>
                            <span
                              className={`px-2 py-0.5 text-[11px] font-bold rounded-sm border shrink-0 ${
                                group.products.length > 0
                                  ? 'bg-[#fff5f7] text-[#e60049] border-[#e60049]/25'
                                  : 'bg-gray-100 text-gray-500 border-gray-200'
                              }`}
                            >
                              {group.products.length} tài liệu
                            </span>
                            {hasEditingProductInGroup && (
                              <span className="px-2 py-0.5 text-[10px] font-bold bg-[#fff5f7] text-[#e60049] border border-[#e60049]/40 rounded-sm shrink-0">
                                Đang chỉnh sửa
                              </span>
                            )}
                          </div>

                          <ChevronIcon expanded={isGroupExpanded} />
                        </div>

                        {isGroupExpanded && (
                          <div className="border-t border-gray-200 p-3 bg-white">
                            {group.products.length === 0 ? (
                              <div className="flex flex-wrap items-center justify-between gap-3 py-2 px-2 bg-gray-50 border border-dashed border-gray-300 rounded-sm">
                                <span className="text-xs text-gray-500">
                                  Trang <code>/{group.slug}</code> hiện chưa có tài liệu nào.
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onCreateNewProduct(
                                      group.isOrphanGroup ? undefined : group.slug
                                    )
                                  }
                                  className="px-3 py-1.5 bg-[#e60049] hover:bg-[#cc0041] text-white text-[11px] font-bold rounded-sm transition cursor-pointer"
                                >
                                  + Tạo tài liệu vào trang này
                                </button>
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                                {group.products.map((prod) => {
                                  const isEditingThis = Boolean(
                                    editingProductSlug && editingProductSlug === prod.slug
                                  );
                                  const activeFormats = (prod.formats || []).filter(
                                    (f) => f.is_active
                                  );

                                  return (
                                    <div
                                      key={prod.id || prod.slug}
                                      className={`p-3 rounded-sm border transition flex flex-col justify-between ${
                                        isEditingThis
                                          ? 'border-[#e60049] bg-[#fff5f7]'
                                          : 'border-gray-200 bg-white hover:border-gray-300'
                                      }`}
                                    >
                                      <div>
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="min-w-0">
                                            <span className="inline-block bg-[#e60049] text-white text-[9px] font-bold px-1.5 py-0.5 rounded-sm mr-1.5">
                                              {prod.badge_text || 'Mới'}
                                            </span>
                                            <span className="text-[10px] text-gray-500 font-semibold">
                                              {prod.code ? `[${prod.code}] • ` : ''}
                                              {prod.sub_section || prod.category_name || group.name}
                                            </span>
                                            <h3 className="text-xs font-bold text-gray-900 mt-1">
                                              {prod.title}
                                            </h3>
                                            <div className="text-[10px] text-gray-500 mt-0.5 break-all">
                                              Slug:{' '}
                                              <code>
                                                /{prod.category_slug || group.slug}/{prod.slug}
                                              </code>{' '}
                                              • Đọc thử:{' '}
                                              <strong>
                                                {(prod.preview_type || 'images').toUpperCase()}
                                              </strong>
                                            </div>
                                          </div>
                                        </div>

                                        {activeFormats.length > 0 && (
                                          <div className="flex flex-wrap gap-1 mt-2">
                                            {activeFormats.map((f) => (
                                              <span
                                                key={f.format_code}
                                                className="text-[10px] bg-gray-100 border border-gray-200 px-1.5 py-0.5 rounded-sm font-medium text-gray-700"
                                              >
                                                {f.format_code}: {formatVnd(f.price)}
                                              </span>
                                            ))}
                                          </div>
                                        )}
                                      </div>

                                      <div className="flex items-center justify-end gap-2 mt-2.5 pt-2 border-t border-gray-100">
                                        <button
                                          type="button"
                                          onClick={() => onOpenDetailCms(prod.slug)}
                                          className="px-2.5 py-1 bg-pink-50 hover:bg-pink-100 text-[#e60049] border border-pink-200 text-[10px] font-bold rounded-sm transition cursor-pointer"
                                        >
                                          Bố cục Cấp 2 ↗
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onSelectProductToEdit(prod)}
                                          className="px-2.5 py-1 bg-[#e60049] hover:bg-[#cc0041] text-white text-[10px] font-bold rounded-sm transition cursor-pointer"
                                        >
                                          Chỉnh sửa
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => onDeleteProduct(prod)}
                                          className="px-2 py-1 bg-gray-100 hover:bg-red-50 text-gray-600 hover:text-[#e60049] text-[10px] font-bold rounded-sm transition cursor-pointer"
                                        >
                                          Xóa
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
