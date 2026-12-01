import { Request, Response } from 'express';
import { dbService, SeedProduct } from '../services/dbService';
import {
  LEGACY_UTILITY_CONFIG_KEYS,
  MIGRATION_MARKER_KEY,
} from '../services/customPageMigrationService';
import { exchangeRateService } from '../services/exchangeRateService';

/**
 * Loại bỏ hoàn toàn đường link Google Drive (drive_url) khỏi payload trả về cho khách xem web công khai
 * để bảo vệ tài sản số và ngăn ngừa việc đào link tải lậu.
 */
function sanitizeProductForPublic(product: SeedProduct): any {
  if (!product) return product;
  return {
    ...product,
    formats: Array.isArray(product.formats)
      ? product.formats.map(({ drive_url, ...fmt }) => fmt)
      : [],
  };
}

/**
 * Loại bỏ các thông tin bảo mật (như Telegram bot_token) khỏi siteConfigs
 * trước khi gửi trả về cho khách xem web công khai.
 */
function sanitizeSiteConfigsForPublic(configs: any): any {
  if (!configs) return configs;
  const sanitized = { ...configs };
  delete sanitized[MIGRATION_MARKER_KEY];
  for (const legacyKey of LEGACY_UTILITY_CONFIG_KEYS) {
    delete sanitized[legacyKey];
  }
  if (sanitized.telegram_notifications) {
    sanitized.telegram_notifications = {
      ...sanitized.telegram_notifications,
      bot_token: '', // Bảo mật: không bao giờ để lộ bot token ra web client công khai
    };
  }
  return sanitized;
}

export const catalogController = {
  /**
   * GET /api/catalog/init
   * Trả về toàn bộ dữ liệu khởi tạo cho Frontend (Menu, Danh mục, Quy tắc Combo,
   * Danh sách sản phẩm kèm 5 định dạng giá, và vùng IP khách hàng).
   * Đảm bảo 100% luồng dữ liệu Database đi qua Backend.
   */
  async getInitData(req: Request, res: Response): Promise<void> {
    try {
      await dbService.ensureCustomPagesMigrated();
      const [menus, categories, comboRules, rawProducts, siteConfigs, customPages] =
        await Promise.all([
          dbService.getMenus(false),
          dbService.getCategories(),
          dbService.getComboRules(),
          dbService.getProducts({ includeInactive: false }),
          dbService.getSiteConfigs(),
          dbService.getCustomPages({ includeInactive: false }),
        ]);

      const products = rawProducts.map(sanitizeProductForPublic);

      res.json({
        ok: true,
        menus,
        categories,
        comboRules,
        products,
        customPages,
        siteConfigs: sanitizeSiteConfigsForPublic(siteConfigs),
        clientRegion: {
          country: req.clientCountry || 'VN',
          isVietnam: req.isVietnam !== false,
          allowedGateways: req.allowedGateways || (req.clientCountry === 'VN' ? ['sepay'] : ['sepay', 'paypal']),
          defaultGateway: 'sepay',
          usdExchangeRate: (await exchangeRateService.getExchangeRateInfo()).effectiveRate,
          usdLiveRate: (await exchangeRateService.getExchangeRateInfo()).liveRate,
        },
        mediaDomain: process.env.R2_DOMAIN ? process.env.R2_DOMAIN : '',
      });
    } catch (err: any) {
      console.error('[catalogController.getInitData] Error:', err);
      res.status(500).json({
        ok: false,
        error: 'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.',
      });
    }
  },

  /**
   * GET /api/catalog/footer
   * Trả về cấu hình Footer động (footer_brand, footer_info_sections, footer_policy_links, footer_social_links)
   * phục vụ đồng bộ trực tiếp cho các phân hệ trong hệ sinh thái.
   */
  async getFooterConfig(_req: Request, res: Response): Promise<void> {
    try {
      const siteConfigs = await dbService.getSiteConfigs();
      const sanitized = sanitizeSiteConfigsForPublic(siteConfigs) || {};

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ok: true,
        footer: {
          footer_brand: sanitized.footer_brand || null,
          footer_info_sections: Array.isArray(sanitized.footer_info_sections)
            ? sanitized.footer_info_sections
            : [],
          footer_policy_links: Array.isArray(sanitized.footer_policy_links)
            ? sanitized.footer_policy_links
            : [],
          footer_social_links: Array.isArray(sanitized.footer_social_links)
            ? sanitized.footer_social_links
            : [],
        },
      });
    } catch (err: any) {
      console.error('[catalogController.getFooterConfig] Error:', err);
      res.status(500).json({
        ok: false,
        error: 'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.',
      });
    }
  },

  /**
   * GET /api/pages
   * Trả về danh sách các trang tiện ích & tùy biến đang kích hoạt (public)
   */
  async getPages(_req: Request, res: Response): Promise<void> {
    try {
      const pages = await dbService.getCustomPages({ includeInactive: false });
      res.json({
        ok: true,
        pages,
      });
    } catch (err: any) {
      console.error('[catalogController.getPages] Error:', err);
      res.status(500).json({
        ok: false,
        error: 'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.',
      });
    }
  },

  /**
   * GET /api/pages/:slug
   * Tra cứu động trang tiện ích/tùy biến theo slug hoặc aliases (chỉ trang active)
   */
  async getPageBySlug(req: Request, res: Response): Promise<void> {
    try {
      const slug = String(req.params.slug || '');
      const page = await dbService.getCustomPageBySlug(slug, { includeInactive: false });
      if (!page) {
        res.status(404).json({
          ok: false,
          error: 'Không tìm thấy trang.',
        });
        return;
      }

      res.json({
        ok: true,
        page,
      });
    } catch (err: any) {
      console.error('[catalogController.getPageBySlug] Error:', err);
      res.status(500).json({
        ok: false,
        error: 'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.',
      });
    }
  },

  /**
   * GET /api/catalog/products
   */
  async getProducts(req: Request, res: Response): Promise<void> {
    try {
      const categorySlug = typeof req.query.category === 'string' ? req.query.category : undefined;
      const search = typeof req.query.search === 'string' ? req.query.search : undefined;
      const rawProducts = await dbService.getProducts({
        categorySlug,
        search,
        includeInactive: false,
      });

      const products = rawProducts.map(sanitizeProductForPublic);

      res.json({
        ok: true,
        count: products.length,
        products,
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi truy vấn danh sách sản phẩm.',
      });
    }
  },

  /**
   * GET /api/catalog/products/:slug
   */
  async getProductDetail(req: Request, res: Response): Promise<void> {
    try {
      const slug = String(req.params.slug || '');
      const rawProduct = await dbService.getProductBySlugOrId(slug);
      if (!rawProduct) {
        res.status(404).json({
          ok: false,
          error: `Không tìm thấy sản phẩm với mã/slug "${slug}".`,
        });
        return;
      }

      const allInCat = await dbService.getProducts({
        categorySlug: rawProduct.category_slug,
        includeInactive: false,
      });
      const relatedProducts = allInCat
        .filter((p) => p.slug !== rawProduct.slug)
        .slice(0, 3)
        .map(sanitizeProductForPublic);

      res.json({
        ok: true,
        product: sanitizeProductForPublic(rawProduct),
        relatedProducts,
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi tải chi tiết sản phẩm.',
      });
    }
  },

  /**
   * GET /api/catalog/categories/:slug
   */
  async getCategoryDetail(req: Request, res: Response): Promise<void> {
    try {
      const slug = String(req.params.slug || '');
      const categories = await dbService.getCategories();
      const category = categories.find((c) => c.slug === slug);
      if (!category) {
        res.status(404).json({
          ok: false,
          error: `Không tìm thấy danh mục "${slug}".`,
        });
        return;
      }

      const rawProducts = await dbService.getProducts({
        categorySlug: slug,
        includeInactive: false,
      });

      res.json({
        ok: true,
        category,
        products: rawProducts.map(sanitizeProductForPublic),
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi tải danh mục sản phẩm.',
      });
    }
  },
};
