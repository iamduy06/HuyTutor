import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthModal } from './components/auth/AuthModal';
import { CartDrawer } from './components/checkout/CartDrawer';
import { CheckoutAuthPromptModal } from './components/checkout/CheckoutAuthPromptModal';
import { ProductFormatSelectionModal } from './components/checkout/ProductFormatSelectionModal';
import { ComboFormatSelectionModal } from './components/checkout/ComboFormatSelectionModal';
import { Footer } from './components/layout/Footer';
import { Header } from './components/layout/Header';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { SearchModal } from './components/layout/SearchModal';
import { CookieConsentBanner } from './components/layout/CookieConsentBanner';
import { AnalyticsTracker } from './components/layout/AnalyticsTracker';
import { PageTitleSync } from './components/layout/PageTitleSync';
import { ScrollToTop } from './components/layout/ScrollToTop';
import { WebMcpBridge } from './components/layout/WebMcpBridge';
import { AuthProvider } from './context/AuthContext';
import { StoreProvider, useStore } from './context/StoreContext';
import { HomePage } from './pages/HomePage';

const AdminPage = lazy(() =>
  import('./pages/AdminPage').then((m) => ({ default: m.AdminPage }))
);
const CategoryPage = lazy(() =>
  import('./pages/CategoryPage').then((m) => ({ default: m.CategoryPage }))
);
const ComboPage = lazy(() =>
  import('./pages/ComboPage').then((m) => ({ default: m.ComboPage }))
);
const FlashcardPage = lazy(() =>
  import('./pages/FlashcardPage').then((m) => ({ default: m.FlashcardPage }))
);
const FlashcardRegisterPage = lazy(() =>
  import('./pages/FlashcardRegisterPage').then((m) => ({ default: m.FlashcardRegisterPage }))
);
const ProductDetailPage = lazy(() =>
  import('./pages/ProductDetailPage').then((m) => ({ default: m.ProductDetailPage }))
);
const BlogListPage = lazy(() =>
  import('./pages/BlogListPage').then((m) => ({ default: m.BlogListPage }))
);
const BlogDetailPage = lazy(() =>
  import('./pages/BlogDetailPage').then((m) => ({ default: m.BlogDetailPage }))
);
const MyLibraryPage = lazy(() =>
  import('./pages/MyLibraryPage').then((m) => ({ default: m.MyLibraryPage }))
);
const ResetPasswordPage = lazy(() =>
  import('./pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage }))
);
const CustomDynamicPageView = lazy(() =>
  import('./pages/UtilityPages').then((m) => ({ default: m.CustomDynamicPageView }))
);
const NotFoundPage = lazy(() =>
  import('./pages/UtilityPages').then((m) => ({ default: m.NotFoundPage }))
);
const SingleSegmentRedirectHandler = lazy(() =>
  import('./components/layout/SingleSegmentRedirectHandler').then((m) => ({
    default: m.SingleSegmentRedirectHandler,
  }))
);
const SampleModal = lazy(() =>
  import('./components/product/SampleModal').then((m) => ({ default: m.SampleModal }))
);
const CheckoutModal = lazy(() =>
  import('./components/checkout/CheckoutModal').then((m) => ({ default: m.CheckoutModal }))
);

const RouteLoadingFallback: React.FC = () => (
  <div className="max-w-[1360px] mx-auto px-4 py-14 text-center text-xs text-gray-500">
    Đang tải...
  </div>
);

const DESKTOP_TYPOGRAPHY_EXCLUDED_PREFIXES = ['/admin'];

function isDesktopTypographyExcluded(pathname: string): boolean {
  const normalized = (pathname || '/').replace(/\/+$/, '') || '/';
  return DESKTOP_TYPOGRAPHY_EXCLUDED_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

const AppLayout: React.FC = () => {
  const { pathname } = useLocation();
  const { isCartOpen, setIsCartOpen } = useStore();
  const isAdminRoute = isDesktopTypographyExcluded(pathname);
  const applyDesktopTypography = !isAdminRoute;

  useEffect(() => {
    if (isAdminRoute && isCartOpen) {
      setIsCartOpen(false);
    }
  }, [isAdminRoute, isCartOpen, setIsCartOpen]);

  return (
    <div className="min-h-screen flex flex-col bg-white text-[#222222]">
      <PageTitleSync />
      <WebMcpBridge />
      <Header />
      <div className="flex-1 flex items-start min-w-0">
        <div className="flex-1 min-w-0 flex flex-col min-h-[calc(100vh-57px)]">
          <div
            className={`flex-1 ${
              applyDesktopTypography ? 'ht-storefront-desktop-type' : ''
            }`}
          >
            <Suspense fallback={<RouteLoadingFallback />}>
              <Routes>
                {/* 1. Trang chủ (/ và /home) */}
                <Route path="/" element={<HomePage />} />
                <Route path="/home" element={<HomePage />} />

                {/* 2. Các trang Danh mục trung gian (Category Hub Pages) */}
                <Route
                  path="/high-school"
                  element={<CategoryPage categorySlug="high-school" />}
                />
                <Route
                  path="/secondary-school"
                  element={<CategoryPage categorySlug="secondary-school" />}
                />
                <Route
                  path="/gifted-students"
                  element={<CategoryPage categorySlug="gifted-students" />}
                />
                <Route
                  path="/gifts"
                  element={<CategoryPage categorySlug="gifts" />}
                />
                <Route
                  path="/other"
                  element={<CategoryPage categorySlug="other" />}
                />
                <Route
                  path="/template"
                  element={<CategoryPage categorySlug="template" />}
                />
                <Route
                  path="/do-dung-day-hoc"
                  element={<CategoryPage categorySlug="do-dung-day-hoc" />}
                />
                <Route
                  path="/category/:categorySlug"
                  element={<CategoryPage />}
                />

                {/* 3. Các trang Hub Sản phẩm & Trang Tùy biến Động theo khối */}
                <Route path="/flashcard" element={<FlashcardPage />} />
                <Route path="/flashcard/dang-ky" element={<FlashcardRegisterPage />} />
                <Route path="/flashcard/register" element={<FlashcardRegisterPage />} />
                <Route path="/combo-thpt" element={<ComboPage />} />
                <Route path="/p/:slug" element={<CustomDynamicPageView />} />
                <Route path="/blog" element={<BlogListPage />} />
                <Route path="/blog/:slug" element={<BlogDetailPage />} />

                {/* 4. Trang Tủ sách cá nhân, Đặt lại mật khẩu & Quản trị Admin */}
                <Route
                  path="/my-library"
                  element={
                    <ProtectedRoute allowedRoles={['user', 'admin']}>
                      <MyLibraryPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute allowedRoles={['admin']}>
                      <AdminPage />
                    </ProtectedRoute>
                  }
                />

                {/* 5. Toàn bộ các trang Chi tiết Sản phẩm & Quà tặng (:categorySlug/:productSlug) */}
                <Route
                  path="/:categorySlug/:productSlug"
                  element={<ProductDetailPage />}
                />

                {/* 6. Tự động sửa lỗi và điều hướng an toàn cho đường dẫn 1 cấp bị dính liền slug */}
                <Route
                  path="/:singleSegment"
                  element={<SingleSegmentRedirectHandler />}
                />

                {/* 7. Catch-all 404 cho các đường dẫn 3+ segment không tồn tại */}
                <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </Suspense>
          </div>
          <Footer />
        </div>

        {!isAdminRoute && <CartDrawer variant="desktop" />}
      </div>

      {/* Mobile/Tablet Cart Overlay */}
      {!isAdminRoute && <CartDrawer variant="mobile" />}

      {/* Global Drawers & Modals (excluded from desktop typography scale) */}
      <Suspense fallback={null}>
        <CheckoutModal />
      </Suspense>
      <CheckoutAuthPromptModal />
      <ProductFormatSelectionModal />
      <ComboFormatSelectionModal />
      <SearchModal />
      <Suspense fallback={null}>
        <SampleModal />
      </Suspense>
      <AuthModal />
      <CookieConsentBanner />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <AuthProvider>
        <StoreProvider>
          <AnalyticsTracker />
          <AppLayout />
        </StoreProvider>
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;
