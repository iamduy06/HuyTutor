import type { Request, Response, NextFunction } from 'express';

const SENSITIVE_DB_PATTERNS = [
  /relation.*does not exist/i,
  /column.*does not exist/i,
  /syntax error/i,
  /violates.*constraint/i,
  /duplicate key/i,
  /foreign key/i,
  /invalid input syntax/i,
  /null value in column/i,
  /table.*not found/i,
  /PostgreSQL/i,
  /pg_/i,
];

export function errorHandler(
  err: any,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  console.error('[UNHANDLED_ERROR]', err);

  const status = typeof err?.status === 'number' ? err.status : 500;
  let message = err?.message || 'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.';
  let code = err?.code || 'INTERNAL_SERVER_ERROR';

  const path = req.originalUrl || req.path || '';
  const isAdminApiRoute = /^\/(?:api\/v1\/|api\/)?admin(?:\/|$|\?)/.test(path);
  const isAuthenticatedAdmin = req.user?.role === 'ADMIN';

  // Non-admin routes always mask internal/DB details; authenticated ADMIN /admin/* routes see full details
  if (!(isAdminApiRoute && isAuthenticatedAdmin)) {
    const isDbLeak = typeof message === 'string' && SENSITIVE_DB_PATTERNS.some(p => p.test(message));
    if (status >= 500 || isDbLeak) {
      message = 'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.';
      code = 'INTERNAL_SERVER_ERROR';
    }
  }

  res.status(status).json({
    success: false,
    error: {
      code,
      message,
    },
  });
}
