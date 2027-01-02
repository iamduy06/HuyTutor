import { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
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
} from '../../services/r2Service';
import { isSupabaseConfigured, supabaseAdmin } from '../../config/supabase';
import { mediaCleanupService } from '../../services/mediaCleanupService';
import type { CleanupReport } from '../../services/mediaCleanupService';
import type { MediaUsage, MediaUsageResolver } from '../../types/dbTypes';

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

async function findMediaUsagesInSystem(
  keys: string[],
  resolver?: MediaUsageResolver
): Promise<MediaUsage[]> {
  if (!Array.isArray(keys) || keys.length === 0) return [];

  const r2Domain = process.env.R2_DOMAIN || '';
  const targets = buildMatcherTargets(keys, r2Domain);
  const usages: MediaUsage[] = [];

  if (resolver) {
    const resolvedUsages = await resolver(keys);
    if (Array.isArray(resolvedUsages)) {
      for (const u of resolvedUsages) {
        const matchedTarget = targets.find((t) => {
          const cleanTarget = normalizeR2ComparableKey(t.key, r2Domain);
          const cleanUsageKey = normalizeR2ComparableKey(u.key, r2Domain).trim();
          if (!cleanUsageKey) return false;
          return (
            t.patterns.some((p) => cleanUsageKey.includes(p) || p.includes(cleanUsageKey)) ||
            (Boolean(cleanTarget) &&
              (cleanTarget === cleanUsageKey ||
                cleanUsageKey.endsWith(cleanTarget) ||
                cleanTarget.endsWith(cleanUsageKey)))
          );
        });
        if (matchedTarget) {
          usages.push(u);
        }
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
          .select('id, title, slug, children'),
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
          const loc = `Menu: "${menu.title || menu.slug || menu.id}"`;
          deepScanValue(menu.children, targets, loc, 'Liên kết menu (children)', usages);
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
    const localDbPath = path.resolve(__dirname, '..', '..', '..', 'data', 'local_db.json');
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

function createWithUsageResolver(resolver?: MediaUsageResolver) {
  return {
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
        res.status(500).json({
          ok: false,
          error: err?.message || 'Lỗi xóa file trên Cloudflare R2.',
          details: err?.stack || String(err),
        });
      }
    },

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

        let rawSubfolder = String(req.body.subfolder || req.body.folder || '').trim();
        rawSubfolder = rawSubfolder.replace(/^\/+|\/+$/g, '');
        if (rawSubfolder.startsWith('media-library/')) {
          rawSubfolder = rawSubfolder.substring('media-library/'.length);
        } else if (rawSubfolder === 'media-library') {
          rawSubfolder = '';
        }

        const safeSubfolder = rawSubfolder
          ? sanitizeR2Folder(rawSubfolder)
              .replace(/\.\./g, '')
              .replace(/^\/+|\/+$/g, '')
          : '';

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

        const deduplicatedUsages = await findMediaUsagesInSystem(keys, resolver);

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
          watermarkText || 'TAI LIEU DOC THU HUY TUTOR'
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
  };
}

export const adminMediaController = {
  normalizeR2ComparableKey,
  findMediaUsagesInSystem,
  createWithUsageResolver,
};
