import { supabaseRest } from '../config/db.js';

interface CreateSessionParams {
  userId: string;
  sessionToken: string;
  deviceId?: string;
  deviceName?: string;
  appName?: string;
  ipAddress?: string;
  userAgent?: string;
}

/**
 * Tạo phiên đăng nhập mới có thời hạn chính xác là 3 NGÀY (259,200 giây)
 * Fail-closed: ném lỗi nếu không lưu được phiên vào cơ sở dữ liệu.
 */
async function createSession(params: CreateSessionParams): Promise<void> {
  const expiresAt = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();

  const res = await supabaseRest('user_sessions', {
    method: 'POST',
    body: JSON.stringify({
      user_id: params.userId,
      session_token: params.sessionToken,
      device_id: params.deviceId || null,
      device_name: params.deviceName || null,
      app_source: params.appName || 'sso',
      ip_address: params.ipAddress || null,
      user_agent: params.userAgent || null,
      expires_at: expiresAt,
      is_revoked: false
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`[createSession] Không thể lưu session_token vào DB (HTTP ${res.status}): ${errText}`);
  }
}

/**
 * Thu hồi một phiên đăng nhập theo token
 */
async function revokeSession(sessionToken: string): Promise<void> {
  const res = await supabaseRest(`user_sessions?session_token=eq.${encodeURIComponent(sessionToken)}`, {
    method: 'PATCH',
    body: JSON.stringify({ is_revoked: true })
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`[revokeSession] HTTP ${res.status}: ${errText}`);
  }
}

/**
 * Thu hồi một phiên đăng nhập theo ID của phiên
 */
async function revokeSessionById(sessionId: string, userId: string): Promise<void> {
  const res = await supabaseRest(
    `user_sessions?id=eq.${encodeURIComponent(sessionId)}&user_id=eq.${encodeURIComponent(userId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ is_revoked: true })
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`[revokeSessionById] HTTP ${res.status}: ${errText}`);
  }
}

/**
 * Thu hồi phiên theo phân hệ ứng dụng (app_source: 'shop' | 'flashcard' | ['shop', 'sso'])
 */
async function revokeUserSessionsByApp(userId: string, appSource: string | string[]): Promise<void> {
  const sources = Array.isArray(appSource) ? appSource.filter(Boolean) : [appSource];
  const filter =
    sources.length === 1
      ? `app_source=eq.${encodeURIComponent(sources[0])}`
      : `app_source=in.(${sources.map((s) => encodeURIComponent(s)).join(',')})`;

  const res = await supabaseRest(`user_sessions?user_id=eq.${encodeURIComponent(userId)}&${filter}`, {
    method: 'PATCH',
    body: JSON.stringify({ is_revoked: true })
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`[revokeUserSessionsByApp] HTTP ${res.status}: ${errText}`);
  }
}

/**
 * Thu hồi toàn bộ phiên đăng nhập khác của người dùng (giữ lại phiên hiện tại nếu có)
 */
async function revokeOtherUserSessions(userId: string, currentSessionToken?: string): Promise<void> {
  if (!currentSessionToken) {
    await revokeAllUserSessions(userId);
    return;
  }

  const res = await supabaseRest(
    `user_sessions?user_id=eq.${encodeURIComponent(userId)}&session_token=neq.${encodeURIComponent(currentSessionToken)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ is_revoked: true })
    }
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`[revokeOtherUserSessions] HTTP ${res.status}: ${errText}`);
  }
}

/**
 * Thu hồi TOÀN BỘ phiên đăng nhập của người dùng
 * QUY TẮC BẢO MẬT & CHỐNG GIAN LẬN:
 * Chỉ cập nhật is_revoked = true trong public.user_sessions.
 * TUYỆT ĐỐI KHÔNG XÓA DỮ LIỆU TRONG public.user_devices ĐỂ BẢO TOÀN HẠN MỨC PHẦN CỨNG!
 */
async function revokeAllUserSessions(userId: string): Promise<void> {
  const res = await supabaseRest(`user_sessions?user_id=eq.${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ is_revoked: true })
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`[revokeAllUserSessions] HTTP ${res.status}: ${errText}`);
  }
}

/**
 * Kiểm tra xem phiên đăng nhập có hợp lệ và còn hạn không (Fail-Closed)
 */
async function isSessionActive(sessionToken: string): Promise<boolean> {
  try {
    const res = await supabaseRest(
      `user_sessions?session_token=eq.${encodeURIComponent(sessionToken)}&select=is_revoked,expires_at`
    );
    if (!res.ok) return false;
    const sessions = (await res.json()) as any[];
    if (!sessions || sessions.length === 0) return false;

    const session = sessions[0];
    if (session.is_revoked === true) return false;

    const expiresAt = session.expires_at ? new Date(session.expires_at).getTime() : NaN;
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return false;

    return true;
  } catch {
    return false;
  }
}

export const sessionService = {
  createSession,
  revokeSession,
  revokeSessionById,
  revokeUserSessionsByApp,
  revokeOtherUserSessions,
  revokeAllUserSessions,
  isSessionActive,
};
