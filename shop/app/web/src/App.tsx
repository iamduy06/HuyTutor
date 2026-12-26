import React, { useEffect } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { AuthModal } from './components/AuthModal';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { ProductFormatSelectionModal } from './components/ProductFormatSelectionModal';
import { ComboFormatSelectionModal } from './components/ComboFormatSelectionModal';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { ProtectedRoute } from './components/ProtectedRoute';
import { SampleModal } from './components/SampleModal';
import { SearchModal } from './components/SearchModal';
import { CookieConsentBanner } from './components/CookieConsentBanner';
import { AnalyticsTracker } from './components/AnalyticsTracker';
import { PageTitleSync } from './components/PageTitleSync';
import { ScrollToTop } from './components/ScrollToTop';
import { WebMcpBridge } from './components/WebMcpBridge';
import { AuthProvider } from './context/AuthContext';
import { StoreProvider, useStore } from './context/StoreContext';
import { AdminPage } from './pages/AdminPage';
import { CategoryPage } from './pages/CategoryPage';
import { ComboPage } from './pages/ComboPage';
import { FlashcardPage } from './pages/FlashcardPage';
import { FlashcardRegisterPage } from './pages/FlashcardRegisterPage';
import { HomePage } from './pages/HomePage';
import { MyLibraryPage } from './pages/MyLibraryPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { SingleSegmentRedirectHandler } from './components/SingleSegmentRedirectHandler';
import { BlogListPage } from './pages/BlogListPage';
import { BlogDetailPage } from './pages/BlogDetailPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { CustomDynamicPageView, NotFoundPage } from './pages/UtilityPages';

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
          </div>
          <Footer />
        </div>

        {!isAdminRoute && <CartDrawer variant="desktop" />}
      </div>

      {/* Mobile/Tablet Cart Overlay */}
      {!isAdminRoute && <CartDrawer variant="mobile" />}

      {/* Global Drawers & Modals (excluded from desktop typography scale) */}
      <CheckoutModal />
      <ProductFormatSelectionModal />
      <ComboFormatSelectionModal />
      <SearchModal />
      <SampleModal />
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
