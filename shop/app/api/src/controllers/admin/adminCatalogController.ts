import { Request, Response } from 'express';
import { dbService } from '../../services/dbService';
import { deleteR2Object } from '../../services/r2Service';
import { isSupabaseConfigured, supabaseAdmin } from '../../config/supabase';

export const adminCatalogController = {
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
      const slugParam = typeof req.params.slug === 'string' ? req.params.slug : undefined;
      const payload = {
        ...req.body,
        slug: req.body?.slug || slugParam,
      };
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
   * GET /api/admin/menus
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

  /**
   * PUT /api/admin/menus
   * Cập nhật danh sách Menu điều hướng động
   */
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
};
