import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiClient } from '../api/client';
import { AdminBlogCms } from '../components/admin/cms/AdminBlogCms';
import { AdminCampaignFrameCms } from '../components/admin/cms/AdminCampaignFrameCms';
import { AdminCategoryCms } from '../components/admin/cms/AdminCategoryCms';
import { AdminComboCms } from '../components/admin/cms/AdminComboCms';
import { AdminFlashcardCms } from '../components/admin/cms/AdminFlashcardCms';
import { AdminHomepageCms } from '../components/admin/cms/AdminHomepageCms';
import { AdminMediaManager } from '../components/admin/AdminMediaManager';
import { AdminUtilityPagesCms } from '../components/admin/cms/AdminUtilityPagesCms';
import { AdminConfigsTab } from '../components/admin/tabs/AdminConfigsTab';
import { AdminMappingTab } from '../components/admin/tabs/AdminMappingTab';
import { AdminOrdersTab } from '../components/admin/tabs/AdminOrdersTab';
import { AdminProductDetailTab } from '../components/admin/tabs/AdminProductDetailTab';
import { AdminProductsTab } from '../components/admin/tabs/AdminProductsTab';
import { AdminUsersTab } from '../components/admin/tabs/AdminUsersTab';
import { useStore } from '../context/StoreContext';
import {
  AdminUserRecord,
  CategoryItem,
  FlashcardDeckOption,
  formatVnd,
  MenuItem,
  OrderRecord,
  Product,
} from '../types';
import { getClientErrorMessage } from '../utils/errorHandler';
import { menuOrderHelper } from '../components/admin/tabs/menuOrderUtils';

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

const VALID_ADMIN_TABS: AdminTab[] = [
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
];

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

  const [searchParams, setSearchParams] = useSearchParams();
  const urlTabParam = searchParams.get('tab') as AdminTab | null;
  const resolvedUrlTab: AdminTab =
    urlTabParam && VALID_ADMIN_TABS.includes(urlTabParam) ? urlTabParam : 'products';

  const [activeTab, setActiveTab] = useState<AdminTab>(resolvedUrlTab);
  const [mountedTabs, setMountedTabs] = useState<Set<AdminTab>>(() => new Set([resolvedUrlTab]));

  useEffect(() => {
    if (urlTabParam && VALID_ADMIN_TABS.includes(urlTabParam) && urlTabParam !== activeTab) {
      setActiveTab(urlTabParam);
      setMountedTabs((prev) => (prev.has(urlTabParam) ? prev : new Set(prev).add(urlTabParam)));
    }
  }, [urlTabParam]);

  const switchTab = (tab: AdminTab) => {
    setActiveTab(tab);
    setMountedTabs((prev) => (prev.has(tab) ? prev : new Set(prev).add(tab)));
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', tab);
    setSearchParams(nextParams, { replace: false });
  };

  const [loading, setLoading] = useState(true);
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
  const [flashcardDecks, setFlashcardDecks] = useState<FlashcardDeckOption[]>([]);
  const [adminMenus, setAdminMenus] = useState<MenuItem[]>([]);

  // Điều phối chuyển tab giữa Products Tab và Product Detail Tab
  const [selectedDetailProductSlug, setSelectedDetailProductSlug] = useState<string>('');
  const [pendingEditProduct, setPendingEditProduct] = useState<Product | null>(null);

  useEffect(() => {
    if (adminMenus.length === 0 && storeMenus && storeMenus.length > 0) {
      setAdminMenus(menuOrderHelper.normalizeMenusOnLoad(storeMenus));
    }
  }, [storeMenus]);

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
        setAdminMenus(menuOrderHelper.normalizeMenusOnLoad(data.menus));
      }
    } catch (err: any) {
      showToast(getClientErrorMessage(err, true) || err?.message || 'Lỗi tải dữ liệu Admin từ Backend.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const navItems: Array<{
    tab: AdminTab;
    label: string;
    badge: string | number;
    badgeClassName?: string;
  }> = [
    { tab: 'products', label: '1. Quản lý Sản phẩm', badge: products.length },
    {
      tab: 'configs',
      label: '2. Cấu hình Hệ thống (Telegram, GA4, Menu)',
      badge: adminMenus.length,
    },
    { tab: 'homepage_cms', label: '3. Cấu hình Trang chủ', badge: '6 khung' },
    {
      tab: 'category_cms',
      label: '4. Cấu hình Trang Cấp 1',
      badge: `${categories.length} trang`,
    },
    {
      tab: 'product_detail_cms',
      label: '5. Cấu hình Trang Cấp 2',
      badge: `${products.length} trang`,
    },
    {
      tab: 'combo_cms',
      label: '6. Cấu hình Trang Combo THPT',
      badge: `${siteConfigs?.combo_page_blocks?.length || '6'} khối`,
    },
    {
      tab: 'flashcard_cms',
      label: '7. Cấu hình Trang Flashcard',
      badge: `${siteConfigs?.flashcard_page_blocks?.length || '6'} khối`,
    },
    {
      tab: 'utility_cms',
      label: '8. Cấu hình Trang Tiện ích',
      badge: `${(adminUtilityPages.length > 0 ? adminUtilityPages : utilityPages).length} trang`,
    },
    {
      tab: 'campaign_cms',
      label: '9. Khung Ảnh & Chiến Dịch',
      badge: siteConfigs?.campaign_frame?.is_enabled ? 'Đang BẬT' : 'Tùy biến',
      badgeClassName: siteConfigs?.campaign_frame?.is_enabled
        ? 'bg-red-100 text-red-600'
        : undefined,
    },
    { tab: 'orders', label: '10. Quản lý Đơn hàng', badge: orders.length },
    { tab: 'mapping', label: '11. Đối soát & Tự động', badge: '14 Entry' },
    { tab: 'users', label: '12. Thành viên & Phân quyền', badge: adminUsers.length },
    { tab: 'media', label: '13. Quản lý Media R2', badge: 'Cloudflare R2' },
    { tab: 'blog_cms', label: '14. Blog & Bài viết', badge: 'Blog CMS' },
  ];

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
              {navItems.map((item) => {
                const isActive = activeTab === item.tab;
                return (
                  <button
                    key={item.tab}
                    type="button"
                    onClick={() => switchTab(item.tab)}
                    className={`w-full flex items-center justify-between text-left px-3 py-2.5 rounded-sm text-xs transition ${
                      isActive
                        ? 'bg-[#e60049] text-white font-bold shadow-sm'
                        : 'text-gray-700 hover:bg-gray-100 font-medium'
                    }`}
                  >
                    <span>{item.label}</span>
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : item.badgeClassName || 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {item.badge}
                    </span>
                  </button>
                );
              })}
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

            {mountedTabs.has('homepage_cms') && (
              <div className={activeTab === 'homepage_cms' ? '' : 'hidden'}>
                <AdminHomepageCms />
              </div>
            )}

            {mountedTabs.has('category_cms') && (
              <div className={activeTab === 'category_cms' ? '' : 'hidden'}>
                <AdminCategoryCms />
              </div>
            )}

            {mountedTabs.has('product_detail_cms') && (
              <div className={activeTab === 'product_detail_cms' ? '' : 'hidden'}>
                <AdminProductDetailTab
                  products={products}
                  setProducts={setProducts}
                  selectedDetailProductSlug={selectedDetailProductSlug}
                  setSelectedDetailProductSlug={setSelectedDetailProductSlug}
                  onGoToProductsTab={() => switchTab('products')}
                  onEditBasicProduct={(prod) => {
                    setPendingEditProduct(prod);
                    switchTab('products');
                  }}
                  refreshCatalog={refreshCatalog}
                  showToast={showToast}
                />
              </div>
            )}

            {mountedTabs.has('combo_cms') && (
              <div className={activeTab === 'combo_cms' ? '' : 'hidden'}>
                <AdminComboCms />
              </div>
            )}

            {mountedTabs.has('flashcard_cms') && (
              <div className={activeTab === 'flashcard_cms' ? '' : 'hidden'}>
                <AdminFlashcardCms />
              </div>
            )}

            {mountedTabs.has('utility_cms') && (
              <div className={activeTab === 'utility_cms' ? '' : 'hidden'}>
                <AdminUtilityPagesCms />
              </div>
            )}

            {mountedTabs.has('campaign_cms') && (
              <div className={activeTab === 'campaign_cms' ? '' : 'hidden'}>
                <AdminCampaignFrameCms />
              </div>
            )}

            {mountedTabs.has('products') && (
              <div className={activeTab === 'products' ? '' : 'hidden'}>
                <AdminProductsTab
                  products={products}
                  categories={categories}
                  flashcardDecks={flashcardDecks}
                  loading={loading}
                  pendingEditProduct={pendingEditProduct}
                  onClearPendingEditProduct={() => setPendingEditProduct(null)}
                  onOpenDetailCms={(slug) => {
                    setSelectedDetailProductSlug(slug);
                    switchTab('product_detail_cms');
                  }}
                  loadOverview={loadOverview}
                  refreshCatalog={refreshCatalog}
                  showToast={showToast}
                />
              </div>
            )}

            {mountedTabs.has('orders') && (
              <div className={activeTab === 'orders' ? '' : 'hidden'}>
                <AdminOrdersTab
                  orders={orders}
                  siteConfigs={siteConfigs}
                  updateSiteConfig={updateSiteConfig}
                  loadOverview={loadOverview}
                  showToast={showToast}
                />
              </div>
            )}

            {mountedTabs.has('mapping') && (
              <div className={activeTab === 'mapping' ? '' : 'hidden'}>
                <AdminMappingTab />
              </div>
            )}

            {mountedTabs.has('users') && (
              <div className={activeTab === 'users' ? '' : 'hidden'}>
                <AdminUsersTab
                  adminUsers={adminUsers}
                  setAdminUsers={setAdminUsers}
                  products={products}
                  loadOverview={loadOverview}
                  showToast={showToast}
                />
              </div>
            )}

            {mountedTabs.has('configs') && (
              <div className={activeTab === 'configs' ? '' : 'hidden'}>
                <AdminConfigsTab
                  adminMenus={adminMenus}
                  setAdminMenus={setAdminMenus}
                  refreshCatalog={refreshCatalog}
                  showToast={showToast}
                />
              </div>
            )}

            {mountedTabs.has('media') && (
              <div className={activeTab === 'media' ? '' : 'hidden'}>
                <AdminMediaManager />
              </div>
            )}

            {mountedTabs.has('blog_cms') && (
              <div className={activeTab === 'blog_cms' ? '' : 'hidden'}>
                <AdminBlogCms />
              </div>
            )}
          </main>
        </div>
      </div>
    </div>
  );
};
