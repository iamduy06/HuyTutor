import { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { dbService, CustomPageValidationError } from '../../services/dbService';
import { extractR2UrlsFromBlocks } from '../../services/customPageMigrationService';
import { deleteR2Object } from '../../services/r2Service';
import { telegramService } from '../../services/telegramService';
import {
  normalizePricingConfig,
  validateFlashcardPricingConfig,
} from '../../services/flashcardPricingService';
import { adminMediaController } from './adminMediaController';
import type { MediaUsageResolver } from '../../types/dbTypes';

function sanitizeTelegramConfigForAdmin(raw: any): Record<string, any> {
  const cfg = raw && typeof raw === 'object' ? raw : {};
  const dbToken = typeof cfg.bot_token === 'string' ? cfg.bot_token.trim() : '';
  const envToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
  const parsedThread =
    cfg.message_thread_id !== undefined &&
    cfg.message_thread_id !== null &&
    cfg.message_thread_id !== ''
      ? Number(cfg.message_thread_id)
      : NaN;
  const normalizedThreadId =
    Number.isInteger(parsedThread) && parsedThread > 0 ? parsedThread : null;

  return {
    is_active: cfg.is_active !== undefined ? Boolean(cfg.is_active) : true,
    notify_on_order_created:
      cfg.notify_on_order_created !== undefined
        ? Boolean(cfg.notify_on_order_created)
        : true,
    notify_on_order_paid:
      cfg.notify_on_order_paid !== undefined
        ? Boolean(cfg.notify_on_order_paid)
        : true,
    notify_on_order_rejected:
      cfg.notify_on_order_rejected !== undefined
        ? Boolean(cfg.notify_on_order_rejected)
        : true,
    chat_id: typeof cfg.chat_id === 'string' ? cfg.chat_id.trim() : '',
    message_thread_id: normalizedThreadId,
    bot_token: '',
    has_bot_token: Boolean(dbToken || envToken),
    bot_token_preview: dbToken
      ? `${dbToken.slice(0, 8)}...`
      : envToken
      ? 'ENV'
      : '',
  };
}

function createWithUsageResolver(resolver?: MediaUsageResolver) {
  return {
    /**
     * GET /api/admin/configs
     * Lấy cấu hình hệ thống (mạng xã hội Footer, liên kết chính sách...)
     */
    async getSiteConfigs(_req: Request, res: Response): Promise<void> {
      try {
        const configs = await dbService.getSiteConfigs();
        const safeConfigs = configs
          ? {
              ...configs,
              ...(configs.telegram_notifications
                ? {
                    telegram_notifications: sanitizeTelegramConfigForAdmin(
                      configs.telegram_notifications
                    ),
                  }
                : {}),
            }
          : configs;
        res.json({
          ok: true,
          configs: safeConfigs,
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
        if (key === 'telegram_notifications' && value && typeof value === 'object') {
          const existingConfigs = await dbService.getSiteConfigs();
          const existing = (existingConfigs?.telegram_notifications || {}) as Record<string, any>;
          const incomingToken =
            typeof value.bot_token === 'string' ? value.bot_token.trim() : '';
          const shouldClearToken = value.clear_bot_token === true;
          const preservedToken =
            typeof existing.bot_token === 'string' ? existing.bot_token.trim() : '';
          const nextToken = shouldClearToken
            ? ''
            : incomingToken || preservedToken;

          const rawThread = value.message_thread_id;
          const parsedThread =
            rawThread !== undefined && rawThread !== null && String(rawThread).trim() !== ''
              ? Number(String(rawThread).trim())
              : NaN;
          const nextThreadId =
            Number.isInteger(parsedThread) && parsedThread > 0 ? parsedThread : null;

          value = {
            is_active:
              value.is_active !== undefined ? Boolean(value.is_active) : Boolean(existing.is_active ?? true),
            notify_on_order_created:
              value.notify_on_order_created !== undefined
                ? Boolean(value.notify_on_order_created)
                : Boolean(existing.notify_on_order_created ?? true),
            notify_on_order_paid:
              value.notify_on_order_paid !== undefined
                ? Boolean(value.notify_on_order_paid)
                : Boolean(existing.notify_on_order_paid ?? true),
            notify_on_order_rejected:
              value.notify_on_order_rejected !== undefined
                ? Boolean(value.notify_on_order_rejected)
                : Boolean(existing.notify_on_order_rejected ?? true),
            chat_id:
              typeof value.chat_id === 'string'
                ? value.chat_id.trim()
                : typeof existing.chat_id === 'string'
                ? existing.chat_id.trim()
                : '',
            message_thread_id: nextThreadId,
            bot_token: nextToken,
          };
        }
        const updatedValue = await dbService.updateSiteConfig(key, value);
        const responseValue =
          key === 'telegram_notifications'
            ? sanitizeTelegramConfigForAdmin(updatedValue)
            : updatedValue;
        res.json({
          ok: true,
          key,
          value: responseValue,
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

        let basePath = path.resolve(__dirname, '..', '..', '..', 'assets', 'block-previews');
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
     * POST /api/admin/telegram/test
     * Gửi tin nhắn kiểm thử kết nối Bot Telegram từ Admin CMS
     */
    async testTelegramNotification(req: Request, res: Response): Promise<void> {
      try {
        const { chat_id, bot_token, message_thread_id } = req.body || {};
        const hasThreadKey =
          req.body && Object.prototype.hasOwnProperty.call(req.body, 'message_thread_id');
        const parsedThread =
          message_thread_id !== undefined &&
          message_thread_id !== null &&
          String(message_thread_id).trim() !== ''
            ? Number(String(message_thread_id).trim())
            : NaN;
        const result = await telegramService.sendTestMessage({
          chat_id: chat_id ? String(chat_id).trim() : undefined,
          bot_token: bot_token ? String(bot_token).trim() : undefined,
          ...(hasThreadKey
            ? {
                message_thread_id:
                  Number.isInteger(parsedThread) && parsedThread > 0
                    ? parsedThread
                    : null,
              }
            : {}),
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
        res.status(500).json({
          ok: false,
          error: err?.message || 'Lỗi kiểm thử thông báo Telegram.',
          details: err?.stack || String(err),
        });
      }
    },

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
              .map((u) => adminMediaController.normalizeR2ComparableKey(u, r2Domain))
              .filter(Boolean)
          )
        );
        const deletedR2Urls: string[] = [];

        if (candidateKeys.length > 0) {
          const remainingUsages = await adminMediaController.findMediaUsagesInSystem(
            candidateKeys,
            resolver
          );
          for (const targetKey of candidateKeys) {
            const stillUsed = remainingUsages.some(
              (u) => adminMediaController.normalizeR2ComparableKey(u.key, r2Domain) === targetKey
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
}

export const adminConfigController = {
  createWithUsageResolver,
};
