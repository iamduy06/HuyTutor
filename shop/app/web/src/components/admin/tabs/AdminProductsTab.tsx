import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiClient } from '../../../api/client';
import {
  CascadeDeleteProductReport,
  CategoryItem,
  FlashcardDeckOption,
  Product,
  ProductDetailBlockItem,
  ProductFormat,
  ProductHeroBlockConfig,
  ProductIntroBlockConfig,
  ProductSpec,
  SampleGroupsBlockConfig,
  TopicAccordionBlockConfig,
  UI_FORMATS,
  UiFormatCode,
} from '../../../types';
import { getClientErrorMessage } from '../../../utils/errorHandler';
import { buildProductUrl } from '../../../utils/urlHelper';
import { AdminProductDetailBuilder } from '../AdminProductDetailBuilder';
import { buildInitialDetailBlocksFromProduct } from '../../blocks/dynamic/DynamicProductDetailBlocks';
import { ProductDeleteReportModal } from '../../product/ProductDeleteReportModal';
import { R2ImageUploader } from '../../media/R2ImageUploader';
import { R2MultiImageUploader } from '../../media/R2MultiImageUploader';
import { AdminProductCatalogAccordion } from '../AdminProductCatalogAccordion';

const DEFAULT_FORMATS: ProductFormat[] = [
  { format_code: 'Word', price: '' as any, is_active: true, drive_url: '' },
  { format_code: 'PDF', price: '' as any, is_active: true, drive_url: '' },
  { format_code: 'Flashcard', price: '' as any, is_active: true, drive_url: '' },
  { format_code: 'Trang tính', price: '' as any, is_active: false, drive_url: '' },
  { format_code: 'Thiết kế', price: '' as any, is_active: false, drive_url: '' },
];

const createEmptyProductDraft = (overrides?: Partial<Product>): Partial<Product> => ({
  title: '',
  code: '',
  slug: '',
  category_slug: 'high-school',
  sub_section: '',
  badge_text: '',
  google_form_product_name: '',
  cover_tag: '',
  short_desc: '',
  thumbnail_url: '',
  preview_type: 'images',
  sample_pdf_source: 'r2',
  sample_pdf_url: '',
  watermark_enabled: false,
  watermark_text: '',
  preview_images: [],
  specs: [],
  topics: [],
  features: [],
  detail_blocks: [],
  is_combo_eligible: true,
  is_active: true,
  formats: DEFAULT_FORMATS.map((f) => ({ ...f })),
  linked_deck_ids: [],
  ...overrides,
});

interface AdminProductsTabProps {
  products: Product[];
  categories: CategoryItem[];
  flashcardDecks: FlashcardDeckOption[];
  loading: boolean;
  pendingEditProduct: Product | null;
  onClearPendingEditProduct: () => void;
  onOpenDetailCms: (slug: string) => void;
  loadOverview: () => Promise<void>;
  refreshCatalog: () => Promise<void>;
  showToast: (message: string) => void;
}

export const AdminProductsTab: React.FC<AdminProductsTabProps> = ({
  products,
  categories,
  flashcardDecks,
  loading,
  pendingEditProduct,
  onClearPendingEditProduct,
  onOpenDetailCms,
  loadOverview,
  refreshCatalog,
  showToast,
}) => {
  const [saving, setSaving] = useState(false);
  const [deckSearchQuery, setDeckSearchQuery] = useState('');
  const [newPreviewImageUrl, setNewPreviewImageUrl] = useState('');
  const [isFormatsExpanded, setIsFormatsExpanded] = useState(false);
  const [isDecksExpanded, setIsDecksExpanded] = useState(false);
  const [isProductCatalogExpanded, setIsProductCatalogExpanded] = useState(false);
  const [isAdvancedFieldsExpanded, setIsAdvancedFieldsExpanded] = useState(false);
  const productFormRef = useRef<HTMLFormElement | null>(null);

  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [deleteReport, setDeleteReport] = useState<CascadeDeleteProductReport | null>(null);
  const [isDeletingProduct, setIsDeletingProduct] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Partial<Product>>(() => createEmptyProductDraft());

  const scrollToProductForm = () => {
    window.requestAnimationFrame(() => {
      if (productFormRef.current) {
        productFormRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.setTimeout(() => productFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
      }
    });
  };

  const subSectionSuggestions = useMemo(() => {
    const normalizeSlug = (s?: string | null) =>
      typeof s === 'string' ? s.trim().replace(/^\/+|\/+$/g, '').toLowerCase() : '';
    const activeCatSlug = normalizeSlug(editingProduct.category_slug);
    const seen = new Set<string>();
    const list: string[] = [];
    const addSuggestion = (val?: string | null) => {
      const trimmed = typeof val === 'string' ? val.trim() : '';
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(trimmed);
      }
    };

    if (activeCatSlug) {
      products
        .filter((p) => normalizeSlug(p.category_slug) === activeCatSlug)
        .forEach((p) => addSuggestion(p.sub_section));

      const matchedCat = categories.find((c) => normalizeSlug(c.slug) === activeCatSlug);
      if (matchedCat && Array.isArray(matchedCat.blocks)) {
        matchedCat.blocks.forEach((b) => {
          if (b?.type === 'category_section' && b.config) {
            addSuggestion((b.config as any).sub_section_filter);
            addSuggestion((b.config as any).title);
          }
        });
      }
    }

    return list.sort((a, b) => a.localeCompare(b, 'vi'));
  }, [editingProduct.category_slug, products, categories]);

  const handleSelectProductToEdit = (prod: Product) => {
    const mergedFormats: ProductFormat[] = UI_FORMATS.map((code) => {
      const found = (prod.formats || []).find((f) => f.format_code === code);
      return found || { format_code: code, price: '' as any, is_active: false, drive_url: '' };
    });

    const initialBlocks: ProductDetailBlockItem[] =
      Array.isArray(prod.detail_blocks) && prod.detail_blocks.length > 0
        ? prod.detail_blocks
        : buildInitialDetailBlocksFromProduct(prod);

    // Đồng bộ 2 chiều: nếu 1 trong 2 nơi có URL ảnh thì cả hai cùng nhận
    const heroBlock = initialBlocks.find((b) => b.type === 'product_hero');
    const heroImg = (heroBlock?.config as ProductHeroBlockConfig)?.image_url?.trim();
    const resolvedImage = prod.thumbnail_url?.trim() || heroImg || '';

    const syncedBlocks = initialBlocks.map((b) =>
      b.type === 'product_hero' ? { ...b, config: { ...(b.config as any), image_url: resolvedImage } } : b
    );

    setEditingProduct({
      ...prod,
      thumbnail_url: resolvedImage,
      formats: mergedFormats,
      specs: prod.specs?.length ? [...prod.specs] : [],
      topics: prod.topics?.length ? [...prod.topics] : [],
      features: prod.features?.length ? [...prod.features] : [],
      preview_images: prod.preview_images ? [...prod.preview_images] : [],
      detail_blocks: syncedBlocks,
      linked_deck_ids: Array.isArray(prod.linked_deck_ids) ? [...prod.linked_deck_ids] : [],
    });
    setIsFormatsExpanded(false);
    setIsDecksExpanded(false);
    setIsProductCatalogExpanded(false);
    scrollToProductForm();
  };

  useEffect(() => {
    if (pendingEditProduct) {
      handleSelectProductToEdit(pendingEditProduct);
      onClearPendingEditProduct();
    }
  }, [pendingEditProduct]);

  const handleResetNewProduct = (presetCategorySlug?: string, options?: { skipScroll?: boolean }) => {
    const validPresetSlug =
      typeof presetCategorySlug === 'string' && presetCategorySlug.trim() ? presetCategorySlug.trim() : '';
    const targetCategorySlug = validPresetSlug || categories[0]?.slug || 'high-school';
    const matchedCat = categories.find((c) => c.slug === targetCategorySlug);

    setEditingProduct(
      createEmptyProductDraft({
        id: undefined,
        category_id: matchedCat?.id || '',
        category_slug: targetCategorySlug,
        category_name: matchedCat?.name || '',
      })
    );
    setIsFormatsExpanded(false);
    setIsDecksExpanded(false);
    setIsProductCatalogExpanded(false);
    if (!options?.skipScroll) scrollToProductForm();
  };

  const handleFormatChange = (
    formatCode: UiFormatCode,
    field: 'price' | 'is_active' | 'drive_url',
    value: number | boolean | string
  ) => {
    setEditingProduct((prev) => ({
      ...prev,
      formats: (prev.formats || DEFAULT_FORMATS).map((fmt) =>
        fmt.format_code === formatCode ? { ...fmt, [field]: value } : fmt
      ),
    }));
  };

  const syncFieldsWithBlocks = (
    prev: Partial<Product>,
    patch: Partial<Product>
  ): Partial<Product> => {
    const blocks = Array.isArray(prev.detail_blocks) ? [...prev.detail_blocks] : [];
    const nextBlocks = blocks.map((b) => {
      if (b.type === 'product_hero' && patch.specs !== undefined) {
        return {
          ...b,
          config: { ...(b.config as ProductHeroBlockConfig), specs: patch.specs },
        };
      }
      if (b.type === 'product_intro' && patch.features !== undefined) {
        const oldBullets = ((b.config as ProductIntroBlockConfig)?.bullets || []);
        const newBullets = patch.features.map((text, idx) => ({
          id: oldBullets[idx]?.id || `bullet_${Date.now()}_${idx}`,
          text,
          is_highlight: Boolean(oldBullets[idx]?.is_highlight),
        }));
        return {
          ...b,
          config: { ...(b.config as ProductIntroBlockConfig), bullets: newBullets },
        };
      }
      if (b.type === 'topic_accordion' && patch.topics !== undefined) {
        const tCfg = b.config as TopicAccordionBlockConfig;
        const accordions = Array.isArray(tCfg?.accordions) ? [...tCfg.accordions] : [];
        if (accordions.length > 0) {
          accordions[0] = { ...accordions[0], items: patch.topics };
        } else {
          accordions.push({
            id: 'acc_1',
            title: 'Danh sách các chủ đề trong bộ tài liệu',
            default_open: true,
            items: patch.topics,
          });
        }
        return {
          ...b,
          config: { ...tCfg, accordions },
        };
      }
      if (b.type === 'sample_groups' && patch.preview_images !== undefined) {
        const sCfg = b.config as SampleGroupsBlockConfig;
        const groups = Array.isArray(sCfg?.groups) ? [...sCfg.groups] : [];
        if (groups.length > 0) {
          groups[0] = { ...groups[0], images: patch.preview_images };
        }
        return {
          ...b,
          config: { ...sCfg, groups },
        };
      }
      return b;
    });
    return { ...prev, ...patch, detail_blocks: nextBlocks };
  };

  const handleSpecChange = (idx: number, key: keyof ProductSpec, val: string) => {
    setEditingProduct((prev) => {
      const list = [...(prev.specs || [])];
      list[idx] = { ...list[idx], [key]: val };
      return syncFieldsWithBlocks(prev, { specs: list });
    });
  };

  const handleAddSpec = () =>
    setEditingProduct((prev) =>
      syncFieldsWithBlocks(prev, {
        specs: [...(prev.specs || []), { label: 'Thông số mới', val: 'Nội dung thông số' }],
      })
    );

  const handleRemoveSpec = (idx: number) =>
    setEditingProduct((prev) =>
      syncFieldsWithBlocks(prev, {
        specs: (prev.specs || []).filter((_, i) => i !== idx),
      })
    );

  const updateListField = (field: 'topics' | 'features', updater: (list: string[]) => string[]) =>
    setEditingProduct((prev) => {
      const nextList = updater([...(prev[field] || [])]);
      return syncFieldsWithBlocks(prev, { [field]: nextList });
    });

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct.title?.trim()) {
      showToast('Vui lòng nhập Tên tài liệu.');
      return;
    }

    setSaving(true);
    try {
      const blocks = Array.isArray(editingProduct.detail_blocks) ? editingProduct.detail_blocks : [];
      const payloadToSave: Partial<Product> = { ...editingProduct };

      const normalizeCatSlug = (s?: string | null) =>
        typeof s === 'string' ? s.trim().replace(/^\/+|\/+$/g, '').toLowerCase() : '';
      const targetCatSlug = normalizeCatSlug(payloadToSave.category_slug);
      const matchedSaveCat = categories.find((c) => normalizeCatSlug(c.slug) === targetCatSlug);
      if (matchedSaveCat) {
        payloadToSave.category_id = matchedSaveCat.id;
        payloadToSave.category_slug = matchedSaveCat.slug;
        payloadToSave.category_name = matchedSaveCat.name;
      }
      payloadToSave.sub_section = typeof payloadToSave.sub_section === 'string' ? payloadToSave.sub_section.trim() : '';

      // Đồng bộ 2 chiều thumbnail_url và khối product_hero (Single Source of Truth)
      const existingHero = blocks.find((b) => b.type === 'product_hero');
      const heroUrl = (existingHero?.config as ProductHeroBlockConfig)?.image_url?.trim();
      const resolvedImage = editingProduct.thumbnail_url?.trim() || heroUrl || '';

      payloadToSave.thumbnail_url = resolvedImage;
      const updatedBlocks = blocks.map((b) =>
        b.type === 'product_hero' ? { ...b, config: { ...(b.config as any), image_url: resolvedImage } } : b
      );
      payloadToSave.detail_blocks = updatedBlocks;

      const heroBlock = updatedBlocks.find((b) => b.type === 'product_hero');
      if (heroBlock?.config) {
        const hCfg = heroBlock.config as ProductHeroBlockConfig;
        if (Array.isArray(hCfg.specs) && hCfg.specs.length > 0) payloadToSave.specs = hCfg.specs;
      }

      const introBlock = blocks.find((b) => b.type === 'product_intro');
      if (introBlock?.config) {
        const iCfg = introBlock.config as ProductIntroBlockConfig;
        if (Array.isArray(iCfg.paragraphs)) {
          payloadToSave.short_desc = iCfg.paragraphs.filter((p) => p && p.trim()).join('\n\n');
        }
        if (Array.isArray(iCfg.bullets)) {
          payloadToSave.features = iCfg.bullets.map((b) => (b.text || '').trim()).filter(Boolean);
        }
      }

      const topicBlock = blocks.find((b) => b.type === 'topic_accordion');
      if (topicBlock?.config) {
        const tCfg = topicBlock.config as TopicAccordionBlockConfig;
        const firstAcc = (tCfg.accordions || [])[0];
        if (firstAcc && Array.isArray(firstAcc.items) && firstAcc.items.length > 0) {
          payloadToSave.topics = firstAcc.items;
        }
      }

      const sampleBlock = blocks.find((b) => b.type === 'sample_groups');
      if (sampleBlock?.config) {
        const sCfg = sampleBlock.config as SampleGroupsBlockConfig;
        const allImages = (sCfg.groups || []).flatMap((g) => g.images || []).filter(Boolean);
        if (allImages.length > 0) payloadToSave.preview_images = allImages;
      }

      const res = await apiClient.upsertProduct(payloadToSave);
      showToast(`Đã lưu cấu hình tài liệu "${editingProduct.title || editingProduct.slug}" thành công!`);
      await loadOverview();
      await refreshCatalog();
      const mergedSavedFormats: ProductFormat[] = UI_FORMATS.map((code) => {
        const found = (res.product.formats || []).find((f) => f.format_code === code);
        return found || { format_code: code, price: '' as any, is_active: false, drive_url: '' };
      });
      setEditingProduct({
        ...res.product,
        formats: mergedSavedFormats,
        detail_blocks:
          Array.isArray(res.product.detail_blocks) && res.product.detail_blocks.length > 0
            ? res.product.detail_blocks
            : updatedBlocks,
      });
    } catch (err: any) {
      const detailed = getClientErrorMessage(err, true);
      showToast(detailed || `Lỗi lưu sản phẩm [${err?.code || 'UPSERT_FAILED'}]: ${err?.message || 'Lỗi không xác định'}`);
    } finally {
      setSaving(false);
    }
  };

  const handleOpenDeleteModal = (prod: Product) => {
    setProductToDelete(prod);
    setDeleteReport(null);
  };

  const handleConfirmDeleteProduct = async () => {
    if (!productToDelete) return;
    setIsDeletingProduct(true);
    try {
      const deletedTarget = productToDelete;
      const res = await apiClient.deleteProduct(deletedTarget.slug);
      if (
        editingProduct.slug === deletedTarget.slug ||
        (editingProduct.id && editingProduct.id === deletedTarget.id)
      ) {
        handleResetNewProduct(undefined, { skipScroll: true });
      }
      if (res.report) {
        setDeleteReport(res.report);
      } else {
        showToast(res.message);
        setProductToDelete(null);
      }
      await loadOverview();
      await refreshCatalog();
    } catch (err: any) {
      showToast(getClientErrorMessage(err, true) || err?.message || 'Lỗi xóa sản phẩm.');
      setProductToDelete(null);
    } finally {
      setIsDeletingProduct(false);
    }
  };

  const filteredDecks = useMemo(() => {
    if (!deckSearchQuery.trim()) return flashcardDecks;
    const q = deckSearchQuery.trim().toLowerCase();
    return flashcardDecks.filter(
      (d) =>
        (d.title || '').toLowerCase().includes(q) ||
        (d.description || '').toLowerCase().includes(q) ||
        (d.level || '').toLowerCase().includes(q)
    );
  }, [flashcardDecks, deckSearchQuery]);

  const handleToggleDeck = (deckId: string) => {
    setEditingProduct((prev) => {
      const current = prev.linked_deck_ids || [];
      const next = current.includes(deckId) ? current.filter((id) => id !== deckId) : [...current, deckId];
      return { ...prev, linked_deck_ids: next };
    });
  };

  const handleRemoveDeck = (deckId: string) =>
    setEditingProduct((prev) => ({
      ...prev,
      linked_deck_ids: (prev.linked_deck_ids || []).filter((id) => id !== deckId),
    }));

  return (
    <div className="space-y-5">
      {/* Khối trên (Full-width, mặc định collapse): Kho Tài liệu phân nhóm theo Trang Slug 1 */}
      <AdminProductCatalogAccordion
        products={products}
        categories={categories}
        loading={loading}
        editingProductId={editingProduct.id}
        editingProductSlug={editingProduct.slug}
        editingProductTitle={editingProduct.title}
        isExpanded={isProductCatalogExpanded}
        onToggleExpanded={() => setIsProductCatalogExpanded((prev) => !prev)}
        onCreateNewProduct={(presetCategorySlug) => handleResetNewProduct(presetCategorySlug)}
        onSelectProductToEdit={handleSelectProductToEdit}
        onOpenDetailCms={onOpenDetailCms}
        onDeleteProduct={handleOpenDeleteModal}
      />

      {/* Khối dưới (Full-width 100%): Form cấu hình chi tiết Sản phẩm */}
      <form
        ref={productFormRef}
        onSubmit={handleSaveProduct}
        className="w-full bg-white border border-gray-200 rounded-sm p-5 shadow-xs space-y-5 scroll-mt-4"
      >
        <div className="border-b border-gray-200 pb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-[#e60049] text-white">
                {editingProduct.id ? 'BIÊN TẬP' : 'TẠO MỚI'}
              </span>
              <h2 className="text-sm font-black text-gray-900 uppercase">
                {editingProduct.id ? `Chỉnh sửa: ${editingProduct.title}` : 'Tạo tài liệu mới vào Database'}
              </h2>
            </div>
            <p className="text-[11px] text-gray-500 mt-1">
              Thiết lập thông tin sách, ảnh bìa Cloudflare R2, giá 5 định dạng và các khối đọc thử.
            </p>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs px-4 py-2 rounded-sm transition shadow-xs"
          >
            {saving ? 'Đang lưu...' : 'Lưu cấu hình sản phẩm'}
          </button>
        </div>

        {/* 1. Thông tin cơ bản */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-gray-700 mb-1">
              Tên hiển thị tài liệu (Title) *
            </label>
            <input
              type="text"
              required
              value={editingProduct.title || ''}
              onChange={(e) =>
                setEditingProduct((prev) => ({
                  ...prev,
                  title: e.target.value,
                  google_form_product_name: prev.google_form_product_name || e.target.value,
                }))
              }
              className="w-full border border-gray-300 rounded-sm px-3 py-2 text-xs"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-bold text-[#e60049] mb-1">
              Tên sản phẩm chuẩn gửi vào Google Form (`entry.2088729906`) *
            </label>
            <input
              type="text"
              required
              value={editingProduct.google_form_product_name || ''}
              onChange={(e) => setEditingProduct((prev) => ({ ...prev, google_form_product_name: e.target.value }))}
              className="w-full border border-[#e60049]/50 bg-[#fff5f7]/30 rounded-sm px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-gray-700 mb-1">
              Mã sách (Code) &amp; Đường dẫn Slug
            </label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                placeholder="Mã: B2C2-30"
                value={editingProduct.code || ''}
                onChange={(e) => setEditingProduct((prev) => ({ ...prev, code: e.target.value }))}
                className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                placeholder="slug-tai-lieu"
                value={editingProduct.slug || ''}
                onChange={(e) => setEditingProduct((prev) => ({ ...prev, slug: e.target.value }))}
                className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-gray-700 mb-1">
              Danh mục &amp; Nhóm con (Sub-section)
            </label>
            <div className="grid grid-cols-2 gap-2">
              <select
                value={editingProduct.category_slug || categories[0]?.slug || 'high-school'}
                onChange={(e) => {
                  const nextSlug = e.target.value;
                  const matchedCat = categories.find((c) => c.slug === nextSlug);
                  setEditingProduct((prev) => ({
                    ...prev,
                    category_id: matchedCat?.id || '',
                    category_slug: nextSlug,
                    category_name: matchedCat?.name || prev.category_name || '',
                  }));
                }}
                className="w-full border border-gray-300 rounded-sm px-2 py-1.5 text-xs bg-white"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.slug}>{c.name}</option>
                ))}
                {editingProduct.category_slug &&
                  !categories.some((c) => c.slug === editingProduct.category_slug) && (
                    <option value={editingProduct.category_slug}>
                      {editingProduct.category_name || editingProduct.category_slug}
                    </option>
                  )}
              </select>
              <input
                type="text"
                list="admin-sub-section-suggestions"
                placeholder="Chọn hoặc nhập nhóm con (VD: Đọc hiểu Lớp 9)"
                value={editingProduct.sub_section || ''}
                onChange={(e) => setEditingProduct((prev) => ({ ...prev, sub_section: e.target.value }))}
                className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs"
              />
              <datalist id="admin-sub-section-suggestions">
                {subSectionSuggestions.map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            </div>
            <div className="text-[11px] text-gray-500 mt-1">
              Đường dẫn trang chi tiết:{' '}
              <code className="text-[#e60049] font-semibold">
                {buildProductUrl(editingProduct.category_slug, editingProduct.slug)}
              </code>
            </div>
          </div>
        </div>

        {/* KHỐI 2: ẢNH BÌA THUMBNAIL (CLOUDFLARE R2) */}
        <div className="bg-white border border-gray-200 rounded-md p-4 shadow-xs space-y-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-purple-600 text-white">
                KHỐI 2
              </span>
              <h3 className="text-xs font-black text-gray-900 uppercase">
                [ẢNH BÌA THUMBNAIL &amp; KHUNG HERO TRANG CHI TIẾT] - [TẢI ẢNH BÌA SÁCH LÊN CLOUDFLARE R2 VÀ ĐỒNG BỘ TỰ ĐỘNG VỚI KHỐI HERO TRANG CẤP 2]
              </h3>
            </div>
            <p className="text-[11px] text-gray-500 mt-1">
              Tải ảnh bìa sách lên Cloudflare R2 với tên 12 số thời gian thực. Ảnh này sẽ tự động đồng bộ sang Khối Hero Trang cấp 2 và hiển thị ở Trang chủ, Danh mục, Giỏ hàng. Khi có ảnh preview, bấm dấu ✕ ở góc trên bên phải để xóa vĩnh viễn khỏi R2.
            </p>
          </div>

          <R2ImageUploader
            imageUrl={
              editingProduct.thumbnail_url ||
              (editingProduct.detail_blocks?.find((b) => b.type === 'product_hero')?.config as any)?.image_url ||
              ''
            }
            onUrlChange={(url) =>
              setEditingProduct((prev) => ({
                ...prev,
                thumbnail_url: url,
                detail_blocks: (Array.isArray(prev.detail_blocks) ? prev.detail_blocks : []).map((b) =>
                  b.type === 'product_hero' ? { ...b, config: { ...(b.config as any), image_url: url } } : b
                ),
              }))
            }
            folder="thumbnails"
            pageLevel1={editingProduct.category_name || 'San pham'}
            pageLevel2={editingProduct.title || editingProduct.slug || 'Thumbnail'}
            fitMode="contain"
            maxPreviewHeight="max-h-40"
            successUploadToast="Đã tải ảnh bìa lên Cloudflare R2 thành công!"
            successDeleteToast="Đã xoá ảnh thành công"
          />
        </div>

        {/* 3. Bảng cấu hình 5 Định dạng & Giá riêng biệt + Ánh xạ Google Form tự động */}
        <div className="border border-gray-200 rounded-sm bg-white overflow-hidden shadow-2xs">
          <div
            onClick={() => setIsFormatsExpanded(!isFormatsExpanded)}
            className="p-3.5 sm:p-4 flex items-center justify-between gap-3 cursor-pointer select-none hover:bg-gray-50/80 transition"
            role="button"
            aria-expanded={isFormatsExpanded}
          >
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <span className="text-xs font-extrabold text-gray-900 uppercase">
                [CẤU HÌNH 5 ĐỊNH DẠNG HIỂN THỊ &amp; GIÁ BÁN RIÊNG BIỆT] - [Cấu hình bật bán, giá bán và liên kết tài liệu Google Drive cho từng định dạng]
              </span>
              <span className="px-2 py-0.5 text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-sm shrink-0">
                {(editingProduct.formats || DEFAULT_FORMATS).filter((f) => f.is_active).length}/5 định dạng đang bật
              </span>
            </div>
            <span className="text-gray-700 p-1 flex items-center justify-center shrink-0">
              <svg
                className={`w-4 h-4 transition-transform duration-200 ${isFormatsExpanded ? 'rotate-180' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 9l-7 7-7-7" />
              </svg>
            </span>
          </div>

          {isFormatsExpanded && (
            <div className="p-4 pt-0 border-t border-gray-100 space-y-3">
              <div className="overflow-x-auto mt-3">
                <table className="w-full text-xs border-collapse border border-gray-200">
                  <thead>
                    <tr className="bg-gray-100 text-gray-800 font-bold">
                      <th className="border border-gray-200 p-2 text-left">Bật bán</th>
                      <th className="border border-gray-200 p-2 text-left">Định dạng trên Web</th>
                      <th className="border border-gray-200 p-2 text-left">Giá bán (VNĐ)</th>
                      <th className="border border-gray-200 p-2 text-left">
                        Đường link Google Drive (File gốc / Thư mục)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {(editingProduct.formats || DEFAULT_FORMATS).map((fmt) => (
                      <tr key={fmt.format_code}>
                        <td className="border border-gray-200 p-2 text-center">
                          <input
                            type="checkbox"
                            checked={fmt.is_active}
                            onChange={(e) => handleFormatChange(fmt.format_code, 'is_active', e.target.checked)}
                            className="accent-[#e60049] w-4 h-4"
                          />
                        </td>
                        <td className="border border-gray-200 p-2 font-bold text-gray-900">{fmt.format_code}</td>
                        <td className="border border-gray-200 p-2">
                          <input
                            type="number"
                            min={0}
                            step={1000}
                            placeholder="Để trống"
                            value={fmt.price === 0 || fmt.price === '' || fmt.price === undefined || fmt.price === null ? '' : fmt.price}
                            onChange={(e) =>
                              handleFormatChange(fmt.format_code, 'price', e.target.value === '' ? ('' as any) : Number(e.target.value))
                            }
                            className="w-32 border border-gray-300 rounded-sm px-2 py-1 text-xs font-bold"
                          />
                        </td>
                        <td className="border border-gray-200 p-2">
                          {fmt.format_code === 'Flashcard' ? (
                            <div className="flex items-center gap-1.5 text-gray-400 italic text-[11px] py-1">
                              <span className="inline-block w-2 h-2 rounded-full bg-blue-400"></span>
                              Tự động xử lý tài khoản Flashcard
                            </div>
                          ) : (
                            <div className="flex items-center gap-2">
                              <input
                                type="url"
                                value={fmt.drive_url || ''}
                                placeholder="https://drive.google.com/..."
                                onChange={(e) => handleFormatChange(fmt.format_code, 'drive_url', e.target.value)}
                                className="w-full min-w-[220px] border border-gray-300 rounded-sm px-2 py-1 text-xs font-mono"
                              />
                              {fmt.drive_url && (
                                <a
                                  href={fmt.drive_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Mở thử liên kết"
                                  className="text-gray-600 hover:text-[#e60049] text-xs px-2 py-1 border border-gray-200 rounded-sm hover:border-[#e60049] transition shrink-0 whitespace-nowrap"
                                >
                                  Mở thử
                                </a>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* KHỐI LIÊN KẾT BỘ THẺ FLASHCARD (DECKS) */}
        <div className="border border-gray-200 rounded-sm bg-white overflow-hidden shadow-2xs">
          <div
            onClick={() => setIsDecksExpanded(!isDecksExpanded)}
            className="p-3.5 sm:p-4 flex items-center justify-between gap-3 cursor-pointer select-none hover:bg-gray-50/80 transition"
            role="button"
            aria-expanded={isDecksExpanded}
          >
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <span className="text-xs font-extrabold text-gray-900 uppercase">
                [LIÊN KẾT BỘ THẺ FLASHCARD (DECKS)] - [Chọn một hoặc nhiều bộ thẻ Flashcard cấp quyền cho tài khoản học sinh khi mua]
              </span>
              <span className="px-2 py-0.5 text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200 rounded-sm shrink-0">
                Đã chọn: {(editingProduct.linked_deck_ids || []).length} bộ thẻ
              </span>
            </div>
            <div className="shrink-0 flex items-center gap-2">
              {(editingProduct.linked_deck_ids || []).length > 0 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingProduct((prev) => ({ ...prev, linked_deck_ids: [] }));
                  }}
                  className="text-[11px] text-gray-500 hover:text-red-600 underline font-medium cursor-pointer"
                >
                  Bỏ chọn tất cả
                </button>
              )}
              <span className="text-gray-700 p-1 flex items-center justify-center">
                <svg
                  className={`w-4 h-4 transition-transform duration-200 ${isDecksExpanded ? 'rotate-180' : ''}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 9l-7 7-7-7" />
                </svg>
              </span>
            </div>
          </div>

          {isDecksExpanded && (
            <div className="p-4 pt-0 border-t border-gray-100 space-y-3">
              {(editingProduct.linked_deck_ids || []).length > 0 && (
                <div className="flex flex-wrap gap-1.5 p-2 bg-gray-50 border border-gray-200 rounded-sm mt-3">
                  {(editingProduct.linked_deck_ids || []).map((id) => {
                    const deck = flashcardDecks.find((d) => d.id === id);
                    return (
                      <span
                        key={id}
                        className="inline-flex items-center gap-1.5 px-2 py-1 bg-white border border-blue-300 text-blue-900 text-xs rounded-sm shadow-xs font-medium"
                      >
                        <span className="truncate max-w-[200px]" title={deck?.title || id}>
                          {deck?.title || id}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveDeck(id)}
                          className="text-gray-400 hover:text-red-600 font-bold ml-0.5 leading-none cursor-pointer"
                          title="Gỡ bộ thẻ này"
                        >
                          ✕
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              <div className="relative mt-2">
                <input
                  type="text"
                  value={deckSearchQuery}
                  onChange={(e) => setDeckSearchQuery(e.target.value)}
                  placeholder="Tìm kiếm bộ thẻ Flashcard theo tên, mô tả hoặc trình độ..."
                  className="w-full border border-gray-300 rounded-sm px-3 py-1.5 text-xs focus:outline-none focus:border-blue-500 font-medium"
                />
                {deckSearchQuery && (
                  <button
                    type="button"
                    onClick={() => setDeckSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 text-xs font-bold cursor-pointer"
                  >
                    ✕
                  </button>
                )}
              </div>

              <div className="border border-gray-200 rounded-sm max-h-56 overflow-y-auto divide-y divide-gray-100 bg-white">
                {filteredDecks.length === 0 ? (
                  <div className="p-4 text-center text-xs text-gray-400 italic">
                    {flashcardDecks.length === 0
                      ? 'Chưa có bộ thẻ Flashcard nào trong hệ thống.'
                      : 'Không tìm thấy bộ thẻ nào khớp với từ khóa tìm kiếm.'}
                  </div>
                ) : (
                  filteredDecks.map((deck) => {
                    const isSelected = (editingProduct.linked_deck_ids || []).includes(deck.id);
                    return (
                      <label
                        key={deck.id}
                        className={`flex items-start gap-2.5 p-2.5 cursor-pointer text-xs transition select-none ${
                          isSelected ? 'bg-blue-50/60' : 'hover:bg-gray-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleDeck(deck.id)}
                          className="mt-0.5 rounded-sm border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-gray-900 truncate">{deck.title}</span>
                            {deck.level && (
                              <span className="px-1.5 py-0.2 bg-gray-100 text-gray-600 text-[10px] font-mono rounded-sm border border-gray-200 uppercase">
                                {deck.level}
                              </span>
                            )}
                          </div>
                          {deck.description && (
                            <p className="text-[11px] text-gray-500 truncate mt-0.5">{deck.description}</p>
                          )}
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* 4. Trình thiết kế Bố cục Động Trang cấp 2 (6 Phần chuẩn huytutor.io.vn) */}
        <AdminProductDetailBuilder
          product={editingProduct}
          allProducts={products}
          onChangeBlocks={(nextBlocks) => {
            const heroBlock = nextBlocks.find((b) => b.type === 'product_hero');
            const heroCfg = heroBlock?.config as ProductHeroBlockConfig | undefined;
            const introBlock = nextBlocks.find((b) => b.type === 'product_intro');
            const introCfg = introBlock?.config as ProductIntroBlockConfig | undefined;
            const topicBlock = nextBlocks.find((b) => b.type === 'topic_accordion');
            const topicCfg = topicBlock?.config as TopicAccordionBlockConfig | undefined;
            const sampleBlock = nextBlocks.find((b) => b.type === 'sample_groups');
            const sampleCfg = sampleBlock?.config as SampleGroupsBlockConfig | undefined;

            const heroImg = heroCfg?.image_url;
            const nextSpecs = Array.isArray(heroCfg?.specs) ? heroCfg.specs : undefined;
            const nextFeatures = Array.isArray(introCfg?.bullets)
              ? introCfg.bullets.map((b) => (b.text || '').trim()).filter(Boolean)
              : undefined;
            const nextTopics = Array.isArray(topicCfg?.accordions?.[0]?.items)
              ? topicCfg!.accordions![0].items
              : undefined;
            const nextPreviews = sampleCfg
              ? (sampleCfg.groups || []).flatMap((g) => g.images || []).filter(Boolean)
              : undefined;

            setEditingProduct((prev) => ({
              ...prev,
              detail_blocks: nextBlocks,
              thumbnail_url: heroImg !== undefined ? heroImg : prev.thumbnail_url,
              specs: nextSpecs !== undefined ? nextSpecs : prev.specs,
              features: nextFeatures !== undefined ? nextFeatures : prev.features,
              topics: nextTopics !== undefined ? nextTopics : prev.topics,
              preview_images: nextPreviews !== undefined ? nextPreviews : prev.preview_images,
            }));
          }}
          showToast={showToast}
        />

        {/* 5. Các trường dữ liệu cơ sở mở rộng (Thu gọn mặc định, tự động đồng bộ từ 6 Phần trên) */}
        <div className="border border-gray-200 rounded-sm bg-gray-50/40 overflow-hidden">
          <button
            type="button"
            onClick={() => setIsAdvancedFieldsExpanded((prev) => !prev)}
            className="w-full p-3 flex items-center justify-between gap-2 text-left hover:bg-gray-100/70 transition cursor-pointer"
            aria-expanded={isAdvancedFieldsExpanded}
          >
            <span className="text-xs font-extrabold text-gray-700 uppercase">
              [CẤU HÌNH NÂNG CAO] - TRƯỜNG DỮ LIỆU CƠ SỞ ĐỒNG BỘ TỪ TRÌNH THIẾT KẾ 6 PHẦN
            </span>
            <svg
              className={`w-4 h-4 text-gray-500 transition-transform duration-200 shrink-0 ${
                isAdvancedFieldsExpanded ? 'rotate-180' : ''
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
          {isAdvancedFieldsExpanded && (
          <div className="p-3 pt-1 space-y-4 border-t border-gray-200">
            {/* 4b. Cấu hình Chế độ Đọc thử (PDF hoặc Ảnh dọc) & Watermark */}
            <div className="border border-gray-200 rounded-md p-4 space-y-3 bg-gray-50/60">
              <div className="text-xs font-extrabold text-[#e60049] uppercase">
                Chế độ Đọc thử (Chỉ hiển thị 1 chế độ duy nhất) &amp; Watermark Bản quyền
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[
                  { code: 'images', label: 'Hiển thị các trang Ảnh A4 dọc' },
                  { code: 'pdf', label: 'Nhúng trình đọc PDF trực tiếp' },
                  { code: 'none', label: 'Ẩn khu vực đọc thử' },
                ].map((mode) => (
                  <label
                    key={mode.code}
                    className={`p-2.5 border rounded-sm text-xs font-bold cursor-pointer flex items-center gap-2 ${
                      editingProduct.preview_type === mode.code
                        ? 'border-[#e60049] bg-[#fff5f7] text-[#e60049]'
                        : 'border-gray-300 bg-white text-gray-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="preview_type"
                      checked={editingProduct.preview_type === mode.code}
                      onChange={() =>
                        setEditingProduct((prev) => ({ ...prev, preview_type: mode.code as 'pdf' | 'images' | 'none' }))
                      }
                      className="accent-[#e60049]"
                    />
                    {mode.label}
                  </label>
                ))}
              </div>

              {editingProduct.preview_type === 'pdf' && (
                <div className="space-y-2 pt-2">
                  <div className="flex items-center gap-4 text-xs font-bold text-gray-700">
                    <span>Nguồn file PDF đọc thử:</span>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="radio"
                        checked={editingProduct.sample_pdf_source === 'r2'}
                        onChange={() => setEditingProduct((prev) => ({ ...prev, sample_pdf_source: 'r2' }))}
                        className="accent-[#e60049]"
                      />
                      Tải file PDF lên Cloudflare R2 (Tự động đóng dấu Watermark pdf-lib)
                    </label>
                    <label className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="radio"
                        checked={editingProduct.sample_pdf_source === 'drive'}
                        onChange={() => setEditingProduct((prev) => ({ ...prev, sample_pdf_source: 'drive' }))}
                        className="accent-[#e60049]"
                      />
                      Link Google Drive Preview
                    </label>
                  </div>
                  <input
                    type="text"
                    value={editingProduct.sample_pdf_url || ''}
                    onChange={(e) => setEditingProduct((prev) => ({ ...prev, sample_pdf_url: e.target.value }))}
                    placeholder="URL file PDF đọc thử trên Cloudflare R2..."
                    className="w-full border border-gray-300 rounded-sm px-3 py-1.5 text-xs bg-white"
                  />
                </div>
              )}

              {editingProduct.preview_type === 'images' && (
                <div className="space-y-3 pt-2">
                  <R2MultiImageUploader
                    label="Tải lên các trang ảnh đọc thử A4 trên Cloudflare R2 (`preview_images`):"
                    helperText="Kéo thả hoặc chọn nhiều ảnh cùng lúc (PNG, JPG, WEBP) để tải tự động lên Cloudflare R2."
                    images={editingProduct.preview_images || []}
                    onImagesChange={(newImgs) =>
                      setEditingProduct((prev) =>
                        syncFieldsWithBlocks(prev, { preview_images: newImgs })
                      )
                    }
                    folder="samples/pages"
                    aspectRatioHint="Khổ A4 dọc tỉ lệ 1:1.414"
                  />
                  <div className="pt-1">
                    <div className="text-[11px] font-bold text-gray-600 mb-1">Hoặc nhập thêm link ảnh trực tiếp:</div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newPreviewImageUrl}
                        onChange={(e) => setNewPreviewImageUrl(e.target.value)}
                        placeholder="URL ảnh đọc thử trên Cloudflare R2..."
                        className="flex-1 border border-gray-300 rounded-sm px-3 py-1.5 text-xs bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newPreviewImageUrl.trim()) return;
                          setEditingProduct((prev) =>
                            syncFieldsWithBlocks(prev, {
                              preview_images: [...(prev.preview_images || []), newPreviewImageUrl.trim()],
                            })
                          );
                          setNewPreviewImageUrl('');
                        }}
                        className="bg-gray-800 hover:bg-gray-900 text-white font-bold text-xs px-3 py-1.5 rounded-sm"
                      >
                        Thêm link
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-gray-200 flex flex-col sm:flex-row sm:items-center gap-3">
                <label className="flex items-center gap-1.5 text-xs font-bold text-gray-800 shrink-0">
                  <input
                    type="checkbox"
                    checked={editingProduct.watermark_enabled ?? true}
                    onChange={(e) => setEditingProduct((prev) => ({ ...prev, watermark_enabled: e.target.checked }))}
                    className="accent-[#e60049] w-4 h-4"
                  />
                  Bật lớp phủ Watermark bắt buộc:
                </label>
                <input
                  type="text"
                  value={editingProduct.watermark_text || ''}
                  onChange={(e) => setEditingProduct((prev) => ({ ...prev, watermark_text: e.target.value }))}
                  className="flex-1 border border-gray-300 rounded-sm px-2.5 py-1 text-xs bg-white"
                />
              </div>
            </div>

            {/* 5. Ba khối Dynamic Repeaters: Specs, Topics, Features */}
            <div className="space-y-4">
              <div className="border border-gray-200 rounded-md p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-gray-800">Thông số kỹ thuật (`specs` JSONB)</span>
                  <button
                    type="button"
                    onClick={handleAddSpec}
                    className="px-2.5 py-1 bg-[#fff0f3] text-[#e60049] border border-[#e60049]/30 text-[11px] font-bold rounded-sm"
                  >
                    Thêm dòng thông số
                  </button>
                </div>
                {(editingProduct.specs || []).map((sp, idx) => (
                  <div key={idx} className="flex gap-2 items-center">
                    <input
                      type="text"
                      value={sp.label}
                      onChange={(e) => handleSpecChange(idx, 'label', e.target.value)}
                      placeholder="Nhãn (VD: Số lượng)"
                      className="w-1/3 border border-gray-300 rounded-sm px-2.5 py-1 text-xs"
                    />
                    <input
                      type="text"
                      value={sp.val}
                      onChange={(e) => handleSpecChange(idx, 'val', e.target.value)}
                      placeholder="Giá trị (VD: 30 đề chuẩn cấu trúc)"
                      className="flex-1 border border-gray-300 rounded-sm px-2.5 py-1 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveSpec(idx)}
                      className="text-xs font-bold text-gray-500 hover:text-[#e60049] px-1.5"
                    >
                      Xóa
                    </button>
                  </div>
                ))}
              </div>

              {(
                [
                  {
                    field: 'topics' as const,
                    title: 'Các chủ đề trọng tâm (`topics` JSONB)',
                    addLabel: 'Thêm chủ đề',
                    newItem: 'Chủ đề mới trong bộ tài liệu',
                  },
                  {
                    field: 'features' as const,
                    title: 'Đặc điểm nổi bật (`features` JSONB)',
                    addLabel: 'Thêm đặc điểm',
                    newItem: 'Đặc điểm nổi bật mới',
                  },
                ] as const
              ).map((rep) => (
                <div key={rep.field} className="border border-gray-200 rounded-md p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-gray-800">{rep.title}</span>
                    <button
                      type="button"
                      onClick={() => updateListField(rep.field, (list) => [...list, rep.newItem])}
                      className="px-2.5 py-1 bg-[#fff0f3] text-[#e60049] border border-[#e60049]/30 text-[11px] font-bold rounded-sm"
                    >
                      {rep.addLabel}
                    </button>
                  </div>
                  {(editingProduct[rep.field] || []).map((val, idx) => (
                    <div key={idx} className="flex gap-2 items-center">
                      <input
                        type="text"
                        value={val}
                        onChange={(e) =>
                          updateListField(rep.field, (list) => {
                            list[idx] = e.target.value;
                            return list;
                          })
                        }
                        className="flex-1 border border-gray-300 rounded-sm px-2.5 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => updateListField(rep.field, (list) => list.filter((_, i) => i !== idx))}
                        className="text-xs font-bold text-gray-500 hover:text-[#e60049] px-1.5"
                      >
                        Xóa
                      </button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
          )}
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs py-2.5 rounded-sm transition"
        >
          {saving ? 'Đang lưu vào Database qua Backend...' : 'Lưu cấu hình sản phẩm'}
        </button>
      </form>

      {/* Modal Xác nhận Xóa & Báo cáo Cascade Cleanup */}
      <ProductDeleteReportModal
        isOpen={Boolean(productToDelete)}
        onClose={() => {
          setProductToDelete(null);
          setDeleteReport(null);
        }}
        product={productToDelete}
        onConfirmDelete={handleConfirmDeleteProduct}
        report={deleteReport}
        isDeleting={isDeletingProduct}
      />
    </div>
  );
};
