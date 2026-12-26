import { buildProductUrl } from '../utils/urlHelper';
import React, { useEffect, useState, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../api/client';
import { useStore } from '../context/StoreContext';
import { AdminHomepageCms } from '../components/AdminHomepageCms';
import { AdminCategoryCms } from '../components/AdminCategoryCms';
import { AdminComboCms } from '../components/AdminComboCms';
import { AdminFlashcardCms } from '../components/AdminFlashcardCms';
import { AdminUtilityPagesCms } from '../components/AdminUtilityPagesCms';
import { AdminCampaignFrameCms } from '../components/AdminCampaignFrameCms';
import { AdminTelegramConfigCms } from '../components/AdminTelegramConfigCms';
import { AdminGoogleAnalyticsCms } from '../components/AdminGoogleAnalyticsCms';
import { AdminPageTitlesCms } from '../components/AdminPageTitlesCms';
import { AdminFooterBusinessInfoCms } from '../components/AdminFooterBusinessInfoCms';
import { AdminMediaManager } from '../components/AdminMediaManager';
import { AdminBlogCms } from '../components/AdminBlogCms';
import { R2ImageUploader } from '../components/R2ImageUploader';
import { R2MultiImageUploader } from '../components/R2MultiImageUploader';
import { AdminProductDetailBuilder } from '../components/AdminProductDetailBuilder';
import { buildInitialDetailBlocksFromProduct } from '../components/DynamicProductDetailBlocks';
import { ProductDeleteReportModal } from '../components/ProductDeleteReportModal';
import { ManualPaymentConfirmModal } from '../components/admin/ManualPaymentConfirmModal';
import { ManualOrderRejectModal } from '../components/admin/ManualOrderRejectModal';
import { AdminUserPurchasedModal } from '../components/admin/AdminUserPurchasedModal';
import {
  AdminUserDocumentFilter,
  UserDocMatchMode,
} from '../components/admin/AdminUserDocumentFilter';
import { AdminProductCatalogAccordion } from '../components/admin/AdminProductCatalogAccordion';
import { getClientErrorMessage } from '../utils/errorHandler';
import { assertNotVideoFileClient } from '../utils/mediaValidation';
import {
  addMainMenu,
  addSubmenu,
  applyPendingOrderDrafts,
  commitMenuOrderSave,
  deleteMainMenu,
  deleteSubmenu,
  generateMainMenuId,
  generateSubmenuId,
  moveMainMenu,
  moveSubmenu,
  normalizeMenusOnLoad,
  parseOrderInput,
  reorderMainMenuToPosition,
  reorderSubmenuToPosition,
} from '../utils/menuOrderUtils';
import {
  AdminUserRecord,
  CascadeDeleteProductReport,
  CategoryItem,
  FlashcardDeckOption,
  FooterPolicyLink,
  FooterSocialLink,
  FORMAT_TO_GOOGLE_FORM_MAP,
  formatVnd,
  MenuItem,
  MenuItemChild,
  OrderRecord,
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
} from '../types';

const DEFAULT_FORMATS: ProductFormat[] = [
  { format_code: 'Word', price: '' as any, is_active: true, drive_url: '' },
  { format_code: 'PDF', price: '' as any, is_active: true, drive_url: '' },
  { format_code: 'Flashcard', price: '' as any, is_active: true, drive_url: '' },
  { format_code: 'Trang tính', price: '' as any, is_active: false, drive_url: '' },
  { format_code: 'Thiết kế', price: '' as any, is_active: false, drive_url: '' },
];

export type AdminTab =
  | 'products'
  | 'configs'
  | 'homepage_cms'
  | 'category_cms'
  | 'product_detail_cms'
  | 'combo_cms'
  | 'flashcard_cms'
  | 'utility_cms'
  | 'campaign_cms'
  | 'blog_cms'
  | 'orders'
  | 'mapping'
  | 'users'
  | 'media';

export const AdminPage: React.FC = () => {
  const {
    menus: storeMenus,
    siteConfigs,
    utilityPages,
    adminUtilityPages,
    refreshAdminUtilityPages,
    updateSiteConfig,
    refreshCatalog,
    showToast,
  } = useStore();

  useEffect(() => {
    refreshAdminUtilityPages().catch(() => {});
  }, []);

  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const tabParam = urlParams.get('tab') as AdminTab;
      if (
        tabParam &&
        [
          'products',
          'configs',
          'homepage_cms',
          'category_cms',
          'product_detail_cms',
          'combo_cms',
          'flashcard_cms',
          'utility_cms',
          'campaign_cms',
          'blog_cms',
          'orders',
          'mapping',
          'users',
          'media',
        ].includes(tabParam)
      ) {
        return tabParam;
      }
    }
    return 'products';
  });

  const switchTab = (tab: AdminTab) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', tab);
      window.history.replaceState({}, '', url.toString());
    }
  };

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [stats, setStats] = useState({
    totalProducts: 0,
    activeProducts: 0,
    totalOrders: 0,
    paidOrders: 0,
    totalRevenue: 0,
    syncedFormCount: 0,
  });

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUserRecord[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'ALL' | 'admin' | 'subadmin' | 'user'>('ALL');
  const [userStatusFilter, setUserStatusFilter] = useState<'ALL' | 'active' | 'blocked'>('ALL');
  const [userPurchaseStatusFilter, setUserPurchaseStatusFilter] = useState<'ALL' | 'HAS_PURCHASED' | 'NO_PURCHASE'>('ALL');
  const [userSelectedDocIds, setUserSelectedDocIds] = useState<string[]>([]);
  const [userDocMatchMode, setUserDocMatchMode] = useState<UserDocMatchMode>('ALL');
  const [userFormatFilter, setUserFormatFilter] = useState<'ALL' | UiFormatCode>('ALL');
  const [userPage, setUserPage] = useState(1);
  const USERS_PER_PAGE = 20;
  const [inspectedPayload, setInspectedPayload] = useState<Record<string, string> | null>(null);
  const [selectedUserForPurchased, setSelectedUserForPurchased] = useState<AdminUserRecord | null>(null);

  // State cho Bộ lọc thời gian & Duyệt thanh toán thủ công / Từ chối / Khôi phục / Báo giá Hướng 2
  const [orderTimeFilter, setOrderTimeFilter] = useState<'ALL' | 'TODAY' | '7DAYS' | 'THIS_MONTH'>('ALL');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'ALL' | 'awaiting_quote' | 'pending' | 'paid' | 'rejected'>('ALL');
  const [selectedOrderForPayment, setSelectedOrderForPayment] = useState<OrderRecord | null>(null);
  const [selectedOrderForReject, setSelectedOrderForReject] = useState<OrderRecord | null>(null);
  const [orderToReopen, setOrderToReopen] = useState<OrderRecord | null>(null);
  const [orderToQuote, setOrderToQuote] = useState<OrderRecord | null>(null);
  const [manualQuoteAmount, setManualQuoteAmount] = useState<string>('');
  const [manualQuoteNote, setManualQuoteNote] = useState<string>('');
  const [isApplyingQuote, setIsApplyingQuote] = useState<boolean>(false);
  const [quoteErrorMsg, setQuoteErrorMsg] = useState<string | null>(null);
  const [isReopeningOrder, setIsReopeningOrder] = useState<boolean>(false);
  const [reopenErrorMsg, setReopenErrorMsg] = useState<string | null>(null);
  const [resyncingOrderCode, setResyncingOrderCode] = useState<string | null>(null);

  // State cho Tab 5: Cấu hình Trang cấp 2 (Chi tiết tài liệu)
  const [selectedDetailProductSlug, setSelectedDetailProductSlug] = useState<string>('');
  const [currentDetailProduct, setCurrentDetailProduct] = useState<Partial<Product> | null>(null);
  const [savingDetailBlocks, setSavingDetailBlocks] = useState(false);

  // State cho Cascade Product Delete Modal & Report
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [deleteReport, setDeleteReport] = useState<CascadeDeleteProductReport | null>(null);
  const [isDeletingProduct, setIsDeletingProduct] = useState(false);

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
  }, [selectedDetailProductSlug, products]);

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
      showToast(`Đã lưu cấu hình Trang cấp 2 cho "${currentDetailProduct.title}" thành công!`);
    } catch (err: any) {
      const detailed = getClientErrorMessage(err, true);
      showToast(detailed || `Lỗi lưu cấu hình Trang cấp 2 [${err?.code || 'SAVE_ERROR'}]: ${err?.message || 'Lỗi không xác định'}`);
    } finally {
      setSavingDetailBlocks(false);
    }
  };

  // State cho Tab 2: Cấu hình Menu Header & Footer (Mặc định thu gọn theo GEMINI.md)
  const [isHeaderMenusExpanded, setIsHeaderMenusExpanded] = useState<boolean>(false);
  const [adminMenus, setAdminMenus] = useState<MenuItem[]>([]);
  const [expandedMenuId, setExpandedMenuId] = useState<string | null>(null);
  const [mainOrderDrafts, setMainOrderDrafts] = useState<Record<string, string>>({});
  const [subOrderDrafts, setSubOrderDrafts] = useState<Record<string, string>>({});
  const cancelingOrderDraftKeyRef = useRef<string | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [enableVatInvoice, setEnableVatInvoice] = useState<boolean>(false);
  const [savingCheckoutConfig, setSavingCheckoutConfig] = useState(false);

  useEffect(() => {
    if (adminMenus.length === 0 && storeMenus && storeMenus.length > 0) {
      setAdminMenus(normalizeMenusOnLoad(storeMenus));
    }
  }, [storeMenus]);

  useEffect(() => {
    if (siteConfigs?.checkout_config !== undefined) {
      setEnableVatInvoice(Boolean(siteConfigs.checkout_config?.enable_vat_invoice));
    }
  }, [siteConfigs]);

  const handleSaveCheckoutConfig = async () => {
    setSavingCheckoutConfig(true);
    try {
      await updateSiteConfig('checkout_config', {
        enable_vat_invoice: enableVatInvoice,
      });
      showToast('Đã lưu cấu hình hiển thị tùy chọn Xuất hóa đơn VAT thành công!');
    } catch (err: any) {
      showToast(err?.message || 'Lỗi lưu cấu hình Thanh toán.');
    } finally {
      setSavingCheckoutConfig(false);
    }
  };

  const handleMoveMainMenu = (menuId: string, direction: 'up' | 'down') => {
    setMainOrderDrafts({});
    setAdminMenus((prev) => {
      const currentIdx = prev.findIndex((m) => m.id === menuId);
      if (currentIdx < 0) return prev;
      return moveMainMenu(prev, currentIdx, direction);
    });
  };

  const handleCommitMainOrderDraft = (menuId: string) => {
    if (cancelingOrderDraftKeyRef.current === menuId) {
      cancelingOrderDraftKeyRef.current = null;
      return;
    }
    const rawDraft = mainOrderDrafts[menuId];
    if (rawDraft === undefined) return;

    setMainOrderDrafts((prev) => {
      const next = { ...prev };
      delete next[menuId];
      return next;
    });

    setAdminMenus((prev) => {
      const fromIndex = prev.findIndex((m) => m.id === menuId);
      if (fromIndex < 0) return prev;
      const targetPos = parseOrderInput(rawDraft, prev.length);
      if (targetPos === null) return prev;
      return reorderMainMenuToPosition(prev, fromIndex, targetPos);
    });
  };

  const handleMoveSubmenu = (
    parentMenuId: string,
    subId: string | undefined,
    fallbackIdx: number,
    direction: 'up' | 'down'
  ) => {
    setSubOrderDrafts((prev) => {
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith(`${parentMenuId}:`)) {
          next[k] = v;
        }
      }
      return next;
    });

    setAdminMenus((prev) => {
      const parent = prev.find((m) => m.id === parentMenuId);
      const children = Array.isArray(parent?.children) ? parent.children : [];
      const currentSubIdx = subId
        ? children.findIndex((c) => c.id === subId)
        : fallbackIdx;
      if (currentSubIdx < 0 || currentSubIdx >= children.length) return prev;
      return moveSubmenu(prev, parentMenuId, currentSubIdx, direction);
    });
  };

  const handleCommitSubOrderDraft = (
    parentMenuId: string,
    subId: string | undefined,
    fallbackIdx: number,
    subKey: string
  ) => {
    if (cancelingOrderDraftKeyRef.current === subKey) {
      cancelingOrderDraftKeyRef.current = null;
      return;
    }
    const rawDraft = subOrderDrafts[subKey];
    if (rawDraft === undefined) return;

    setSubOrderDrafts((prev) => {
      const next = { ...prev };
      delete next[subKey];
      return next;
    });

    setAdminMenus((prev) => {
      const parent = prev.find((m) => m.id === parentMenuId);
      const children = Array.isArray(parent?.children) ? parent.children : [];
      const fromSubIdx = subId
        ? children.findIndex((c) => c.id === subId)
        : fallbackIdx;
      if (fromSubIdx < 0 || fromSubIdx >= children.length) return prev;
      const targetPos = parseOrderInput(rawDraft, children.length);
      if (targetPos === null) return prev;
      return reorderSubmenuToPosition(prev, parentMenuId, fromSubIdx, targetPos);
    });
  };

  const handleSaveMenus = async () => {
    setSavingConfig(true);
    try {
      const preparedMenus = applyPendingOrderDrafts(
        adminMenus,
        mainOrderDrafts,
        subOrderDrafts
      );
      setMainOrderDrafts({});
      setSubOrderDrafts({});
      setAdminMenus(preparedMenus);

      const savedMenus = await commitMenuOrderSave(preparedMenus, (payload) =>
        apiClient.updateMenus(payload)
      );
      setAdminMenus(savedMenus);
      await refreshCatalog();
      showToast('Đã lưu cấu hình danh sách Menu Header thành công!');
    } catch (err: any) {
      showToast(getClientErrorMessage(err, true));
    } finally {
      setSavingConfig(false);
    }
  };



  // State cho Form Thêm mới / Chỉnh sửa Sản phẩm (Không hardcode giá trị mẫu giả)
  const [editingProduct, setEditingProduct] = useState<Partial<Product>>({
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
    formats: DEFAULT_FORMATS,
    linked_deck_ids: [],
  });

  const [flashcardDecks, setFlashcardDecks] = useState<FlashcardDeckOption[]>([]);
  const [deckSearchQuery, setDeckSearchQuery] = useState('');

  const [uploadingThumb, setUploadingThumb] = useState(false);
  const [newPreviewImageUrl, setNewPreviewImageUrl] = useState('');
  const [isFormatsExpanded, setIsFormatsExpanded] = useState(false);
  const [isDecksExpanded, setIsDecksExpanded] = useState(false);
  const [isProductCatalogExpanded, setIsProductCatalogExpanded] = useState(false);
  const productFormRef = useRef<HTMLFormElement | null>(null);

  const scrollToProductForm = () => {
    window.requestAnimationFrame(() => {
      if (productFormRef.current) {
        productFormRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        window.setTimeout(() => {
          productFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 60);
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

  const loadOverview = async () => {
    setLoading(true);
    try {
      const [data, usersRes, decksRes] = await Promise.all([
        apiClient.getAdminOverview(),
        apiClient.getAdminUsers().catch(() => ({ ok: true, users: [] })),
        apiClient.getFlashcardDecks().catch(() => ({ ok: true, decks: [] })),
      ]);
      setStats(data.stats);
      setProducts(data.products);
      setCategories(data.categories);
      setOrders(data.orders);
      setAdminUsers(usersRes.users || []);
      if (Array.isArray(decksRes?.decks)) {
        setFlashcardDecks(decksRes.decks);
      }
      if (Array.isArray(data.menus)) {
        setAdminMenus(normalizeMenusOnLoad(data.menus));
      }
    } catch (err: any) {
      showToast(err?.message || 'Lỗi tải dữ liệu Admin từ Backend.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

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
    const prodThumb = prod.thumbnail_url?.trim();
    const resolvedImage = prodThumb || heroImg || '';

    const syncedBlocks = initialBlocks.map((b) => {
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

  const handleResetNewProduct = (
    presetCategorySlug?: string,
    options?: { skipScroll?: boolean }
  ) => {
    const validPresetSlug =
      typeof presetCategorySlug === 'string' && presetCategorySlug.trim()
        ? presetCategorySlug.trim()
        : '';
    const targetCategorySlug = validPresetSlug || categories[0]?.slug || 'high-school';
    const matchedCat = categories.find((c) => c.slug === targetCategorySlug);

    setEditingProduct({
      id: undefined,
      title: '',
      code: '',
      slug: '',
      category_id: matchedCat?.id || '',
      category_slug: targetCategorySlug,
      category_name: matchedCat?.name || '',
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
    });
    setIsFormatsExpanded(false);
    setIsDecksExpanded(false);
    setIsProductCatalogExpanded(false);
    if (!options?.skipScroll) {
      scrollToProductForm();
    }
  };

  // Upload file ảnh bìa Thumbnail trực tiếp lên Cloudflare R2 qua Backend API
  const handleThumbnailFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      assertNotVideoFileClient(file);
    } catch (validationErr: any) {
      e.target.value = '';
      showToast(getClientErrorMessage(validationErr, true));
      return;
    }

    setUploadingThumb(true);
    try {
      const oldThumb = editingProduct.thumbnail_url;
      const res = await apiClient.uploadFile(file, {
        folder: 'thumbnails',
        pageLevel1: editingProduct.category_name || 'San pham',
        pageLevel2: editingProduct.title || editingProduct.slug || 'Thumbnail',
      });

      if (oldThumb && oldThumb !== res.url) {
        apiClient.deleteR2File(oldThumb).catch(() => {});
      }

      setEditingProduct((prev) => ({
        ...prev,
        thumbnail_url: res.url,
      }));
      showToast(`Tải ảnh lên Cloudflare R2 thành công!`);
    } catch (err: any) {
      showToast(err?.message || 'Lỗi upload ảnh bìa lên R2.');
    } finally {
      setUploadingThumb(false);
    }
  };

  const handleFormatChange = (
    formatCode: UiFormatCode,
    field: 'price' | 'is_active' | 'drive_url',
    value: number | boolean | string
  ) => {
    setEditingProduct((prev) => {
      const current = prev.formats || DEFAULT_FORMATS;
      const updated = current.map((fmt) =>
        fmt.format_code === formatCode ? { ...fmt, [field]: value } : fmt
      );
      return { ...prev, formats: updated };
    });
  };

  // Quản lý Repeater Specs
  const handleSpecChange = (idx: number, key: keyof ProductSpec, val: string) => {
    setEditingProduct((prev) => {
      const list = [...(prev.specs || [])];
      list[idx] = { ...list[idx], [key]: val };
      return { ...prev, specs: list };
    });
  };

  const handleAddSpec = () => {
    setEditingProduct((prev) => ({
      ...prev,
      specs: [...(prev.specs || []), { label: 'Thông số mới', val: 'Nội dung thông số' }],
    }));
  };

  const handleRemoveSpec = (idx: number) => {
    setEditingProduct((prev) => ({
      ...prev,
      specs: (prev.specs || []).filter((_, i) => i !== idx),
    }));
  };

  // Quản lý Repeater Topics
  const handleTopicChange = (idx: number, val: string) => {
    setEditingProduct((prev) => {
      const list = [...(prev.topics || [])];
      list[idx] = val;
      return { ...prev, topics: list };
    });
  };

  const handleAddTopic = () => {
    setEditingProduct((prev) => ({
      ...prev,
      topics: [...(prev.topics || []), 'Chủ đề mới trong bộ tài liệu'],
    }));
  };

  const handleRemoveTopic = (idx: number) => {
    setEditingProduct((prev) => ({
      ...prev,
      topics: (prev.topics || []).filter((_, i) => i !== idx),
    }));
  };

  // Quản lý Repeater Features
  const handleFeatureChange = (idx: number, val: string) => {
    setEditingProduct((prev) => {
      const list = [...(prev.features || [])];
      list[idx] = val;
      return { ...prev, features: list };
    });
  };

  const handleAddFeature = () => {
    setEditingProduct((prev) => ({
      ...prev,
      features: [...(prev.features || []), 'Đặc điểm nổi bật mới'],
    }));
  };

  const handleRemoveFeature = (idx: number) => {
    setEditingProduct((prev) => ({
      ...prev,
      features: (prev.features || []).filter((_, i) => i !== idx),
    }));
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct.title?.trim()) {
      showToast('Vui lòng nhập Tên tài liệu.');
      return;
    }

    setSaving(true);
    try {
      const blocks = Array.isArray(editingProduct.detail_blocks)
        ? editingProduct.detail_blocks
        : [];
      const payloadToSave: Partial<Product> = { ...editingProduct };

      const normalizeCatSlug = (s?: string | null) =>
        typeof s === 'string' ? s.trim().replace(/^\/+|\/+$/g, '').toLowerCase() : '';
      const targetCatSlug = normalizeCatSlug(payloadToSave.category_slug);
      const matchedSaveCat = categories.find(
        (c) => normalizeCatSlug(c.slug) === targetCatSlug
      );
      if (matchedSaveCat) {
        payloadToSave.category_id = matchedSaveCat.id;
        payloadToSave.category_slug = matchedSaveCat.slug;
        payloadToSave.category_name = matchedSaveCat.name;
      }
      payloadToSave.sub_section =
        typeof payloadToSave.sub_section === 'string'
          ? payloadToSave.sub_section.trim()
          : '';

      // Đồng bộ 2 chiều thumbnail_url và khối product_hero (Single Source of Truth)
      const existingHero = blocks.find((b) => b.type === 'product_hero');
      const heroUrl = (existingHero?.config as ProductHeroBlockConfig)?.image_url?.trim();
      const directThumbUrl = editingProduct.thumbnail_url?.trim();

      // Nguồn chân lý: Ưu tiên ảnh mới được cập nhật (nếu cả 2 có thì ưu tiên directThumbUrl)
      // Tuyệt đối không để 1 bên rỗng ghi đè làm mất ảnh của bên kia
      const resolvedImage = directThumbUrl || heroUrl || '';

      payloadToSave.thumbnail_url = resolvedImage;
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
      payloadToSave.detail_blocks = updatedBlocks;

      // Đồng bộ specs từ heroBlock nếu có
      const heroBlock = updatedBlocks.find((b) => b.type === 'product_hero');
      if (heroBlock?.config) {
        const hCfg = heroBlock.config as ProductHeroBlockConfig;
        if (Array.isArray(hCfg.specs) && hCfg.specs.length > 0) {
          payloadToSave.specs = hCfg.specs;
        }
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
        if (allImages.length > 0) {
          payloadToSave.preview_images = allImages;
        }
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

  const handleResyncOrderForm = async (orderCode: string) => {
    setResyncingOrderCode(orderCode);
    try {
      const res = await apiClient.resyncOrderGoogleForm(orderCode);
      const firstSub = res?.syncResult?.submissions?.[0];
      if (firstSub) {
        setInspectedPayload(firstSub.payload);
      }
      showToast(`Đã kích hoạt gửi lại tài liệu cho đơn hàng ${orderCode} qua Google Form thành công!`);
      await loadOverview();
    } catch (err: any) {
      const detailed = getClientErrorMessage(err, true);
      showToast(detailed || 'Lỗi gửi lại tài liệu qua Google Form.');
    } finally {
      setResyncingOrderCode(null);
    }
  };

  const handleConfirmReopenOrder = async () => {
    if (!orderToReopen || isReopeningOrder) return;
    setIsReopeningOrder(true);
    setReopenErrorMsg(null);
    try {
      const res = await apiClient.reopenAdminOrder(orderToReopen.order_code);
      showToast(
        res?.message ||
          `Đã khôi phục đơn hàng ${orderToReopen.order_code} về trạng thái chờ duyệt (pending).`
      );
      setOrderToReopen(null);
      await loadOverview();
    } catch (err: any) {
      const detailed = getClientErrorMessage(err, true);
      setReopenErrorMsg(detailed);
      showToast(detailed);
    } finally {
      setIsReopeningOrder(false);
    }
  };

  const handleUpdateUserRole = async (
    u: AdminUserRecord,
    nextRole: 'admin' | 'subadmin' | 'user'
  ) => {
    try {
      const res = await apiClient.updateAdminUserRole(u.id, { role: nextRole });
      showToast(res.message);
      setAdminUsers((prev) =>
        prev.map((item) => (item.id === u.id ? { ...item, role: nextRole } : item))
      );
    } catch (err: any) {
      showToast(err?.message || 'Lỗi đổi quyền thành viên.');
    }
  };

  const handleToggleUserActive = async (u: AdminUserRecord) => {
    try {
      const nextActive = !u.isActive;
      const res = await apiClient.updateAdminUserRole(u.id, { isActive: nextActive });
      showToast(res.message);
      setAdminUsers((prev) =>
        prev.map((item) => (item.id === u.id ? { ...item, isActive: nextActive } : item))
      );
    } catch (err: any) {
      showToast(err?.message || 'Lỗi cập nhật trạng thái thành viên.');
    }
  };

  const handleRevokeAllUserSessions = async (u: AdminUserRecord) => {
    try {
      const res = await apiClient.revokeAdminUserSessions(u.id);
      showToast(res.message);
      setAdminUsers((prev) =>
        prev.map((item) => (item.id === u.id ? { ...item, activeSessions: 0 } : item))
      );
    } catch (err: any) {
      showToast(err?.message || 'Lỗi thu hồi phiên đăng nhập.');
    }
  };

  const productByIdMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const prod of products) {
      map.set(prod.id, prod);
    }
    return map;
  }, [products]);

  const ownerCountByProductId = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const u of adminUsers) {
      const ownedKeys = new Set<string>();
      for (const doc of u.purchasedDocuments || []) {
        if (userFormatFilter !== 'ALL' && doc.formatCode !== userFormatFilter) continue;
        if (doc.productId) ownedKeys.add(String(doc.productId).toLowerCase().trim());
        if (doc.productSlug) ownedKeys.add(String(doc.productSlug).toLowerCase().trim());
      }
      if (ownedKeys.size === 0) continue;
      for (const prod of products) {
        const idKey = String(prod.id || '').toLowerCase().trim();
        const slugKey = String(prod.slug || '').toLowerCase().trim();
        if ((idKey && ownedKeys.has(idKey)) || (slugKey && ownedKeys.has(slugKey))) {
          counts[prod.id] = (counts[prod.id] || 0) + 1;
        }
      }
    }
    return counts;
  }, [adminUsers, products, userFormatFilter]);

  const filteredAdminUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return adminUsers.filter((u) => {
      const matchesSearch =
        !q ||
        (u.fullName || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.phone || '').includes(q);

      const matchesRole =
        userRoleFilter === 'ALL' || u.role === userRoleFilter;

      const matchesStatus =
        userStatusFilter === 'ALL' ||
        (userStatusFilter === 'active' && u.isActive) ||
        (userStatusFilter === 'blocked' && !u.isActive);

      if (!matchesSearch || !matchesRole || !matchesStatus) {
        return false;
      }

      const matchingDocs = (u.purchasedDocuments || []).filter(
        (d) => userFormatFilter === 'ALL' || d.formatCode === userFormatFilter
      );
      const ownedKeys = new Set<string>();
      for (const d of matchingDocs) {
        if (d.productId) ownedKeys.add(String(d.productId).toLowerCase().trim());
        if (d.productSlug) ownedKeys.add(String(d.productSlug).toLowerCase().trim());
      }

      if (userPurchaseStatusFilter === 'HAS_PURCHASED' && matchingDocs.length === 0) {
        return false;
      }
      if (userPurchaseStatusFilter === 'NO_PURCHASE' && matchingDocs.length > 0) {
        return false;
      }

      const ownsProductId = (prodId: string): boolean => {
        const idKey = String(prodId || '').toLowerCase().trim();
        if (idKey && ownedKeys.has(idKey)) return true;
        const slugKey = String(productByIdMap.get(prodId)?.slug || '').toLowerCase().trim();
        return Boolean(slugKey && ownedKeys.has(slugKey));
      };

      if (userSelectedDocIds.length > 0) {
        if (userDocMatchMode === 'ALL' && !userSelectedDocIds.every(ownsProductId)) {
          return false;
        }
        if (userDocMatchMode === 'ANY' && !userSelectedDocIds.some(ownsProductId)) {
          return false;
        }
        if (userDocMatchMode === 'NOT_OWNED' && userSelectedDocIds.some(ownsProductId)) {
          return false;
        }
      } else if (userFormatFilter !== 'ALL' && userPurchaseStatusFilter === 'ALL') {
        if (matchingDocs.length === 0) {
          return false;
        }
      }

      return true;
    });
  }, [
    adminUsers,
    userSearch,
    userRoleFilter,
    userStatusFilter,
    userPurchaseStatusFilter,
    userSelectedDocIds,
    userDocMatchMode,
    userFormatFilter,
    productByIdMap,
  ]);

  const totalUserPages = Math.max(1, Math.ceil(filteredAdminUsers.length / USERS_PER_PAGE));
  const paginatedUsers = useMemo(() => {
    const start = (userPage - 1) * USERS_PER_PAGE;
    return filteredAdminUsers.slice(start, start + USERS_PER_PAGE);
  }, [filteredAdminUsers, userPage]);

  // Bộ lọc tìm kiếm cho Flashcard Decks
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

  // 1. Lọc đơn hàng theo mốc thời gian (Tất cả, Hôm nay, 7 ngày qua, Tháng này)
  const filteredOrders = useMemo(() => {
    if (orderTimeFilter === 'ALL') return orders;
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

    return orders.filter((ord) => {
      if (!ord.created_at) return false;
      const orderDate = new Date(ord.created_at);
      if (isNaN(orderDate.getTime())) return false;

      if (orderTimeFilter === 'TODAY') return orderDate >= todayStart;
      if (orderTimeFilter === '7DAYS') return orderDate >= sevenDaysAgo;
      if (orderTimeFilter === 'THIS_MONTH') return orderDate >= monthStart;
      return true;
    });
  }, [orders, orderTimeFilter]);

  // 2. Tính toán thống kê 2 tầng từ filteredOrders
  const orderStats = useMemo(() => {
    const total = filteredOrders.length;
    let paidRev = 0;
    let pendingRev = 0;
    let rejectedRev = 0;
    let paidCount = 0;
    let pendingCount = 0;
    let rejectedCount = 0;
    let syncedPaidCount = 0;

    const paymentBreakdown = {
      sepay: { count: 0, revenue: 0 },
    };

    const formatBreakdown: Record<string, { count: number; revenue: number }> = {
      Word: { count: 0, revenue: 0 },
      PDF: { count: 0, revenue: 0 },
      Flashcard: { count: 0, revenue: 0 },
      'Trang tính': { count: 0, revenue: 0 },
      'Thiết kế': { count: 0, revenue: 0 },
    };

    const customerGroupBreakdown: Record<string, number> = {};
    let vatRequestedCount = 0;

    for (const ord of filteredOrders) {
      const amount = Number(ord.total_amount) || 0;
      if (ord.payment_status === 'paid') {
        paidRev += amount;
        paidCount++;
        if (ord.google_form_submitted) {
          syncedPaidCount++;
        }
      } else if (ord.payment_status === 'pending') {
        pendingRev += amount;
        pendingCount++;
      } else if (ord.payment_status === 'rejected') {
        rejectedRev += amount;
        rejectedCount++;
      }

      paymentBreakdown.sepay.count++;
      paymentBreakdown.sepay.revenue += amount;

      const fmt = ord.selected_format || 'Word';
      if (!formatBreakdown[fmt]) formatBreakdown[fmt] = { count: 0, revenue: 0 };
      formatBreakdown[fmt].count++;
      formatBreakdown[fmt].revenue += amount;

      const grp = ord.customer_group || 'Khác';
      customerGroupBreakdown[grp] = (customerGroupBreakdown[grp] || 0) + 1;

      if (ord.need_invoice) {
        vatRequestedCount++;
      }
    }

    const conversionRate = total > 0 ? ((paidCount / total) * 100).toFixed(1) : '0';
    const deliveryRate = paidCount > 0 ? ((syncedPaidCount / paidCount) * 100).toFixed(1) : (total > 0 ? '0' : '100');

    return {
      total,
      paidRev,
      pendingRev,
      rejectedRev,
      paidCount,
      pendingCount,
      rejectedCount,
      syncedPaidCount,
      conversionRate,
      deliveryRate,
      paymentBreakdown,
      formatBreakdown,
      customerGroupBreakdown,
      vatRequestedCount,
      vatNotRequestedCount: total - vatRequestedCount,
    };
  }, [filteredOrders]);

  const orderStatusCounts = useMemo(() => {
    let awaiting_quote = 0;
    let pending = 0;
    let paid = 0;
    let rejected = 0;
    for (const ord of filteredOrders) {
      if (ord.payment_status === 'awaiting_quote') awaiting_quote++;
      else if (ord.payment_status === 'pending') pending++;
      else if (ord.payment_status === 'paid') paid++;
      else if (ord.payment_status === 'rejected') rejected++;
    }
    return {
      all: filteredOrders.length,
      awaiting_quote,
      pending,
      paid,
      rejected,
    };
  }, [filteredOrders]);

  const displayedOrders = useMemo(() => {
    if (orderStatusFilter === 'ALL') return filteredOrders;
    return filteredOrders.filter((ord) => ord.payment_status === orderStatusFilter);
  }, [filteredOrders, orderStatusFilter]);

  const handleToggleDeck = (deckId: string) => {
    setEditingProduct((prev) => {
      const current = prev.linked_deck_ids || [];
      const next = current.includes(deckId)
        ? current.filter((id) => id !== deckId)
        : [...current, deckId];
      return { ...prev, linked_deck_ids: next };
    });
  };

  const handleRemoveDeck = (deckId: string) => {
    setEditingProduct((prev) => ({
      ...prev,
      linked_deck_ids: (prev.linked_deck_ids || []).filter((id) => id !== deckId),
    }));
  };

  return (
    <div className="bg-gray-50 min-h-screen pb-14">
      {/* Top Admin Header */}
      <div className="bg-[#e60049] text-white py-5 px-4 shadow-sm">
        <div className="max-w-[1520px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider opacity-90">
              HỆ THỐNG QUẢN TRỊ TRUNG TÂM • HUYTUTOR.EDU.VN
            </div>
            <h1 className="text-lg sm:text-xl font-extrabold mt-0.5">
              Trang Quản trị Hệ thống Huy Tutor
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/"
              className="bg-white text-[#e60049] font-bold text-xs px-3.5 py-1.5 rounded-sm hover:bg-gray-100 transition"
            >
              Xem Trang chủ Storefront
            </Link>
          </div>
        </div>
      </div>

      <div className="max-w-[1520px] mx-auto px-4 pt-6">
        <div className="flex flex-col lg:flex-row gap-6 items-start">
          {/* Menu Quản trị Dọc (Sidebar Nav) */}
          <aside className="w-full lg:w-64 flex-shrink-0 bg-white border border-gray-200 rounded-md p-3 shadow-sm lg:sticky lg:top-4">
            <div className="px-2 py-2 border-b border-gray-100 mb-2">
              <span className="text-[10px] font-black tracking-wider uppercase text-gray-400">
                Menu Quản Trị
              </span>
            </div>

            <nav className="space-y-1">
              {/* 1. QUẢN LÝ SẢN PHẨM & 5 ĐỊNH DẠNG */}
              <button
                type="button"
                onClick={() => switchTab('products')}
                className={`w-full flex items-center justify-between text-left px-3 py-2.5 rounded-sm text-xs transition ${
                  activeTab === 'products'
                    ? 'bg-[#e60049] text-white font-bold shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100 font-medium'
                }`}
              >
                <span>1. Quản lý Sản phẩm</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                    activeTab === 'products' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {products.length}
                </span>
              </button>

              {/* 2. MENU HEADER & FOOTER */}
              <button
                type="button"
                onClick={() => switchTab('configs')}
                className={`w-full flex items-center justify-between text-left px-3 py-2.5 rounded-sm text-xs transition ${
                  activeTab === 'configs'
                    ? 'bg-[#e60049] text-white font-bold shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100 font-medium'
                }`}
              >
                <span>2. Cấu hình Hệ thống (Telegram, GA4, Menu)</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                    activeTab === 'configs' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {adminMenus.length}
                </span>
              </button>

              {/* 3. CẤU HÌNH TRANG CHỦ */}
              <button
                type="button"
                onClick={() => switchTab('homepage_cms')}
                className={`w-full flex items-center justify-between text-left px-3 py-2.5 rounded-sm text-xs transition ${
                  activeTab === 'homepage_cms'
                    ? 'bg-[#e60049] text-white font-bold shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100 font-medium'
                }`}
              >
                <span>3. Cấu hình Trang chủ</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                    activeTab === 'homepage_cms' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  6 khung
                </span>
              </button>

              {/* 4. CẤU HÌNH TRANG CẤP 1 (DANH MỤC) */}
              <button
                type="button"
                onClick={() => switchTab('category_cms')}
                className={`w-full flex items-center justify-between text-left px-3 py-2.5 rounded-sm text-xs transition ${
                  activeTab === 'category_cms'
                    ? 'bg-[#e60049] text-white font-bold shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100 font-medium'
                }`}
              >
                <span>4. Cấu hình Trang Cấp 1</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                    activeTab === 'category_cms' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {categories.length} trang
                </span>
              </button>

              {/* 5. CẤU HÌNH TRANG CẤP 2 (CHI TIẾT SẢN PHẨM) */}
              <button
                type="button"
                onClick={() => switchTab('product_detail_cms')}
                className={`w-full flex items-center justify-between text-left px-3 py-2.5 rounded-sm text-xs transition ${
                  activeTab === 'product_detail_cms'
                    ? 'bg-[#e60049] text-white font-bold shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100 font-medium'
                }`}
              >
                <span>5. Cấu hình Trang Cấp 2</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                    activeTab === 'product_detail_cms' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {products.length} trang
                </span>
              </button>

              {/* 6. CẤU HÌNH TRANG COMBO THPT */}
              <button
                type="button"
                onClick={() => switchTab('combo_cms')}
                className={`w-full flex items-center justify-between text-left px-3 py-2.5 rounded-sm text-xs transition ${
                  activeTab === 'combo_cms'
                    ? 'bg-[#e60049] text-white font-bold shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100 font-medium'
                }`}
              >
                <span>6. Cấu hình Trang Combo THPT</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                    activeTab === 'combo_cms' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {siteConfigs?.combo_page_blocks?.length || '6'} khối
                </span>
              </button>

              {/* 7. CẤU HÌNH TRANG FLASHCARD */}
              <button
                type="button"
                onClick={() => switchTab('flashcard_cms')}
                className={`w-full flex items-center justify-between text-left px-3 py-2.5 rounded-sm text-xs transition ${
                  activeTab === 'flashcard_cms'
                    ? 'bg-[#e60049] text-white font-bold shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100 font-medium'
                }`}
              >
                <span>7. Cấu hình Trang Flashcard</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                    activeTab === 'flashcard_cms' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {siteConfigs?.flashcard_page_blocks?.length || '6'} khối
                </span>
              </button>

              {/* 8. CẤU HÌNH TRANG TIỆN ÍCH */}
              <button
                type="button"
                onClick={() => switchTab('utility_cms')}
                className={`w-full flex items-center justify-between text-left px-3 py-2.5 rounded-sm text-xs transition ${
                  activeTab === 'utility_cms'
                    ? 'bg-[#e60049] text-white font-bold shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100 font-medium'
                }`}
              >
                <span>8. Cấu hình Trang Tiện ích</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                    activeTab === 'utility_cms' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {(adminUtilityPages.length > 0 ? adminUtilityPages : utilityPages).length} trang
                </span>
              </button>

              {/* 9. KHUNG ẢNH & CHIẾN DỊCH */}
              <button
                type="button"
                onClick={() => switchTab('campaign_cms')}
                className={`w-full flex items-center justify-between text-left px-3 py-2.5 rounded-sm text-xs transition ${
                  activeTab === 'campaign_cms'
                    ? 'bg-[#e60049] text-white font-bold shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100 font-medium'
                }`}
              >
                <span>9. Khung Ảnh &amp; Chiến Dịch</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                    activeTab === 'campaign_cms'
                      ? 'bg-white/20 text-white'
                      : siteConfigs?.campaign_frame?.is_enabled
                      ? 'bg-red-100 text-red-600'
                      : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {siteConfigs?.campaign_frame?.is_enabled ? 'Đang BẬT' : 'Tùy biến'}
                </span>
              </button>

              {/* 10. QUẢN LÝ ĐƠN HÀNG */}
              <button
                type="button"
                onClick={() => switchTab('orders')}
                className={`w-full flex items-center justify-between text-left px-3 py-2.5 rounded-sm text-xs transition ${
                  activeTab === 'orders'
                    ? 'bg-[#e60049] text-white font-bold shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100 font-medium'
                }`}
              >
                <span>10. Quản lý Đơn hàng</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                    activeTab === 'orders' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {orders.length}
                </span>
              </button>

              {/* 11. ĐỐI SOÁT & TỰ ĐỘNG */}
              <button
                type="button"
                onClick={() => switchTab('mapping')}
                className={`w-full flex items-center justify-between text-left px-3 py-2.5 rounded-sm text-xs transition ${
                  activeTab === 'mapping'
                    ? 'bg-[#e60049] text-white font-bold shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100 font-medium'
                }`}
              >
                <span>11. Đối soát &amp; Tự động</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                    activeTab === 'mapping' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  14 Entry
                </span>
              </button>

              {/* 12. THÀNH VIÊN & PHÂN QUYỀN */}
              <button
                type="button"
                onClick={() => switchTab('users')}
                className={`w-full flex items-center justify-between text-left px-3 py-2.5 rounded-sm text-xs transition ${
                  activeTab === 'users'
                    ? 'bg-[#e60049] text-white font-bold shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100 font-medium'
                }`}
              >
                <span>12. Thành viên &amp; Phân quyền</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                    activeTab === 'users' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {adminUsers.length}
                </span>
              </button>

              {/* 13. QUẢN LÝ MEDIA R2 */}
              <button
                type="button"
                onClick={() => switchTab('media')}
                className={`w-full flex items-center justify-between text-left px-3 py-2.5 rounded-sm text-xs transition ${
                  activeTab === 'media'
                    ? 'bg-[#e60049] text-white font-bold shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100 font-medium'
                }`}
              >
                <span>13. Quản lý Media R2</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                    activeTab === 'media' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  Cloudflare R2
                </span>
              </button>

              {/* 14. BLOG & BÀI VIẾT */}
              <button
                type="button"
                onClick={() => switchTab('blog_cms')}
                className={`w-full flex items-center justify-between text-left px-3 py-2.5 rounded-sm text-xs transition ${
                  activeTab === 'blog_cms'
                    ? 'bg-[#e60049] text-white font-bold shadow-sm'
                    : 'text-gray-700 hover:bg-gray-100 font-medium'
                }`}
              >
                <span>14. Blog &amp; Bài viết</span>
                <span
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                    activeTab === 'blog_cms' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  Blog CMS
                </span>
              </button>
            </nav>

            <div className="mt-4 pt-3 border-t border-gray-100 text-[11px] text-gray-400 text-center">
              Hệ thống Huy Tutor v2.0
            </div>
          </aside>

          {/* Nội dung bên phải (Main Content) */}
          <main className="flex-1 min-w-0 space-y-6">
            {/* 4 KPI Cards (Ẩn khi ở Tab Orders để nhường chỗ cho Bảng thống kê doanh thu toàn diện) */}
            {activeTab !== 'orders' && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-white border border-gray-200 rounded-md p-4 shadow-sm">
                  <div className="text-[11px] text-gray-500 font-semibold">Tổng sản phẩm trong DB</div>
                  <div className="text-xl font-black text-gray-900 mt-1">
                    {stats.totalProducts}{' '}
                    <span className="text-xs font-semibold text-emerald-600">
                      ({stats.activeProducts} đang hiển thị)
                    </span>
                  </div>
                </div>
                <div className="bg-white border border-gray-200 rounded-md p-4 shadow-sm">
                  <div className="text-[11px] text-gray-500 font-semibold">Tổng đơn hàng</div>
                  <div className="text-xl font-black text-gray-900 mt-1">
                    {stats.totalOrders}{' '}
                    <span className="text-xs font-semibold text-[#e60049]">
                      ({stats.paidOrders} đã thanh toán)
                    </span>
                  </div>
                </div>
                <div className="bg-white border border-gray-200 rounded-md p-4 shadow-sm">
                  <div className="text-[11px] text-gray-500 font-semibold">Doanh thu đã đối soát</div>
                  <div className="text-xl font-black text-[#e60049] mt-1">
                    {formatVnd(stats.totalRevenue)}
                  </div>
                </div>
                <div className="bg-white border border-gray-200 rounded-md p-4 shadow-sm">
                  <div className="text-[11px] text-gray-500 font-semibold">
                    Đồng bộ 14 Entry Google Form
                  </div>
                  <div className="text-xl font-black text-emerald-700 mt-1">
                    {stats.syncedFormCount}/{stats.totalOrders} đơn
                  </div>
                </div>
              </div>
            )}

            {/* TAB HOMEPAGE CMS */}
            {activeTab === 'homepage_cms' && <AdminHomepageCms />}

            {/* TAB CATEGORY CMS */}
            {activeTab === 'category_cms' && <AdminCategoryCms />}

            {/* TAB TRANG CẤP 2 (CHI TIẾT TÀI LIỆU) CMS */}
            {activeTab === 'product_detail_cms' && (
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
                      onClick={() => switchTab('products')}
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
                            handleSelectProductToEdit(currentDetailProduct as Product);
                            switchTab('products');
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
            )}

            {/* TAB COMBO CMS */}
            {activeTab === 'combo_cms' && <AdminComboCms />}

            {/* TAB FLASHCARD CMS */}
            {activeTab === 'flashcard_cms' && <AdminFlashcardCms />}

            {/* TAB UTILITY PAGES CMS */}
            {activeTab === 'utility_cms' && <AdminUtilityPagesCms />}

            {/* TAB KHUNG ẢNH & CHIẾN DỊCH (CAMPAIGN OVERLAY CMS) */}
            {activeTab === 'campaign_cms' && <AdminCampaignFrameCms />}

            {/* TAB 1: QUẢN LÝ SẢN PHẨM & 5 ĐỊNH DẠNG */}
            {activeTab === 'products' && (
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
              onOpenDetailCms={(slug) => {
                setSelectedDetailProductSlug(slug);
                switchTab('product_detail_cms');
              }}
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
                      {editingProduct.id
                        ? `Chỉnh sửa: ${editingProduct.title}`
                        : 'Tạo tài liệu mới vào Database'}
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
                  {saving ? 'Đang lưu...' : '💾 Lưu cấu hình sản phẩm'}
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
                        google_form_product_name:
                          prev.google_form_product_name || e.target.value,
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
                    onChange={(e) =>
                      setEditingProduct((prev) => ({
                        ...prev,
                        google_form_product_name: e.target.value,
                      }))
                    }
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
                      onChange={(e) =>
                        setEditingProduct((prev) => ({ ...prev, code: e.target.value }))
                      }
                      className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="slug-tai-lieu"
                      value={editingProduct.slug || ''}
                      onChange={(e) =>
                        setEditingProduct((prev) => ({ ...prev, slug: e.target.value }))
                      }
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
                        <option key={c.id} value={c.slug}>
                          {c.name}
                        </option>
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
                      onChange={(e) =>
                        setEditingProduct((prev) => ({
                          ...prev,
                          sub_section: e.target.value,
                        }))
                      }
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
                    setEditingProduct((prev) => {
                      const prevBlocks = Array.isArray(prev.detail_blocks) ? [...prev.detail_blocks] : [];
                      const nextBlocks = prevBlocks.map((b) => {
                        if (b.type === 'product_hero') {
                          return {
                            ...b,
                            config: {
                              ...(b.config as any),
                              image_url: url,
                            },
                          };
                        }
                        return b;
                      });
                      return {
                        ...prev,
                        thumbnail_url: url,
                        detail_blocks: nextBlocks,
                      };
                    })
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
                            <th className="border border-gray-200 p-2 text-left">
                              Định dạng trên Web
                            </th>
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
                                  onChange={(e) =>
                                    handleFormatChange(
                                      fmt.format_code,
                                      'is_active',
                                      e.target.checked
                                    )
                                  }
                                  className="accent-[#e60049] w-4 h-4"
                                />
                              </td>
                              <td className="border border-gray-200 p-2 font-bold text-gray-900">
                                {fmt.format_code}
                              </td>
                              <td className="border border-gray-200 p-2">
                                <input
                                  type="number"
                                  min={0}
                                  step={1000}
                                  placeholder="Để trống"
                                  value={fmt.price === 0 || fmt.price === '' || fmt.price === undefined || fmt.price === null ? '' : fmt.price}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    handleFormatChange(
                                      fmt.format_code,
                                      'price',
                                      raw === '' ? ('' as any) : Number(raw)
                                    );
                                  }}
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
                                      onChange={(e) =>
                                        handleFormatChange(
                                          fmt.format_code,
                                          'drive_url',
                                          e.target.value
                                        )
                                      }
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
                    {/* Danh sách thẻ đã chọn (Pill tags có nút xoá) */}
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

                    {/* Ô tìm kiếm bộ thẻ */}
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

                    {/* Danh sách các bộ thẻ có thể chọn */}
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
                                  <span className="font-semibold text-gray-900 truncate">
                                    {deck.title}
                                  </span>
                                  {deck.level && (
                                    <span className="px-1.5 py-0.2 bg-gray-100 text-gray-600 text-[10px] font-mono rounded-sm border border-gray-200 uppercase">
                                      {deck.level}
                                    </span>
                                  )}
                                </div>
                                {deck.description && (
                                  <p className="text-[11px] text-gray-500 truncate mt-0.5">
                                    {deck.description}
                                  </p>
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
                  const heroImg = (heroBlock?.config as ProductHeroBlockConfig)?.image_url;
                  setEditingProduct((prev) => ({
                    ...prev,
                    detail_blocks: nextBlocks,
                    thumbnail_url: heroImg !== undefined ? heroImg : prev.thumbnail_url,
                  }));
                }}
                showToast={showToast}
              />

              {/* 5. Các trường dữ liệu cơ sở mở rộng (Thu gọn mặc định, tự động đồng bộ từ 6 Phần trên) */}
              <details className="border border-gray-200 rounded-md bg-gray-50/40 p-3">
                <summary className="text-xs font-extrabold text-gray-600 cursor-pointer select-none">
                  Cấu hình nâng cao / Trường dữ liệu cơ sở (Tự động đồng bộ từ Trình thiết kế 6 Phần)
                </summary>
                <div className="pt-3 space-y-4">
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
                          setEditingProduct((prev) => ({
                            ...prev,
                            preview_type: mode.code as 'pdf' | 'images' | 'none',
                          }))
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
                          onChange={() =>
                            setEditingProduct((prev) => ({
                              ...prev,
                              sample_pdf_source: 'r2',
                            }))
                          }
                          className="accent-[#e60049]"
                        />
                        Tải file PDF lên Cloudflare R2 (Tự động đóng dấu Watermark pdf-lib)
                      </label>
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="radio"
                          checked={editingProduct.sample_pdf_source === 'drive'}
                          onChange={() =>
                            setEditingProduct((prev) => ({
                              ...prev,
                              sample_pdf_source: 'drive',
                            }))
                          }
                          className="accent-[#e60049]"
                        />
                        Link Google Drive Preview
                      </label>
                    </div>
                    <input
                      type="text"
                      value={editingProduct.sample_pdf_url || ''}
                      onChange={(e) =>
                        setEditingProduct((prev) => ({
                          ...prev,
                          sample_pdf_url: e.target.value,
                        }))
                      }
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
                        setEditingProduct((prev) => ({
                          ...prev,
                          preview_images: newImgs,
                        }))
                      }
                      folder="samples/pages"
                      aspectRatioHint="Khổ A4 dọc tỉ lệ 1:1.414"
                    />

                    {/* Hoặc thêm thủ công bằng đường link nếu có sẵn */}
                    <div className="pt-1">
                      <div className="text-[11px] font-bold text-gray-600 mb-1">
                        Hoặc nhập thêm link ảnh trực tiếp:
                      </div>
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
                            setEditingProduct((prev) => ({
                              ...prev,
                              preview_images: [
                                ...(prev.preview_images || []),
                                newPreviewImageUrl.trim(),
                              ],
                            }));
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

                {/* Watermark Text */}
                <div className="pt-2 border-t border-gray-200 flex flex-col sm:flex-row sm:items-center gap-3">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-gray-800 shrink-0">
                    <input
                      type="checkbox"
                      checked={editingProduct.watermark_enabled ?? true}
                      onChange={(e) =>
                        setEditingProduct((prev) => ({
                          ...prev,
                          watermark_enabled: e.target.checked,
                        }))
                      }
                      className="accent-[#e60049] w-4 h-4"
                    />
                    Bật lớp phủ Watermark bắt buộc:
                  </label>
                  <input
                    type="text"
                    value={editingProduct.watermark_text || ''}
                    onChange={(e) =>
                      setEditingProduct((prev) => ({
                        ...prev,
                        watermark_text: e.target.value,
                      }))
                    }
                    className="flex-1 border border-gray-300 rounded-sm px-2.5 py-1 text-xs bg-white"
                  />
                </div>
              </div>

              {/* 5. Ba khối Dynamic Repeaters: Specs, Topics, Features */}
              <div className="space-y-4">
                {/* Repeater 1: Specs */}
                <div className="border border-gray-200 rounded-md p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-gray-800">
                      Thông số kỹ thuật (`specs` JSONB)
                    </span>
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

                {/* Repeater 2: Topics */}
                <div className="border border-gray-200 rounded-md p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-gray-800">
                      Các chủ đề trọng tâm (`topics` JSONB)
                    </span>
                    <button
                      type="button"
                      onClick={handleAddTopic}
                      className="px-2.5 py-1 bg-[#fff0f3] text-[#e60049] border border-[#e60049]/30 text-[11px] font-bold rounded-sm"
                    >
                      Thêm chủ đề
                    </button>
                  </div>
                  {(editingProduct.topics || []).map((tp, idx) => (
                    <div key={idx} className="flex gap-2 items-center">
                      <input
                        type="text"
                        value={tp}
                        onChange={(e) => handleTopicChange(idx, e.target.value)}
                        className="flex-1 border border-gray-300 rounded-sm px-2.5 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveTopic(idx)}
                        className="text-xs font-bold text-gray-500 hover:text-[#e60049] px-1.5"
                      >
                        Xóa
                      </button>
                    </div>
                  ))}
                </div>

                {/* Repeater 3: Features */}
                <div className="border border-gray-200 rounded-md p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-gray-800">
                      Đặc điểm nổi bật (`features` JSONB)
                    </span>
                    <button
                      type="button"
                      onClick={handleAddFeature}
                      className="px-2.5 py-1 bg-[#fff0f3] text-[#e60049] border border-[#e60049]/30 text-[11px] font-bold rounded-sm"
                    >
                      Thêm đặc điểm
                    </button>
                  </div>
                  {(editingProduct.features || []).map((ft, idx) => (
                    <div key={idx} className="flex gap-2 items-center">
                      <input
                        type="text"
                        value={ft}
                        onChange={(e) => handleFeatureChange(idx, e.target.value)}
                        className="flex-1 border border-gray-300 rounded-sm px-2.5 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveFeature(idx)}
                        className="text-xs font-bold text-gray-500 hover:text-[#e60049] px-1.5"
                      >
                        Xóa
                      </button>
                    </div>
                  ))}
                </div>
              </div>
                </div>
              </details>

              <button
                type="submit"
                disabled={saving}
                className="w-full bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs py-2.5 rounded-sm transition"
              >
                {saving ? 'Đang lưu vào Database qua Backend...' : 'Lưu cấu hình sản phẩm'}
              </button>
            </form>
          </div>
        )}

        {/* TAB 2: QUẢN LÝ ĐƠN HÀNG & BẮN LẠI 14 ENTRY GOOGLE FORM */}
        {activeTab === 'orders' && (
          <div className="space-y-5">
            {/* KHỐI 1: BẢNG THỐNG KÊ DOANH THU & ĐƠN HÀNG TOÀN DIỆN */}
            <div className="bg-white border border-gray-200 rounded-sm p-4 sm:p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-sm bg-[#e60049] text-white">
                      THỐNG KÊ DOANH THU
                    </span>
                    <h2 className="text-xs sm:text-sm font-black text-gray-900 uppercase">
                      [BẢNG THỐNG KÊ DOANH THU &amp; ĐƠN HÀNG TOÀN DIỆN] - [THEO DÕI VÀ PHÂN TÍCH CHỈ SỐ DOANH THU, TỶ LỆ CHUYỂN ĐỔI VÀ PHÂN BỔ ĐƠN HÀNG]
                    </h2>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">
                    Dữ liệu doanh thu thực thu, doanh thu chờ đối soát và phân bổ chuyên sâu theo thời gian thực.
                  </p>
                </div>

                {/* Time Filter Buttons */}
                <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-sm border border-gray-200 shrink-0">
                  {(['ALL', 'TODAY', '7DAYS', 'THIS_MONTH'] as const).map((filter) => {
                    const labels: Record<'ALL' | 'TODAY' | '7DAYS' | 'THIS_MONTH', string> = {
                      ALL: 'Tất cả thời gian',
                      TODAY: 'Hôm nay',
                      '7DAYS': '7 ngày qua',
                      THIS_MONTH: 'Tháng này',
                    };
                    return (
                      <button
                        key={filter}
                        type="button"
                        onClick={() => setOrderTimeFilter(filter)}
                        className={`px-2.5 py-1 text-[11px] font-bold rounded-sm transition cursor-pointer ${
                          orderTimeFilter === filter
                            ? 'bg-[#e60049] text-white shadow-xs'
                            : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200'
                        }`}
                      >
                        {labels[filter]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* TẦNG 1: 5 CORE KPI CARDS */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {/* Card 1: Doanh thu thực thu */}
                <div className="bg-emerald-50/50 border border-emerald-200 rounded-sm p-3.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                    Doanh thu thực thu
                  </div>
                  <div className="text-lg font-black text-emerald-700">
                    {formatVnd(orderStats.paidRev)}
                  </div>
                  <div className="text-[10px] font-medium text-emerald-600">
                    ({orderStats.paidCount} đơn đã hoàn tất)
                  </div>
                </div>

                {/* Card 2: Doanh thu chờ xử lý */}
                <div className="bg-amber-50/50 border border-amber-200 rounded-sm p-3.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
                    Doanh thu chờ thu
                  </div>
                  <div className="text-lg font-black text-amber-700">
                    {formatVnd(orderStats.pendingRev)}
                  </div>
                  <div className="text-[10px] font-medium text-amber-600">
                    ({orderStats.pendingCount} đơn đang pending)
                  </div>
                </div>

                {/* Card 3: Tổng đơn & Tỷ lệ hoàn tất */}
                <div className="bg-blue-50/50 border border-blue-200 rounded-sm p-3.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-blue-800">
                    Tổng đơn đặt hàng
                  </div>
                  <div className="text-lg font-black text-blue-700">
                    {orderStats.total} đơn
                  </div>
                  <div className="text-[10px] font-semibold text-blue-600">
                    Tỷ lệ TT: {orderStats.conversionRate}% • Từ chối: {orderStats.rejectedCount} đơn
                  </div>
                </div>

                {/* Card 4: Đơn cần duyệt tay */}
                <div className="bg-rose-50/50 border border-rose-200 rounded-sm p-3.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rose-800">
                    Đơn cần duyệt tay
                  </div>
                  <div className="text-lg font-black text-rose-700">
                    {orderStats.pendingCount} đơn
                  </div>
                  <div className="text-[10px] font-bold text-rose-600">
                    {orderStats.pendingCount > 0 ? '⚠️ Cần kiểm tra bank' : '✓ Đã đối soát hết'}
                  </div>
                </div>

                {/* Card 5: Tiến độ gửi tài liệu */}
                <div className="bg-gray-50 border border-gray-200 rounded-sm p-3.5 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-gray-700">
                    Tiến độ gửi tài liệu
                  </div>
                  <div className="text-lg font-black text-gray-900">
                    {orderStats.syncedPaidCount}/{orderStats.paidCount} đơn
                  </div>
                  <div className="text-[10px] font-semibold text-emerald-700">
                    Đạt {orderStats.deliveryRate}% đơn paid
                  </div>
                </div>
              </div>

              {/* TẦNG 2: 4 BREAKDOWN MINI-CARDS */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                {/* Breakdown 1: Cổng thanh toán */}
                <div className="border border-gray-200 rounded-sm p-3 bg-gray-50/60 space-y-1.5">
                  <div className="font-bold text-[11px] text-gray-800 uppercase flex items-center justify-between">
                    <span>Cổng thanh toán</span>
                    <span className="text-[10px] text-gray-500 font-mono">VietQR (SePay)</span>
                  </div>
                  <div className="text-[11px] text-gray-600 space-y-1 pt-1 border-t border-gray-200">
                    <div className="flex justify-between">
                      <span>• VietQR (SePay):</span>
                      <strong className="text-gray-900">
                        {orderStats.paymentBreakdown.sepay.count} đơn ({formatVnd(orderStats.paymentBreakdown.sepay.revenue)})
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Breakdown 2: Định dạng tài liệu */}
                <div className="border border-gray-200 rounded-sm p-3 bg-gray-50/60 space-y-1.5">
                  <div className="font-bold text-[11px] text-gray-800 uppercase flex items-center justify-between">
                    <span>Định dạng tài liệu</span>
                    <span className="text-[10px] text-gray-500 font-mono">Word/PDF/Flashcard</span>
                  </div>
                  <div className="text-[11px] text-gray-600 space-y-1 pt-1 border-t border-gray-200">
                    <div className="flex justify-between">
                      <span>• Word:</span>
                      <strong className="text-gray-900">{orderStats.formatBreakdown.Word?.count || 0} đơn</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>• PDF:</span>
                      <strong className="text-gray-900">{orderStats.formatBreakdown.PDF?.count || 0} đơn</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>• Flashcard / Khác:</span>
                      <strong className="text-gray-900">
                        {(orderStats.formatBreakdown.Flashcard?.count || 0) +
                          (orderStats.formatBreakdown['Trang tính']?.count || 0) +
                          (orderStats.formatBreakdown['Thiết kế']?.count || 0)}{' '}
                        đơn
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Breakdown 3: Nhóm khách hàng */}
                <div className="border border-gray-200 rounded-sm p-3 bg-gray-50/60 space-y-1.5">
                  <div className="font-bold text-[11px] text-gray-800 uppercase flex items-center justify-between">
                    <span>Nhóm khách hàng</span>
                    <span className="text-[10px] text-gray-500 font-mono">Đối tượng</span>
                  </div>
                  <div className="text-[11px] text-gray-600 space-y-1 pt-1 border-t border-gray-200">
                    {Object.entries(orderStats.customerGroupBreakdown).length > 0 ? (
                      Object.entries(orderStats.customerGroupBreakdown).slice(0, 3).map(([grp, count]) => (
                        <div key={grp} className="flex justify-between">
                          <span>• {grp}:</span>
                          <strong className="text-gray-900">
                            {count} đơn ({orderStats.total > 0 ? ((count / orderStats.total) * 100).toFixed(1) : 0}%)
                          </strong>
                        </div>
                      ))
                    ) : (
                      <div className="text-gray-400 italic">Chưa có dữ liệu</div>
                    )}
                  </div>
                </div>

                {/* Breakdown 4: Hóa đơn VAT */}
                <div className="border border-gray-200 rounded-sm p-3 bg-gray-50/60 space-y-1.5">
                  <div className="font-bold text-[11px] text-gray-800 uppercase flex items-center justify-between">
                    <span>Hóa đơn VAT</span>
                    <span className="text-[10px] text-gray-500 font-mono">Doanh nghiệp/CN</span>
                  </div>
                  <div className="text-[11px] text-gray-600 space-y-1 pt-1 border-t border-gray-200">
                    <div className="flex justify-between">
                      <span>• Yêu cầu VAT:</span>
                      <strong className="text-[#e60049]">{orderStats.vatRequestedCount} đơn</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>• Không lấy VAT:</span>
                      <strong className="text-gray-900">{orderStats.vatNotRequestedCount} đơn</strong>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* KHỐI CẤU HÌNH FORM THANH TOÁN & TÙY CHỌN XUẤT HÓA ĐƠN VAT */}
            <div className="bg-white border border-gray-200 rounded-sm p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-sm bg-[#e60049] text-white">
                      CẤU HÌNH THANH TOÁN
                    </span>
                    <h2 className="text-xs sm:text-sm font-black text-gray-900 uppercase">
                      [CẤU HÌNH TÙY CHỌN XUẤT HÓA ĐƠN VAT] - [BẬT HOẶC TẮT HIỂN THỊ TRƯỜNG YÊU CẦU XUẤT HÓA ĐƠN VAT ĐIỆN TỬ TRÊN GIAO DIỆN THANH TOÁN]
                    </h2>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">
                    Điều khiển việc hiển thị mục &ldquo;Yêu cầu xuất hóa đơn VAT điện tử&rdquo; (MST/CCCD &amp; Địa chỉ) tại cửa sổ Thanh toán của khách hàng.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSaveCheckoutConfig}
                  disabled={savingCheckoutConfig}
                  className="bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs px-4 py-1.5 rounded-sm transition disabled:opacity-50 shrink-0 cursor-pointer"
                >
                  {savingCheckoutConfig ? 'Đang lưu...' : 'Lưu Cấu Hình Thanh Toán'}
                </button>
              </div>

              <label className="flex items-center gap-2.5 cursor-pointer select-none text-xs font-bold text-gray-800 bg-gray-50 border border-gray-200 rounded-sm p-3">
                <input
                  type="checkbox"
                  checked={enableVatInvoice}
                  onChange={(e) => setEnableVatInvoice(e.target.checked)}
                  className="accent-[#e60049] w-4 h-4 cursor-pointer"
                />
                <span>
                  Hiển thị tùy chọn &ldquo;Yêu cầu xuất hóa đơn VAT điện tử&rdquo; trên giao diện Thanh toán
                </span>
                <span
                  className={`ml-auto px-2 py-0.5 rounded-sm text-[10px] font-extrabold uppercase ${
                    enableVatInvoice
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-gray-200 text-gray-700'
                  }`}
                >
                  {enableVatInvoice ? 'ĐANG HIỂN THỊ' : 'ĐANG ẨN'}
                </span>
              </label>
            </div>

            {/* KHỐI 3: DANH SÁCH ĐƠN HÀNG */}
            <div className="bg-white border border-gray-200 rounded-sm p-5 shadow-sm space-y-4">
              <div className="border-b border-gray-100 pb-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-sm bg-[#e60049] text-white">
                      QUẢN LÝ ĐƠN HÀNG
                    </span>
                    <h2 className="text-xs sm:text-sm font-black text-gray-900 uppercase">
                      [DANH SÁCH ĐƠN HÀNG] - [THEO DÕI KHÁCH HÀNG, DUYỆT THANH TOÁN THỦ CÔNG, TỪ CHỐI ĐƠN VÀ ĐỒNG BỘ 14 ENTRY GOOGLE FORM]
                    </h2>
                  </div>
                  <p className="text-xs text-gray-500 mt-1">
                    Theo dõi danh sách khách hàng đặt mua ({displayedOrders.length} đơn hiển thị), trạng thái thanh toán VietQR (SePay) và đồng bộ dữ liệu vào Google Sheet.
                  </p>
                </div>

                {/* Status Filter Pills */}
                <div className="flex flex-wrap items-center gap-1.5 bg-gray-100 p-1 rounded-sm border border-gray-200">
                  {(
                    [
                      { key: 'ALL', label: 'Tất cả', count: orderStatusCounts.all },
                      { key: 'awaiting_quote', label: 'Chờ báo giá', count: orderStatusCounts.awaiting_quote },
                      { key: 'pending', label: 'Chờ duyệt (Pending)', count: orderStatusCounts.pending },
                      { key: 'paid', label: 'Đã TT (Paid)', count: orderStatusCounts.paid },
                      { key: 'rejected', label: 'Đã từ chối (Rejected)', count: orderStatusCounts.rejected },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => setOrderStatusFilter(pill.key)}
                      className={`px-2.5 py-1 text-[11px] font-bold rounded-sm transition cursor-pointer inline-flex items-center gap-1.5 ${
                        orderStatusFilter === pill.key
                          ? pill.key === 'rejected'
                            ? 'bg-rose-600 text-white shadow-xs'
                            : 'bg-[#e60049] text-white shadow-xs'
                          : 'text-gray-700 hover:text-gray-900 hover:bg-gray-200'
                      }`}
                    >
                      <span>{pill.label}</span>
                      <span
                        className={`px-1.5 py-0.2 rounded-sm text-[10px] font-extrabold ${
                          orderStatusFilter === pill.key
                            ? 'bg-white/20 text-white'
                            : 'bg-white text-gray-700 border border-gray-300'
                        }`}
                      >
                        {pill.count}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse border border-gray-200">
                  <thead>
                    <tr className="bg-gray-100 text-gray-800 font-bold">
                      <th className="border border-gray-200 p-2.5 text-left">Mã đơn</th>
                      <th className="border border-gray-200 p-2.5 text-left">Khách hàng / Gmail</th>
                      <th className="border border-gray-200 p-2.5 text-left">
                        Định dạng &rarr; Ghi chú Form
                      </th>
                      <th className="border border-gray-200 p-2.5 text-left">Xuất HĐ VAT</th>
                      <th className="border border-gray-200 p-2.5 text-left">Tổng tiền</th>
                      <th className="border border-gray-200 p-2.5 text-left">Trạng thái</th>
                      <th className="border border-gray-200 p-2.5 text-center">Chuyển trạng thái</th>
                      <th className="border border-gray-200 p-2.5 text-center">Gửi lại tài liệu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayedOrders.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="border border-gray-200 p-6 text-center text-gray-400 italic">
                          Không có đơn hàng nào phù hợp với bộ lọc đã chọn.
                        </td>
                      </tr>
                    ) : (
                      displayedOrders.map((ord) => (
                        <tr key={ord.id} className="hover:bg-gray-50">
                          <td className="border border-gray-200 p-2.5 font-extrabold text-[#e60049]">
                            {ord.order_code}
                          </td>
                          <td className="border border-gray-200 p-2.5">
                            <div className="font-bold text-gray-900">{ord.customer_name}</div>
                            <div className="text-[11px] text-gray-500">
                              {ord.customer_email} • {ord.customer_group}
                            </div>
                          </td>
                          <td className="border border-gray-200 p-2.5">
                            <span className="font-bold">{ord.selected_format}</span> &rarr;{' '}
                            <span className="text-[#e60049] font-bold">
                              {FORMAT_TO_GOOGLE_FORM_MAP[ord.selected_format]}
                            </span>
                          </td>
                          <td className="border border-gray-200 p-2.5 text-[11px]">
                            {ord.need_invoice ? (
                              <span className="text-gray-800">
                                MST/CCCD: {ord.invoice_tax_or_cccd}
                                <br />
                                Đ/c: {ord.invoice_address}
                              </span>
                            ) : (
                              <span className="text-gray-400">Không (Gửi trống "")</span>
                            )}
                          </td>
                          <td className="border border-gray-200 p-2.5 font-extrabold text-gray-900">
                            {ord.payment_status === 'awaiting_quote' ? (
                              <span className="text-[11px] font-bold text-purple-700 bg-purple-50 border border-purple-200 px-1.5 py-0.5 rounded-sm">
                                Chờ báo giá
                              </span>
                            ) : (
                              formatVnd(ord.total_amount)
                            )}
                          </td>
                          <td className="border border-gray-200 p-2.5">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-sm text-[10px] font-bold ${
                                ord.payment_status === 'paid'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : ord.payment_status === 'rejected'
                                  ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                  : ord.payment_status === 'awaiting_quote'
                                  ? 'bg-purple-100 text-purple-800 border border-purple-200'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {ord.payment_status === 'awaiting_quote'
                                ? 'CHỜ BÁO GIÁ'
                                : ord.payment_status.toUpperCase()}
                            </span>
                            <div className="text-[10px] mt-1">
                              Form:{' '}
                              <strong>
                                {ord.google_form_submitted ? 'Đã gửi 14 Entry' : 'Chưa gửi'}
                              </strong>
                            </div>
                          </td>

                          {/* CỘT 7: CHUYỂN TRẠNG THÁI */}
                          <td className="border border-gray-200 p-2.5 text-center">
                            {ord.payment_status === 'awaiting_quote' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setQuoteErrorMsg(null);
                                  setManualQuoteAmount('');
                                  setManualQuoteNote('');
                                  setOrderToQuote(ord);
                                }}
                                className="bg-purple-700 hover:bg-purple-800 text-white font-bold text-[11px] px-2.5 py-1 rounded-sm shadow-xs transition cursor-pointer"
                              >
                                Áp giá thủ công
                              </button>
                            ) : ord.payment_status === 'pending' ? (
                              <div className="flex flex-wrap items-center justify-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedOrderForPayment(ord)}
                                  className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] px-2.5 py-1 rounded-sm shadow-xs transition inline-flex items-center justify-center gap-1 cursor-pointer"
                                >
                                  <span>⚡</span> Duyệt TT
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSelectedOrderForReject(ord)}
                                  className="bg-white border border-rose-600 text-rose-700 hover:bg-rose-600 hover:text-white font-bold text-[11px] px-2.5 py-1 rounded-sm shadow-xs transition inline-flex items-center justify-center gap-1 cursor-pointer"
                                >
                                  ✕ Từ chối
                                </button>
                              </div>
                            ) : ord.payment_status === 'paid' ? (
                              <div className="flex flex-col items-center">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                  ✓ Đã duyệt TT
                                </span>
                                {ord.paid_at && (
                                  <span className="text-[9px] text-gray-500 mt-0.5" title={ord.paid_at}>
                                    {new Date(ord.paid_at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
                                  </span>
                                )}
                              </div>
                            ) : ord.payment_status === 'rejected' ? (
                              <div className="flex flex-col items-center gap-1 max-w-[210px] mx-auto">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[10px] font-extrabold bg-rose-100 text-rose-800 border border-rose-200">
                                  ✕ Đã từ chối
                                </span>
                                {ord.rejected_reason && (
                                  <span
                                    className="text-[10px] text-rose-700 truncate max-w-full block"
                                    title={ord.rejected_reason}
                                  >
                                    {ord.rejected_reason}
                                  </span>
                                )}
                                {ord.rejected_at && (
                                  <span className="text-[9px] text-gray-500" title={ord.rejected_at}>
                                    {new Date(ord.rejected_at).toLocaleString('vi-VN', {
                                      timeZone: 'Asia/Ho_Chi_Minh',
                                    })}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReopenErrorMsg(null);
                                    setOrderToReopen(ord);
                                  }}
                                  className="mt-0.5 px-2 py-0.5 bg-white border border-gray-300 hover:border-[#e60049] hover:text-[#e60049] text-gray-700 font-bold text-[10px] rounded-sm transition cursor-pointer"
                                >
                                  Khôi phục về Pending
                                </button>
                              </div>
                            ) : (
                              <span className="text-gray-400 text-xs italic">-</span>
                            )}
                          </td>

                          {/* CỘT 8: GỬI LẠI TÀI LIỆU (CHỈ HIỂN THỊ KHI PAID) */}
                          <td className="border border-gray-200 p-2.5 text-center">
                            {ord.payment_status === 'paid' ? (
                              <button
                                type="button"
                                onClick={() => handleResyncOrderForm(ord.order_code)}
                                disabled={resyncingOrderCode === ord.order_code}
                                className="bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-[11px] px-2.5 py-1 rounded-sm shadow-xs transition disabled:opacity-50 cursor-pointer"
                              >
                                {resyncingOrderCode === ord.order_code ? 'Đang gửi...' : 'Gửi lại tài liệu'}
                              </button>
                            ) : (
                              <span className="text-gray-400 text-xs italic font-medium">-</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

            {inspectedPayload && (
              <div className="bg-gray-900 text-emerald-400 p-4 rounded-md text-xs font-mono overflow-x-auto">
                <div className="text-white font-sans font-bold mb-2">
                  Payload 14 Entry vừa gửi tới Google Form (`formResponse`):
                </div>
                <pre>{JSON.stringify(inspectedPayload, null, 2)}</pre>
              </div>
            )}
          </div>
          </div>
        )}

        {/* TAB 3: BẢNG ĐỐI SOÁT 14 ENTRY GOOGLE FORM */}
        {activeTab === 'mapping' && (
          <div className="bg-white border border-gray-200 rounded-md p-5 shadow-sm space-y-4">
            <div className="border-b border-gray-100 pb-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-blue-600 text-white">
                    ĐỐI SOÁT GOOGLE FORM
                  </span>
                  <h2 className="text-sm font-black text-gray-900 uppercase">
                    Bảng Đối Soát 14 Entry IDs Google Form
                  </h2>
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  Kiểm tra khớp nối 14 trường dữ liệu đơn hàng và định dạng khi đồng bộ tự động sang Google Sheet (`1FAIpQLSdz1BLDnkEDLz0fWfhkLhB6SknNSVFUI6UDsLU2cEvIKTVN2Q`).
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse border border-gray-200">
                <thead>
                  <tr className="bg-[#e60049] text-white font-bold">
                    <th className="border border-gray-200 p-2 text-left">STT</th>
                    <th className="border border-gray-200 p-2 text-left">Entry ID</th>
                    <th className="border border-gray-200 p-2 text-left">Tên trường trên Form</th>
                    <th className="border border-gray-200 p-2 text-left">Quy tắc điền tự động</th>
                  </tr>
                </thead>
                <tbody className="text-gray-700">
                  <tr>
                    <td className="border p-2">1</td>
                    <td className="border p-2 font-mono font-bold">entry.528749633</td>
                    <td className="border p-2 font-bold">Tên khách hàng</td>
                    <td className="border p-2">Lấy từ `order.customer_name`</td>
                  </tr>
                  <tr className="bg-gray-50">
                    <td className="border p-2">2</td>
                    <td className="border p-2 font-mono font-bold">entry.598112260</td>
                    <td className="border p-2 font-bold">Ngày bán</td>
                    <td className="border p-2">Tự động chuẩn `YYYY-MM-DD` (Múi giờ VN)</td>
                  </tr>
                  <tr>
                    <td className="border p-2">3</td>
                    <td className="border p-2 font-mono font-bold">entry.1044261621</td>
                    <td className="border p-2 font-bold">Giờ bán</td>
                    <td className="border p-2">Tự động chuẩn `HH:mm` (Múi giờ VN)</td>
                  </tr>
                  <tr className="bg-gray-50">
                    <td className="border p-2">4</td>
                    <td className="border p-2 font-mono font-bold">entry.681163783</td>
                    <td className="border p-2 font-bold">Địa chỉ</td>
                    <td className="border p-2">
                      Chỉ điền khi khách tích chọn `need_invoice = true`, ngược lại gửi trống `""`
                    </td>
                  </tr>
                  <tr>
                    <td className="border p-2">5</td>
                    <td className="border p-2 font-mono font-bold">entry.575498379</td>
                    <td className="border p-2 font-bold">MST / CCCD</td>
                    <td className="border p-2">
                      Chỉ điền khi khách tích chọn `need_invoice = true`, ngược lại gửi trống `""`
                    </td>
                  </tr>
                  <tr className="bg-gray-50">
                    <td className="border p-2">6</td>
                    <td className="border p-2 font-mono font-bold">entry.2088729906</td>
                    <td className="border p-2 font-bold">Sản phẩm</td>
                    <td className="border p-2">Lấy từ `product.google_form_product_name`</td>
                  </tr>
                  <tr>
                    <td className="border p-2">7</td>
                    <td className="border p-2 font-mono font-bold">entry.801296064</td>
                    <td className="border p-2 font-bold">Số tiền</td>
                    <td className="border p-2">Số tiền thực thu sau chiết khấu Combo</td>
                  </tr>
                  <tr className="bg-gray-50">
                    <td className="border p-2">8</td>
                    <td className="border p-2 font-mono font-bold">entry.906534887</td>
                    <td className="border p-2 font-bold">Ghi chú</td>
                    <td className="border p-2 font-bold text-[#e60049]">
                      Word &rarr; Word dài | PDF &rarr; PDF dài | Flashcard &rarr; Flashcard | Trang
                      tính &rarr; Trang tính | Thiết kế &rarr; Thiết kế
                    </td>
                  </tr>
                  <tr>
                    <td className="border p-2">9</td>
                    <td className="border p-2 font-mono font-bold">entry.1610762805</td>
                    <td className="border p-2 font-bold">Gmail</td>
                    <td className="border p-2">Gmail khách hàng đã xác thực 2 lớp</td>
                  </tr>
                  <tr className="bg-gray-50">
                    <td className="border p-2">10</td>
                    <td className="border p-2 font-mono font-bold">entry.1680953650</td>
                    <td className="border p-2 font-bold">Bạn là... (Nhóm khách hàng)</td>
                    <td className="border p-2">
                      Giáo viên công lập / Giáo viên ngoài công lập / Gia sư / Học sinh / Phụ huynh / Chủ trung tâm
                    </td>
                  </tr>
                  <tr>
                    <td className="border p-2">11</td>
                    <td className="border p-2 font-mono font-bold">entry.112780521</td>
                    <td className="border p-2 font-bold">Trừ điểm tích lũy</td>
                    <td className="border p-2">Luôn gửi chuỗi rỗng `""`</td>
                  </tr>
                  <tr className="bg-gray-50">
                    <td className="border p-2">12</td>
                    <td className="border p-2 font-mono font-bold">entry.242891304</td>
                    <td className="border p-2 font-bold">Số lượng</td>
                    <td className="border p-2">
                      Chỉ điền số lượng tài khoản khi định dạng là `Flashcard`, còn lại để trống `""`
                    </td>
                  </tr>
                  <tr>
                    <td className="border p-2">13</td>
                    <td className="border p-2 font-mono font-bold">entry.317416358</td>
                    <td className="border p-2 font-bold">Đơn vị khác</td>
                    <td className="border p-2">Luôn gửi chuỗi rỗng `""`</td>
                  </tr>
                  <tr className="bg-gray-50">
                    <td className="border p-2">14</td>
                    <td className="border p-2 font-mono font-bold">entry.118891792</td>
                    <td className="border p-2 font-bold">Người bán</td>
                    <td className="border p-2 font-bold text-[#e60049]">Luôn mặc định là "Website"</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 6: QUẢN LÝ THÀNH VIÊN, PHÂN QUYỀN & SESSION */}
        {activeTab === 'users' && (
          <div className="bg-white border border-gray-200 rounded-md p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-purple-600 text-white">
                    QUẢN TRỊ TÀI KHOẢN
                  </span>
                  <h2 className="text-sm font-black text-gray-900 uppercase">
                    Quản Lý Thành Viên, Phân Quyền &amp; Phiên Đăng Nhập
                  </h2>
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  Đồng bộ người dùng hệ thống. Quản lý vai trò (Admin / Subadmin / User) và thu hồi phiên làm việc.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs bg-pink-50 text-[#e60049] font-bold px-2.5 py-1 rounded border border-pink-100">
                  Tổng: {adminUsers.length} tài khoản
                </span>
                <button
                  type="button"
                  onClick={loadOverview}
                  className="bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs px-3.5 py-1.5 rounded-sm transition shadow-sm"
                >
                  Làm mới danh sách
                </button>
              </div>
            </div>

            {/* Bộ lọc & Tìm kiếm (1 hàng ngang trên desktop) */}
            <div className="bg-gray-50 p-3 rounded border border-gray-200 text-xs space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(180px,2.2fr)_minmax(115px,1.15fr)_minmax(120px,1.2fr)_minmax(130px,1.3fr)_minmax(210px,2.35fr)_minmax(125px,1.25fr)] gap-2.5 items-end">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Tìm kiếm</label>
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => {
                      setUserSearch(e.target.value);
                      setUserPage(1);
                    }}
                    placeholder="Họ tên, email, SĐT..."
                    className="w-full bg-white border border-gray-300 rounded px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#e60049]"
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Vai trò</label>
                  <select
                    value={userRoleFilter}
                    onChange={(e) => {
                      setUserRoleFilter(e.target.value as any);
                      setUserPage(1);
                    }}
                    className="w-full border border-gray-300 rounded px-2 py-1.5 text-xs bg-white focus:outline-none focus:border-[#e60049]"
                  >
                    <option value="ALL">Tất cả vai trò</option>
                    <option value="admin">Admin</option>
                    <option value="subadmin">Subadmin</option>
                    <option value="user">User</option>
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Trạng thái</label>
                  <select
                    value={userStatusFilter}
                    onChange={(e) => {
                      setUserStatusFilter(e.target.value as any);
                      setUserPage(1);
                    }}
                    className="w-full border border-gray-300 rounded px-2 py-1.5 text-xs bg-white focus:outline-none focus:border-[#e60049]"
                  >
                    <option value="ALL">Tất cả trạng thái</option>
                    <option value="active">Đang hoạt động</option>
                    <option value="blocked">Đã khóa</option>
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Mua hàng</label>
                  <select
                    value={userPurchaseStatusFilter}
                    onChange={(e) => {
                      setUserPurchaseStatusFilter(e.target.value as 'ALL' | 'HAS_PURCHASED' | 'NO_PURCHASE');
                      setUserPage(1);
                    }}
                    className={`w-full border rounded px-2 py-1.5 text-xs bg-white focus:outline-none focus:border-[#e60049] ${
                      userPurchaseStatusFilter !== 'ALL'
                        ? 'border-[#e60049] font-semibold text-[#e60049]'
                        : 'border-gray-300'
                    }`}
                  >
                    <option value="ALL">Tất cả</option>
                    <option value="HAS_PURCHASED">Đã mua ≥ 1</option>
                    <option value="NO_PURCHASE">Chưa mua gì</option>
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Tài liệu đã mua</label>
                  <AdminUserDocumentFilter
                    products={products}
                    selectedIds={userSelectedDocIds}
                    onChangeSelectedIds={(ids) => {
                      setUserSelectedDocIds(ids);
                      setUserPage(1);
                    }}
                    matchMode={userDocMatchMode}
                    onChangeMatchMode={(mode) => {
                      setUserDocMatchMode(mode);
                      setUserPage(1);
                    }}
                    ownerCountByProductId={ownerCountByProductId}
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Định dạng</label>
                  <select
                    value={userFormatFilter}
                    onChange={(e) => {
                      setUserFormatFilter(e.target.value as 'ALL' | UiFormatCode);
                      setUserPage(1);
                    }}
                    className={`w-full border rounded px-2 py-1.5 text-xs bg-white focus:outline-none focus:border-[#e60049] ${
                      userFormatFilter !== 'ALL'
                        ? 'border-[#e60049] font-semibold text-[#e60049]'
                        : 'border-gray-300'
                    }`}
                  >
                    <option value="ALL">Tất cả định dạng</option>
                    {UI_FORMATS.map((fmt) => (
                      <option key={fmt} value={fmt}>
                        {fmt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {(userPurchaseStatusFilter !== 'ALL' ||
                userSelectedDocIds.length > 0 ||
                userFormatFilter !== 'ALL') && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-200 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {userPurchaseStatusFilter === 'HAS_PURCHASED' && (
                      <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold px-2 py-0.5 rounded-sm">
                        Đã mua ≥ 1 tài liệu
                      </span>
                    )}
                    {userPurchaseStatusFilter === 'NO_PURCHASE' && (
                      <span className="bg-amber-50 text-amber-800 border border-amber-200 font-bold px-2 py-0.5 rounded-sm">
                        Chưa mua tài liệu nào
                      </span>
                    )}
                    {userSelectedDocIds.length > 0 && (
                      <>
                        <span className="bg-[#e60049] text-white font-bold px-2 py-0.5 rounded-sm">
                          {userDocMatchMode === 'ALL'
                            ? 'AND: Đã mua tất cả'
                            : userDocMatchMode === 'ANY'
                              ? 'OR: Đã mua bất kỳ'
                              : 'Loại trừ: Chưa mua'}
                        </span>
                        {userSelectedDocIds.map((docId) => {
                          const doc = productByIdMap.get(docId);
                          const label = doc?.title || docId;
                          return (
                            <span
                              key={docId}
                              className="inline-flex items-center gap-1 bg-white border border-pink-300 text-gray-800 font-semibold px-2 py-0.5 rounded-sm"
                            >
                              <span className="max-w-[190px] truncate" title={label}>
                                {label}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setUserSelectedDocIds((prev) => prev.filter((id) => id !== docId));
                                  setUserPage(1);
                                }}
                                className="text-[#e60049] font-bold hover:text-red-700 cursor-pointer"
                                title="Gỡ tài liệu này"
                              >
                                ×
                              </button>
                            </span>
                          );
                        })}
                      </>
                    )}
                    {userFormatFilter !== 'ALL' && (
                      <span className="inline-flex items-center gap-1 bg-blue-50 border border-blue-200 text-blue-800 font-bold px-2 py-0.5 rounded-sm">
                        <span>Định dạng: {userFormatFilter}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setUserFormatFilter('ALL');
                            setUserPage(1);
                          }}
                          className="text-blue-700 hover:text-blue-900 cursor-pointer"
                          title="Xóa lọc định dạng"
                        >
                          ×
                        </button>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3 ml-auto shrink-0">
                    <span className="text-gray-600 font-semibold">
                      Khớp: {filteredAdminUsers.length} / {adminUsers.length} tài khoản
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setUserPurchaseStatusFilter('ALL');
                        setUserSelectedDocIds([]);
                        setUserDocMatchMode('ALL');
                        setUserFormatFilter('ALL');
                        setUserPage(1);
                      }}
                      className="text-[#e60049] font-bold hover:underline cursor-pointer"
                    >
                      ✕ Xóa bộ lọc
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse border border-gray-200">
                <thead>
                  <tr className="bg-gray-100 text-gray-800 font-bold">
                    <th className="border border-gray-200 p-2.5 text-left">Họ tên &amp; Email</th>
                    <th className="border border-gray-200 p-2.5 text-left">Nhóm / SĐT</th>
                    <th className="border border-gray-200 p-2.5 text-center">Vai trò hiện tại</th>
                    <th className="border border-gray-200 p-2.5 text-center">Phiên mở</th>
                    <th className="border border-gray-200 p-2.5 text-center">Trạng thái</th>
                    <th className="border border-gray-200 p-2.5 text-right">Phân quyền &amp; Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedUsers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="text-center py-8 text-gray-500">
                        Không tìm thấy tài khoản nào phù hợp với bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    paginatedUsers.map((u) => (
                      <tr key={u.id} className="border-b border-gray-100 hover:bg-gray-50">
                        <td className="border border-gray-200 p-2.5">
                          <div className="font-bold text-gray-900">{u.fullName || 'Chưa đặt tên'}</div>
                          <div className="text-[11px] text-gray-500">{u.email}</div>
                        </td>
                        <td className="border border-gray-200 p-2.5">
                          <div className="font-semibold text-gray-700">{u.customerGroup || 'Giáo viên'}</div>
                          <div className="text-[11px] text-gray-500">{u.phone || '—'}</div>
                        </td>
                        <td className="border border-gray-200 p-2.5 text-center">
                          {u.role === 'admin' && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase bg-[#e60049] text-white">
                              ADMIN
                            </span>
                          )}
                          {u.role === 'subadmin' && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase bg-purple-600 text-white">
                              SUBADMIN
                            </span>
                          )}
                          {u.role === 'user' && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase bg-gray-100 text-gray-700 border border-gray-300">
                              USER
                            </span>
                          )}
                        </td>
                        <td className="border border-gray-200 p-2.5 text-center font-bold text-gray-800">
                          {u.activeSessions} phiên
                        </td>
                        <td className="border border-gray-200 p-2.5 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-sm text-[10px] font-bold ${
                              u.isActive
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-red-100 text-red-800'
                            }`}
                          >
                            {u.isActive ? 'HOẠT ĐỘNG' : 'ĐÃ KHÓA'}
                          </span>
                        </td>
                        <td className="border border-gray-200 p-2.5 text-right">
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedUserForPurchased(u)}
                              className="border border-blue-600 bg-blue-50 hover:bg-blue-600 hover:text-white text-blue-700 font-bold text-[11px] px-2.5 py-1 rounded-sm transition flex items-center gap-1 shadow-2xs cursor-pointer group"
                              title="Xem danh sách tài liệu"
                            >
                              <span>Tài liệu</span>
                              {typeof u.purchasedDocumentsCount === 'number' && (
                                <span className="bg-blue-600 text-white group-hover:bg-white group-hover:text-blue-600 px-1.5 py-0.2 rounded-full text-[10px] leading-tight font-extrabold">
                                  {u.purchasedDocumentsCount}
                                </span>
                              )}
                            </button>

                            <select
                              value={u.role}
                              onChange={(e) =>
                                handleUpdateUserRole(
                                  u,
                                  e.target.value as 'admin' | 'subadmin' | 'user'
                                )
                              }
                              className="text-[11px] font-bold border border-gray-300 rounded px-2 py-1 bg-white hover:border-[#e60049] cursor-pointer focus:outline-none"
                            >
                              <option value="user">Gán: USER</option>
                              <option value="subadmin">Gán: SUBADMIN</option>
                              <option value="admin">Gán: ADMIN</option>
                            </select>

                            <button
                              type="button"
                              onClick={() => handleToggleUserActive(u)}
                              className="border border-gray-300 bg-white hover:border-[#e60049] text-gray-700 font-bold text-[11px] px-2.5 py-1 rounded-sm transition"
                            >
                              {u.isActive ? 'Khóa' : 'Mở khóa'}
                            </button>

                            {u.activeSessions > 0 && (
                              <button
                                type="button"
                                onClick={() => handleRevokeAllUserSessions(u)}
                                className="border border-[#e60049] text-[#e60049] hover:bg-[#e60049] hover:text-white font-bold text-[11px] px-2.5 py-1 rounded-sm transition"
                              >
                                Thu hồi Session
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Phân trang */}
            {totalUserPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-gray-200 text-xs">
                <span className="text-gray-600">
                  Hiển thị {(userPage - 1) * USERS_PER_PAGE + 1} -{' '}
                  {Math.min(userPage * USERS_PER_PAGE, filteredAdminUsers.length)} trong tổng số{' '}
                  <strong>{filteredAdminUsers.length}</strong> thành viên
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={userPage <= 1}
                    onClick={() => setUserPage((p) => Math.max(1, p - 1))}
                    className="border border-gray-300 px-2.5 py-1 rounded disabled:opacity-40 hover:bg-gray-100 font-medium"
                  >
                    ← Trước
                  </button>
                  <span className="px-2 font-bold text-gray-800">
                    {userPage} / {totalUserPages}
                  </span>
                  <button
                    type="button"
                    disabled={userPage >= totalUserPages}
                    onClick={() => setUserPage((p) => Math.min(totalUserPages, p + 1))}
                    className="border border-gray-300 px-2.5 py-1 rounded disabled:opacity-40 hover:bg-gray-100 font-medium"
                  >
                    Sau →
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: CẤU HÌNH MENU HEADER & FOOTER */}
        {activeTab === 'configs' && (
          <div className="space-y-6">
            {/* Cấu hình Thông báo Telegram */}
            <AdminTelegramConfigCms showToast={showToast} />

            {/* Cấu hình Google Analytics 4 */}
            <AdminGoogleAnalyticsCms showToast={showToast} />

            {/* Cấu hình Tiêu đề trang (Page Title) */}
            <AdminPageTitlesCms showToast={showToast} />

            {/* 1. Cấu hình Menu Header */}
            <div className="border border-gray-200 rounded-sm bg-white overflow-hidden shadow-2xs mb-6">
              <div
                role="button"
                tabIndex={0}
                onClick={() => setIsHeaderMenusExpanded(!isHeaderMenusExpanded)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setIsHeaderMenusExpanded(!isHeaderMenusExpanded);
                  }
                }}
                className="w-full flex items-center justify-between p-4 bg-gray-50/70 border-b border-gray-200 cursor-pointer select-none transition hover:bg-gray-100/70"
              >
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-sm bg-[#e60049] text-white tracking-wider">
                    MENU HEADER
                  </span>
                  <h2 className="text-xs sm:text-sm font-black text-gray-900 uppercase">
                    [CẤU HÌNH DANH SÁCH MENU HEADER] - [QUẢN LÝ TOÀN BỘ MENU CHÍNH VÀ MENU CON HIỂN THỊ ĐA CẤP TRÊN THANH ĐIỀU HƯỚNG VÀ MOBILE NAV]
                  </h2>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-sm bg-blue-100 text-blue-800">
                    {adminMenus.length} MỤC MENU
                  </span>
                  <span className="text-gray-600 p-1 flex items-center justify-center">
                    <svg
                      className={`w-4 h-4 transition-transform duration-200 ${isHeaderMenusExpanded ? 'rotate-180' : ''}`}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </span>
                </div>
              </div>

              {isHeaderMenusExpanded && (
                <div className="p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
                    <p className="text-xs text-gray-600">
                      Toàn bộ menu trên thanh điều hướng chính và mobile nav được đồng bộ động từ cơ sở dữ liệu.
                    </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const newId = generateMainMenuId();
                      setMainOrderDrafts({});
                      setAdminMenus((prev) =>
                        addMainMenu(prev, {
                          id: newId,
                          title: 'MENU MỚI',
                          slug: '/new-menu',
                          parent_id: null,
                          is_active: true,
                          children: [],
                        })
                      );
                    }}
                    className="border border-gray-300 bg-white hover:border-[#e60049] text-gray-700 font-bold text-xs px-3 py-1.5 rounded-sm transition cursor-pointer"
                  >
                    + Thêm mục Menu
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveMenus}
                    disabled={savingConfig}
                    className="bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs px-4 py-1.5 rounded-sm transition disabled:opacity-50 cursor-pointer"
                  >
                    {savingConfig ? 'Đang lưu...' : 'Lưu Danh Sách Menu'}
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border border-gray-200">
                  <thead className="bg-[#fff0f3] text-gray-900 font-extrabold uppercase text-[10px]">
                    <tr>
                      <th className="border border-gray-200 p-2.5 w-32 text-center whitespace-nowrap">Thứ tự</th>
                      <th className="border border-gray-200 p-2.5">Tiêu đề Menu</th>
                      <th className="border border-gray-200 p-2.5">Đường dẫn (Slug/URL)</th>
                      <th className="border border-gray-200 p-2.5">Menu con (Submenus)</th>
                      <th className="border border-gray-200 p-2.5 w-24 text-center">Hiển thị</th>
                      <th className="border border-gray-200 p-2.5 w-20 text-center">Xóa</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adminMenus.map((item, idx) => (
                      <React.Fragment key={item.id}>
                        <tr className="hover:bg-gray-50">
                          <td className="border border-gray-200 p-2 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <input
                                type="number"
                                min={1}
                                max={adminMenus.length}
                                step={1}
                                aria-label={`Thứ tự menu ${item.title}`}
                                value={mainOrderDrafts[item.id] ?? String(item.sort_order)}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setMainOrderDrafts((prev) => ({
                                    ...prev,
                                    [item.id]: val,
                                  }));
                                }}
                                onBlur={() => handleCommitMainOrderDraft(item.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    e.currentTarget.blur();
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    cancelingOrderDraftKeyRef.current = item.id;
                                    setMainOrderDrafts((prev) => {
                                      const next = { ...prev };
                                      delete next[item.id];
                                      return next;
                                    });
                                    e.currentTarget.blur();
                                  }
                                }}
                                title="Nhập số thứ tự rồi nhấn Enter hoặc rời ô để sắp xếp"
                                className="w-12 border border-gray-300 rounded-xs text-center py-1 text-xs font-bold text-[#e60049] bg-pink-50/30 focus:border-[#e60049] focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleMoveMainMenu(item.id, 'up')}
                                title="Di chuyển lên"
                                aria-label={`Di chuyển menu ${item.title} lên`}
                                className="w-6 h-6 rounded-xs border border-gray-200 bg-gray-50 hover:bg-[#e60049] hover:text-white hover:border-[#e60049] text-gray-600 disabled:opacity-30 disabled:hover:bg-gray-50 disabled:hover:text-gray-600 disabled:hover:border-gray-200 text-xs font-bold transition flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                              >
                                ▲
                              </button>
                              <button
                                type="button"
                                disabled={idx === adminMenus.length - 1}
                                onClick={() => handleMoveMainMenu(item.id, 'down')}
                                title="Di chuyển xuống"
                                aria-label={`Di chuyển menu ${item.title} xuống`}
                                className="w-6 h-6 rounded-xs border border-gray-200 bg-gray-50 hover:bg-[#e60049] hover:text-white hover:border-[#e60049] text-gray-600 disabled:opacity-30 disabled:hover:bg-gray-50 disabled:hover:text-gray-600 disabled:hover:border-gray-200 text-xs font-bold transition flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                              >
                                ▼
                              </button>
                            </div>
                          </td>
                          <td className="border border-gray-200 p-2">
                            <input
                              type="text"
                              value={item.title}
                              onChange={(e) => {
                                const val = e.target.value;
                                setAdminMenus((prev) =>
                                  prev.map((m, i) => (i === idx ? { ...m, title: val } : m))
                                );
                              }}
                              className="w-full border border-gray-300 rounded-sm px-2 py-1 text-xs font-semibold"
                            />
                          </td>
                          <td className="border border-gray-200 p-2">
                            <input
                              type="text"
                              value={item.slug}
                              onChange={(e) => {
                                const val = e.target.value;
                                setAdminMenus((prev) =>
                                  prev.map((m, i) => (i === idx ? { ...m, slug: val } : m))
                                );
                              }}
                              className="w-full border border-gray-300 rounded-sm px-2 py-1 text-xs text-gray-700 font-mono"
                            />
                          </td>
                          <td className="border border-gray-200 p-2">
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="text-[11px] text-gray-600 font-medium">
                                {item.children && item.children.length > 0
                                  ? `${item.children.length} mục con`
                                  : 'Không có'}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedMenuId(expandedMenuId === item.id ? null : item.id)
                                }
                                className="text-[10px] text-blue-600 hover:text-blue-800 font-bold underline cursor-pointer shrink-0"
                              >
                                {expandedMenuId === item.id ? 'Thu gọn ▲' : 'Quản lý (▼)'}
                              </button>
                            </div>
                          </td>
                          <td className="border border-gray-200 p-2 text-center">
                            <input
                              type="checkbox"
                              checked={item.is_active}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setAdminMenus((prev) =>
                                  prev.map((m, i) => (i === idx ? { ...m, is_active: checked } : m))
                                );
                              }}
                              className="w-4 h-4 text-[#e60049] rounded-xs"
                            />
                          </td>
                          <td className="border border-gray-200 p-2 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setMainOrderDrafts({});
                                setSubOrderDrafts((prev) => {
                                  const next: Record<string, string> = {};
                                  for (const [k, v] of Object.entries(prev)) {
                                    if (!k.startsWith(`${item.id}:`)) {
                                      next[k] = v;
                                    }
                                  }
                                  return next;
                                });
                                if (expandedMenuId === item.id) {
                                  setExpandedMenuId(null);
                                }
                                setAdminMenus((prev) => {
                                  const targetIdx = prev.findIndex((m) => m.id === item.id);
                                  return deleteMainMenu(prev, targetIdx >= 0 ? targetIdx : idx);
                                });
                              }}
                              className="text-red-600 hover:text-red-800 text-[11px] font-bold cursor-pointer"
                            >
                              Xóa
                            </button>
                          </td>
                        </tr>

                        {expandedMenuId === item.id && (
                          <tr className="bg-gray-50/80">
                            <td colSpan={6} className="border border-gray-200 p-3 pl-8">
                              <div className="bg-white border border-gray-200 rounded-sm p-3 space-y-3">
                                <div className="flex items-center justify-between">
                                  <div className="text-xs font-bold text-gray-800">
                                    Danh sách Menu con cho:{' '}
                                    <span className="text-[#e60049]">{item.title}</span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSubOrderDrafts((prev) => {
                                        const next: Record<string, string> = {};
                                        for (const [k, v] of Object.entries(prev)) {
                                          if (!k.startsWith(`${item.id}:`)) {
                                            next[k] = v;
                                          }
                                        }
                                        return next;
                                      });
                                      setAdminMenus((prev) =>
                                        addSubmenu(prev, item.id, {
                                          id: generateSubmenuId(),
                                          label: 'Mục con mới',
                                          url: `${item.slug}/sub-link`,
                                          is_highlight: false,
                                        })
                                      );
                                    }}
                                    className="text-[11px] bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold px-2.5 py-1 rounded-sm border border-gray-300 cursor-pointer"
                                  >
                                    + Thêm menu con
                                  </button>
                                </div>

                                {!item.children || item.children.length === 0 ? (
                                  <p className="text-xs text-gray-400 italic">
                                    Chưa có menu con nào. Bấm "+ Thêm menu con" để tạo.
                                  </p>
                                ) : (
                                  <div className="space-y-2">
                                    {item.children.map((sub, sIdx) => {
                                      const subKey = `${item.id}:${sub.id || sIdx}`;
                                      const currentSubOrder = sub.order_index ?? sIdx + 1;
                                      const childrenCount = item.children?.length ?? 0;
                                      return (
                                        <div
                                          key={sub.id || sIdx}
                                          className="flex items-center gap-2 text-xs"
                                        >
                                          <div className="flex items-center gap-1 shrink-0">
                                            <input
                                              type="number"
                                              min={1}
                                              max={childrenCount}
                                              step={1}
                                              aria-label={`Thứ tự menu con ${sub.label}`}
                                              value={subOrderDrafts[subKey] ?? String(currentSubOrder)}
                                              onChange={(e) => {
                                                const val = e.target.value;
                                                setSubOrderDrafts((prev) => ({
                                                  ...prev,
                                                  [subKey]: val,
                                                }));
                                              }}
                                              onBlur={() =>
                                                handleCommitSubOrderDraft(
                                                  item.id,
                                                  sub.id,
                                                  sIdx,
                                                  subKey
                                                )
                                              }
                                              onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                  e.preventDefault();
                                                  e.currentTarget.blur();
                                                } else if (e.key === 'Escape') {
                                                  e.preventDefault();
                                                  cancelingOrderDraftKeyRef.current = subKey;
                                                  setSubOrderDrafts((prev) => {
                                                    const next = { ...prev };
                                                    delete next[subKey];
                                                    return next;
                                                  });
                                                  e.currentTarget.blur();
                                                }
                                              }}
                                              className="w-12 border border-gray-300 rounded-xs px-1 py-1 text-center font-mono font-bold text-[#e60049] bg-pink-50/30 focus:border-[#e60049] focus:outline-none"
                                              placeholder="STT"
                                              title="Nhập số thứ tự rồi nhấn Enter hoặc rời ô để sắp xếp"
                                            />
                                            <button
                                              type="button"
                                              disabled={sIdx === 0}
                                              onClick={() =>
                                                handleMoveSubmenu(item.id, sub.id, sIdx, 'up')
                                              }
                                              title="Di chuyển lên"
                                              aria-label={`Di chuyển menu con ${sub.label} lên`}
                                              className="w-6 h-6 rounded-xs border border-gray-200 bg-gray-50 hover:bg-[#e60049] hover:text-white hover:border-[#e60049] text-gray-600 disabled:opacity-30 disabled:hover:bg-gray-50 disabled:hover:text-gray-600 disabled:hover:border-gray-200 text-xs font-bold transition flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                                            >
                                              ▲
                                            </button>
                                            <button
                                              type="button"
                                              disabled={sIdx === childrenCount - 1}
                                              onClick={() =>
                                                handleMoveSubmenu(item.id, sub.id, sIdx, 'down')
                                              }
                                              title="Di chuyển xuống"
                                              aria-label={`Di chuyển menu con ${sub.label} xuống`}
                                              className="w-6 h-6 rounded-xs border border-gray-200 bg-gray-50 hover:bg-[#e60049] hover:text-white hover:border-[#e60049] text-gray-600 disabled:opacity-30 disabled:hover:bg-gray-50 disabled:hover:text-gray-600 disabled:hover:border-gray-200 text-xs font-bold transition flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                                            >
                                              ▼
                                            </button>
                                          </div>
                                          <input
                                            type="text"
                                            value={sub.label}
                                            onChange={(e) => {
                                              const val = e.target.value;
                                              setAdminMenus((prev) =>
                                                prev.map((m) =>
                                                  m.id === item.id
                                                    ? {
                                                        ...m,
                                                        children: m.children?.map((c, ci) =>
                                                          ci === sIdx ? { ...c, label: val } : c
                                                        ),
                                                      }
                                                    : m
                                                )
                                              );
                                            }}
                                            className="flex-1 border border-gray-300 rounded-sm px-2 py-1 font-medium"
                                            placeholder="Tên nhãn menu con (VD: Tài liệu THPT)"
                                          />
                                          <input
                                            type="text"
                                            value={sub.url}
                                            onChange={(e) => {
                                              const val = e.target.value;
                                              setAdminMenus((prev) =>
                                                prev.map((m) =>
                                                  m.id === item.id
                                                    ? {
                                                        ...m,
                                                        children: m.children?.map((c, ci) =>
                                                          ci === sIdx ? { ...c, url: val } : c
                                                        ),
                                                      }
                                                    : m
                                                )
                                              );
                                            }}
                                            className="flex-1 border border-gray-300 rounded-sm px-2 py-1 font-mono text-gray-700"
                                            placeholder="Đường dẫn (VD: /tailieu/high-school)"
                                          />
                                          <label className="flex items-center gap-1 text-[11px] text-gray-600 font-bold shrink-0 cursor-pointer">
                                            <input
                                              type="checkbox"
                                              checked={Boolean(sub.is_highlight)}
                                              onChange={(e) => {
                                                const checked = e.target.checked;
                                                setAdminMenus((prev) =>
                                                  prev.map((m) =>
                                                    m.id === item.id
                                                      ? {
                                                          ...m,
                                                          children: m.children?.map((c, ci) =>
                                                            ci === sIdx
                                                              ? { ...c, is_highlight: checked }
                                                              : c
                                                          ),
                                                        }
                                                      : m
                                                  )
                                                );
                                              }}
                                              className="w-3.5 h-3.5 text-[#e60049] rounded-xs"
                                            />
                                            Nổi bật
                                          </label>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              setSubOrderDrafts((prev) => {
                                                const next: Record<string, string> = {};
                                                for (const [k, v] of Object.entries(prev)) {
                                                  if (!k.startsWith(`${item.id}:`)) {
                                                    next[k] = v;
                                                  }
                                                }
                                                return next;
                                              });
                                              setAdminMenus((prev) => {
                                                const parent = prev.find((m) => m.id === item.id);
                                                const children = Array.isArray(parent?.children)
                                                  ? parent.children
                                                  : [];
                                                const targetSubIdx = sub.id
                                                  ? children.findIndex((c) => c.id === sub.id)
                                                  : sIdx;
                                                return deleteSubmenu(
                                                  prev,
                                                  item.id,
                                                  targetSubIdx >= 0 ? targetSubIdx : sIdx
                                                );
                                              });
                                            }}
                                            className="text-red-500 hover:text-red-700 text-xs font-bold px-2 py-1 cursor-pointer"
                                            title="Xóa menu con"
                                          >
                                            ✕
                                          </button>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
                </div>
              )}
            </div>

            {/* Cấu hình Toàn diện Chân trang (Footer) - Đã gộp Logo, Slogan, Thông tin, Chính sách & Mạng xã hội */}
            <AdminFooterBusinessInfoCms showToast={showToast} />
          </div>
        )}

        {/* TAB 13: QUẢN LÝ MEDIA R2 */}
        {activeTab === 'media' && <AdminMediaManager />}

        {/* TAB 14: BLOG & BÀI VIẾT */}
        {activeTab === 'blog_cms' && <AdminBlogCms />}
          </main>
        </div>
      </div>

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

      {/* Modal Xác thực Duyệt Thanh Toán Thủ Công 2 lần */}
      <ManualPaymentConfirmModal
        isOpen={Boolean(selectedOrderForPayment)}
        order={selectedOrderForPayment}
        onClose={() => setSelectedOrderForPayment(null)}
        onConfirmSuccess={loadOverview}
        showToast={showToast}
        onSwitchToReject={(ord) => {
          setSelectedOrderForPayment(null);
          setSelectedOrderForReject(ord);
        }}
      />

      {/* Modal Từ Chối Đơn Hàng (Reject) */}
      <ManualOrderRejectModal
        isOpen={Boolean(selectedOrderForReject)}
        order={selectedOrderForReject}
        onClose={() => setSelectedOrderForReject(null)}
        onRejectSuccess={loadOverview}
        showToast={showToast}
      />

      {/* Modal Xác Nhận Khôi Phục Đơn Hàng Đã Từ Chối Về Pending */}
      {orderToReopen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-2xs animate-fade-in"
          onClick={() => {
            if (!isReopeningOrder) setOrderToReopen(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-sm border border-gray-300 shadow-2xl max-w-md w-full overflow-hidden text-gray-800"
          >
            <div className="px-5 py-3.5 border-b border-gray-200 bg-gray-50 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-sm bg-amber-600 text-white shrink-0">
                  KHÔI PHỤC ĐƠN HÀNG
                </span>
                <h3 className="text-xs font-black text-gray-900 truncate">
                  [KHÔI PHỤC ĐƠN HÀNG VỀ PENDING] - [MÃ ĐƠN {orderToReopen.order_code}]
                </h3>
              </div>
              {!isReopeningOrder && (
                <button
                  type="button"
                  onClick={() => setOrderToReopen(null)}
                  className="text-gray-400 hover:text-gray-700 text-base font-bold px-1.5 py-0.5 rounded-sm cursor-pointer shrink-0"
                  aria-label="Đóng cửa sổ khôi phục đơn hàng"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="p-5 space-y-3 text-xs leading-relaxed">
              {reopenErrorMsg && (
                <div className="bg-red-50 border border-red-300 text-red-800 p-3 rounded-sm font-mono text-[11px] break-words">
                  <strong>Lỗi thực thi:</strong> {reopenErrorMsg}
                </div>
              )}

              <div className="border border-gray-200 rounded-sm p-3 bg-gray-50 space-y-1.5 text-[11px]">
                <div>
                  <span className="text-gray-500">Khách hàng:</span>{' '}
                  <strong className="text-gray-900">{orderToReopen.customer_name}</strong> ({orderToReopen.customer_email})
                </div>
                <div>
                  <span className="text-gray-500">Tổng tiền:</span>{' '}
                  <strong className="text-[#e60049]">{formatVnd(orderToReopen.total_amount)}</strong>
                </div>
                {orderToReopen.rejected_reason && (
                  <div>
                    <span className="text-gray-500">Lý do từ chối hiện tại:</span>{' '}
                    <span className="text-rose-700 font-semibold">{orderToReopen.rejected_reason}</span>
                  </div>
                )}
                {orderToReopen.rejected_at && (
                  <div>
                    <span className="text-gray-500">Thời điểm từ chối:</span>{' '}
                    <span className="text-gray-700">
                      {new Date(orderToReopen.rejected_at).toLocaleString('vi-VN', {
                        timeZone: 'Asia/Ho_Chi_Minh',
                      })}
                    </span>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-gray-700">
                Thao tác này sẽ chuyển đơn hàng về trạng thái <strong>PENDING</strong> và xóa lý do từ chối trước đó để bạn có thể duyệt thanh toán thủ công hoặc chờ đối soát lại. Không tự động cấp quyền tủ sách hay gửi form.
              </p>
            </div>

            <div className="px-5 py-3 border-t border-gray-200 bg-gray-50 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setOrderToReopen(null)}
                disabled={isReopeningOrder}
                className="px-3.5 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 font-bold text-xs rounded-sm transition cursor-pointer disabled:opacity-50"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleConfirmReopenOrder}
                disabled={isReopeningOrder}
                className="px-4 py-1.5 bg-[#e60049] hover:bg-[#cc0041] disabled:bg-gray-300 text-white font-bold text-xs rounded-sm transition cursor-pointer disabled:cursor-not-allowed shadow-xs"
              >
                {isReopeningOrder ? 'Đang khôi phục...' : 'Xác nhận Khôi phục về Pending'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Tủ sách thành viên: Xem danh sách tài liệu */}
      <AdminUserPurchasedModal
        isOpen={Boolean(selectedUserForPurchased)}
        user={selectedUserForPurchased}
        onClose={() => setSelectedUserForPurchased(null)}
        showToast={showToast}
      />

      {/* Modal Áp Giá Thủ Công Hướng 2 */}
      {orderToQuote && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
          onClick={() => {
            if (!isApplyingQuote) setOrderToQuote(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-sm border border-gray-300 shadow-2xl max-w-md w-full overflow-hidden text-gray-800"
          >
            <div className="px-5 py-3.5 border-b border-gray-200 bg-gray-50 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-xs font-black text-gray-900 uppercase">
                  ÁP GIÁ THỦ CÔNG (HƯỚNG 2) - MÃ ĐƠN {orderToQuote.order_code}
                </h3>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Nhập số tiền chốt để chuyển đơn sang trạng thái chờ thanh toán VietQR.
                </p>
              </div>
              {!isApplyingQuote && (
                <button
                  type="button"
                  onClick={() => setOrderToQuote(null)}
                  className="text-gray-400 hover:text-gray-700 text-base font-bold px-1.5 py-0.5 rounded-sm cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="p-5 space-y-3 text-xs">
              {quoteErrorMsg && (
                <div className="bg-red-50 border border-red-300 text-red-800 p-2.5 rounded-sm font-mono text-[11px]">
                  {quoteErrorMsg}
                </div>
              )}

              <div className="bg-gray-50 border border-gray-200 rounded-sm p-3 space-y-1 text-[11px]">
                <div>
                  <span className="text-gray-500">Khách hàng:</span>{' '}
                  <strong>{orderToQuote.customer_name}</strong> ({orderToQuote.customer_email})
                </div>
                <div>
                  <span className="text-gray-500">Gói đặt:</span>{' '}
                  <strong>{orderToQuote.items?.[0]?.product_title || 'Gói Flashcard'}</strong> (
                  {orderToQuote.flashcard_quantity || 1} tài khoản)
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Số tiền áp dụng (VNĐ) *
                </label>
                <input
                  type="number"
                  min={0}
                  value={manualQuoteAmount}
                  onChange={(e) => setManualQuoteAmount(e.target.value)}
                  placeholder="Ví dụ: 5500000"
                  className="w-full border border-gray-300 rounded-sm px-3 py-2 text-xs focus:outline-none focus:border-[#e60049]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Ghi chú báo giá (tùy chọn)
                </label>
                <input
                  type="text"
                  value={manualQuoteNote}
                  onChange={(e) => setManualQuoteNote(e.target.value)}
                  placeholder="Ví dụ: Đã thỏa thuận ưu đãi trường học qua Zalo"
                  className="w-full border border-gray-300 rounded-sm px-3 py-2 text-xs focus:outline-none focus:border-[#e60049]"
                />
              </div>
            </div>

            <div className="px-5 py-3 border-t border-gray-200 bg-gray-50 flex items-center justify-between">
              <button
                type="button"
                disabled={isApplyingQuote}
                onClick={() => setOrderToQuote(null)}
                className="px-3.5 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 font-bold text-xs rounded-sm cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isApplyingQuote}
                onClick={async () => {
                  const amount = Number(manualQuoteAmount);
                  if (!Number.isFinite(amount) || amount < 0 || manualQuoteAmount.trim() === '') {
                    setQuoteErrorMsg('Vui lòng nhập số tiền hợp lệ >= 0.');
                    return;
                  }
                  setIsApplyingQuote(true);
                  setQuoteErrorMsg(null);
                  try {
                    const res = await apiClient.applyManualQuoteToOrder(orderToQuote.order_code, {
                      quotedAmount: amount,
                      quoteNote: manualQuoteNote,
                    });
                    showToast(res.message);
                    setOrderToQuote(null);
                    await loadOverview();
                  } catch (err: any) {
                    setQuoteErrorMsg(err?.message || 'Lỗi áp giá thủ công.');
                  } finally {
                    setIsApplyingQuote(false);
                  }
                }}
                className="px-4 py-1.5 bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs rounded-sm cursor-pointer"
              >
                {isApplyingQuote ? 'Đang áp giá...' : 'Xác nhận Áp giá & Mở VietQR'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

