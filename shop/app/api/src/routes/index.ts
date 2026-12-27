import { Router } from 'express';
import multer from 'multer';
import { catalogController } from '../controllers/catalogController';
import { orderController } from '../controllers/orderController';
import { webhookController } from '../controllers/webhookController';
import { createAdminController } from '../controllers/adminController';
import type { MediaUsageResolver } from '../types/dbTypes';
import { authController } from '../controllers/authController';
import { userController } from '../controllers/userController';
import { blogController } from '../controllers/blogController';
import { flashcardController } from '../controllers/flashcardController';
import cartRoutes from './cartRoutes';
import { adminAuthMiddleware } from '../middlewares/adminAuth';
import { requireAuth, optionalAuth } from '../middlewares/authMiddleware';

const upload = multer({
  limits: { fileSize: 50 * 1024 * 1024 }, // Hỗ trợ upload ảnh/PDF tới 50MB
});

export function createApiRouter(deps?: { mediaUsageResolver?: MediaUsageResolver }) {
  const router = Router();
  const adminController = createAdminController(deps);

// 1. Luồng Xác thực & Quản lý Session (SHA3-256 + Bảng public.users / public.user_sessions)
router.post('/auth/register', authController.register);
router.post('/auth/login', authController.login);
router.get('/auth/me', requireAuth, authController.me);
router.post('/auth/logout', optionalAuth, authController.logout);
router.get('/auth/logout', optionalAuth, authController.logout);
router.post('/auth/logout-all', requireAuth, authController.logoutAll);
router.get('/auth/sessions', requireAuth, authController.listSessions);
router.delete('/auth/sessions/:sessionId', requireAuth, authController.revokeSession);
router.post('/auth/change-password', requireAuth, authController.changePassword);
router.post('/auth/forgot-password', authController.forgotPassword);
router.post('/auth/reset-password', authController.resetPassword);

// 2. Luồng Tủ sách cá nhân & Hồ sơ khách hàng
router.get('/user/library', requireAuth, userController.getLibrary);
router.get('/user/orders', requireAuth, userController.getOrders);
router.put('/user/profile', requireAuth, userController.updateProfile);

// 2.1 Luồng Giỏ hàng Đa thiết bị (Cross-Device Cart Sync)
router.use('/cart', cartRoutes);

// 3. Luồng dữ liệu Catalog (Menu, Danh mục, Sản phẩm, Quy tắc Combo) từ Backend
router.get('/catalog/init', catalogController.getInitData);
router.get('/catalog/footer', catalogController.getFooterConfig);
router.get('/catalog/products', catalogController.getProducts);
router.get('/catalog/products/:slug', catalogController.getProductDetail);
router.get('/catalog/categories/:slug', catalogController.getCategoryDetail);

// 3.1 Luồng Trang tiện ích & Tùy biến động (Dynamic Custom Pages)
router.get('/pages', catalogController.getPages);
router.get('/pages/:slug', catalogController.getPageBySlug);

// 3.2 Luồng Blog chuẩn báo chí (Public)
router.get('/blog', blogController.getPublicPosts);
router.get('/blog/categories', blogController.getPublicCategories);
router.get('/blog/:slug', blogController.getPublicPostDetail);

// 4. Luồng Tạo Đơn hàng & Kiểm tra trạng thái thanh toán
router.get('/orders/upgrade-quote', requireAuth, orderController.getUpgradeQuote);
router.post('/orders', requireAuth, orderController.createOrder);
router.get('/orders/:orderCode', optionalAuth, orderController.getOrderStatus);

// 4.1 Luồng Thương mại & Quyền Flashcard (Bảng giá động, Báo giá, Đặt gói, Cách B)
router.get('/flashcard/pricing-config', flashcardController.getPricingConfig);
router.get('/flashcard/my-entitlements', requireAuth, flashcardController.getMyEntitlements);
router.post('/flashcard/calculate-quote', requireAuth, flashcardController.calculateQuote);
router.post('/flashcard/orders', requireAuth, flashcardController.createFlashcardOrder);
router.post(
  '/flashcard/pending-activations/:id/confirm',
  requireAuth,
  flashcardController.confirmPendingActivation
);

// 5. Luồng Webhook Thanh toán tự động (SePay VietQR)
router.post('/webhook/sepay', webhookController.handleSepayWebhook);

// 6. Luồng Quản trị Admin CRUD (100% qua Backend API)
router.get('/admin/overview', adminAuthMiddleware, adminController.getDashboardOverview);
router.post('/admin/categories', adminAuthMiddleware, adminController.upsertCategory);
router.put('/admin/categories/:slug', adminAuthMiddleware, adminController.upsertCategory);
router.delete('/admin/categories/:slug', adminAuthMiddleware, adminController.deleteCategory);
router.post('/admin/products', adminAuthMiddleware, adminController.upsertProduct);
router.put('/admin/products/:slug', adminAuthMiddleware, adminController.upsertProduct);
router.delete('/admin/products/:slug', adminAuthMiddleware, adminController.deleteProduct);
router.get('/admin/flashcard-decks', adminAuthMiddleware, adminController.getFlashcardDecks);
router.get('/admin/menus', adminAuthMiddleware, adminController.getMenus);
router.put('/admin/menus', adminAuthMiddleware, adminController.updateMenus);
router.get('/admin/configs', adminAuthMiddleware, adminController.getSiteConfigs);
router.put('/admin/configs/:key', adminAuthMiddleware, adminController.updateSiteConfig);
router.put('/admin/site-configs/:key', adminAuthMiddleware, adminController.updateSiteConfig);
router.get('/admin/pages', adminAuthMiddleware, adminController.getCustomPages);
router.post('/admin/pages', adminAuthMiddleware, adminController.createCustomPage);
router.put('/admin/pages/:id', adminAuthMiddleware, adminController.updateCustomPage);
router.delete('/admin/pages/:id', adminAuthMiddleware, adminController.deleteCustomPage);

// 6.1 Luồng Quản trị Blog CMS (Admin)
router.get('/admin/blog', adminAuthMiddleware, blogController.getAdminPosts);
router.get('/admin/blog/:id', adminAuthMiddleware, blogController.getAdminPostDetail);
router.post('/admin/blog', adminAuthMiddleware, blogController.createPost);
router.put('/admin/blog/:id', adminAuthMiddleware, blogController.updatePost);
router.delete('/admin/blog/:id', adminAuthMiddleware, blogController.deletePost);
router.get('/admin/blog-categories', adminAuthMiddleware, blogController.getAdminCategories);
router.post('/admin/blog-categories', adminAuthMiddleware, blogController.createCategory);
router.put('/admin/blog-categories/:id', adminAuthMiddleware, blogController.updateCategory);
router.delete('/admin/blog-categories/:id', adminAuthMiddleware, blogController.deleteCategory);
router.post('/admin/telegram/test', adminAuthMiddleware, adminController.testTelegramNotification);
router.post('/admin/upload-presign', adminAuthMiddleware, adminController.createUploadPresign);
router.post(
  '/admin/upload-file',
  adminAuthMiddleware,
  upload.single('file'),
  adminController.uploadFileDirect
);
router.post('/admin/delete-file', adminAuthMiddleware, adminController.deleteR2File);
router.get('/admin/media', adminAuthMiddleware, adminController.listMedia);
router.post(
  '/admin/media/upload',
  adminAuthMiddleware,
  upload.array('files', 50),
  adminController.uploadMediaFiles
);
router.post('/admin/media/check-usage', adminAuthMiddleware, adminController.checkMediaUsage);
router.post('/admin/media/delete', adminAuthMiddleware, adminController.deleteMediaFiles);
router.post('/admin/stamp-pdf', adminAuthMiddleware, adminController.stampPdfWatermark);
router.post(
  '/admin/orders/:orderCode/resync-form',
  adminAuthMiddleware,
  adminController.resyncOrderToGoogleForm
);
router.post(
  '/admin/orders/:orderCode/manual-payment',
  adminAuthMiddleware,
  adminController.manualConfirmPayment
);
router.post(
  '/admin/orders/:orderCode/reject',
  adminAuthMiddleware,
  adminController.rejectOrder
);
router.post(
  '/admin/orders/:orderCode/reopen',
  adminAuthMiddleware,
  adminController.reopenRejectedOrder
);
router.post(
  '/admin/orders/:orderCode/apply-quote',
  adminAuthMiddleware,
  adminController.applyManualQuoteToOrder
);
router.get('/admin/block-previews/:type', adminAuthMiddleware, adminController.getBlockPreviewImage);
router.get('/admin/users', adminAuthMiddleware, adminController.getUsers);
router.get('/admin/users/:id/library', adminAuthMiddleware, adminController.getUserLibrary);
router.put('/admin/users/:id/role', adminAuthMiddleware, adminController.updateUserRoleAndStatus);
  router.delete(
    '/admin/users/:id/sessions',
    adminAuthMiddleware,
    adminController.revokeUserSessions
  );

  return router;
}

export default createApiRouter();
