import { Request, Response } from 'express';
import { blogService, BlogServiceError } from '../services/blogService';

const PUBLIC_GENERIC_ERROR =
  'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.';

function handleAdminBlogError(res: Response, err: any, fallbackMessage: string): void {
  if (err instanceof BlogServiceError) {
    res.status(err.statusCode).json({
      ok: false,
      error: err.message,
      code: err.code,
      details: err.details,
    });
    return;
  }
  console.error('[blogController.admin] Error:', err);
  res.status(500).json({
    ok: false,
    error: err?.message || fallbackMessage,
    code: err?.code,
    details: err?.details || err?.stack || String(err),
  });
}

export const blogController = {
  // ====================================================================
  // PUBLIC ENDPOINTS (Lỗi được làm sạch, không lộ thông tin kỹ thuật)
  // ====================================================================

  async getPublicPosts(req: Request, res: Response): Promise<void> {
    try {
      const category =
        typeof req.query.category === 'string' ? req.query.category.trim() : undefined;
      const tag = typeof req.query.tag === 'string' ? req.query.tag.trim() : undefined;
      const search =
        typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
      const featured =
        req.query.featured === 'true' || req.query.featured === '1'
          ? true
          : undefined;
      const ids =
        req.query.ids !== undefined
          ? Array.isArray(req.query.ids)
            ? req.query.ids.map(String)
            : String(req.query.ids)
          : undefined;
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const limit = Math.min(
        50,
        Math.max(1, parseInt(String(req.query.limit || '12'), 10) || 12)
      );

      const result = await blogService.listPublicPosts({
        category,
        tag,
        search,
        featured,
        ids,
        page,
        limit,
      });

      res.json({
        ok: true,
        posts: result.posts,
        pagination: result.pagination,
      });
    } catch (err: any) {
      console.error('[blogController.getPublicPosts] Error:', err);
      res.status(500).json({
        ok: false,
        error: PUBLIC_GENERIC_ERROR,
      });
    }
  },

  async getPublicCategories(_req: Request, res: Response): Promise<void> {
    try {
      const categories = await blogService.listPublicCategories();
      res.json({
        ok: true,
        categories,
      });
    } catch (err: any) {
      console.error('[blogController.getPublicCategories] Error:', err);
      res.status(500).json({
        ok: false,
        error: PUBLIC_GENERIC_ERROR,
      });
    }
  },

  async getPublicPostDetail(req: Request, res: Response): Promise<void> {
    try {
      const slug = String(req.params.slug || '').trim();
      if (!slug) {
        res.status(404).json({
          ok: false,
          error: 'Không tìm thấy bài viết.',
        });
        return;
      }

      const result = await blogService.getPublicPostBySlug(slug);
      if (!result) {
        res.status(404).json({
          ok: false,
          error: 'Không tìm thấy bài viết.',
        });
        return;
      }

      res.json({
        ok: true,
        post: result.post,
        relatedPosts: result.relatedPosts,
      });
    } catch (err: any) {
      console.error('[blogController.getPublicPostDetail] Error:', err);
      res.status(500).json({
        ok: false,
        error: PUBLIC_GENERIC_ERROR,
      });
    }
  },

  // ====================================================================
  // ADMIN ENDPOINTS (Thông báo đầy đủ mã lỗi & chi tiết kỹ thuật)
  // ====================================================================

  async getAdminPosts(req: Request, res: Response): Promise<void> {
    try {
      const status =
        typeof req.query.status === 'string' ? req.query.status.trim() : undefined;
      const category =
        typeof req.query.category === 'string' ? req.query.category.trim() : undefined;
      const search =
        typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
      const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
      const limit = Math.min(
        100,
        Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20)
      );

      const result = await blogService.listAdminPosts({
        status,
        category,
        search,
        page,
        limit,
      });

      res.json({
        ok: true,
        posts: result.posts,
        pagination: result.pagination,
      });
    } catch (err: any) {
      handleAdminBlogError(res, err, 'Lỗi tải danh sách bài viết Blog.');
    }
  },

  async getAdminPostDetail(req: Request, res: Response): Promise<void> {
    try {
      const id = String(req.params.id || '').trim();
      const post = await blogService.getAdminPostById(id);
      if (!post) {
        res.status(404).json({
          ok: false,
          error: `Không tìm thấy bài viết với ID "${id}".`,
        });
        return;
      }

      res.json({
        ok: true,
        post,
      });
    } catch (err: any) {
      handleAdminBlogError(res, err, 'Lỗi tải chi tiết bài viết Blog.');
    }
  },

  async createPost(req: Request, res: Response): Promise<void> {
    try {
      const post = await blogService.createPost(req.body || {});
      res.status(201).json({
        ok: true,
        post,
        message: `Đã tạo bài viết "${post.title}" thành công.`,
      });
    } catch (err: any) {
      handleAdminBlogError(res, err, 'Lỗi tạo mới bài viết Blog.');
    }
  },

  async updatePost(req: Request, res: Response): Promise<void> {
    try {
      const id = String(req.params.id || '').trim();
      const post = await blogService.updatePost(id, req.body || {});
      res.json({
        ok: true,
        post,
        message: `Đã lưu bài viết "${post.title}" thành công.`,
      });
    } catch (err: any) {
      handleAdminBlogError(res, err, 'Lỗi cập nhật bài viết Blog.');
    }
  },

  async deletePost(req: Request, res: Response): Promise<void> {
    try {
      const id = String(req.params.id || '').trim();
      const result = await blogService.deletePost(id);
      res.json({
        ok: true,
        deletedId: result.deletedId,
        message: 'Đã xóa bài viết Blog thành công.',
      });
    } catch (err: any) {
      handleAdminBlogError(res, err, 'Lỗi xóa bài viết Blog.');
    }
  },

  async getAdminCategories(_req: Request, res: Response): Promise<void> {
    try {
      const categories = await blogService.listAdminCategories();
      res.json({
        ok: true,
        categories,
      });
    } catch (err: any) {
      handleAdminBlogError(res, err, 'Lỗi tải danh sách chuyên mục Blog.');
    }
  },

  async createCategory(req: Request, res: Response): Promise<void> {
    try {
      const category = await blogService.createCategory(req.body || {});
      res.status(201).json({
        ok: true,
        category,
        message: `Đã tạo chuyên mục "${category.name}" thành công.`,
      });
    } catch (err: any) {
      handleAdminBlogError(res, err, 'Lỗi tạo chuyên mục Blog.');
    }
  },

  async updateCategory(req: Request, res: Response): Promise<void> {
    try {
      const id = String(req.params.id || '').trim();
      const category = await blogService.updateCategory(id, req.body || {});
      res.json({
        ok: true,
        category,
        message: `Đã cập nhật chuyên mục "${category.name}" thành công.`,
      });
    } catch (err: any) {
      handleAdminBlogError(res, err, 'Lỗi cập nhật chuyên mục Blog.');
    }
  },

  async deleteCategory(req: Request, res: Response): Promise<void> {
    try {
      const id = String(req.params.id || '').trim();
      const result = await blogService.deleteCategory(id);
      res.json({
        ok: true,
        deletedId: result.deletedId,
        message: 'Đã xóa chuyên mục Blog thành công.',
      });
    } catch (err: any) {
      handleAdminBlogError(res, err, 'Lỗi xóa chuyên mục Blog.');
    }
  },
};
