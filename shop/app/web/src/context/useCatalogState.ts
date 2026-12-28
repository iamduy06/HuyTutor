import { useEffect, useMemo, useRef, useState } from 'react';
import { apiClient } from '../api/client';
import {
  CategoryItem,
  ComboPackageItem,
  ComboPackagesBlockConfig,
  ComboRule,
  CustomPageItem,
  MenuItem,
  Product,
  SiteConfigs,
} from '../types';
import { getClientErrorMessage } from '../utils/errorHandler';

const DEFAULT_SITE_CONFIGS: SiteConfigs = {
  footer_social_links: [],
  footer_policy_links: [],
  telegram_notifications: {
    is_active: true,
    notify_on_order_created: true,
    notify_on_order_paid: true,
    notify_on_order_rejected: true,
    chat_id: '',
    message_thread_id: null,
    bot_token: '',
  },
  google_analytics: {
    is_active: true,
    measurement_id: '',
    gtm_id: '',
    track_pageviews: true,
    track_ecommerce: true,
  },
};

function sortPagesList(list: CustomPageItem[]): CustomPageItem[] {
  return [...list].sort((a, b) => {
    const diff = (a.sort_order ?? 0) - (b.sort_order ?? 0);
    if (diff !== 0) return diff;
    return String(a.created_at || '').localeCompare(String(b.created_at || ''));
  });
}

export function useCatalogState() {
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasInitialHydrated, setHasInitialHydrated] = useState<boolean>(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [comboRules, setComboRules] = useState<ComboRule[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [utilityPages, setUtilityPages] = useState<CustomPageItem[]>([]);
  const [adminUtilityPages, setAdminUtilityPages] = useState<CustomPageItem[]>([]);
  const [siteConfigs, setSiteConfigs] = useState<SiteConfigs>(DEFAULT_SITE_CONFIGS);

  const utilityPagesVersionRef = useRef<number>(0);
  const adminUtilityPagesRef = useRef<CustomPageItem[]>(adminUtilityPages);
  adminUtilityPagesRef.current = adminUtilityPages;

  const comboPackages = useMemo(() => {
    const blocks = siteConfigs?.combo_page_blocks || [];
    const pkgBlock = blocks.find((b: any) => b.type === 'combo_packages');
    const cfg = pkgBlock?.config as ComboPackagesBlockConfig | undefined;
    return (cfg?.packages || []) as ComboPackageItem[];
  }, [siteConfigs?.combo_page_blocks]);

  const loadInitFromBackend = async () => {
    const initVersion = utilityPagesVersionRef.current;
    setIsLoading(true);
    setApiError(null);
    try {
      const data = await apiClient.getCatalogInit();
      setMenus(data.menus);
      setCategories(data.categories);
      setComboRules(data.comboRules);
      setProducts(data.products);
      if (utilityPagesVersionRef.current === initVersion) {
        const activePages = Array.isArray(data.customPages) ? data.customPages : [];
        setUtilityPages(activePages);
        setAdminUtilityPages((prev) => (prev.length > 0 ? prev : activePages));
      }
      if (data.siteConfigs) {
        setSiteConfigs(data.siteConfigs);
      }
    } catch (err: any) {
      setApiError(
        getClientErrorMessage(
          err,
          'Không thể kết nối tới máy chủ. Vui lòng tải lại trang hoặc kiểm tra kết nối mạng.'
        )
      );
    } finally {
      setIsLoading(false);
      setHasInitialHydrated(true);
    }
  };

  const refreshUtilityPages = async (): Promise<CustomPageItem[]> => {
    utilityPagesVersionRef.current += 1;
    const res = await apiClient.getPublicPages();
    const list = sortPagesList(Array.isArray(res.pages) ? res.pages : []);
    setUtilityPages(list);
    return list;
  };

  const refreshAdminUtilityPages = async (): Promise<CustomPageItem[]> => {
    utilityPagesVersionRef.current += 1;
    const res = await apiClient.getAdminPages();
    const list = sortPagesList(Array.isArray(res.pages) ? res.pages : []);
    setAdminUtilityPages(list);
    setUtilityPages(list.filter((p) => p.is_active !== false));
    return list;
  };

  const createUtilityPage = async (payload: Partial<CustomPageItem>): Promise<CustomPageItem> => {
    utilityPagesVersionRef.current += 1;
    const res = await apiClient.createAdminPage(payload);
    const created = res.page;
    const next = sortPagesList([
      ...adminUtilityPagesRef.current.filter((p) => p.id !== created.id),
      created,
    ]);
    adminUtilityPagesRef.current = next;
    setAdminUtilityPages(next);
    setUtilityPages(next.filter((p) => p.is_active !== false));
    return created;
  };

  const updateUtilityPage = async (
    id: string,
    payload: Partial<CustomPageItem>
  ): Promise<CustomPageItem> => {
    utilityPagesVersionRef.current += 1;
    const res = await apiClient.updateAdminPage(id, payload);
    const updated = res.page;
    const prev = adminUtilityPagesRef.current;
    const exists = prev.some((p) => p.id === updated.id);
    const next = sortPagesList(
      exists
        ? prev.map((p) => (p.id === updated.id ? updated : p))
        : [...prev, updated]
    );
    adminUtilityPagesRef.current = next;
    setAdminUtilityPages(next);
    setUtilityPages(next.filter((p) => p.is_active !== false));
    return updated;
  };

  const deleteUtilityPage = async (id: string): Promise<void> => {
    utilityPagesVersionRef.current += 1;
    await apiClient.deleteAdminPage(id);
    const next = adminUtilityPagesRef.current.filter((p) => p.id !== id);
    adminUtilityPagesRef.current = next;
    setAdminUtilityPages(next);
    setUtilityPages(next.filter((p) => p.is_active !== false));
  };

  const updateSiteConfig = async (key: string, value: any) => {
    await apiClient.updateSiteConfig(key, value);
    setSiteConfigs((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  useEffect(() => {
    loadInitFromBackend();
  }, []);

  const refreshCatalog = async () => {
    await loadInitFromBackend();
  };

  return {
    isLoading,
    hasInitialHydrated,
    apiError,
    menus,
    categories,
    comboRules,
    products,
    utilityPages,
    adminUtilityPages,
    siteConfigs,
    comboPackages,
    updateSiteConfig,
    refreshUtilityPages,
    refreshAdminUtilityPages,
    createUtilityPage,
    updateUtilityPage,
    deleteUtilityPage,
    refreshCatalog,
  };
}
