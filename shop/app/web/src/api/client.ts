import {
  AdminOverviewResponse,
  AdminOverviewStats,
  AdminUserRecord,
  AdminUserLibraryResponse,
  CategoryItem,
  ComboRule,
  CustomPageItem,
  CustomerGroupType,
  FlashcardDeckOption,
  GoogleFormSyncResult,
  ManualPaymentPayload,
  ManualPaymentResponse,
  RejectOrderPayload,
  RejectOrderResponse,
  ReopenOrderResponse,
  MenuItem,
  OrderRecord,
  OrderStatsBreakdown,
  PaymentInstruction,
  Product,
  SiteConfigs,
  UiFormatCode,
  UpgradeQuote,
  UserLibraryItem,
  UserProfile,
  UserSessionItem,
  MediaItem,
  MediaFolder,
  MediaPagination,
  ListMediaParams,
  ListMediaResult,
  MediaUsage,
  CheckMediaUsageResult,
  DeleteMediaResult,
  UploadMediaResult,
  CleanupReport,
  DeleteR2FileResult,
  CompactCartItem,
  UserCartData,
  BlogPostSummary,
  BlogPostDetail,
  BlogCategoryItem,
  BlogListParams,
  BlogListResponse,
  BlogPostPayload,
  FlashcardEntitlementSummary,
  FlashcardPricingEngineConfig,
  FlashcardQuoteResult,
  FlashcardTransactionType,
} from '../types';

export type {
  AdminOverviewResponse,
  AdminOverviewStats,
  GoogleFormSyncResult,
  ManualPaymentPayload,
  ManualPaymentResponse,
  RejectOrderPayload,
  RejectOrderResponse,
  ReopenOrderResponse,
  OrderStatsBreakdown,
  MediaItem,
  MediaFolder,
  MediaPagination,
  ListMediaParams,
  ListMediaResult,
  MediaUsage,
  CheckMediaUsageResult,
  DeleteMediaResult,
  UploadMediaResult,
  CleanupReport,
  DeleteR2FileResult,
  CompactCartItem,
  UserCartData,
};

const rawApiBase = import.meta.env.API_BASE_URL;
const API_BASE_URL = rawApiBase ? (rawApiBase as string).replace(/\/$/, '') : '';
export const R2_DOMAIN = (
  import.meta.env.R2_DOMAIN ? (import.meta.env.R2_DOMAIN as string) : ''
).replace(/\/$/, '');

export const SESSION_STORAGE_KEY = 'ht_session_token';

export function buildApiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${cleanPath}`;
}

export function buildAuthHeaders(extra?: HeadersInit): Record<string, string> {
  const headers: Record<string, string> = {};
  const savedToken =
    typeof window !== 'undefined' ? localStorage.getItem(SESSION_STORAGE_KEY) : null;
  if (savedToken) {
    headers['Authorization'] = `Bearer ${savedToken}`;
  }
  if (extra) {
    const entries =
      extra instanceof Headers
        ? Array.from(extra.entries())
        : Array.isArray(extra)
        ? extra
        : Object.entries(extra);
    for (const [k, v] of entries) {
      headers[k] = String(v);
    }
  }
  return headers;
}

async function parseJsonResponseSafely(
  response: Response,
  fallbackError: string
): Promise<any> {
  const rawText = await response.text();
  if (!rawText) {
    if (!response.ok) {
      const err = new Error(`HTTP ${response.status}: ${response.statusText || fallbackError}`) as Error & {
        status?: number;
      };
      err.status = response.status;
      throw err;
    }
    return {};
  }

  try {
    return JSON.parse(rawText);
  } catch {
    const snippet = rawText.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
    const err = new Error(
      `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}${snippet ? `: ${snippet}` : ''}`
    ) as Error & { status?: number };
    err.status = response.status;
    throw err;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const isSafeToRetry = !init?.method || init.method.toUpperCase() === 'GET';
  const maxAttempts = isSafeToRetry ? 3 : 1;
  let attempt = 0;
  let lastError: any = null;

  while (attempt < maxAttempts) {
    attempt++;
    try {
      const response = await fetch(buildApiUrl(path), {
        credentials: 'include',
        ...init,
        headers: buildAuthHeaders({
          'Content-Type': 'application/json',
          ...(init?.headers || {}),
        }),
      });

      const data = await parseJsonResponseSafely(response, `HTTP Error ${response.status}`);
      if (!response.ok || data.ok === false) {
        const err = new Error(data.error || `HTTP Error ${response.status}`) as Error & {
          status?: number;
          code?: string;
          details?: string;
        };
        err.status = response.status;
        if (data?.code) err.code = data.code;
        if (data?.details) err.details = data.details;
        throw err;
      }
      return data as T;
    } catch (err: any) {
      lastError = err;
      const isNetworkError =
        err?.name === 'TypeError' ||
        String(err?.message || '').toLowerCase().includes('failed to fetch') ||
        String(err?.message || '').toLowerCase().includes('networkerror');

      if (isNetworkError && attempt < maxAttempts) {
        // Chờ 2.5s để Backend Render hoàn tất thức dậy (Cold start recovery)
        await new Promise((resolve) => setTimeout(resolve, 2500));
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

/**
 * Tất cả luồng dữ liệu liên quan đến Database (Tài khoản, Session, Tủ sách, Menu,
 * Danh mục, Sản phẩm, Định dạng, Quy tắc Combo, Đơn hàng, Admin CRUD) đều bắt buộc
 * đi qua Backend API (`app/api`). Frontend tuyệt đối không kết nối trực tiếp vào Supabase.
 */
export const apiClient = {
  // ====================================================================
  // NHÓM AUTHENTICATION & QUẢN LÝ SESSION (SHA3-256)
  // ====================================================================
  async register(payload: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    customerGroup?: CustomerGroupType | 'Giáo viên' | 'Khác';
    schoolOrOrg?: string;
  }): Promise<{
    ok: boolean;
    token: string;
    user: UserProfile;
  }> {
    return requestJson('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async login(
    email: string,
    password: string
  ): Promise<{
    ok: boolean;
    token: string;
    user: UserProfile;
  }> {
    return requestJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  async getCurrentUser(): Promise<{
    ok: boolean;
    user: UserProfile;
    activeSessionCount: number;
  }> {
    return requestJson('/api/auth/me');
  },

  async logout(): Promise<{ ok: boolean; message: string }> {
    return requestJson('/api/auth/logout', { method: 'POST' });
  },

  async logoutAll(): Promise<{ ok: boolean; revokedCount: number; message: string }> {
    return requestJson('/api/auth/logout-all', { method: 'POST' });
  },

  async getSessions(): Promise<{
    ok: boolean;
    sessions: UserSessionItem[];
  }> {
    return requestJson('/api/auth/sessions');
  },

  async revokeSession(sessionId: string): Promise<{
    ok: boolean;
    revoked: boolean;
    message: string;
  }> {
    return requestJson(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    });
  },

  async changePassword(payload: {
    currentPassword: string;
    newPassword: string;
  }): Promise<{ ok: boolean; message: string }> {
    return requestJson('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async forgotPassword(email: string): Promise<{ ok: boolean; message: string }> {
    return requestJson('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async resetPassword(payload: {
    token: string;
    newPassword: string;
  }): Promise<{ ok: boolean; message: string }> {
    return requestJson('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // ====================================================================
  // NHÓM KHÁCH HÀNG: TỦ SÁCH CÁ NHÂN & HỒ SƠ
  // ====================================================================
  async getUserLibrary(): Promise<{
    ok: boolean;
    items: UserLibraryItem[];
  }> {
    return requestJson('/api/user/library');
  },

  async getUserOrders(): Promise<{
    ok: boolean;
    orders: OrderRecord[];
  }> {
    return requestJson('/api/user/orders');
  },

  async updateUserProfile(payload: {
    fullName?: string;
    phone?: string;
    customerGroup?: CustomerGroupType | 'Giáo viên' | 'Khác' | '';
    schoolOrOrg?: string;
    defaultInvoiceAddress?: string;
  }): Promise<{
    ok: boolean;
    user: UserProfile;
    message: string;
  }> {
    return requestJson('/api/user/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  // ====================================================================
  // NHÓM CATALOG & ĐƠN HÀNG
  // ====================================================================
  async getCatalogInit(): Promise<{
    ok: boolean;
    menus: MenuItem[];
    categories: CategoryItem[];
    comboRules: ComboRule[];
    products: Product[];
    customPages?: CustomPageItem[];
    siteConfigs?: SiteConfigs;
    mediaDomain: string;
  }> {
    return requestJson('/api/catalog/init');
  },

  async getPublicPages(): Promise<{ ok: boolean; pages: CustomPageItem[] }> {
    return requestJson('/api/pages');
  },

  async getPublicPageBySlug(slug: string): Promise<{ ok: boolean; page: CustomPageItem }> {
    const clean = encodeURIComponent(slug.replace(/^\/+|\/+$/g, ''));
    return requestJson(`/api/pages/${clean}`);
  },

  async getAdminPages(): Promise<{ ok: boolean; pages: CustomPageItem[] }> {
    return requestJson('/api/admin/pages');
  },

  async createAdminPage(
    payload: Partial<CustomPageItem>
  ): Promise<{ ok: boolean; page: CustomPageItem; message?: string }> {
    return requestJson('/api/admin/pages', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateAdminPage(
    id: string,
    payload: Partial<CustomPageItem>
  ): Promise<{ ok: boolean; page: CustomPageItem; message?: string }> {
    return requestJson(`/api/admin/pages/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async deleteAdminPage(
    id: string
  ): Promise<{ ok: boolean; deletedId: string; deletedR2Urls?: string[]; message?: string }> {
    return requestJson(`/api/admin/pages/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  async getAdminMenus(): Promise<{ ok: boolean; menus: MenuItem[] }> {
    return requestJson('/api/admin/menus');
  },

  async updateMenus(menus: MenuItem[]): Promise<{ ok: boolean; menus: MenuItem[] }> {
    return requestJson('/api/admin/menus', {
      method: 'PUT',
      body: JSON.stringify({ menus }),
    });
  },

  async getSiteConfigs(): Promise<{ ok: boolean; configs: SiteConfigs }> {
    return requestJson('/api/admin/configs');
  },

  async updateSiteConfig(key: string, value: any): Promise<{ ok: boolean; key: string; value: any }> {
    return requestJson(`/api/admin/configs/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: JSON.stringify({ value }),
    });
  },

  async sendTelegramTestMessage(payload?: {
    chat_id?: string;
    bot_token?: string;
    message_thread_id?: number | null;
  }): Promise<{ ok: boolean; message: string; messageId?: number }> {
    return requestJson<{ ok: boolean; message: string; messageId?: number }>('/api/admin/telegram/test', {
      method: 'POST',
      body: payload ? JSON.stringify(payload) : undefined,
    });
  },

  async getProductDetail(slug: string): Promise<{
    ok: boolean;
    product: Product;
    relatedProducts: Product[];
  }> {
    return requestJson(`/api/catalog/products/${encodeURIComponent(slug)}`);
  },

  async getCategoryDetail(slug: string): Promise<{
    ok: boolean;
    category: CategoryItem;
    products: Product[];
  }> {
    return requestJson(`/api/catalog/categories/${encodeURIComponent(slug)}`);
  },

  async createOrder(payload: {
    customerName: string;
    customerPhone: string;
    customerGroup: CustomerGroupType;
    needInvoice: boolean;
    invoiceAddress: string;
    flashcardQuantity?: number | null;
    paymentMethod: 'sepay';
    consentOrderProcessing: boolean;
    consentMarketingEmails?: boolean;
    keptOwnedOptionalByCombo?: Record<string, string[]>;
    items: Array<{
      productId: string;
      productTitle: string;
      formatCode: UiFormatCode;
      unitPrice: number;
      quantity: number;
    }>;
  }): Promise<{
    ok: boolean;
    order: OrderRecord;
    mappedGoogleFormNote: string;
    paymentInstruction: PaymentInstruction;
  }> {
    return requestJson('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getOrderStatus(orderCode: string, token?: string): Promise<{
    ok: boolean;
    order: OrderRecord;
    mappedGoogleFormNote: string;
    paymentInstruction: PaymentInstruction;
  }> {
    const q = token ? `?token=${encodeURIComponent(token)}` : '';
    return requestJson(`/api/orders/${encodeURIComponent(orderCode)}${q}`);
  },

  async getUpgradeQuote(slug: string): Promise<{
    ok: boolean;
    quote: UpgradeQuote;
  }> {
    return requestJson(`/api/orders/upgrade-quote?slug=${encodeURIComponent(slug)}`);
  },

  // ====================================================================
  // NHÓM QUẢN TRỊ VIÊN (ADMIN)
  // ====================================================================
  async getAdminOverview(): Promise<AdminOverviewResponse> {
    return requestJson<AdminOverviewResponse>('/api/admin/overview');
  },

  async getFlashcardDecks(): Promise<{ ok: boolean; decks: FlashcardDeckOption[] }> {
    return requestJson('/api/admin/flashcard-decks');
  },

  async upsertProduct(productPayload: Partial<Product>): Promise<{
    ok: boolean;
    message: string;
    product: Product;
  }> {
    const method = productPayload.slug ? 'PUT' : 'POST';
    const url = productPayload.slug
      ? `/api/admin/products/${encodeURIComponent(productPayload.slug)}`
      : '/api/admin/products';
    return requestJson(url, {
      method,
      body: JSON.stringify(productPayload),
    });
  },

  async deleteProduct(slug: string): Promise<{
    ok: boolean;
    deleted?: boolean;
    message: string;
    deletedProduct?: {
      id: string;
      slug: string;
      title: string;
    };
    report?: import('../types').CascadeDeleteProductReport;
  }> {
    return requestJson(`/api/admin/products/${encodeURIComponent(slug)}`, {
      method: 'DELETE',
    });
  },

  async upsertCategory(categoryPayload: Partial<CategoryItem>): Promise<{
    ok: boolean;
    message: string;
    category: CategoryItem;
  }> {
    const method = categoryPayload.slug ? 'PUT' : 'POST';
    const url = categoryPayload.slug
      ? `/api/admin/categories/${encodeURIComponent(categoryPayload.slug)}`
      : '/api/admin/categories';
    return requestJson(url, {
      method,
      body: JSON.stringify(categoryPayload),
    });
  },

  async deleteCategory(slug: string): Promise<{
    ok: boolean;
    deleted: boolean;
    message: string;
  }> {
    return requestJson(`/api/admin/categories/${encodeURIComponent(slug)}`, {
      method: 'DELETE',
    });
  },

  async uploadFileDirect(formData: FormData): Promise<{
    ok: boolean;
    publicUrl: string;
    objectKey: string;
  }> {
    const response = await fetch(buildApiUrl('/api/admin/upload-file'), {
      method: 'POST',
      headers: buildAuthHeaders(),
      body: formData,
    });

    const data = await parseJsonResponseSafely(response, 'Lỗi tải file lên Cloudflare R2.');
    if (!response.ok || data.ok === false) {
      const err = new Error(data.error || 'Lỗi tải file lên Cloudflare R2.') as Error & {
        status?: number;
      };
      err.status = response.status;
      throw err;
    }
    return data;
  },

  async uploadFile(
    file: File,
    options?: string | { folder?: string; pageLevel1?: string; pageLevel2?: string }
  ): Promise<{ url: string; objectKey: string }> {
    const formData = new FormData();
    formData.append('file', file);
    if (typeof options === 'string') {
      formData.append('folder', options);
    } else if (options) {
      formData.append('folder', options.folder || 'homepage');
      if (options.pageLevel1) formData.append('pageLevel1', options.pageLevel1);
      if (options.pageLevel2) formData.append('pageLevel2', options.pageLevel2);
    } else {
      formData.append('folder', 'homepage');
    }
    const res = await this.uploadFileDirect(formData);
    return { url: res.publicUrl, objectKey: res.objectKey };
  },

  async deleteR2File(urlOrKey: string): Promise<DeleteR2FileResult> {
    if (!urlOrKey) return { ok: true };
    try {
      return await requestJson<DeleteR2FileResult>('/api/admin/delete-file', {
        method: 'POST',
        body: JSON.stringify({ url: urlOrKey }),
      });
    } catch (err: any) {
      return { ok: false, error: err?.message || 'Lỗi kết nối khi xóa file R2.' };
    }
  },

  async createR2UploadPresign(params: {
    folder: 'thumbnails' | 'previews' | 'samples' | 'banners';
    fileName: string;
    contentType: string;
  }): Promise<{
    ok: boolean;
    uploadUrl: string;
    publicUrl: string;
    objectKey: string;
  }> {
    return requestJson('/api/admin/upload-presign', {
      method: 'POST',
      body: JSON.stringify(params),
    });
  },

  async resyncOrderGoogleForm(orderCode: string): Promise<{
    ok: boolean;
    syncResult: GoogleFormSyncResult;
  }> {
    return requestJson<{
      ok: boolean;
      syncResult: GoogleFormSyncResult;
    }>(`/api/admin/orders/${encodeURIComponent(orderCode)}/resync-form`, {
      method: 'POST',
    });
  },

  /**
   * Duyệt thanh toán thủ công cho đơn hàng pending (Admin Manual Approval)
   * POST /api/admin/orders/:orderCode/manual-payment
   * Cập nhật payment_status='paid', paid_at, cấp tủ sách và bắn 13 Entry Google Form
   */
  async manualConfirmOrderPayment(
    orderCode: string,
    payload?: ManualPaymentPayload
  ): Promise<ManualPaymentResponse> {
    return requestJson<ManualPaymentResponse>(
      `/api/admin/orders/${encodeURIComponent(orderCode)}/manual-payment`,
      {
        method: 'POST',
        body: JSON.stringify(payload || {}),
      }
    );
  },

  /**
   * Từ chối đơn hàng pending (Admin Order Reject Mode)
   * POST /api/admin/orders/:orderCode/reject
   */
  async rejectAdminOrder(
    orderCode: string,
    payload: RejectOrderPayload
  ): Promise<RejectOrderResponse> {
    return requestJson<RejectOrderResponse>(
      `/api/admin/orders/${encodeURIComponent(orderCode)}/reject`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  /**
   * Khôi phục đơn hàng đã từ chối về trạng thái pending (Reopen)
   * POST /api/admin/orders/:orderCode/reopen
   */
  async reopenAdminOrder(orderCode: string): Promise<ReopenOrderResponse> {
    return requestJson<ReopenOrderResponse>(
      `/api/admin/orders/${encodeURIComponent(orderCode)}/reopen`,
      {
        method: 'POST',
      }
    );
  },

  async getAdminUsers(): Promise<{
    ok: boolean;
    users: AdminUserRecord[];
  }> {
    return requestJson('/api/admin/users');
  },

  async getAdminUserLibrary(userId: string): Promise<AdminUserLibraryResponse> {
    return requestJson(`/api/admin/users/${encodeURIComponent(userId)}/library`);
  },

  async updateAdminUserRole(
    userId: string,
    payload: { role?: 'user' | 'admin' | 'subadmin'; isActive?: boolean }
  ): Promise<{
    ok: boolean;
    user: UserProfile;
    message: string;
  }> {
    return requestJson(`/api/admin/users/${encodeURIComponent(userId)}/role`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  /**
   * Tải ảnh minh họa khối động có bảo mật phân quyền Admin (Authorization Bearer).
   * Trả về ObjectURL blob an toàn trong bộ nhớ client.
   */
  async getBlockPreviewImageUrl(blockType: string): Promise<string> {
    const res = await fetch(
      buildApiUrl('/api/admin/block-previews/' + encodeURIComponent(blockType)),
      {
        credentials: 'include',
        headers: buildAuthHeaders(),
      }
    );
    if (!res.ok) {
      throw new Error('Failed to load preview for ' + blockType + ': ' + res.status);
    }
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  },

  async revokeAdminUserSessions(userId: string): Promise<{
    ok: boolean;
    revokedCount: number;
    message: string;
  }> {
    return requestJson(`/api/admin/users/${encodeURIComponent(userId)}/sessions`, {
      method: 'DELETE',
    });
  },

  // ====================================================================
  // Quản lý Media Cloudflare R2 Tập trung (Milestone 2)
  // ====================================================================

  /**
   * GET /api/admin/media
   * Tải danh sách tệp tin R2 kèm phân trang, lọc thư mục động, loại tệp, tìm kiếm và sắp xếp.
   */
  async listMedia(params?: ListMediaParams): Promise<ListMediaResult> {
    const q = new URLSearchParams();
    if (params?.folder && params.folder !== 'all') {
      q.set('folder', params.folder);
    }
    if (params?.fileType && params.fileType !== 'all') {
      q.set('fileType', params.fileType);
    }
    if (params?.search && params.search.trim()) {
      q.set('search', params.search.trim());
    }
    if (params?.sortBy) {
      q.set('sortBy', params.sortBy);
    }
    if (params?.sortOrder) {
      q.set('sortOrder', params.sortOrder);
    }
    if (params?.page) {
      q.set('page', String(params.page));
    }
    if (params?.limit) {
      q.set('limit', String(params.limit));
    }
    const query = q.toString() ? `?${q.toString()}` : '';
    return requestJson<ListMediaResult>(`/api/admin/media${query}`);
  },

  /**
   * POST /api/admin/media/upload
   * Tải lên một hoặc nhiều tệp tin vào thư mục media-library/ hoặc media-library/<subfolder>.
   * Tên trường Multer bắt buộc là 'files'.
   */
  async uploadMediaFiles(
    files: File[],
    subfolder?: string
  ): Promise<UploadMediaResult> {
    const formData = new FormData();
    for (const file of files) {
      formData.append('files', file);
    }
    if (subfolder && subfolder.trim()) {
      formData.append('subfolder', subfolder.trim());
    }

    const response = await fetch(buildApiUrl('/api/admin/media/upload'), {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(),
      body: formData,
    });

    const data = await parseJsonResponseSafely(response, 'Lỗi tải tệp tin lên kho Media R2.');
    if (!response.ok || data.ok === false) {
      const err = new Error(data.error || 'Lỗi tải tệp tin lên kho Media R2.') as Error & {
        status?: number;
      };
      err.status = response.status;
      throw err;
    }
    return data as UploadMediaResult;
  },

  /**
   * POST /api/admin/media/check-usage
   * Quét sâu tham chiếu của danh sách keys/URLs trong Supabase DB và Local JSON fallback
   * (products, categories, menus, site_configs và chuỗi custom_html).
   */
  async checkMediaUsage(keys: string[]): Promise<CheckMediaUsageResult> {
    return requestJson<CheckMediaUsageResult>('/api/admin/media/check-usage', {
      method: 'POST',
      body: JSON.stringify({ keys }),
    });
  },

  /**
   * POST /api/admin/media/delete
   * Xóa vật lý vĩnh viễn danh sách object keys trên Cloudflare R2 bucket.
   */
  async deleteMediaFiles(keys: string[]): Promise<DeleteMediaResult> {
    return requestJson<DeleteMediaResult>('/api/admin/media/delete', {
      method: 'POST',
      body: JSON.stringify({ keys }),
    });
  },

  // ====================================================================
  // NHÓM CART SYNC (CROSS-DEVICE SYNC & PERSISTENCE)
  // ====================================================================
  /**
   * GET /api/cart
   * Lấy giỏ hàng đã lưu trên máy chủ của người dùng hiện tại (yêu cầu đăng nhập).
   */
  async getUserCart(): Promise<{
    ok: boolean;
    cart: {
      items: CompactCartItem[];
      cartHash: string;
      updatedAt: string | null;
    };
  }> {
    return requestJson('/api/cart', { method: 'GET' });
  },

  /**
   * PUT /api/cart
   * Lưu cập nhật giỏ hàng lên máy chủ (yêu cầu đăng nhập).
   */
  async saveUserCart(
    items: CompactCartItem[],
    cartHash?: string
  ): Promise<{
    ok: boolean;
    cart: {
      items: CompactCartItem[];
      cartHash: string;
      updatedAt: string;
    };
  }> {
    return requestJson('/api/cart', {
      method: 'PUT',
      body: JSON.stringify({ items, cartHash }),
    });
  },

  /**
   * DELETE /api/cart
   * Xóa giỏ hàng trên máy chủ (yêu cầu đăng nhập).
   */
  async clearUserCart(): Promise<{
    ok: boolean;
    message: string;
  }> {
    return requestJson('/api/cart', {
      method: 'DELETE',
    });
  },

  // ====================================================================
  // NHÓM BLOG BÁO CHÍ (PUBLIC & ADMIN CMS)
  // ====================================================================
  async getPublicBlogPosts(params?: BlogListParams): Promise<BlogListResponse> {
    const q = new URLSearchParams();
    if (params?.category) q.set('category', params.category);
    if (params?.tag) q.set('tag', params.tag);
    if (params?.search && params.search.trim()) q.set('search', params.search.trim());
    if (params?.featured) q.set('featured', 'true');
    if (params?.ids && params.ids.length > 0) q.set('ids', params.ids.join(','));
    if (params?.page) q.set('page', String(params.page));
    if (params?.limit) q.set('limit', String(params.limit));
    const query = q.toString() ? `?${q.toString()}` : '';
    return requestJson<BlogListResponse>(`/api/blog${query}`);
  },

  async getPublicBlogPostBySlug(slug: string): Promise<{
    ok: boolean;
    post: BlogPostDetail;
    relatedPosts: BlogPostSummary[];
  }> {
    const cleanSlug = encodeURIComponent(slug.replace(/^\/+|\/+$/g, ''));
    return requestJson(`/api/blog/${cleanSlug}`);
  },

  async getPublicBlogCategories(): Promise<{
    ok: boolean;
    categories: BlogCategoryItem[];
  }> {
    return requestJson('/api/blog/categories');
  },

  async getAdminBlogPosts(params?: BlogListParams): Promise<BlogListResponse> {
    const q = new URLSearchParams();
    if (params?.status && params.status !== 'all') q.set('status', params.status);
    if (params?.category) q.set('category', params.category);
    if (params?.search && params.search.trim()) q.set('search', params.search.trim());
    if (params?.page) q.set('page', String(params.page));
    if (params?.limit) q.set('limit', String(params.limit));
    const query = q.toString() ? `?${q.toString()}` : '';
    return requestJson<BlogListResponse>(`/api/admin/blog${query}`);
  },

  async getAdminBlogPostById(id: string): Promise<{
    ok: boolean;
    post: BlogPostDetail;
  }> {
    return requestJson(`/api/admin/blog/${encodeURIComponent(id)}`);
  },

  async createAdminBlogPost(payload: BlogPostPayload): Promise<{
    ok: boolean;
    post: BlogPostDetail;
    message?: string;
  }> {
    return requestJson('/api/admin/blog', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateAdminBlogPost(
    id: string,
    payload: Partial<BlogPostPayload>
  ): Promise<{
    ok: boolean;
    post: BlogPostDetail;
    message?: string;
  }> {
    return requestJson(`/api/admin/blog/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async deleteAdminBlogPost(id: string): Promise<{
    ok: boolean;
    deletedId: string;
    message?: string;
  }> {
    return requestJson(`/api/admin/blog/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  async getAdminBlogCategories(): Promise<{
    ok: boolean;
    categories: BlogCategoryItem[];
  }> {
    return requestJson('/api/admin/blog-categories');
  },

  async createAdminBlogCategory(payload: Partial<BlogCategoryItem>): Promise<{
    ok: boolean;
    category: BlogCategoryItem;
    message?: string;
  }> {
    return requestJson('/api/admin/blog-categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateAdminBlogCategory(
    id: string,
    payload: Partial<BlogCategoryItem>
  ): Promise<{
    ok: boolean;
    category: BlogCategoryItem;
    message?: string;
  }> {
    return requestJson(`/api/admin/blog-categories/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async deleteAdminBlogCategory(id: string): Promise<{
    ok: boolean;
    deletedId?: string;
    message?: string;
  }> {
    return requestJson(`/api/admin/blog-categories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  // ====================================================================
  // NHÓM THƯƠNG MẠI & QUYỀN FLASHCARD + BÁO GIÁ HƯỚNG 2
  // ====================================================================
  async getFlashcardPricingConfig(): Promise<{
    ok: boolean;
    config: FlashcardPricingEngineConfig;
    flashcardUrl: string;
  }> {
    return requestJson('/api/flashcard/pricing-config');
  },

  async getMyFlashcardEntitlements(): Promise<FlashcardEntitlementSummary> {
    return requestJson('/api/flashcard/my-entitlements');
  },

  async calculateFlashcardQuote(payload: {
    transactionType: FlashcardTransactionType;
    durationMonths?: number;
    accountCount?: number;
    groupId?: string;
    targetGroupChoice?: 'new_group' | 'add_to_existing';
  }): Promise<{ ok: boolean; quote: FlashcardQuoteResult }> {
    return requestJson('/api/flashcard/calculate-quote', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async createFlashcardOrder(payload: {
    transactionType: FlashcardTransactionType;
    durationMonths?: number;
    accountCount?: number;
    groupId?: string;
    targetGroupChoice?: 'new_group' | 'add_to_existing';
    customerName: string;
    customerPhone?: string;
    customerGroup: CustomerGroupType;
    needInvoice?: boolean;
    invoiceAddress?: string;
    consentOrderProcessing: boolean;
    consentMarketingEmails?: boolean;
  }): Promise<{
    ok: boolean;
    order: OrderRecord;
    quote: FlashcardQuoteResult;
    isManualQuote: boolean;
    mappedGoogleFormNote: string;
    paymentInstruction: PaymentInstruction | null;
  }> {
    return requestJson('/api/flashcard/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async confirmFlashcardPendingActivation(id: string): Promise<{
    ok: boolean;
    message: string;
    activation?: any;
  }> {
    return requestJson(`/api/flashcard/pending-activations/${encodeURIComponent(id)}/confirm`, {
      method: 'POST',
    });
  },

  async applyManualQuoteToOrder(
    orderCode: string,
    payload: { quotedAmount: number; quoteNote?: string }
  ): Promise<{
    ok: boolean;
    message: string;
    order: OrderRecord;
    paymentInstruction: PaymentInstruction;
  }> {
    return requestJson(`/api/admin/orders/${encodeURIComponent(orderCode)}/apply-quote`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
