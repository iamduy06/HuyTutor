import type { Request, Response, Router } from 'express';
import { supabaseRest } from '../config/db.js';
import { signToken, type JWTPayload } from '../config/jwt.js';
import { verifyPassword, hashPassword } from '../utils/hash.js';
import { deviceService } from '../services/deviceService.js';
import { sessionService } from '../services/sessionService.js';
import { requireAuth, type AuthenticatedRequest } from '../middlewares/auth.js';
import { turnstileGuard } from '../middlewares/turnstileGuard.js';
import {
  validate,
  ssoLoginSchema,
  ssoRegisterSchema,
  ssoVerifyDeviceSchema,
  ssoForgotPasswordSchema,
  ssoResendVerificationSchema,
  ssoVerifyOtpSchema,
  ssoResetPasswordSchema,
  ssoChangePasswordSchema,
  ssoSessionIdParamsSchema,
} from '../middlewares/validate.js';
import { emailService } from '../services/emailService.js';
import { tokenService } from '../services/tokenService.js';

const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

function clearSsoCookies(res: Response): void {
  const isProd = process.env.NODE_ENV === 'production';
  const cookieDomain = process.env.COOKIE_DOMAIN?.trim();

  const clearOpts = {
    path: '/',
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax' as const,
    maxAge: 0,
    expires: new Date(0),
  };

  if (cookieDomain) {
    res.cookie('ht_sso_token', '', { ...clearOpts, domain: cookieDomain });
    if (cookieDomain.startsWith('.')) {
      res.cookie('ht_sso_token', '', { ...clearOpts, domain: cookieDomain.slice(1) });
    }
  }

  res.cookie('ht_sso_token', '', clearOpts);
}

async function login(req: Request, res: Response): Promise<void> {
  try {
    const { email, password, app, device_id, device_name } = req.body;

    if (!email || !password) {
      res.status(400).json({
        success: false,
        error: { code: 'MISSING_FIELDS', message: 'Vui lòng nhập đầy đủ Email và Mật khẩu.' }
      });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();

    // 1. Tìm tài khoản trong public.users
    const userRes = await supabaseRest(
      `users?email=eq.${encodeURIComponent(cleanEmail)}&select=id,email,role,password_hash,full_name,phone,customer_group,is_active`
    );

    if (!userRes.ok) {
      res.status(500).json({
        success: false,
        error: { code: 'DATABASE_ERROR', message: 'Lỗi truy vấn cơ sở dữ liệu.' }
      });
      return;
    }

    const users = (await userRes.json()) as any[];
    if (!users || users.length === 0) {
      res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Tài khoản hoặc mật khẩu không chính xác.' }
      });
      return;
    }

    const user = users[0];

    if (user.is_active === false) {
      res.status(403).json({
        success: false,
        error: {
          code: 'ACCOUNT_NOT_ACTIVATED',
          message: 'Tài khoản chưa được kích hoạt. Vui lòng kiểm tra email để xác thực tài khoản trước khi đăng nhập.',
          email: user.email,
        }
      });
      return;
    }

    // 2. So khớp mật khẩu bcrypt ($2a$, $2b$)
    const isValid = await verifyPassword(password, user.password_hash);
    if (!isValid) {
      res.status(401).json({
        success: false,
        error: { code: 'INVALID_CREDENTIALS', message: 'Tài khoản hoặc mật khẩu không chính xác.' }
      });
      return;
    }

    // 3. Xử lý ngữ cảnh thiết bị (Context-Aware Device Guard)
    const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || req.socket?.remoteAddress || '';
    const userAgent = req.headers['user-agent'] || 'Unknown Browser';

    const deviceResult = await deviceService.checkAndRegisterDevice({
      userId: user.id,
      userRole: user.role,
      appName: app || 'sso',
      deviceId: device_id || '',
      deviceName: device_name || 'Thiết bị mặc định',
      userAgent,
      ipAddress: clientIp
    });

    if (!deviceResult.allowed) {
      res.status(403).json({
        success: false,
        error: {
          code: deviceResult.code,
          message: deviceResult.message,
          quota: deviceResult.quota,
          currentCount: deviceResult.currentCount,
          devices: deviceResult.devices
        }
      });
      return;
    }

    // 4. Tạo token JWT HS256 có thời hạn 3 NGÀY
    const token = signToken({
      sub: user.id,
      email: user.email,
      role: user.role,
      full_name: user.full_name,
      device_id
    });

    // 5. Lưu phiên vào public.user_sessions (Fail-closed: phải lưu thành công trước khi cấp cookie/JWT)
    await sessionService.createSession({
      userId: user.id,
      sessionToken: token,
      deviceId: device_id,
      deviceName: device_name,
      appName: app || 'sso',
      ipAddress: clientIp,
      userAgent
    });

    // Cập nhật last_login_at (bọc try-catch an toàn)
    try {
      await supabaseRest(`users?id=eq.${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ last_login_at: new Date().toISOString() })
      });
    } catch (patchErr) {
      console.warn('[SSO_LOGIN_PATCH_WARN] Không thể cập nhật last_login_at:', patchErr);
    }

    // 6. Cấp Master Cookie ht_sso_token (3 ngày)
    const isProd = process.env.NODE_ENV === 'production';
    const cookieDomain = process.env.COOKIE_DOMAIN;

    res.cookie('ht_sso_token', token, {
      ...(cookieDomain ? { domain: cookieDomain } : {}),
      path: '/',
      httpOnly: true,
      secure: isProd,
      sameSite: 'lax',
      maxAge: THREE_DAYS_MS
    });

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        full_name: user.full_name,
        phone: user.phone,
        customer_group: user.customer_group
      }
    });
  } catch (err: any) {
    console.error('[SSO_LOGIN_ERROR]', err);
    res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Lỗi máy chủ khi đăng nhập.' }
    });
  }
}

async function register(req: Request, res: Response): Promise<void> {
  try {
    const { email, password, confirm_password, full_name, phone, school_or_org, customer_group } = req.body;

    if (!email || !password) {
      res.status(400).json({
        success: false,
        error: { code: 'MISSING_FIELDS', message: 'Vui lòng điền đầy đủ Email và Mật khẩu.' }
      });
      return;
    }

    if (password.length < 6) {
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_PASSWORD', message: 'Mật khẩu phải có tối thiểu 6 ký tự.' }
      });
      return;
    }

    if (confirm_password && confirm_password !== password) {
      res.status(400).json({
        success: false,
        error: { code: 'PASSWORD_MISMATCH', message: 'Mật khẩu xác nhận không khớp.' }
      });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();

    // 1. Kiểm tra tài khoản đã tồn tại hay chưa
    const checkRes = await supabaseRest(`users?email=eq.${encodeURIComponent(cleanEmail)}&select=id,email,is_active`);
    if (!checkRes.ok) {
      res.status(500).json({
        success: false,
        error: { code: 'DATABASE_ERROR', message: 'Lỗi máy chủ khi kiểm tra tài khoản.' }
      });
      return;
    }

    const existing = (await checkRes.json()) as any[];
    if (existing && existing.length > 0) {
      const u = existing[0];
      if (u.is_active === false) {
        res.status(409).json({
          success: false,
          error: {
            code: 'ACCOUNT_EXISTS_UNACTIVATED',
            message: 'Tài khoản với email này đã được đăng ký nhưng chưa kích hoạt qua email. Vui lòng kiểm tra email kích hoạt hoặc đăng nhập.',
            email: cleanEmail,
          }
        });
        return;
      }

      res.status(409).json({
        success: false,
        error: {
          code: 'EMAIL_EXISTS',
          message: 'Tài khoản với email này đã tồn tại trên hệ thống. Vui lòng chuyển sang trang Đăng nhập hoặc Quên mật khẩu.',
        }
      });
      return;
    }

    // 2. Hash mật khẩu bằng bcrypt
    const hashedPassword = await hashPassword(password);

    // 3. Tạo tài khoản mới trong public.users với is_active: false (Chưa kích hoạt)
    const finalFullName = full_name?.trim() || cleanEmail.split('@')[0];

    const createRes = await supabaseRest('users', {
      method: 'POST',
      headers: { 'Prefer': 'return=representation' },
      body: JSON.stringify({
        email: cleanEmail,
        password_hash: hashedPassword,
        full_name: finalFullName,
        phone: phone?.trim() || null,
        school_or_org: school_or_org?.trim() || null,
        customer_group: customer_group || 'Học sinh',
        role: 'USER',
        max_devices: null,
        is_active: false // Luôn chưa kích hoạt khi mới đăng ký!
      })
    });

    if (!createRes.ok) {
      res.status(500).json({
        success: false,
        error: { code: 'CREATE_USER_FAILED', message: 'Không thể khởi tạo tài khoản mới.' }
      });
      return;
    }

    const createdUsers = (await createRes.json()) as any[];
    const newUser = createdUsers[0];

    // 4. Tự động gán vào nhóm mặc định
    try {
      const defGroupRes = await supabaseRest('groups?name=eq.SYSTEM_REGISTERED&limit=1');
      if (defGroupRes.ok) {
        const defGroups = (await defGroupRes.json()) as any[];
        if (defGroups && defGroups.length > 0) {
          await supabaseRest('group_users', {
            method: 'POST',
            body: JSON.stringify({
              group_id: defGroups[0].id,
              user_id: newUser.id
            })
          });
        }
      }
    } catch (gErr) {
      console.warn('[Auto-assign group warning]', gErr);
    }

    // 5. Gửi email xác thực tài khoản qua custom verification token
    const signupToken = await tokenService.createVerificationToken({
      userId: newUser.id,
      email: cleanEmail,
      type: 'confirm_signup'
    });
    await emailService.sendSignupVerificationOtp(cleanEmail, signupToken);

    // 6. Trả về thông báo thành công và yêu cầu xác thực email (KHÔNG cấp JWT, KHÔNG set cookie)
    res.json({
      success: true,
      require_verification: true,
      email: cleanEmail,
      message: 'Đăng ký tài khoản thành công! Vui lòng kiểm tra email để kích hoạt tài khoản của bạn.'
    });
  } catch (err: any) {
    console.error('[SSO_REGISTER_ERROR]', err);
    res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Lỗi máy chủ khi đăng ký.' }
    });
  }
}

async function logout(req: AuthenticatedRequest, res: Response): Promise<void> {
  const token = req.token || req.cookies?.ht_sso_token || req.headers.authorization?.replace(/^Bearer\s+/i, '');

  if (token) {
    try {
      // 1. Thu hồi phiên trong user_sessions (Token invalidation)
      await sessionService.revokeSession(token);
      // NOTE: TUYỆT ĐỐI KHÔNG XÓA RECORD TRONG user_devices!
    } catch (err: any) {
      console.warn('[SSO_LOGOUT_REVOKE_WARN]', err);
    }
  }

  // Luôn xóa cookie đa domain kể cả khi thu hồi phiên trong DB gặp lỗi
  clearSsoCookies(res);

  res.json({ success: true, message: 'Đăng xuất thành công.' });
}

async function getMe(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userPayload = req.user!;

    const userRes = await supabaseRest(
      `users?id=eq.${encodeURIComponent(userPayload.sub)}&select=id,email,role,full_name,phone,school_or_org,customer_group,default_invoice_address,is_active,last_login_at,created_at`
    );

    if (!userRes.ok) {
      res.status(500).json({
        success: false,
        error: { code: 'DATABASE_ERROR', message: 'Lỗi máy chủ khi lấy thông tin người dùng.' },
      });
      return;
    }

    const users = (await userRes.json()) as any[];
    if (!users || users.length === 0) {
      res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'Tài khoản không tồn tại.' },
      });
      return;
    }

    const dbUser = users[0];
    if (dbUser.is_active === false) {
      if (req.token) {
        await sessionService.revokeSession(req.token).catch(() => {});
      }
      clearSsoCookies(res);
      res.status(403).json({
        success: false,
        error: {
          code: 'ACCOUNT_DISABLED',
          message: 'Tài khoản chưa được kích hoạt hoặc đã bị vô hiệu hóa.',
        },
      });
      return;
    }

    res.json({
      success: true,
      user: dbUser,
      token: req.token || ''
    });
  } catch (err: any) {
    console.error('[SSO_ME_ERROR]', err);
    res.status(500).json({
      success: false,
      error: { code: 'SERVER_ERROR', message: 'Lỗi máy chủ khi lấy thông tin người dùng.' },
    });
  }
}

/**
 * Endpoint xác thực thiết bị chuyên dụng cho Flashcard:
 * Xử lý trường hợp người dùng login bên Shop rồi chuyển sang Flashcard trên máy thứ 4!
 */
async function verifyDevice(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userPayload = req.user!;
    const { device_id, device_name } = req.body;

    if (userPayload.role === 'ADMIN') {
      res.json({ success: true, valid: true, message: 'Admin bypass.' });
      return;
    }

    if (!device_id) {
      res.status(400).json({
        success: false,
        valid: false,
        error: { code: 'MISSING_DEVICE_ID', message: 'Thiếu mã định danh X-Device-Id.' },
      });
      return;
    }

    const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.ip || req.socket?.remoteAddress || '';
    const userAgent = req.headers['user-agent'] || 'Unknown Browser';

    // Rà soát thiết bị với Flashcard rules
    const result = await deviceService.checkAndRegisterDevice({
      userId: userPayload.sub,
      userRole: userPayload.role,
      appName: 'flashcard',
      deviceId: device_id,
      deviceName: device_name || 'Thiết bị mới',
      userAgent,
      ipAddress: clientIp
    });

    if (!result.allowed) {
      res.status(403).json({
        success: false,
        valid: false,
        error: {
          code: 'DEVICE_LIMIT_EXCEEDED',
          message: result.message || 'Tài khoản đã đạt giới hạn thiết bị.',
          quota: result.quota,
          currentCount: result.currentCount,
          devices: result.devices,
        },
      });
      return;
    }

    res.json({
      success: true,
      valid: true,
      quota: result.quota,
      currentCount: result.currentCount
    });
  } catch (err: any) {
    console.error('[VERIFY_DEVICE_ERROR]', err);
    res.status(500).json({
      success: false,
      error: { code: 'VERIFY_DEVICE_ERROR', message: 'Lỗi khi kiểm tra thiết bị.' },
    });
  }
}

/**
 * Trả về danh sách thiết bị và phiên đăng nhập của người dùng
 * QUY TẮC BẢO MẬT: Người dùng KHÔNG ĐƯỢC PHÉP tự ý xóa thiết bị trong user_devices.
 * Chỉ Admin mới có quyền xóa phần cứng.
 */
async function listDevices(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userPayload = req.user!;

    // 1. Lấy danh sách thiết bị Flashcard trong public.user_devices
    const devRes = await supabaseRest(
      `user_devices?user_id=eq.${encodeURIComponent(userPayload.sub)}&order=last_seen.desc`
    );
    if (!devRes.ok) {
      res.status(500).json({
        success: false,
        error: { code: 'DATABASE_ERROR', message: 'Lỗi khi tải danh sách thiết bị.' },
      });
      return;
    }
    const devices = (await devRes.json()) as any[];

    // 2. Lấy danh sách phiên đang hoạt động trong public.user_sessions
    const sessRes = await supabaseRest(
      `user_sessions?user_id=eq.${encodeURIComponent(userPayload.sub)}&is_revoked=eq.false&order=created_at.desc`
    );
    if (!sessRes.ok) {
      res.status(500).json({
        success: false,
        error: { code: 'DATABASE_ERROR', message: 'Lỗi khi tải danh sách phiên đăng nhập.' },
      });
      return;
    }
    const sessions = (await sessRes.json()) as any[];

    const quota = await deviceService.calculateUserDeviceQuota(userPayload.sub);

    res.json({
      success: true,
      quota,
      maxDevices: quota,
      currentCount: devices.length,
      devices,
      flashcardDevices: devices,
      sessions,
      canDeleteDevice: userPayload.role === 'ADMIN' // Chỉ Admin mới được xóa!
    });
  } catch (err: any) {
    console.error('[LIST_DEVICES_ERROR]', err);
    res.status(500).json({
      success: false,
      error: { code: 'LIST_DEVICES_ERROR', message: 'Lỗi khi tải danh sách thiết bị.' },
    });
  }
}

/**
 * Thu hồi toàn bộ phiên đăng nhập của người dùng (Đăng xuất khỏi tất cả phiên)
 * Hoặc thu hồi riêng theo phân hệ ứng dụng (app = 'shop' | 'flashcard')
 * Giữ nguyên bản ghi phần cứng trong user_devices.
 */
async function revokeAllSessions(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userPayload = req.user!;
    const appFilter = (req.query.app as string | undefined)?.toLowerCase();

    if (appFilter === 'shop') {
      await sessionService.revokeUserSessionsByApp(userPayload.sub, ['shop', 'sso']);
      clearSsoCookies(res);
      res.json({
        success: true,
        message: 'Đã đăng xuất khỏi toàn bộ phiên Huy Tutor Shop.'
      });
      return;
    }

    if (appFilter === 'flashcard') {
      await sessionService.revokeUserSessionsByApp(userPayload.sub, 'flashcard');
      res.json({
        success: true,
        message: 'Đã đăng xuất khỏi toàn bộ phiên Flashcard.'
      });
      return;
    }

    await sessionService.revokeAllUserSessions(userPayload.sub);
    clearSsoCookies(res);

    res.json({
      success: true,
      message: 'Đã đăng xuất khỏi toàn bộ phiên thành công. Các liên kết thiết bị Flashcard được giữ nguyên.'
    });
  } catch (err: any) {
    console.error('[REVOKE_ALL_ERROR]', err);
    res.status(500).json({
      success: false,
      error: { code: 'REVOKE_ALL_ERROR', message: 'Lỗi khi thu hồi phiên đăng nhập.' },
    });
  }
}

/**
 * Thu hồi một phiên đăng nhập cụ thể theo ID
 */
async function revokeSingleSession(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userPayload = req.user!;
    const sessionId = String(req.params.id || '');

    if (!sessionId) {
      res.status(400).json({
        success: false,
        error: { code: 'MISSING_SESSION_ID', message: 'Thiếu mã định danh phiên.' },
      });
      return;
    }

    await sessionService.revokeSessionById(sessionId, userPayload.sub);

    res.json({
      success: true,
      message: 'Đã thu hồi phiên đăng nhập thành công.'
    });
  } catch (err: any) {
    console.error('[REVOKE_SINGLE_SESSION_ERROR]', err);
    res.status(500).json({
      success: false,
      error: { code: 'REVOKE_SINGLE_SESSION_ERROR', message: 'Lỗi khi thu hồi phiên đăng nhập.' },
    });
  }
}

/**
 * Gửi mã xác thực khôi phục mật khẩu qua Email (SMTP)
 * Sinh verification token gắn với SSO để xác thực
 * Luôn trả về 200 OK đồng nhất để chống dò quét tài khoản và rò rỉ lỗi gửi mail.
 */
async function forgotPassword(req: Request, res: Response): Promise<void> {
  const uniformResponse = {
    success: true,
    message: 'Nếu email này đã được đăng ký trên hệ thống, mã xác nhận khôi phục mật khẩu đã được gửi tới email của bạn. Vui lòng kiểm tra hộp thư đến.',
  };

  try {
    const { email } = req.body;
    if (!email) {
      res.status(400).json({ success: false, error: { code: 'MISSING_EMAIL', message: 'Vui lòng cung cấp email.' } });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const userRes = await supabaseRest(
      `users?email=eq.${encodeURIComponent(cleanEmail)}&select=id,email,is_active`
    );

    if (!userRes.ok) {
      console.error('[FORGOT_PASSWORD_DB_ERROR]', userRes.status);
      res.json(uniformResponse);
      return;
    }

    const users = (await userRes.json()) as any[];
    if (!users || users.length === 0 || users[0].is_active === false) {
      res.json(uniformResponse);
      return;
    }

    const user = users[0];

    const token = await tokenService.createVerificationToken({
      userId: user.id,
      email: cleanEmail,
      type: 'reset_password',
    });

    await emailService.sendPasswordResetOtp(cleanEmail, token);

    res.json(uniformResponse);
  } catch (err: any) {
    console.error('[FORGOT_PASSWORD_ERROR]', err);
    res.json(uniformResponse);
  }
}

/**
 * Gửi lại email xác thực kích hoạt tài khoản (Resend Verification Email)
 */
async function resendVerification(req: Request, res: Response): Promise<void> {
  try {
    const { email } = req.body;
    if (!email) {
      res.status(400).json({
        success: false,
        error: { code: 'MISSING_EMAIL', message: 'Vui lòng cung cấp email.' },
      });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    const userRes = await supabaseRest(
      `users?email=eq.${encodeURIComponent(cleanEmail)}&select=id,email,is_active`
    );

    if (!userRes.ok) {
      res.status(500).json({
        success: false,
        error: { code: 'DATABASE_ERROR', message: 'Lỗi truy vấn cơ sở dữ liệu.' },
      });
      return;
    }

    const users = (await userRes.json()) as any[];
    if (!users || users.length === 0) {
      res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'Địa chỉ email này chưa được đăng ký trên hệ thống.' },
      });
      return;
    }

    const user = users[0];
    if (user.is_active === true) {
      res.status(400).json({
        success: false,
        error: { code: 'ALREADY_ACTIVATED', message: 'Tài khoản này đã được kích hoạt. Bạn có thể đăng nhập ngay.' },
      });
      return;
    }

    const token = await tokenService.createVerificationToken({
      userId: user.id,
      email: cleanEmail,
      type: 'confirm_signup',
    });

    await emailService.sendSignupVerificationOtp(cleanEmail, token);

    res.json({
      success: true,
      message: 'Email xác thực đã được gửi lại tới hộp thư của bạn. Vui lòng kiểm tra hộp thư đến và thư mục Spam.',
    });
  } catch (err: any) {
    console.error('[RESEND_VERIFICATION_ERROR]', err);
    res.status(500).json({
      success: false,
      error: { code: 'RESEND_VERIFICATION_ERROR', message: 'Lỗi khi gửi lại email xác thực.' },
    });
  }
}

/**
 * Kiểm tra và xác thực token trên SSO portal
 */
async function verifyToken(req: Request, res: Response): Promise<void> {
  try {
    const token = ((req.query.token as string) || req.body?.token || '').trim();
    const type = ((req.query.type as string) || req.body?.type || '').trim();
    const email = ((req.query.email as string) || req.body?.email || '').trim().toLowerCase();

    if (!token) {
      res.status(400).json({
        success: false,
        error: { code: 'MISSING_TOKEN', message: 'Thiếu mã token xác thực.' },
      });
      return;
    }

    // Xử lý kích hoạt tài khoản đăng ký (type = signup)
    if (type === 'signup') {
      if (email) {
        const checkRes = await supabaseRest(`users?email=eq.${encodeURIComponent(email)}&select=id,is_active`);
        if (checkRes.ok) {
          const users = (await checkRes.json()) as any[];
          if (users && users.length > 0 && users[0].is_active === true) {
            res.json({
              success: true,
              valid: true,
              already_verified: true,
              message: 'Tài khoản của bạn đã được kích hoạt thành công.',
              email,
            });
            return;
          }
        }
      }

      const result = await tokenService.consumeTokenFinal(token, 'confirm_signup');
      if (!result.valid || !result.userId) {
        res.status(400).json({
          success: false,
          valid: false,
          error: { code: 'INVALID_TOKEN', message: result.message || 'Mã xác thực không hợp lệ hoặc đã hết hạn.' },
        });
        return;
      }

      // Kích hoạt tài khoản người dùng
      const activateRes = await supabaseRest(`users?id=eq.${encodeURIComponent(result.userId)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          is_active: true,
          updated_at: new Date().toISOString(),
        }),
      });

      if (!activateRes.ok) {
        res.status(500).json({
          success: false,
          valid: false,
          error: { code: 'DATABASE_ERROR', message: 'Không thể kích hoạt tài khoản lúc này. Vui lòng thử lại sau.' },
        });
        return;
      }

      res.json({
        success: true,
        valid: true,
        message: 'Xác thực tài khoản thành công! Bạn có thể đăng nhập ngay.',
        email: result.email || email,
      });
      return;
    }

    // Mặc định: Ghi nhận lượt xem token (reset_password)
    const result = await tokenService.recordTokenView(token, 'reset_password');

    if (!result.valid) {
      res.status(400).json({
        success: false,
        valid: false,
        error: { code: result.reason ?? 'INVALID_TOKEN', message: result.message || 'Liên kết không hợp lệ hoặc đã hết hạn.' },
      });
      return;
    }

    res.json({
      success: true,
      valid: true,
      views: result.views,
      maxViews: result.maxViews,
      remainingViews: result.remainingViews,
      email: result.email,
    });
  } catch (err: any) {
    console.error('[VERIFY_TOKEN_ERROR]', err);
    res.status(500).json({
      success: false,
      error: { code: 'VERIFY_TOKEN_ERROR', message: 'Lỗi khi xác thực token.' },
    });
  }
}

const verifyOtp = verifyToken;

/**
 * Đặt lại mật khẩu mới sau khi xác thực token
 * Tiêu thụ và hủy hoàn toàn token để không thể sử dụng lại
 */
async function resetPassword(req: Request, res: Response): Promise<void> {
  try {
    const { token, new_password } = req.body;
    if (!token || !new_password) {
      res.status(400).json({
        success: false,
        error: { code: 'MISSING_FIELDS', message: 'Thiếu mã xác thực hoặc mật khẩu mới.' },
      });
      return;
    }

    const cleanToken = token.trim();
    const result = await tokenService.consumeTokenFinal(cleanToken, 'reset_password');

    if (!result.valid || !result.userId) {
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_TOKEN', message: result.message ?? 'Mã xác thực không hợp lệ hoặc đã hết hạn.' },
      });
      return;
    }

    // Kiểm tra tài khoản có tồn tại trong database không
    const userRes = await supabaseRest(`users?id=eq.${encodeURIComponent(result.userId)}&select=id,email,is_active`);
    if (!userRes.ok) {
      res.status(500).json({
        success: false,
        error: { code: 'DATABASE_ERROR', message: 'Lỗi máy chủ khi kiểm tra tài khoản.' },
      });
      return;
    }

    const users = (await userRes.json()) as any[];
    if (!users || users.length === 0) {
      res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'Tài khoản người dùng không tồn tại trên hệ thống.' },
      });
      return;
    }

    const hashedPassword = await hashPassword(new_password);
    const updateRes = await supabaseRest(`users?id=eq.${encodeURIComponent(result.userId)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        password_hash: hashedPassword,
        reset_password_token: null,
        reset_password_expires_at: null,
        updated_at: new Date().toISOString(),
      }),
    });

    if (!updateRes.ok) {
      res.status(500).json({
        success: false,
        error: { code: 'DATABASE_ERROR', message: 'Đã có lỗi xảy ra, vui lòng thử lại.' },
      });
      return;
    }

    // Revoke all active sessions so all previous logins are terminated
    await sessionService.revokeAllUserSessions(result.userId);

    res.json({
      success: true,
      message: 'Mật khẩu đã được cập nhật thành công. Vui lòng đăng nhập lại.',
    });
  } catch (err: any) {
    console.error('[RESET_PASSWORD_ERROR]', err);
    res.status(500).json({
      success: false,
      error: { code: 'RESET_PASSWORD_ERROR', message: 'Đã có lỗi xảy ra, vui lòng thử lại.' },
    });
  }
}

/**
 * Đổi mật khẩu cho người dùng đang đăng nhập (Change Password)
 * Xử lý tập trung tại SSO, xác thực mật khẩu hiện tại bằng bcrypt
 */
async function changePassword(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const userPayload = req.user;
    if (!userPayload?.sub) {
      res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' },
      });
      return;
    }

    const { current_password, new_password, password } = req.body;
    const finalNewPassword = (new_password || password || '').trim();

    if (!current_password || !finalNewPassword) {
      res.status(400).json({
        success: false,
        error: { code: 'MISSING_FIELDS', message: 'Vui lòng nhập đầy đủ thông tin.' },
      });
      return;
    }

    if (finalNewPassword.length < 6) {
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_PASSWORD', message: 'Mật khẩu mới phải từ 6 ký tự trở lên.' },
      });
      return;
    }

    // 1. Tìm thông tin người dùng trong public.users
    const userRes = await supabaseRest(
      `users?id=eq.${encodeURIComponent(userPayload.sub)}&select=id,password_hash`
    );

    if (!userRes.ok) {
      res.status(500).json({
        success: false,
        error: { code: 'DATABASE_ERROR', message: 'Đã có lỗi xảy ra, vui lòng thử lại.' },
      });
      return;
    }

    const users = (await userRes.json()) as any[];
    if (!users || users.length === 0) {
      res.status(404).json({
        success: false,
        error: { code: 'USER_NOT_FOUND', message: 'Tài khoản không tồn tại.' },
      });
      return;
    }

    const dbUser = users[0];

    // 2. So khớp mật khẩu hiện tại bằng bcrypt
    const isValid = await verifyPassword(current_password, dbUser.password_hash);
    if (!isValid) {
      res.status(400).json({
        success: false,
        error: { code: 'INVALID_CURRENT_PASSWORD', message: 'Mật khẩu hiện tại không chính xác.' },
      });
      return;
    }

    // 3. Hash mật khẩu mới và cập nhật vào public.users
    const hashed = await hashPassword(finalNewPassword);
    const updateRes = await supabaseRest(`users?id=eq.${encodeURIComponent(userPayload.sub)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        password_hash: hashed,
        updated_at: new Date().toISOString(),
      }),
    });

    if (!updateRes.ok) {
      res.status(500).json({
        success: false,
        error: { code: 'DATABASE_ERROR', message: 'Đã có lỗi xảy ra, vui lòng thử lại.' },
      });
      return;
    }

    // 4. Thu hồi toàn bộ các phiên đăng nhập khác sau khi đổi mật khẩu
    try {
      await sessionService.revokeOtherUserSessions(userPayload.sub, req.token);
    } catch (revokeErr) {
      console.warn('[CHANGE_PASSWORD_REVOKE_WARN]', revokeErr);
    }

    res.json({
      success: true,
      message: 'Đổi mật khẩu thành công.',
    });
  } catch (err: any) {
    console.error('[CHANGE_PASSWORD_ERROR]', err);
    res.status(500).json({
      success: false,
      error: { code: 'CHANGE_PASSWORD_ERROR', message: 'Đã có lỗi xảy ra, vui lòng thử lại.' },
    });
  }
}

export function registerAuthRoutes(router: Router): void {
  router.post('/login', turnstileGuard, validate({ body: ssoLoginSchema }), login);
  router.post('/register', turnstileGuard, validate({ body: ssoRegisterSchema }), register);
  router.post('/logout', logout);
  router.get('/logout', logout);
  router.post('/forgot-password', turnstileGuard, validate({ body: ssoForgotPasswordSchema }), forgotPassword);
  router.post('/resend-verification', turnstileGuard, validate({ body: ssoResendVerificationSchema }), resendVerification);
  router.get('/verify-token', verifyToken);
  router.post('/verify-token', verifyToken);
  router.get('/verify-otp', verifyOtp);
  router.post('/verify-otp', validate({ body: ssoVerifyOtpSchema }), verifyOtp);
  router.post('/reset-password', turnstileGuard, validate({ body: ssoResetPasswordSchema }), resetPassword);
  router.post('/change-password', requireAuth, validate({ body: ssoChangePasswordSchema }), changePassword);
  router.post('/update-password', requireAuth, validate({ body: ssoChangePasswordSchema }), changePassword);
  router.get('/me', requireAuth, getMe);
  router.post('/verify-device', requireAuth, validate({ body: ssoVerifyDeviceSchema }), verifyDevice);
  router.get('/devices', requireAuth, listDevices);
  router.post('/devices/revoke-all', requireAuth, revokeAllSessions);
  router.get('/sessions', requireAuth, listDevices);
  router.delete('/sessions/:id', requireAuth, validate({ params: ssoSessionIdParamsSchema }), revokeSingleSession);
  router.delete('/sessions', requireAuth, revokeAllSessions);
}
