import React, { useEffect, useState } from 'react';
import { apiClient } from '../../../api/client';
import { Product, ProductHeroBlockConfig } from '../../../types';
import { getClientErrorMessage } from '../../../utils/errorHandler';
import { buildProductUrl } from '../../../utils/urlHelper';
import { AdminProductDetailBuilder } from '../AdminProductDetailBuilder';
import { buildInitialDetailBlocksFromProduct } from '../../blocks/dynamic/DynamicProductDetailBlocks';

interface AdminProductDetailTabProps {
  products: Product[];
  setProducts: React.Dispatch<React.SetStateAction<Product[]>>;
  selectedDetailProductSlug: string;
  setSelectedDetailProductSlug: (slug: string) => void;
  onGoToProductsTab: () => void;
  onEditBasicProduct: (product: Product) => void;
  refreshCatalog: () => Promise<void>;
  showToast: (message: string) => void;
}

export const AdminProductDetailTab: React.FC<AdminProductDetailTabProps> = ({
  products,
  setProducts,
  selectedDetailProductSlug,
  setSelectedDetailProductSlug,
  onGoToProductsTab,
  onEditBasicProduct,
  refreshCatalog,
  showToast,
}) => {
  const [currentDetailProduct, setCurrentDetailProduct] = useState<Partial<Product> | null>(null);
  const [savingDetailBlocks, setSavingDetailBlocks] = useState(false);

  useEffect(() => {
    if (products.length > 0) {
      const slugToFind = selectedDetailProductSlug || products[0].slug;
      const found = products.find((p) => p.slug === slugToFind) || products[0];
      if (found) {
        if (!selectedDetailProductSlug) {
          setSelectedDetailProductSlug(found.slug);
        }
        const initialBlocks =
          Array.isArray(found.detail_blocks) && found.detail_blocks.length > 0
            ? found.detail_blocks
            : buildInitialDetailBlocksFromProduct(found);
        setCurrentDetailProduct({
          ...found,
          detail_blocks: initialBlocks,
        });
      }
    } else {
      setCurrentDetailProduct(null);
    }
  }, [selectedDetailProductSlug, products, setSelectedDetailProductSlug]);

  const handleSaveDetailBlocks = async () => {
    if (!currentDetailProduct || !currentDetailProduct.slug) return;
    setSavingDetailBlocks(true);
    try {
      const blocks = Array.isArray(currentDetailProduct.detail_blocks)
        ? currentDetailProduct.detail_blocks
        : [];
      const heroBlock = blocks.find((b) => b.type === 'product_hero');
      const heroImg = (heroBlock?.config as ProductHeroBlockConfig)?.image_url?.trim();
      const currentThumb = currentDetailProduct.thumbnail_url?.trim();
      const resolvedImage = heroImg || currentThumb || '';

      const updatedBlocks = blocks.map((b) => {
        if (b.type === 'product_hero') {
          return {
            ...b,
            config: {
              ...(b.config as any),
              image_url: resolvedImage,
            },
          };
        }
        return b;
      });

      const payloadToSave: Partial<Product> = {
        ...currentDetailProduct,
        thumbnail_url: resolvedImage,
        detail_blocks: updatedBlocks,
      };

      await apiClient.upsertProduct(payloadToSave);
      setProducts((prev) =>
        prev.map((p) =>
          p.slug === payloadToSave.slug ? { ...p, ...payloadToSave } : p
        )
      );
      await refreshCatalog();
      showToast(`Đã lưu cấu hình Trang cấp 2 cho "${currentDetailProduct.title}" thành công!`);
    } catch (err: any) {
      const detailed = getClientErrorMessage(err, true);
      showToast(detailed || `Lỗi lưu cấu hình Trang cấp 2 [${err?.code || 'SAVE_ERROR'}]: ${err?.message || 'Lỗi không xác định'}`);
    } finally {
      setSavingDetailBlocks(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header chuẩn hóa theo phong cách Combo CMS */}
      <div className="bg-white border border-gray-200 rounded-sm p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-extrabold text-gray-900 uppercase tracking-tight">
              CẤU HÌNH TRANG CẤP 2 - BỐ CỤC ĐỘNG CHI TIẾT SẢN PHẨM (/:CATEGORY/:SLUG)
            </h2>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-sm bg-pink-50 text-[#e60049] border border-pink-200">
              {products.length} TÀI LIỆU
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Tùy biến 6 phần chuẩn huytutor.io.vn (Mục lục, Đọc thử PDF/ảnh R2, Nhóm mẫu, Bảng giá, Accordion...) và gắn thêm bất kỳ khối Vạn năng nào.
          </p>
        </div>

        {currentDetailProduct && (
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={buildProductUrl(currentDetailProduct.category_slug, currentDetailProduct.slug)}
              target="_blank"
              rel="noopener noreferrer"
              className="border border-gray-300 bg-white hover:border-[#e60049] text-gray-700 font-bold text-xs px-3.5 py-2 rounded-sm transition"
            >
              👁️ Xem Trang Chi Tiết
            </a>
            <button
              type="button"
              onClick={handleSaveDetailBlocks}
              disabled={savingDetailBlocks}
              className="bg-[#e60049] hover:bg-[#cc0041] disabled:opacity-50 text-white font-bold text-xs px-5 py-2 rounded-sm transition shadow-sm"
            >
              {savingDetailBlocks ? 'Đang lưu...' : '💾 Lưu Cấu Hình Trang Chi Tiết'}
            </button>
          </div>
        )}
      </div>

      {products.length === 0 ? (
        <div className="bg-white border border-gray-200 rounded-sm p-8 text-center shadow-xs">
          <div className="text-3xl mb-2">📚</div>
          <h3 className="text-sm font-bold text-gray-800 uppercase tracking-tight">
            Kho tài liệu hiện chưa có sản phẩm nào
          </h3>
          <p className="text-xs text-gray-500 mt-1 max-w-md mx-auto">
            Trang cấp 2 là trang chi tiết cho từng tài liệu. Vui lòng tạo sản phẩm đầu tiên tại mục 1. Quản lý Sản phẩm trước khi thiết kế bố cục.
          </p>
          <button
            type="button"
            onClick={onGoToProductsTab}
            className="mt-4 px-4 py-2 bg-[#e60049] text-white text-xs font-bold rounded-sm hover:bg-[#cc0041] transition"
          >
            ➕ Đến mục 1. Quản lý Sản phẩm &amp; Tạo tài liệu
          </button>
        </div>
      ) : (
        <>
          <div className="bg-white border border-gray-200 rounded-sm p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <label className="text-xs font-bold text-gray-700 whitespace-nowrap">
                Chọn tài liệu để thiết kế bố cục:
              </label>
              <select
                value={selectedDetailProductSlug || products[0]?.slug}
                onChange={(e) => setSelectedDetailProductSlug(e.target.value)}
                className="border border-gray-300 rounded-sm px-3 py-1.5 text-xs font-bold text-gray-800 bg-white flex-1 min-w-0 max-w-xl focus:border-[#e60049] focus:outline-none"
              >
                {products.map((p) => (
                  <option key={p.id || p.slug} value={p.slug}>
                    {p.code ? `[${p.code}] ` : ''}{p.title} ({p.category_name || p.category_slug})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => {
                if (currentDetailProduct) {
                  onEditBasicProduct(currentDetailProduct as Product);
                }
              }}
              className="text-xs font-semibold text-gray-600 hover:text-[#e60049] underline"
            >
              Chỉnh sửa thông tin cơ bản &amp; giá ↗
            </button>
          </div>

          {currentDetailProduct && (
            <AdminProductDetailBuilder
              product={currentDetailProduct}
              allProducts={products}
              defaultExpanded={false}
              onChangeBlocks={(nextBlocks) => {
                const heroBlock = nextBlocks.find((b) => b.type === 'product_hero');
                const heroImg = (heroBlock?.config as ProductHeroBlockConfig)?.image_url;
                setCurrentDetailProduct((prev) =>
                  prev
                    ? {
                        ...prev,
                        detail_blocks: nextBlocks,
                        thumbnail_url: heroImg !== undefined ? heroImg : prev.thumbnail_url,
                      }
                    : null
                );
              }}
              showToast={showToast}
            />
          )}
        </>
      )}
    </div>
  );
};
