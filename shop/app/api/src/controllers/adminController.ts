import { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { dbService, CustomPageValidationError, stripRejectedTagFromNote } from '../services/dbService';
import { extractR2UrlsFromBlocks } from '../services/customPageMigrationService';
import { toPublicUserProfile } from '../services/authService';
import {
  assertNotVideoUpload,
  createR2PresignedUploadUrl,
  deleteR2Object,
  deleteR2Objects,
  extractR2ObjectKey,
  listR2Objects,
  parseUploadDateFromR2Key,
  R2ValidationError,
  sanitizeR2Folder,
  stampPdfBufferWithWatermark,
  uploadBufferToR2,
} from '../services/r2Service';
import { submitOrderToGoogleForm } from '../services/googleFormService';
import { telegramService } from '../services/telegramService';
import { buildPaymentInstruction } from '../services/paymentService';
import {
  normalizePricingConfig,
  validateFlashcardPricingConfig,
} from '../services/flashcardPricingService';
import { isSupabaseConfigured, supabaseAdmin } from '../config/supabase';
import { mediaCleanupService } from '../services/mediaCleanupService';
import type { CleanupReport } from '../services/mediaCleanupService';

export interface MediaUsage {
  key: string;
  location: string;
  details: string;
}

let mockUsagesForTesting: MediaUsage[] = [];

export function __setMockUsagesForTesting(usages: MediaUsage[]): void {
  mockUsagesForTesting = [...usages];
}

export function __clearMockUsagesForTesting(): void {
  mockUsagesForTesting = [];
}

interface MatcherTarget {
  key: string;
  patterns: string[];
}

function normalizeR2ComparableKey(rawKey: string, r2Domain: string): string {
  const trimmed = String(rawKey || '').trim();
  if (!trimmed) return '';
  const cleanDomain = r2Domain ? r2Domain.trim().replace(/\/+$/, '') : '';

  if (trimmed.includes('://') || trimmed.startsWith('//')) {
    const extracted = extractR2ObjectKey(trimmed);
    if (extracted) {
      return extracted.split(/[?#]/)[0].replace(/^\/+/, '');
    }
    try {
      const normalizedUrl = trimmed.startsWith('//') ? 'https:' + trimmed : trimmed;
      const parsed = new URL(normalizedUrl);
      if (cleanDomain) {
        const domainHost = cleanDomain.replace(/^[^/]*\/\//, '').split('/')[0].split(':')[0];
        if (domainHost && parsed.hostname === domainHost) {
          return decodeURIComponent(parsed.pathname).split(/[?#]/)[0].replace(/^\/+/, '');
        }
      }
    } catch {
      // fall through
    }
  }

  return trimmed.split(/[?#]/)[0].replace(/^\/+/, '');
}

function buildMatcherTargets(keys: string[], r2Domain: string): MatcherTarget[] {
  const cleanDomain = r2Domain ? r2Domain.trim().replace(/\/+$/, '') : '';
  return keys.map((rawKey) => {
    const key = normalizeR2ComparableKey(rawKey, cleanDomain);
    const filename = path.basename(key);
    const patterns = new Set<string>();

    if (key) {
      patterns.add(key);
      patterns.add(encodeURI(key));
    }

    if (cleanDomain && key) {
      patterns.add(`${cleanDomain}/${key}`);
      patterns.add(`${cleanDomain}/${encodeURI(key)}`);
    }

    // Khớp tên file nếu đủ đặc trưng (12 chữ số mốc thời gian)
    if (filename.length >= 10 && /^\d{12}/.test(filename)) {
      patterns.add(filename);
    }

    return {
      key: rawKey,
      patterns: Array.from(patterns),
    };
  });
}

function deepScanValue(
  value: any,
  targets: MatcherTarget[],
  location: string,
  pathPrefix: string,
  usages: MediaUsage[]
): void {
  if (value === null || value === undefined) return;

  if (typeof value === 'string') {
    for (const target of targets) {
      for (const pattern of target.patterns) {
        if (value.includes(pattern)) {
          let details = `Tham chiếu tại trường "${pathPrefix || 'nội dung'}".`;
          if (value.length > pattern.length) {
            const idx = value.indexOf(pattern);
            const start = Math.max(0, idx - 25);
            const end = Math.min(value.length, idx + pattern.length + 25);
            const snippet = value.substring(start, end).replace(/\s+/g, ' ').trim();
            details += ` Đoạn trích: "...${snippet}..."`;
          }

          usages.push({
            key: target.key,
            location,
            details,
          });
          break;
        }
      }
    }
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      deepScanValue(item, targets, location, `${pathPrefix}[${index}]`, usages);
    });
    return;
  }

  if (typeof value === 'object') {
    for (const [k, val] of Object.entries(value)) {
      if (k === 'password_hash' || k === 'session_token' || k === 'rawBody') continue;
      deepScanValue(val, targets, location, pathPrefix ? `${pathPrefix}.${k}` : k, usages);
    }
  }
}

export async function findMediaUsagesInSystem(keys: string[]): Promise<MediaUsage[]> {
  if (!Array.isArray(keys) || keys.length === 0) return [];

  const r2Domain = process.env.R2_DOMAIN || '';
  const targets = buildMatcherTargets(keys, r2Domain);
  const usages: MediaUsage[] = [];

  // Quét trước các mock usages được thiết lập cho testing
  if (mockUsagesForTesting.length > 0) {
    for (const mockU of mockUsagesForTesting) {
      const matchedTarget = targets.find((t) => {
        const cleanTarget = normalizeR2ComparableKey(t.key, r2Domain);
        const cleanMockKey = normalizeR2ComparableKey(mockU.key, r2Domain);
        return (
          t.patterns.some((p) => mockU.key.includes(p) || p.includes(mockU.key)) ||
          (Boolean(cleanTarget) &&
            (cleanTarget === cleanMockKey ||
              cleanMockKey.endsWith(cleanTarget) ||
              cleanTarget.endsWith(cleanMockKey)))
        );
      });
      if (matchedTarget) {
        usages.push(mockU);
      }
    }
  }

  // 1. Quét trên Supabase PostgreSQL (nếu cấu hình)
  if (isSupabaseConfigured && supabaseAdmin) {
    try {
      const [prodRes, catRes, menuRes, configRes] = await Promise.all([
        supabaseAdmin
          .from('products')
          .select('id, slug, title, thumbnail_url, sample_pdf_url, preview_images, detail_blocks'),
        supabaseAdmin
          .from('categories')
          .select('id, slug, name, blocks'),
        supabaseAdmin
          .from('menus')
          .select('id, name, items'),
        supabaseAdmin
          .from('site_configs')
          .select('key, value'),
      ]);

      if (Array.isArray(prodRes.data)) {
        for (const prod of prodRes.data) {
          const loc = `Sản phẩm: "${prod.title || prod.slug}" (${prod.slug})`;
          deepScanValue(prod.thumbnail_url, targets, loc, 'Ảnh bìa (thumbnail_url)', usages);
          deepScanValue(prod.sample_pdf_url, targets, loc, 'PDF đọc thử (sample_pdf_url)', usages);
          deepScanValue(prod.preview_images, targets, loc, 'Danh sách ảnh đọc thử (preview_images)', usages);
          deepScanValue(prod.detail_blocks, targets, loc, 'Bố cục chi tiết (detail_blocks)', usages);
        }
      }

      if (Array.isArray(catRes.data)) {
        for (const cat of catRes.data) {
          const loc = `Danh mục: "${cat.name || cat.slug}" (${cat.slug})`;
          deepScanValue(cat.blocks, targets, loc, 'Khối giao diện (blocks)', usages);
        }
      }

      if (Array.isArray(menuRes.data)) {
        for (const menu of menuRes.data) {
          const loc = `Menu: "${menu.name || menu.id}"`;
          deepScanValue(menu.items, targets, loc, 'Liên kết menu (items)', usages);
        }
      }

      if (Array.isArray(configRes.data)) {
        for (const cfg of configRes.data) {
          const loc = `Cấu hình hệ thống (site_configs): "${cfg.key}"`;
          deepScanValue(cfg.value, targets, loc, 'value', usages);
        }
      }

      // Quét bảng public.custom_pages (blocks)
      try {
        const { data: cpData, error: cpErr } = await supabaseAdmin
          .from('custom_pages')
          .select('id, slug, title, blocks');
        if (!cpErr && Array.isArray(cpData)) {
          for (const cp of cpData) {
            const loc = `Trang tùy biến (custom_pages): "${cp.title || cp.slug}" (/${cp.slug})`;
            deepScanValue(cp.blocks, targets, loc, 'Khối giao diện (blocks)', usages);
          }
        }
      } catch {
        // Bảng custom_pages chưa được tạo trên DB
      }

      // Quét bảng public.blog_posts (cover_image, content_html, content_json)
      try {
        const { data: blogData, error: blogErr } = await supabaseAdmin
          .from('blog_posts')
          .select('id, slug, title, cover_image, content_html, content_json');
        if (!blogErr && Array.isArray(blogData)) {
          for (const post of blogData) {
            const loc = `Bài viết Blog (blog_posts): "${post.title || post.slug}" (/blog/${post.slug})`;
            deepScanValue(post.cover_image, targets, loc, 'Ảnh bìa (cover_image)', usages);
            deepScanValue(post.content_html, targets, loc, 'Nội dung HTML (content_html)', usages);
            deepScanValue(post.content_json, targets, loc, 'Nội dung JSON (content_json)', usages);
          }
        }
      } catch {
        // Bảng blog_posts chưa được tạo trên DB
      }
    } catch (sbErr) {
      console.warn('[adminController.findMediaUsagesInSystem] Supabase scan warning:', sbErr);
    }
  }

  // 2. Quét đồng thời trên Local JSON fallback
  try {
    let localDb: any = null;
    const localDbPath = path.resolve(__dirname, '..', '..', 'data', 'local_db.json');
    if (fs.existsSync(localDbPath)) {
      localDb = JSON.parse(fs.readFileSync(localDbPath, 'utf-8'));
    }
    if (localDb) {
      if (Array.isArray(localDb.products)) {
        for (const prod of localDb.products) {
          const loc = `[Local] Sản phẩm: "${prod.title || prod.slug}" (${prod.slug})`;
          deepScanValue(prod.thumbnail_url, targets, loc, 'thumbnail_url', usages);
          deepScanValue(prod.sample_pdf_url, targets, loc, 'sample_pdf_url', usages);
          deepScanValue(prod.preview_images, targets, loc, 'preview_images', usages);
          deepScanValue(prod.detail_blocks, targets, loc, 'detail_blocks', usages);
        }
      }

      if (Array.isArray(localDb.categories)) {
        for (const cat of localDb.categories) {
          const loc = `[Local] Danh mục: "${cat.name || cat.slug}" (${cat.slug})`;
          deepScanValue(cat.blocks, targets, loc, 'blocks', usages);
        }
      }

      if (Array.isArray(localDb.menus)) {
        for (const menu of localDb.menus) {
          const loc = `[Local] Menu: "${menu.name || menu.title || menu.id}"`;
          deepScanValue(menu.items || menu.children, targets, loc, 'items', usages);
        }
      }

      if (localDb.site_configs && typeof localDb.site_configs === 'object') {
        for (const [key, val] of Object.entries(localDb.site_configs)) {
          const loc = `[Local] Cấu hình hệ thống (site_configs): "${key}"`;
          deepScanValue(val, targets, loc, 'value', usages);
        }
      }

      if (Array.isArray(localDb.custom_pages)) {
        for (const cp of localDb.custom_pages) {
          const loc = `[Local] Trang tùy biến (custom_pages): "${cp.title || cp.slug}" (/${cp.slug})`;
          deepScanValue(cp.blocks, targets, loc, 'blocks', usages);
        }
      }

      if (Array.isArray(localDb.blog_posts)) {
        for (const post of localDb.blog_posts) {
          const loc = `[Local] Bài viết Blog (blog_posts): "${post.title || post.slug}" (/blog/${post.slug})`;
          deepScanValue(post.cover_image, targets, loc, 'cover_image', usages);
          deepScanValue(post.content_html, targets, loc, 'content_html', usages);
          deepScanValue(post.content_json, targets, loc, 'content_json', usages);
        }
      }
    }
  } catch (localErr) {
    console.warn('[adminController.findMediaUsagesInSystem] Local DB scan warning:', localErr);
  }

  // Loại bỏ các mục trùng lặp theo key, location và details
  const seen = new Set<string>();
  return usages.filter((u) => {
    const id = `${u.key}:::${u.location}:::${u.details}`;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

export const adminController = {
  /**
   * GET /api/admin/overview
   * Tải toàn bộ dữ liệu quản trị (Sản phẩm, Định dạng, Menu, Danh mục, Đơn hàng, Thống kê)
   * Tất cả luồng dữ liệu Database đi qua Backend.
   */
  async getDashboardOverview(_req: Request, res: Response): Promise<void> {
    try {
      const [products, categories, menus, comboRules, orders] = await Promise.all([
        dbService.getProducts({ includeInactive: true }),
        dbService.getCategories(),
        dbService.getMenus(true),
        dbService.getComboRules(),
        dbService.getAllOrders(),
      ]);

      const paidOrders = orders.filter((o) => o.payment_status === 'paid');
      const pendingOrders = orders.filter((o) => o.payment_status === 'pending');
      const rejectedOrders = orders.filter((o) => o.payment_status === 'rejected');
      const totalRevenue = paidOrders.reduce((sum, o) => sum + Number(o.total_amount || 0), 0);
      const pendingRevenue = pendingOrders.reduce((sum, o) => sum + Number(o.total_amount || 0), 0);
      const rejectedRevenue = rejectedOrders.reduce((sum, o) => sum + Number(o.total_amount || 0), 0);
      const syncedFormCount = orders.filter((o) => o.google_form_submitted).length;
      const paidSyncedFormCount = paidOrders.filter((o) => o.google_form_submitted).length;

      // Tier 1 Core KPIs
      const totalOrdersCount = orders.length;
      const paidOrdersCount = paidOrders.length;
      const pendingOrdersCount = pendingOrders.length;
      const rejectedOrdersCount = rejectedOrders.length;
      const conversionRate =
        totalOrdersCount > 0
          ? Number(((paidOrdersCount / totalOrdersCount) * 100).toFixed(1))
          : 0;
      const formDeliveryRate =
        paidOrdersCount > 0
          ? Number(((paidSyncedFormCount / paidOrdersCount) * 100).toFixed(1))
          : 0;

      // Tier 2: Payment Method Breakdown
      const vietqrOrders = orders.filter((o) => o.payment_method === 'sepay' || (o.payment_method as any) === 'vietqr');
      const paymentMethodBreakdown = {
        vietqr: {
          count: vietqrOrders.length,
          revenue: vietqrOrders
            .filter((o) => o.payment_status === 'paid')
            .reduce((sum, o) => sum + Number(o.total_amount || 0), 0),
        },
      };

      // Tier 2: Format Breakdown
      const formatBreakdown: Record<string, { count: number; revenue: number }> = {
        word: { count: 0, revenue: 0 },
        pdf: { count: 0, revenue: 0 },
        flashcard: { count: 0, revenue: 0 },
        sheets: { count: 0, revenue: 0 },
        design: { count: 0, revenue: 0 },
      };
      for (const ord of orders) {
        const fmt = (ord.selected_format || 'word').toLowerCase();
        if (!formatBreakdown[fmt]) {
          formatBreakdown[fmt] = { count: 0, revenue: 0 };
        }
        formatBreakdown[fmt].count += 1;
        if (ord.payment_status === 'paid') {
          formatBreakdown[fmt].revenue += Number(ord.total_amount || 0);
        }
      }

      // Tier 2: Customer Group Breakdown
      let studentCount = 0;
      let teacherCount = 0;
      let otherCount = 0;
      for (const ord of orders) {
        const grp = ord.customer_group || '';
        if (grp.includes('Học sinh')) {
          studentCount++;
        } else if (grp.includes('Giáo viên')) {
          teacherCount++;
        } else {
          otherCount++;
        }
      }
      const customerGroupBreakdown = {
        student: {
          count: studentCount,
          percent: totalOrdersCount > 0 ? Number(((studentCount / totalOrdersCount) * 100).toFixed(1)) : 0,
        },
        teacher: {
          count: teacherCount,
          percent: totalOrdersCount > 0 ? Number(((teacherCount / totalOrdersCount) * 100).toFixed(1)) : 0,
        },
        other: {
          count: otherCount,
          percent: totalOrdersCount > 0 ? Number(((otherCount / totalOrdersCount) * 100).toFixed(1)) : 0,
        },
      };

      // Tier 2: VAT Invoice Breakdown
      const vatRequestedCount = orders.filter((o) => Boolean(o.need_invoice)).length;
      const vatBreakdown = {
        requested: vatRequestedCount,
        notRequested: totalOrdersCount - vatRequestedCount,
      };

      res.json({
        ok: true,
        stats: {
          // Backward-compatible keys:
          totalProducts: products.length,
          activeProducts: products.filter((p) => p.is_active).length,
          totalOrders: totalOrdersCount,
          paidOrders: paidOrdersCount,
          totalRevenue,
          syncedFormCount,

          // Expanded Tier 1 KPIs:
          paidRevenue: totalRevenue,
          pendingRevenue,
          rejectedRevenue,
          paidOrdersCount,
          pendingOrdersCount,
          rejectedOrdersCount,
          reconciledRevenue: totalRevenue,
          googleFormSyncedCount: syncedFormCount,
          conversionRate,
          formDeliveryRate,

          // Expanded Tier 2 Breakdown Analytics:
          paymentMethodBreakdown,
          formatBreakdown,
          customerGroupBreakdown,
          vatBreakdown,
        },
        products,
        categories,
        menus,
        comboRules,
        orders,
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi tải dữ liệu trang quản trị.',
        details: err?.stack || String(err),
      });
    }
  },

  /**
   * POST /api/admin/products
   * PUT /api/admin/products/:slug
   * Tạo mới hoặc cập nhật sản phẩm kèm 5 định dạng giá, chế độ đọc thử, watermark và repeater
   */
  async upsertProduct(req: Request, res: Response): Promise<void> {
    try {
      const slugParam = typeof req.params.slug === 'string' ? req.params.slug : undefined;
      const payload = {
        ...req.body,
        slug: req.body.slug || slugParam,
      };

      if (!payload.title) {
        res.status(400).json({
          ok: false,
          error: 'Vui lòng nhập Tên tài liệu (title).',
        });
        return;
      }

      if (payload.linked_deck_ids !== undefined && !Array.isArray(payload.linked_deck_ids)) {
        payload.linked_deck_ids = [];
      }

      const savedProduct = await dbService.upsertProduct(payload);
      res.json({
        ok: true,
        message: 'Đã lưu cấu hình sản phẩm và 5 định dạng giá vào Database thành công.',
        product: savedProduct,
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi lưu sản phẩm từ Admin.',
        code: err?.code,
        details: err?.details,
      });
    }
  },

  /**
   * DELETE /api/admin/products/:slug
   * Xóa sản phẩm và tự động dọn dẹp toàn bộ ảnh/PDF liên quan trên Cloudflare R2
   * Kèm Cascade Cleanup gỡ liên kết tại Trang Cấp 1, Trang Combo THPT, Trang chủ và thống kê báo cáo
   */
  async deleteProduct(req: Request, res: Response): Promise<void> {
    try {
      const slug = String(req.params.slug || '');
      const existing = await dbService.getProductBySlugOrId(slug);
      if (!existing) {
        res.status(404).json({
          ok: false,
          error: `Không tìm thấy tài liệu "${slug}".`,
        });
        return;
      }

      const r2Urls = new Set<string>();
      if (existing.thumbnail_url) r2Urls.add(existing.thumbnail_url);
      if (existing.sample_pdf_url) r2Urls.add(existing.sample_pdf_url);
      if (Array.isArray(existing.preview_images)) {
        existing.preview_images.forEach((u) => {
          if (u) r2Urls.add(u);
        });
      }
      if (Array.isArray(existing.detail_blocks)) {
        for (const block of existing.detail_blocks) {
          const cfg = block?.config || {};
          if (cfg.image_url) r2Urls.add(cfg.image_url);
          if (cfg.pdf_url) r2Urls.add(cfg.pdf_url);
          if (Array.isArray(cfg.groups)) {
            for (const g of cfg.groups) {
              if (g?.pdf_url) r2Urls.add(g.pdf_url);
              if (Array.isArray(g?.images)) {
                g.images.forEach((img: string) => {
                  if (img) r2Urls.add(img);
                });
              }
            }
          }
          if (Array.isArray(cfg.items)) {
            for (const it of cfg.items) {
              if (it?.image_url) r2Urls.add(it.image_url);
            }
          }
        }
      }

      // Xóa vật lý file trên Cloudflare R2
      const deletedR2Urls: string[] = [];
      await Promise.all(
        Array.from(r2Urls).map(async (url) => {
          try {
            const resDel = await deleteR2Object(url);
            if (resDel.deleted) {
              deletedR2Urls.push(url);
            }
          } catch {
            // Bỏ qua lỗi file lẻ
          }
        })
      );

      // Thực hiện Cascade Cleanup toàn diện
      const report = await dbService.cascadeDeleteProduct(slug, deletedR2Urls);

      res.json({
        ok: true,
        message: `Đã xóa tài liệu "${existing.title}" và hoàn tất cascade cleanup toàn hệ thống.`,
        deletedProduct: report?.deletedProduct || {
          id: existing.id,
          slug: existing.slug,
          title: existing.title,
        },
        report,
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi xóa sản phẩm.',
      });
    }
  },

  /**
   * POST /api/admin/categories
   * Tạo mới hoặc cập nhật cấu hình Trang cấp 1 (bao gồm cả mảng blocks động)
   */
  async upsertCategory(req: Request, res: Response): Promise<void> {
    try {
      const payload = req.body;
      if (!payload.name || !payload.name.trim()) {
        res.status(400).json({ ok: false, error: 'Tên danh mục không được để trống.' });
        return;
      }
      const category = await dbService.upsertCategory(payload);
      res.json({
        ok: true,
        category,
        message: `Đã lưu cấu hình Trang cấp 1 "${category.name}" thành công!`,
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi lưu danh mục cấp 1.',
      });
    }
  },

  /**
   * DELETE /api/admin/categories/:slug
   * Xóa Trang cấp 1 và dọn dẹp toàn bộ file ảnh trên Cloudflare R2
   */
  async deleteCategory(req: Request, res: Response): Promise<void> {
    try {
      const slug = req.params.slug;
      const categories = await dbService.getCategories({ includeInactive: true });
      const targetCat = categories.find((c) => c.slug === slug || c.id === slug);
      if (targetCat) {
        const r2Urls = new Set<string>();
        if (Array.isArray(targetCat.blocks)) {
          for (const block of targetCat.blocks) {
            const cfg = block?.config || {};
            if (cfg.image_url) r2Urls.add(cfg.image_url);
            if (Array.isArray(cfg.items)) {
              for (const it of cfg.items) {
                if (it?.image_url) r2Urls.add(it.image_url);
              }
            }
          }
        }
        await Promise.all(
          Array.from(r2Urls).map((url) => deleteR2Object(url).catch(() => {}))
        );
      }

      const deleted = await dbService.deleteCategory(slug);
      res.json({
        ok: true,
        deleted,
        message: deleted
          ? `Đã xóa danh mục "${slug}" và dọn dẹp file R2 thành công.`
          : `Không tìm thấy danh mục "${slug}".`,
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi xóa danh mục.',
      });
    }
  },

  /**
   * PUT /api/admin/menus
   * Cập nhật danh sách Menu điều hướng động
   */
  async getMenus(_req: Request, res: Response): Promise<void> {
    try {
      const menus = await dbService.getMenus(true);
      res.json({
        ok: true,
        menus,
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi tải danh sách Menu.',
      });
    }
  },

  async updateMenus(req: Request, res: Response): Promise<void> {
    try {
      const { menus } = req.body || {};
      if (!Array.isArray(menus)) {
        res.status(400).json({ ok: false, error: 'Dữ liệu menus phải là mảng.' });
        return;
      }
      const hasInvalidEntry = menus.some(
        (item) =>
          !item ||
          typeof item !== 'object' ||
          Array.isArray(item) ||
          (item.children !== undefined &&
            item.children !== null &&
            !Array.isArray(item.children)) ||
          (Array.isArray(item.children) &&
            item.children.some(
              (sub: any) => !sub || typeof sub !== 'object' || Array.isArray(sub)
            ))
      );
      if (hasInvalidEntry) {
        res.status(400).json({
          ok: false,
          error: 'Mỗi mục menu và menu con (nếu có) phải là đối tượng hợp lệ.',
        });
        return;
      }
      const updated = await dbService.updateMenus(menus);
      res.json({
        ok: true,
        menus: updated,
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi cập nhật Menu.',
      });
    }
  },

  /**
   * POST /api/admin/upload-presign
   * Tạo Presigned URL để Admin tải ảnh bìa Thumbnail / ảnh đọc thử / PDF đọc thử lên Cloudflare R2
   */
  async createUploadPresign(req: Request, res: Response): Promise<void> {
    try {
      const {
        folder = 'thumbnails',
        fileName = 'image.png',
        contentType = 'image/png',
        pageLevel1,
        pageLevel2,
      } = req.body;

      assertNotVideoUpload(String(fileName), String(contentType));

      const result = await createR2PresignedUploadUrl({
        folder: String(folder || 'thumbnails'),
        fileName: String(fileName),
        contentType: String(contentType),
        pageLevel1: pageLevel1 ? String(pageLevel1) : undefined,
        pageLevel2: pageLevel2 ? String(pageLevel2) : undefined,
      });

      res.json({
        ok: true,
        ...result,
      });
    } catch (err: any) {
      if (err instanceof R2ValidationError) {
        res.status(err.statusCode || 400).json({
          ok: false,
          error: err.message,
        });
        return;
      }
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi khởi tạo Presigned URL cho Cloudflare R2.',
      });
    }
  },

  /**
   * POST /api/admin/upload-file
   * Tải trực tiếp file ảnh Thumbnail/PDF lên Cloudflare R2 từ Backend (Bypass 100% CORS trình duyệt)
   * Tên file được sinh ngẫu nhiên: [slug1_][slug2_][10_random_digits].[ext]
   */
  async uploadFileDirect(req: Request, res: Response): Promise<void> {
    try {
      const file = (req as any).file as Express.Multer.File | undefined;
      const folder = (req.body.folder as any) || 'homepage';
      const pageLevel1 = req.body.pageLevel1 ? String(req.body.pageLevel1) : undefined;
      const pageLevel2 = req.body.pageLevel2 ? String(req.body.pageLevel2) : undefined;

      if (!file) {
        res.status(400).json({
          ok: false,
          error: 'Vui lòng chọn file hợp lệ để tải lên.',
        });
        return;
      }

      assertNotVideoUpload(file.originalname, file.mimetype || '');

      const result = await uploadBufferToR2({
        folder,
        fileName: file.originalname,
        buffer: file.buffer,
        contentType: file.mimetype || 'image/png',
        pageLevel1,
        pageLevel2,
      });

      res.json({
        ok: true,
        publicUrl: result.publicUrl,
        objectKey: result.objectKey,
      });
    } catch (err: any) {
      if (err instanceof R2ValidationError) {
        res.status(err.statusCode || 400).json({
          ok: false,
          error: err.message,
        });
        return;
      }
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi tải file lên Cloudflare R2.',
      });
    }
  },

  /**
   * POST /api/admin/delete-file
   * Xóa file khỏi Cloudflare R2 khi thay đổi ảnh hoặc nhấn nút xóa ✕ trên giao diện.
   * Tự động dọn sạch liên kết trong Cơ sở dữ liệu nếu file xóa thành công.
   */
  async deleteR2File(req: Request, res: Response): Promise<void> {
    try {
      const { url, key } = req.body;
      const target = url || key;
      if (!target) {
        res.status(400).json({
          ok: false,
          error: 'Vui lòng cung cấp url hoặc key của file cần xóa trên R2.',
        });
        return;
      }

      // 1. Xóa vật lý trên Cloudflare R2
      const result = await deleteR2Object(String(target));

      // 2. Cascade Reference Cleanup nếu xóa thành công
      let cleanupReport: CleanupReport = { totalCleaned: 0, details: {} };
      if (result.deleted) {
        const cleanKey = result.key || String(target);
        try {
          cleanupReport = await mediaCleanupService.cleanDatabaseReferences([cleanKey]);
        } catch (cleanupErr: any) {
          console.error('[adminController.deleteR2File] Cascade cleanup error:', cleanupErr);
        }
      }

      res.json({
        ok: true,
        result,
        cleanupReport,
      });
    } catch (err: any) {
      console.error('[adminController.deleteR2File] Error:', err);
      // Quy chuẩn GEMINI.md: Route /admin hiển thị đầy đủ chi tiết kỹ thuật
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi xóa file trên Cloudflare R2.',
        details: err?.stack || String(err),
      });
    }
  },

  // ==========================================
  // Luồng Quản lý Media R2 Tập trung
  // ==========================================

  /**
   * GET /api/admin/media
   * Duyệt toàn bộ object trong bucket qua vòng lặp ContinuationToken,
   * hỗ trợ filter folder, fileType, search, sortBy, sortOrder, page, limit.
   */
  async listMedia(req: Request, res: Response): Promise<void> {
    try {
      const folder =
        typeof req.query.folder === 'string' && req.query.folder !== 'all'
          ? req.query.folder.trim()
          : undefined;

      const rawFileType = String(req.query.fileType || 'all').toLowerCase();
      const fileType = (['all', 'image', 'pdf', 'other'].includes(rawFileType)
        ? rawFileType
        : 'all') as 'all' | 'image' | 'pdf' | 'other';

      const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;

      const rawSortBy = String(req.query.sortBy || 'uploadedAt');
      const sortBy = (['name', 'uploadedAt', 'modifiedAt', 'size'].includes(rawSortBy)
        ? rawSortBy
        : 'uploadedAt') as 'name' | 'uploadedAt' | 'modifiedAt' | 'size';

      const sortOrder = req.query.sortOrder === 'asc' ? 'asc' : 'desc';
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '24'), 10) || 24));

      const result = await listR2Objects({
        folder,
        fileType,
        search,
        sortBy,
        sortOrder,
        page,
        limit,
      });

      res.json({
        ok: true,
        items: result.items,
        pagination: result.pagination,
        folders: result.folders,
      });
    } catch (err: any) {
      console.error('[adminController.listMedia] Error:', err);
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi khi tải danh sách tệp tin Media R2.',
        details: err?.stack || String(err),
      });
    }
  },

  /**
   * POST /api/admin/media/upload
   * Nhận multipart files[] (tối đa 50MB/file) + subfolder tùy chọn;
   * ép thư mục đích luôn nằm trong media-library hoặc media-library/<subfolder>.
   */
  async uploadMediaFiles(req: Request, res: Response): Promise<void> {
    try {
      const rawFiles = (req as any).files;
      let files: Express.Multer.File[] = [];
      if (Array.isArray(rawFiles)) {
        files = rawFiles;
      } else if (rawFiles && typeof rawFiles === 'object') {
        const dict = rawFiles as Record<string, Express.Multer.File[]>;
        files = [...(dict['files'] || []), ...(dict['files[]'] || [])];
      }

      if (!files || files.length === 0) {
        res.status(400).json({
          ok: false,
          error: 'Vui lòng chọn ít nhất 1 tệp tin hợp lệ để tải lên.',
        });
        return;
      }

      // Kiểm tra dung lượng tối đa 50MB/file và chặn tuyệt đối tệp video trước khi upload bất kỳ file nào
      const MAX_FILE_SIZE = 50 * 1024 * 1024;
      for (const f of files) {
        if (f.size > MAX_FILE_SIZE) {
          res.status(400).json({
            ok: false,
            error: `Tệp "${f.originalname}" vượt quá dung lượng tối đa cho phép (50MB).`,
          });
          return;
        }
        assertNotVideoUpload(f.originalname, f.mimetype || '');
      }

      // Ép thư mục đích nghiêm ngặt nằm trong media-library/ hoặc media-library/<subfolder>
      let rawSubfolder = String(req.body.subfolder || req.body.folder || '').trim();
      rawSubfolder = rawSubfolder.replace(/^\/+|\/+$/g, '');
      if (rawSubfolder.startsWith('media-library/')) {
        rawSubfolder = rawSubfolder.substring('media-library/'.length);
      } else if (rawSubfolder === 'media-library') {
        rawSubfolder = '';
      }

      const safeSubfolder = sanitizeR2Folder(rawSubfolder)
        .replace(/^homepage$/, '')
        .replace(/\.\./g, '')
        .replace(/^\/+|\/+$/g, '');

      const destFolder = safeSubfolder ? `media-library/${safeSubfolder}` : 'media-library';

      const uploaded: any[] = [];
      for (const file of files) {
        const result = await uploadBufferToR2({
          folder: destFolder,
          fileName: file.originalname,
          buffer: file.buffer,
          contentType: file.mimetype || 'application/octet-stream',
        });

        const ext = path.extname(result.objectKey).toLowerCase();
        let fileType: 'image' | 'pdf' | 'other' = 'other';
        if (['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg', '.bmp', '.ico', '.avif'].includes(ext)) {
          fileType = 'image';
        } else if (ext === '.pdf') {
          fileType = 'pdf';
        }

        const dateInfo = parseUploadDateFromR2Key(result.objectKey, new Date());
        const filename = path.basename(result.objectKey);

        uploaded.push({
          key: result.objectKey,
          name: filename,
          folder: destFolder,
          size: file.size || file.buffer.length,
          uploadedAt: dateInfo.uploadedAt,
          modifiedAt: new Date().toISOString(),
          uploadTimeSource: dateInfo.uploadTimeSource,
          publicUrl: result.publicUrl,
          fileType,
        });
      }

      res.json({
        ok: true,
        uploaded,
        message: `Đã tải lên thành công ${uploaded.length} tệp tin vào thư mục "${destFolder}".`,
      });
    } catch (err: any) {
      if (err instanceof R2ValidationError) {
        res.status(err.statusCode || 400).json({
          ok: false,
          error: err.message,
        });
        return;
      }
      console.error('[adminController.uploadMediaFiles] Error:', err);
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi tải tệp tin lên kho Media R2.',
        details: err?.stack || String(err),
      });
    }
  },

  /**
   * POST /api/admin/media/check-usage
   * Quét tham chiếu URL/key trong cả Supabase DB và Local JSON fallback
   * trên products, categories, menus, và toàn bộ site_configs (kể cả trong chuỗi html_content).
   */
  async checkMediaUsage(req: Request, res: Response): Promise<void> {
    try {
      const rawKeys = Array.isArray(req.body.keys)
        ? req.body.keys
        : req.body.key
          ? [req.body.key]
          : req.body.url
            ? [req.body.url]
            : [];

      if (!Array.isArray(req.body.keys) && !req.body.key && !req.body.url) {
        res.status(400).json({
          ok: false,
          error: 'Vui lòng cung cấp danh sách keys cần kiểm tra (mảng keys).',
        });
        return;
      }

      const keys: string[] = rawKeys.filter((k: any) => typeof k === 'string' && k.trim());
      if (keys.length === 0) {
        res.json({
          ok: true,
          inUse: false,
          usages: [],
        });
        return;
      }

      const deduplicatedUsages = await findMediaUsagesInSystem(keys);

      res.json({
        ok: true,
        inUse: deduplicatedUsages.length > 0,
        usages: deduplicatedUsages,
      });
    } catch (err: any) {
      console.error('[adminController.checkMediaUsage] Error:', err);
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi kiểm tra mức độ sử dụng tệp tin.',
        details: err?.stack || String(err),
      });
    }
  },

  /**
   * POST /api/admin/media/delete
   * Nhận danh sách keys, gọi deleteR2Objects thực thi DeleteObjectCommand
   * xóa vật lý vĩnh viễn trên R2 bucket.
   * Kèm tự động quét Cascade Reference Cleanup trong Cơ sở dữ liệu và local_db.json.
   */
  async deleteMediaFiles(req: Request, res: Response): Promise<void> {
    try {
      const rawKeys = Array.isArray(req.body.keys)
        ? req.body.keys
        : req.body.key
          ? [req.body.key]
          : req.body.url
            ? [req.body.url]
            : [];

      if (!Array.isArray(req.body.keys) && !req.body.key && !req.body.url) {
        res.status(400).json({
          ok: false,
          error: 'Vui lòng cung cấp danh sách keys cần xóa (mảng keys).',
        });
        return;
      }

      const keys: string[] = rawKeys.filter((k: any) => typeof k === 'string' && k.trim());

      // 1. Xóa vật lý các tệp tin trên Cloudflare R2 bucket
      const result = await deleteR2Objects(keys);

      // 2. Tự động quét và dọn sạch các liên kết mồ côi trong CSDL (Cascade Cleanup)
      let cleanupReport: CleanupReport = { totalCleaned: 0, details: {} };
      if (result.deletedKeys && result.deletedKeys.length > 0) {
        try {
          cleanupReport = await mediaCleanupService.cleanDatabaseReferences(result.deletedKeys);
        } catch (cleanupErr: any) {
          console.error('[adminController.deleteMediaFiles] Cascade cleanup error:', cleanupErr);
          result.errors = result.errors || [];
          result.errors.push({
            key: 'database_cascade_cleanup',
            error: cleanupErr?.message || 'Lỗi dọn sạch liên kết mồ côi trong CSDL.',
          });
        }
      }

      // 3. Phản hồi kết quả chi tiết cho Admin CMS
      const totalDeleted = result.deletedKeys.length;
      const totalCleaned = cleanupReport.totalCleaned;
      let message = `Đã xóa thành công ${totalDeleted}/${keys.length} tệp tin trên Cloudflare R2 bucket.`;
      if (totalCleaned > 0) {
        message += ` Đã tự động dọn sạch ${totalCleaned} liên kết mồ côi trong CSDL.`;
      }

      res.json({
        ok: true,
        deletedKeys: result.deletedKeys,
        errors: result.errors || [],
        cleanupReport,
        message,
      });
    } catch (err: any) {
      console.error('[adminController.deleteMediaFiles] Error:', err);
      // Quy chuẩn GEMINI.md: Route /admin hiển thị đầy đủ chi tiết kỹ thuật
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi xóa tệp tin trên Cloudflare R2 hoặc dọn liên kết CSDL.',
        details: err?.stack || String(err),
      });
    }
  },

  /**
   * POST /api/admin/stamp-pdf
   * Đóng dấu Watermark chéo (Lớp 2 - pdf-lib) lên file PDF đọc thử trước khi lưu lên R2
   */
  async stampPdfWatermark(req: Request, res: Response): Promise<void> {
    try {
      const { pdfBase64, watermarkText } = req.body;
      if (!pdfBase64) {
        res.status(400).json({
          ok: false,
          error: 'Vui lòng gửi kèm nội dung file PDF (pdfBase64) để đóng dấu Watermark.',
        });
        return;
      }

      const rawBase64 = String(pdfBase64).replace(/^data:application\/pdf;base64,/, '');
      const inputBytes = Uint8Array.from(Buffer.from(rawBase64, 'base64'));
      const stampedBytes = await stampPdfBufferWithWatermark(
        inputBytes,
        watermarkText || 'TAI LIEU DOC THU HUY TUTOR - HUYTUTOR.EDU.VN'
      );

      res.json({
        ok: true,
        stampedPdfBase64: Buffer.from(stampedBytes).toString('base64'),
        message: 'Đã đóng dấu Watermark bảo vệ bản quyền vào từng trang PDF thành công.',
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi đóng dấu Watermark PDF.',
      });
    }
  },

  /**
   * POST /api/admin/orders/:orderCode/resync-form
   * Cho phép Admin bắn lại 14 entry của đơn hàng vào Google Form nội bộ
   */
  async resyncOrderToGoogleForm(req: Request, res: Response): Promise<void> {
    try {
      const orderCode = String(req.params.orderCode || '');
      const order = await dbService.getOrderByCode(orderCode);
      if (!order) {
        res.status(404).json({
          ok: false,
          error: `Không tìm thấy đơn hàng mã "${orderCode}".`,
        });
        return;
      }

      const syncResult = await submitOrderToGoogleForm(order);
      res.json({
        ok: true,
        syncResult,
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi đồng bộ lại Google Form.',
      });
    }
  },

  /**
   * POST /api/admin/orders/:orderCode/manual-payment
   * Cho phép Admin duyệt thanh toán thủ công cho đơn hàng chuyển khoản kiểm tra bằng tay.
   * Thực hiện chính xác quy trình như SePay Webhook:
   * 1. Cập nhật order payment_status = 'paid', paid_at = paidAt (hoặc now), payment_ref_id
   * 2. Tự động cấp quyền sở hữu tài liệu vào Tủ sách cá nhân (my_library) qua grantOrderToUserLibrary()
   * 3. Bắn 14 Entry vào Google Form qua submitOrderToGoogleForm() để gửi email tài liệu qua Gmail
   */
  async manualConfirmPayment(req: Request, res: Response): Promise<void> {
    try {
      const orderCode = String(req.params.orderCode || '').trim().toUpperCase();
      if (!orderCode) {
        res.status(400).json({
          ok: false,
          error: 'Vui lòng cung cấp mã đơn hàng hợp lệ.',
        });
        return;
      }

      const order = await dbService.getOrderByCode(orderCode);
      if (!order) {
        res.status(404).json({
          ok: false,
          error: `Không tìm thấy đơn hàng mã "${orderCode}".`,
        });
        return;
      }

      if (order.payment_status === 'paid') {
        res.status(400).json({
          ok: false,
          error: `Đơn hàng "${orderCode}" đã ở trạng thái đã thanh toán trước đó.`,
        });
        return;
      }

      if (order.payment_status === 'rejected') {
        res.status(400).json({
          ok: false,
          error: `Đơn hàng "${orderCode}" đã bị từ chối. Vui lòng khôi phục về Pending trước khi duyệt thanh toán.`,
        });
        return;
      }

      if (order.payment_status === 'awaiting_quote') {
        res.status(400).json({
          ok: false,
          error: `Đơn hàng "${orderCode}" đang ở trạng thái chờ báo giá thủ công (awaiting_quote). Vui lòng áp giá thủ công trước khi duyệt thanh toán.`,
        });
        return;
      }

      // Xử lý thời gian thanh toán thực tế do admin nhập (datetime-local hoặc ISO)
      let paidAtIso = new Date().toISOString();
      if (req.body?.paidAt) {
        const parsedDate = new Date(req.body.paidAt);
        if (!isNaN(parsedDate.getTime())) {
          paidAtIso = parsedDate.toISOString();
        }
      }

      const paymentRefId =
        (typeof req.body?.paymentRefId === 'string' && req.body.paymentRefId.trim())
          ? req.body.paymentRefId.trim()
          : `MANUAL_ADMIN_${Date.now()}`;

      // 1. Cập nhật trạng thái 'paid' kèm thời gian thanh toán (bảo vệ chuyển trạng thái nguyên tử)
      // (dbService.updateOrderStatus tự động gọi dbService.grantOrderToUserLibrary khi payment_status === 'paid')
      const updatedOrder = await dbService.updateOrderStatus(
        order.order_code,
        {
          payment_status: 'paid',
          payment_ref_id: paymentRefId,
          paid_at: paidAtIso,
        },
        { expectedCurrentStatus: 'pending' }
      );

      if (!updatedOrder) {
        res.status(409).json({
          ok: false,
          error: `Trạng thái đơn hàng ${order.order_code} đã thay đổi bởi một thao tác khác. Vui lòng tải lại danh sách đơn hàng.`,
        });
        return;
      }

      // 2. Bảo đảm cấp quyền vào Tủ sách cá nhân (idempotent)
      try {
        await dbService.grantOrderToUserLibrary(updatedOrder);
      } catch (grantErr: any) {
        console.warn('[adminController.manualConfirmPayment] Cấp quyền thư viện cảnh báo:', grantErr);
      }

      // 3. Tự động bắn 14 Entry vào Google Form nội bộ để kích hoạt gửi Gmail link tài liệu
      let formSyncResult: any = null;
      try {
        formSyncResult = await submitOrderToGoogleForm(updatedOrder);
      } catch (syncErr: any) {
        console.warn('[adminController.manualConfirmPayment] Google Form sync failed:', syncErr?.message);
        formSyncResult = {
          allSuccess: false,
          error: syncErr?.message || 'Lỗi đồng bộ Google Form',
        };
      }

      // 4. Bắn thông báo Telegram đơn hàng đã thanh toán thành công (non-blocking async)
      telegramService.notifyOrderPaid(updatedOrder, {
        gateway: 'manual',
        referenceCode: paymentRefId,
      }).catch((teleErr: any) => {
        console.warn('[adminController.manualConfirmPayment] Telegram notification error:', teleErr?.message || teleErr);
      });

      res.json({
        ok: true,
        message: `Đã duyệt thanh toán thủ công cho đơn hàng ${order.order_code} thành công.`,
        order: updatedOrder,
        googleFormSync: formSyncResult,
      });
    } catch (err: any) {
      console.error('[adminController.manualConfirmPayment] Error:', err);
      // Quy chuẩn GEMINI.md §4: Tuyến đường /admin hiển thị chi tiết lỗi kỹ thuật
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi xử lý duyệt thanh toán thủ công.',
        details: err?.stack || String(err),
      });
    }
  },

  /**
   * POST /api/admin/orders/:orderCode/reject
   * Từ chối đơn hàng đang ở trạng thái pending kèm lý do rõ ràng (3-500 ký tự).
   * Không cấp quyền tủ sách, không gửi Google Form, thông báo Telegram bất đồng bộ.
   */
  async rejectOrder(req: Request, res: Response): Promise<void> {
    try {
      const orderCode = String(req.params.orderCode || '').trim().toUpperCase();
      if (!orderCode) {
        res.status(400).json({
          ok: false,
          error: 'Vui lòng cung cấp mã đơn hàng hợp lệ.',
        });
        return;
      }

      const order = await dbService.getOrderByCode(orderCode);
      if (!order) {
        res.status(404).json({
          ok: false,
          error: `Không tìm thấy đơn hàng mã "${orderCode}".`,
        });
        return;
      }

      if (order.payment_status === 'paid') {
        res.status(400).json({
          ok: false,
          error: `Đơn hàng "${orderCode}" đã thanh toán thành công, không thể từ chối.`,
        });
        return;
      }

      if (order.payment_status === 'rejected') {
        res.status(400).json({
          ok: false,
          error: `Đơn hàng "${orderCode}" đã ở trạng thái từ chối trước đó.`,
        });
        return;
      }

      if (order.payment_status !== 'pending') {
        res.status(400).json({
          ok: false,
          error: `Chỉ có thể từ chối đơn hàng đang ở trạng thái chờ thanh toán (pending). Trạng thái hiện tại: "${order.payment_status}".`,
        });
        return;
      }

      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      if (reason.length < 3 || reason.length > 500) {
        res.status(400).json({
          ok: false,
          error: 'Lý do từ chối đơn hàng bắt buộc phải có độ dài từ 3 đến 500 ký tự.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const adminActor = req.user?.email || 'admin';
      const updatedOrder = await dbService.updateOrderStatus(
        order.order_code,
        {
          payment_status: 'rejected',
          rejected_reason: reason,
          rejected_at: nowIso,
          rejected_by: adminActor,
        },
        { expectedCurrentStatus: 'pending' }
      );

      if (!updatedOrder) {
        res.status(409).json({
          ok: false,
          error: `Trạng thái đơn hàng ${order.order_code} đã thay đổi trước đó. Vui lòng tải lại danh sách đơn hàng.`,
        });
        return;
      }

      telegramService
        .notifyOrderRejected(updatedOrder, reason, adminActor)
        .catch((teleErr: any) => {
          console.warn(
            '[adminController.rejectOrder] Telegram notification error:',
            teleErr?.message || teleErr
          );
        });

      res.json({
        ok: true,
        message: `Đã từ chối đơn hàng ${order.order_code}.`,
        order: updatedOrder,
      });
    } catch (err: any) {
      console.error('[adminController.rejectOrder] Error:', err);
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi xử lý từ chối đơn hàng.',
        details: err?.stack || String(err),
      });
    }
  },

  /**
   * POST /api/admin/orders/:orderCode/reopen
   * Khôi phục đơn hàng từ trạng thái rejected về pending để có thể duyệt lại khi cần.
   */
  async reopenRejectedOrder(req: Request, res: Response): Promise<void> {
    try {
      const orderCode = String(req.params.orderCode || '').trim().toUpperCase();
      if (!orderCode) {
        res.status(400).json({
          ok: false,
          error: 'Vui lòng cung cấp mã đơn hàng hợp lệ.',
        });
        return;
      }

      const order = await dbService.getOrderByCode(orderCode);
      if (!order) {
        res.status(404).json({
          ok: false,
          error: `Không tìm thấy đơn hàng mã "${orderCode}".`,
        });
        return;
      }

      if (order.payment_status !== 'rejected') {
        res.status(400).json({
          ok: false,
          error: 'Chỉ có thể khôi phục đơn hàng đang ở trạng thái từ chối (rejected).',
        });
        return;
      }

      const updatedOrder = await dbService.updateOrderStatus(
        order.order_code,
        {
          payment_status: 'pending',
          rejected_reason: '',
          rejected_at: null,
          rejected_by: '',
          customer_note: stripRejectedTagFromNote(order.customer_note),
        },
        { expectedCurrentStatus: 'rejected' }
      );

      if (!updatedOrder) {
        res.status(409).json({
          ok: false,
          error: `Trạng thái đơn hàng ${order.order_code} đã thay đổi trước đó. Vui lòng tải lại danh sách đơn hàng.`,
        });
        return;
      }

      res.json({
        ok: true,
        message: `Đã khôi phục đơn hàng ${order.order_code} về trạng thái chờ duyệt (pending).`,
        order: updatedOrder,
      });
    } catch (err: any) {
      console.error('[adminController.reopenRejectedOrder] Error:', err);
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi xử lý khôi phục đơn hàng về pending.',
        details: err?.stack || String(err),
      });
    }
  },

  /**
   * POST /api/admin/orders/:orderCode/apply-quote
   * Hướng 2: Admin nhập giá áp thủ công cho đơn hàng đang awaiting_quote -> chuyển sang pending kèm VietQR
   */
  async applyManualQuoteToOrder(req: Request, res: Response): Promise<void> {
    try {
      const orderCode = String(req.params.orderCode || '').trim().toUpperCase();
      if (!orderCode) {
        res.status(400).json({ ok: false, error: 'Vui lòng cung cấp mã đơn hàng hợp lệ.' });
        return;
      }

      const order = await dbService.getOrderByCode(orderCode);
      if (!order) {
        res.status(404).json({ ok: false, error: `Không tìm thấy đơn hàng mã "${orderCode}".` });
        return;
      }

      if (order.payment_status !== 'awaiting_quote') {
        res.status(400).json({
          ok: false,
          error: `Chỉ áp giá thủ công cho đơn hàng đang chờ báo giá (awaiting_quote). Trạng thái hiện tại: ${order.payment_status}.`,
        });
        return;
      }

      const rawAmount = Number(req.body?.quotedAmount);
      if (!Number.isFinite(rawAmount) || rawAmount < 0) {
        res.status(400).json({
          ok: false,
          error: 'Số tiền báo giá áp dụng phải là số hợp lệ >= 0.',
        });
        return;
      }

      const quotedAmount = rawAmount;
      const quoteNote = typeof req.body?.quoteNote === 'string' ? req.body.quoteNote.trim().slice(0, 500) : '';
      const adminActor = req.user?.email || 'admin';
      const nowIso = new Date().toISOString();

      const updatedOrder = await dbService.updateOrderStatus(
        order.order_code,
        {
          payment_status: 'pending',
          subtotal_amount: quotedAmount,
          discount_amount: 0,
          total_amount: quotedAmount,
          final_amount: quotedAmount,
          quoted_by: adminActor,
          quoted_at: nowIso,
          quote_note: quoteNote,
        },
        { expectedCurrentStatus: 'awaiting_quote' }
      );

      if (!updatedOrder) {
        res.status(409).json({
          ok: false,
          error: `Trạng thái đơn hàng ${order.order_code} đã thay đổi trước đó.`,
        });
        return;
      }

      const paymentInstruction = buildPaymentInstruction(updatedOrder);

      res.json({
        ok: true,
        message: `Đã áp báo giá ${quotedAmount.toLocaleString('vi-VN')}đ cho đơn ${order.order_code} và chuyển sang trạng thái chờ thanh toán VietQR.`,
        order: updatedOrder,
        paymentInstruction,
      });
    } catch (err: any) {
      console.error('[adminController.applyManualQuoteToOrder] Error:', err);
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi áp giá thủ công cho đơn hàng.',
        details: err?.stack || String(err),
      });
    }
  },

  /**
   * GET /api/admin/users
   * Lấy danh sách toàn bộ tài khoản người dùng & số phiên đăng nhập đang hoạt động
   */
  async getUsers(_req: Request, res: Response): Promise<void> {
    try {
      const [users, sessionCountMap, libraryOwnershipMap, allProducts] = await Promise.all([
        dbService.getAllUsers(),
        dbService.getActiveSessionCountMap(),
        dbService.getUserLibraryOwnershipMap(),
        dbService.getProducts({ includeInactive: true }),
      ]);

      const bySlug = new Map<string, (typeof allProducts)[number]>();
      const byId = new Map<string, (typeof allProducts)[number]>();
      const byTitle = new Map<string, (typeof allProducts)[number]>();
      for (const prod of allProducts) {
        if (prod.slug) bySlug.set(String(prod.slug).toLowerCase().trim(), prod);
        if (prod.id) byId.set(String(prod.id).toLowerCase().trim(), prod);
        if (prod.title) byTitle.set(String(prod.title).toLowerCase().trim(), prod);
      }

      const enrichedUsers = users.map((u) => {
        const rawItems = libraryOwnershipMap.get(u.id) || [];
        const seenKeys = new Set<string>();
        const purchasedDocuments: Array<{
          productId: string;
          productSlug: string;
          productTitle: string;
          formatCode: string;
        }> = [];

        for (const item of rawItems) {
          const cleanSlug = String(item.product_slug || '').toLowerCase().trim();
          const cleanTitle = String(item.product_title || '').toLowerCase().trim();
          const matchedProd =
            (cleanSlug ? bySlug.get(cleanSlug) || byId.get(cleanSlug) : undefined) ||
            (cleanTitle ? byTitle.get(cleanTitle) : undefined);

          const productId = matchedProd?.id || item.product_slug || '';
          const productSlug = matchedProd?.slug || item.product_slug || '';
          const productTitle = matchedProd?.title || item.product_title || item.product_slug || '';
          const formatCode = item.format_code || '';
          const dedupeKey = `${productId.toLowerCase()}::${formatCode.toLowerCase()}`;

          if (seenKeys.has(dedupeKey)) continue;
          seenKeys.add(dedupeKey);

          purchasedDocuments.push({
            productId,
            productSlug,
            productTitle,
            formatCode,
          });
        }

        return {
          ...toPublicUserProfile(u),
          activeSessions: sessionCountMap.get(u.id) || 0,
          purchasedDocumentsCount: rawItems.length,
          purchasedDocuments,
        };
      });

      res.json({
        ok: true,
        users: enrichedUsers,
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi tải danh sách thành viên.',
      });
    }
  },

  /**
   * PUT /api/admin/users/:id/role
   * Cập nhật quyền hạn ('user' | 'admin') hoặc trạng thái hoạt động (is_active)
   */
  async updateUserRoleAndStatus(req: Request, res: Response): Promise<void> {
    try {
      const userId = String(req.params.id || '');
      const { role, isActive } = req.body;

      const updates: Record<string, any> = {};
      if (role) {
        const rUpper = String(role).toUpperCase();
        if (rUpper === 'ADMIN' || rUpper === 'SUBADMIN' || rUpper === 'USER') {
          updates.role = rUpper;
        }
      }
      if (typeof isActive === 'boolean') {
        updates.is_active = isActive;
      }

      const updated = await dbService.updateUser(userId, updates);
      if (!updated) {
        res.status(404).json({
          ok: false,
          error: 'Không tìm thấy tài khoản người dùng.',
        });
        return;
      }

      if (updates.is_active === false) {
        await dbService.revokeAllUserSessions(userId);
      }

      res.json({
        ok: true,
        user: toPublicUserProfile(updated),
        message: 'Đã cập nhật phân quyền và trạng thái tài khoản.',
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi cập nhật quyền tài khoản.',
      });
    }
  },

  /**
   * DELETE /api/admin/users/:id/sessions
   * Thu hồi toàn bộ phiên đăng nhập của một người dùng bất kỳ
   */
  async revokeUserSessions(req: Request, res: Response): Promise<void> {
    try {
      const userId = String(req.params.id || '');
      const revokedCount = await dbService.revokeAllUserSessions(userId);
      res.json({
        ok: true,
        revokedCount,
        message: `Đã thu hồi ${revokedCount} phiên đăng nhập của thành viên.`,
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi thu hồi phiên đăng nhập.',
      });
    }
  },

  /**
   * GET /api/admin/users/:id/library
   * Lấy danh sách chi tiết các tài liệu đã mua trong Tủ sách của một thành viên
   */
  async getUserLibrary(req: Request, res: Response): Promise<void> {
    try {
      const userId = String(req.params.id || '').trim();
      if (!userId) {
        res.status(400).json({
          ok: false,
          success: false,
          error: 'Thiếu ID người dùng (userId).',
        });
        return;
      }

      const user = await dbService.getUserById(userId);
      if (!user) {
        res.status(404).json({
          ok: false,
          success: false,
          error: `Không tìm thấy tài khoản người dùng với ID: ${userId}`,
        });
        return;
      }

      const [libraryItems, allProducts, userOrders] = await Promise.all([
        dbService.getUserLibrary(userId),
        dbService.getProducts({ includeInactive: true }),
        dbService.getUserOrders(userId, user.email),
      ]);

      const enrichedItems = libraryItems.map((item) => {
        const cleanSlug = String(item.product_slug || '').toLowerCase().trim();
        const matchedProd = allProducts.find(
          (p) =>
            (p.slug && String(p.slug).toLowerCase().trim() === cleanSlug) ||
            (p.id && String(p.id).toLowerCase().trim() === cleanSlug) ||
            p.title === item.product_title
        );
        const matchedFormat = matchedProd?.formats?.find(
          (f: any) => f.format_code === item.format_code
        );
        const resolvedDriveUrl = item.access_drive_url || matchedFormat?.drive_url || '';
        const fallbackPrice = Number(matchedFormat?.price || 0);

        let paidAmount = fallbackPrice;
        const matchedOrder = userOrders.find(
          (o) =>
            o.payment_status === 'paid' &&
            ((item.order_code && o.order_code === item.order_code) ||
              (item.order_id && o.id === item.order_id) ||
              (Array.isArray(o.items) &&
                o.items.some(
                  (it) =>
                    ((it.product_id || '').toLowerCase().trim() === cleanSlug ||
                      (it.product_title || '').trim() === (item.product_title || '').trim()) &&
                    it.format_code === item.format_code
                )))
        );

        if (matchedOrder && Array.isArray(matchedOrder.items)) {
          const orderItem = matchedOrder.items.find(
            (it) =>
              ((it.product_id || '').toLowerCase().trim() === cleanSlug ||
                (it.product_title || '').trim() === (item.product_title || '').trim()) &&
              it.format_code === item.format_code
          );
          const baseItemPrice = orderItem ? Number(orderItem.unit_price) : fallbackPrice;

          const actualOrderPaid =
            typeof matchedOrder.final_amount === 'number'
              ? matchedOrder.final_amount
              : typeof matchedOrder.total_amount === 'number'
              ? matchedOrder.total_amount
              : -1;

          if (matchedOrder.items.length === 1 && actualOrderPaid >= 0) {
            paidAmount = actualOrderPaid;
          } else {
            let discountRate = 0;
            const subtotal = Number(matchedOrder.subtotal_amount || 0);
            const totalPaid = actualOrderPaid >= 0 ? actualOrderPaid : Number(matchedOrder.total_amount || 0);
            const discountAmt =
              typeof matchedOrder.discount_amount === 'number' && matchedOrder.discount_amount > 0
                ? matchedOrder.discount_amount
                : subtotal > totalPaid && totalPaid > 0
                ? subtotal - totalPaid
                : 0;

            if (discountAmt > 0 && subtotal > 0) {
              discountRate = discountAmt / subtotal;
            } else if (
              typeof matchedOrder.discount_percent === 'number' &&
              matchedOrder.discount_percent > 0
            ) {
              discountRate = matchedOrder.discount_percent / 100;
            }
            paidAmount = Math.max(0, Math.round(baseItemPrice * (1 - discountRate)));
          }
        }

        return {
          id: item.id,
          user_id: item.user_id,
          order_id: item.order_id,
          title: item.product_title,
          product_title: item.product_title,
          product_slug: item.product_slug,
          format: item.format_code,
          format_code: item.format_code,
          thumbnail_url: matchedProd?.thumbnail_url || '',
          access_drive_url: resolvedDriveUrl,
          order_code: item.order_code || matchedOrder?.order_code || '',
          final_price: paidAmount,
          paid_amount: paidAmount,
          activated_at: item.granted_at,
          granted_at: item.granted_at,
          download_count: Number(item.download_count || 0),
          is_active: item.is_active !== false,
          watermarked_pdf_url: item.watermarked_pdf_url || '',
        };
      });

      const totalDocuments = enrichedItems.length;
      const totalSpent = enrichedItems.reduce((sum, it) => sum + (it.final_price || 0), 0);
      const distinctOrderCodes = new Set(
        enrichedItems.map((it) => it.order_code).filter(Boolean)
      );
      const totalOrders = distinctOrderCodes.size;

      res.json({
        ok: true,
        success: true,
        data: {
          items: enrichedItems,
          summary: {
            totalDocuments,
            totalSpent,
            totalOrders,
          },
        },
        items: enrichedItems,
        summary: {
          totalDocuments,
          totalSpent,
          totalOrders,
        },
      });
    } catch (err: any) {
      console.error('[adminController] Error fetching user library:', err);
      res.status(500).json({
        ok: false,
        success: false,
        error: err?.message || 'Lỗi hệ thống khi tải danh sách tài liệu người dùng.',
        detail: String(err),
        stack: err?.stack,
      });
    }
  },

  /**
   * GET /api/admin/configs
   * Lấy cấu hình hệ thống (mạng xã hội Footer, liên kết chính sách...)
   */
  async getSiteConfigs(_req: Request, res: Response): Promise<void> {
    try {
      const configs = await dbService.getSiteConfigs();
      res.json({
        ok: true,
        configs,
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi tải cấu hình hệ thống.',
      });
    }
  },

  /**
   * PUT /api/admin/configs/:key
   * Cập nhật một mục cấu hình trong bảng site_configs
   */
  async updateSiteConfig(req: Request, res: Response): Promise<void> {
    try {
      const key = String(req.params.key || '');
      let { value } = req.body;
      if (!key) {
        res.status(400).json({ ok: false, error: 'Khóa cấu hình (key) không được để trống.' });
        return;
      }
      if (key === 'flashcard_pricing_engine_config') {
        const normalized = normalizePricingConfig(value);
        const validation = validateFlashcardPricingConfig(normalized);
        if (!validation.valid) {
          res.status(400).json({
            ok: false,
            error: `Cấu hình bảng giá Flashcard không hợp lệ: ${validation.errors.join(' | ')}`,
            validationErrors: validation.errors,
          });
          return;
        }
        value = normalized;
      }
      const updatedValue = await dbService.updateSiteConfig(key, value);
      res.json({
        ok: true,
        key,
        value: updatedValue,
        message: `Đã cập nhật cấu hình "${key}" thành công.`,
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi cập nhật cấu hình.',
      });
    }
  },

  /**
   * GET /api/admin/block-previews/:type
   * Phuc vu anh minh hoa khoi dong co bao ve phan quyen Admin.
   * Tuyet doi khong de public: Yeu cau adminAuthMiddleware xac thuc phien role === 'admin'.
   */
  async getBlockPreviewImage(req: Request, res: Response): Promise<void> {
    try {
      const rawType = String(req.params.type || '').trim();
      const safeType = path.basename(rawType).replace(/[^a-zA-Z0-9_-]/g, '');
      if (!safeType) {
        res.status(400).json({ ok: false, error: 'Loại khối không hợp lệ.' });
        return;
      }

      let basePath = path.resolve(__dirname, '..', '..', 'assets', 'block-previews');
      if (!fs.existsSync(basePath)) {
        basePath = path.resolve(process.cwd(), 'assets', 'block-previews');
      }
      const filePath = path.join(basePath, safeType + '.png');

      if (!fs.existsSync(filePath)) {
        // Fallback xử lý riêng cho khối custom_html khi chưa có file ảnh tĩnh PNG
        if (safeType === 'custom_html') {
          const svgFallback = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="220" viewBox="0 0 400 220" fill="none">
            <rect width="400" height="220" rx="6" fill="#18181b"/>
            <rect x="0" y="0" width="400" height="32" rx="6" fill="#27272a"/>
            <circle cx="20" cy="16" r="5" fill="#ef4444"/>
            <circle cx="36" cy="16" r="5" fill="#f59e0b"/>
            <circle cx="52" cy="16" r="5" fill="#10b981"/>
            <text x="75" y="20" fill="#a1a1aa" font-family="monospace" font-size="11">custom_html_block.html</text>
            <rect x="300" y="8" width="90" height="18" rx="3" fill="#e60049"/>
            <text x="312" y="21" fill="#ffffff" font-family="sans-serif" font-size="9" font-weight="bold">CUSTOM HTML</text>
            <text x="25" y="60" fill="#38bdf8" font-family="monospace" font-size="12">&lt;div <tspan fill="#f43f5e">class</tspan>=<tspan fill="#fef08a">"huytutor-custom-section"</tspan>&gt;</text>
            <text x="45" y="85" fill="#4ade80" font-family="monospace" font-size="12">&lt;h2&gt;<tspan fill="#f4f4f5">Nội dung HTML &amp; CSS Tùy biến</tspan>&lt;/h2&gt;</text>
            <text x="45" y="110" fill="#cbd5e1" font-family="monospace" font-size="12">&lt;p&gt;<tspan fill="#94a3b8">Cô lập Shadow DOM tuyệt đối, không tràn CSS...</tspan>&lt;/p&gt;</text>
            <text x="45" y="135" fill="#fbbf24" font-family="monospace" font-size="12">&lt;img <tspan fill="#f43f5e">src</tspan>=<tspan fill="#fef08a">"/media/..."</tspan> /&gt;</text>
            <text x="25" y="160" fill="#38bdf8" font-family="monospace" font-size="12">&lt;/div&gt;</text>
            <rect x="25" y="180" width="350" height="24" rx="4" fill="#3f3f46" stroke="#52525b" stroke-dasharray="3 3"/>
            <text x="80" y="196" fill="#e4e4e7" font-family="sans-serif" font-size="10">⚡ Hỗ trợ Boxed / Full-width &amp; Thư viện Media R2</text>
          </svg>`;

          res.setHeader('Content-Type', 'image/svg+xml');
          res.setHeader('Cache-Control', 'public, max-age=86400');
          res.send(svgFallback);
          return;
        }

        res.status(404).json({ ok: false, error: 'Không tìm thấy ảnh minh họa cho khối này.' });
        return;
      }

      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'private, no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');

      const stream = fs.createReadStream(filePath);
      stream.pipe(res);
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi đọc ảnh minh họa khối.',
      });
    }
  },

  /**
   * GET /api/admin/flashcard-decks
   * Lấy danh sách các bộ thẻ Flashcard (decks) để liên kết với sản phẩm Shop
   */
  async getFlashcardDecks(_req: Request, res: Response): Promise<void> {
    try {
      if (!isSupabaseConfigured || !supabaseAdmin) {
        res.json({ ok: true, decks: [] });
        return;
      }
      const { data, error } = await supabaseAdmin
        .from('decks')
        .select('id, title, description, level, created_at')
        .order('title', { ascending: true });

      if (error) {
        res.status(500).json({
          ok: false,
          error: error.message || 'Lỗi truy vấn danh sách Flashcard Decks từ Supabase.',
        });
        return;
      }
      res.json({ ok: true, decks: data || [] });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi lấy danh sách Flashcard Decks.',
      });
    }
  },

  /**
   * POST /api/admin/telegram/test
   * Gửi tin nhắn kiểm thử kết nối Bot Telegram từ Admin CMS
   * Quy chuẩn GEMINI.md §4: Tuyến đường /admin hiển thị chi tiết lỗi kỹ thuật khi thất bại
   */
  async testTelegramNotification(req: Request, res: Response): Promise<void> {
    try {
      const { chat_id, bot_token } = req.body || {};
      const result = await telegramService.sendTestMessage({
        chat_id: chat_id ? String(chat_id).trim() : undefined,
        bot_token: bot_token ? String(bot_token).trim() : undefined,
      });

      if (!result.ok) {
        res.status(400).json({
          ok: false,
          error: result.error || 'Gửi tin nhắn kiểm thử Telegram thất bại.',
          details: result.details,
        });
        return;
      }

      res.json({
        ok: true,
        message: result.message || 'Đã gửi tin nhắn kiểm thử Telegram thành công!',
        messageId: result.messageId,
        details: result.details,
      });
    } catch (err: any) {
      console.error('[adminController.testTelegramNotification] Error:', err);
      // Quy chuẩn GEMINI.md §4: Tuyến đường /admin hiển thị chi tiết lỗi kỹ thuật
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi kiểm thử thông báo Telegram.',
        details: err?.stack || String(err),
      });
    }
  },

  // ====================================================================
  // QUẢN TRỊ TRANG TIỆN ÍCH & TÙY BIẾN THỐNG NHẤT (CUSTOM PAGES CRUD)
  // ====================================================================

  /**
   * GET /api/admin/pages
   * Lấy toàn bộ trang tiện ích & tùy biến (bao gồm trang đang ẩn)
   */
  async getCustomPages(_req: Request, res: Response): Promise<void> {
    try {
      const pages = await dbService.getCustomPages({ includeInactive: true });
      res.json({
        ok: true,
        pages,
      });
    } catch (err: any) {
      console.error('[adminController.getCustomPages] Error:', err);
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi tải danh sách trang tiện ích.',
        details: err?.stack || String(err),
      });
    }
  },

  /**
   * POST /api/admin/pages
   * Tạo mới một trang tùy biến theo khối
   */
  async createCustomPage(req: Request, res: Response): Promise<void> {
    try {
      const page = await dbService.createCustomPage(req.body || {});
      res.status(201).json({
        ok: true,
        page,
        message: `Đã tạo trang "${page.title}" (/${page.slug}) thành công!`,
      });
    } catch (err: any) {
      if (err instanceof CustomPageValidationError) {
        res.status(err.statusCode).json({
          ok: false,
          error: err.message,
        });
        return;
      }
      console.error('[adminController.createCustomPage] Error:', err);
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi tạo trang tùy biến mới.',
        details: err?.stack || String(err),
      });
    }
  },

  /**
   * PUT /api/admin/pages/:id
   * Cập nhật thông tin, slug, aliases, trạng thái và danh sách blocks của trang
   */
  async updateCustomPage(req: Request, res: Response): Promise<void> {
    try {
      const id = String(req.params.id || '');
      const page = await dbService.updateCustomPage(id, req.body || {});
      res.json({
        ok: true,
        page,
        message: `Đã lưu trang "${page.title}" (/${page.slug}) thành công!`,
      });
    } catch (err: any) {
      if (err instanceof CustomPageValidationError) {
        res.status(err.statusCode).json({
          ok: false,
          error: err.message,
        });
        return;
      }
      console.error('[adminController.updateCustomPage] Error:', err);
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi cập nhật trang tùy biến.',
        details: err?.stack || String(err),
      });
    }
  },

  /**
   * DELETE /api/admin/pages/:id
   * Xóa trang khỏi CSDL và dọn dẹp an toàn các file R2 mồ côi không còn tham chiếu ở trang/sản phẩm khác
   */
  async deleteCustomPage(req: Request, res: Response): Promise<void> {
    try {
      const id = String(req.params.id || '');
      const deletedPage = await dbService.deleteCustomPage(id);
      if (!deletedPage) {
        res.status(404).json({
          ok: false,
          error: 'Không tìm thấy trang cần xóa.',
        });
        return;
      }

      const r2Domain = process.env.R2_DOMAIN || '';
      const candidateUrls = extractR2UrlsFromBlocks(deletedPage.blocks, r2Domain);
      const candidateKeys = Array.from(
        new Set(
          candidateUrls
            .map((u) => normalizeR2ComparableKey(u, r2Domain))
            .filter(Boolean)
        )
      );
      const deletedR2Urls: string[] = [];

      if (candidateKeys.length > 0) {
        const remainingUsages = await findMediaUsagesInSystem(candidateKeys);
        for (const targetKey of candidateKeys) {
          const stillUsed = remainingUsages.some(
            (u) => normalizeR2ComparableKey(u.key, r2Domain) === targetKey
          );
          if (!stillUsed) {
            try {
              const delRes = await deleteR2Object(targetKey);
              if (delRes.deleted) {
                deletedR2Urls.push(targetKey);
              }
            } catch {
              // Bỏ qua lỗi xóa file lẻ trên R2
            }
          }
        }
      }

      res.json({
        ok: true,
        deletedId: deletedPage.id,
        deletedR2Urls,
        message: `Đã xóa trang "${deletedPage.title}" thành công.${
          deletedR2Urls.length > 0
            ? ` Đã dọn ${deletedR2Urls.length} tệp R2 không còn sử dụng.`
            : ''
        }`,
      });
    } catch (err: any) {
      console.error('[adminController.deleteCustomPage] Error:', err);
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi xóa trang tùy biến.',
        details: err?.stack || String(err),
      });
    }
  },
};
