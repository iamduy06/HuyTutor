import crypto from 'crypto';
import { supabaseRest } from '../config/db.js';

export type VerificationTokenType = 'reset_password' | 'confirm_signup';

interface VerificationTokenRecord {
  token: string;
  userId: string;
  email: string;
  type: VerificationTokenType;
  views: number;
  maxViews: number;
  expiresAt: number;
}

// In-memory store for fast lookups and view tracking
const memoryTokenStore = new Map<string, VerificationTokenRecord>();

const DEFAULT_TTL_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ALLOWED_VIEWS = 10; // Allows email link scanners + StrictMode/browser refreshes without locking out

function pruneExpiredTokens(now: number = Date.now()): void {
  for (const [key, entry] of memoryTokenStore.entries()) {
    if (now > entry.expiresAt) {
      memoryTokenStore.delete(key);
    }
  }
}

function parseDbTokenRecord(u: any, expectedToken: string): VerificationTokenRecord | null {
  if (!u || typeof u.reset_password_token !== 'string') return null;
  const parts = u.reset_password_token.split(':');
  if (parts.length !== 3) return null;

  const [rawType, dbToken, rawViews] = parts;
  if (rawType !== 'reset_password' && rawType !== 'confirm_signup') return null;
  if (dbToken !== expectedToken) return null;

  const dbViews = Number.parseInt(rawViews ?? '0', 10);
  const views = Number.isFinite(dbViews) && dbViews >= 0 ? dbViews : 0;
  const expiresAt = u.reset_password_expires_at ? new Date(u.reset_password_expires_at).getTime() : 0;

  return {
    token: expectedToken,
    userId: u.id,
    email: u.email,
    type: rawType,
    views,
    maxViews: MAX_ALLOWED_VIEWS,
    expiresAt,
  };
}

/**
 * Generate a unique verification token bound to a specific purpose (`reset_password` or `confirm_signup`).
 * Stores in memory and persists to database (public.users.reset_password_token) as `${type}:${token}:${views}`.
 */
async function createVerificationToken(params: {
  userId: string;
  email: string;
  type?: VerificationTokenType;
  ttlMs?: number;
}): Promise<string> {
  pruneExpiredTokens();

  const token = crypto.randomBytes(24).toString('hex');
  const ttlMs = params.ttlMs ?? DEFAULT_TTL_MS;
  const expiresAt = Date.now() + ttlMs;
  const expiresAtIso = new Date(expiresAt).toISOString();
  const type: VerificationTokenType = params.type ?? 'reset_password';

  const record: VerificationTokenRecord = {
    token,
    userId: params.userId,
    email: params.email.trim().toLowerCase(),
    type,
    views: 0,
    maxViews: MAX_ALLOWED_VIEWS,
    expiresAt,
  };

  // Persist to public.users as "${type}:${token}:0"
  const patchPayload = {
    reset_password_token: `${type}:${token}:0`,
    reset_password_expires_at: expiresAtIso,
  };

  const dbRes = await supabaseRest(`users?id=eq.${encodeURIComponent(params.userId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patchPayload),
  });

  if (!dbRes.ok) {
    const errText = await dbRes.text().catch(() => '');
    throw new Error(`[TOKEN_SERVICE] Failed persisting token to DB for user ${params.userId} (HTTP ${dbRes.status}): ${errText}`);
  }

  memoryTokenStore.set(token, record);
  return token;
}

/**
 * Records an opening/view of the token (e.g. GET request by link scanner or user browser).
 * Strictly enforces expected token type and expiration.
 */
async function recordTokenView(
  token: string,
  expectedType: VerificationTokenType = 'reset_password'
): Promise<{
  valid: boolean;
  views?: number;
  maxViews?: number;
  remainingViews?: number;
  userId?: string;
  email?: string;
  reason?: string;
  message?: string;
}> {
  pruneExpiredTokens();

  const cleanToken = token.trim();
  if (!cleanToken) {
    return {
      valid: false,
      reason: 'MISSING_TOKEN',
      message: 'Mã xác thực không được để trống.',
    };
  }
  // SEC-11: Validate token format strictly (only hex characters) to prevent PostgREST LIKE injection
  if (!/^[0-9a-fA-F]{32,64}$/.test(cleanToken)) {
    return {
      valid: false,
      reason: 'INVALID_TOKEN_FORMAT',
      message: 'Mã xác thực không đúng định dạng.',
    };
  }

  // 1. Look up in memory store
  let record = memoryTokenStore.get(cleanToken);
  if (record && record.type !== expectedType) {
    return {
      valid: false,
      reason: 'INVALID_TOKEN',
      message: 'Liên kết không hợp lệ hoặc đã hết hạn.',
    };
  }

  // 2. If not found in memory (e.g. server restarted), restore from database
  if (!record) {
    const dbRes = await supabaseRest(
      `users?reset_password_token=like.${expectedType}:${cleanToken}:*&select=id,email,reset_password_token,reset_password_expires_at`
    );

    if (!dbRes.ok) {
      const errText = await dbRes.text().catch(() => '');
      throw new Error(`[TOKEN_SERVICE] Failed querying token (HTTP ${dbRes.status}): ${errText}`);
    }

    const users = (await dbRes.json()) as any[];
    if (users && users.length > 0) {
      const parsed = parseDbTokenRecord(users[0], cleanToken);
      if (parsed && parsed.type === expectedType) {
        record = parsed;
        memoryTokenStore.set(cleanToken, record);
      }
    }
  }

  if (!record) {
    return {
      valid: false,
      reason: 'INVALID_TOKEN',
      message: 'Liên kết không hợp lệ hoặc đã hết hạn.',
    };
  }

  // 3. Check expiration
  if (Date.now() > record.expiresAt) {
    memoryTokenStore.delete(cleanToken);
    return {
      valid: false,
      reason: 'EXPIRED_TOKEN',
      message: 'Liên kết không hợp lệ hoặc đã hết hạn.',
    };
  }

  // 4. Check if maximum views already exceeded
  if (record.views >= record.maxViews) {
    return {
      valid: false,
      reason: 'MAX_VIEWS_EXCEEDED',
      message: 'Liên kết không hợp lệ hoặc đã hết hạn.',
    };
  }

  // 5. Increment views
  const newViews = record.views + 1;
  const remainingViews = record.maxViews - newViews;

  // Persist updated view count to database
  const patchRes = await supabaseRest(`users?id=eq.${encodeURIComponent(record.userId)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      reset_password_token: `${record.type}:${cleanToken}:${newViews}`,
    }),
  });

  if (!patchRes.ok) {
    const errText = await patchRes.text().catch(() => '');
    throw new Error(`[TOKEN_SERVICE] Failed updating token view count (HTTP ${patchRes.status}): ${errText}`);
  }

  record.views = newViews;

  return {
    valid: true,
    views: newViews,
    maxViews: record.maxViews,
    remainingViews,
    userId: record.userId,
    email: record.email,
  };
}

/**
 * Validates and finalizes the action (e.g. signup activation or submitting new password).
 * Strictly enforces expected token type, then consumes and deletes the token completely.
 */
async function consumeTokenFinal(
  token: string,
  expectedType: VerificationTokenType = 'reset_password'
): Promise<{
  valid: boolean;
  userId?: string;
  email?: string;
  message?: string;
}> {
  pruneExpiredTokens();

  const cleanToken = token.trim();
  if (!cleanToken) {
    return { valid: false, message: 'Thiếu mã token xác thực.' };
  }
  // SEC-11: Validate token format strictly (only hex characters)
  if (!/^[0-9a-fA-F]{32,64}$/.test(cleanToken)) {
    return { valid: false, message: 'Mã xác thực không đúng định dạng.' };
  }

  let record = memoryTokenStore.get(cleanToken);
  if (record && record.type !== expectedType) {
    return { valid: false, message: 'Liên kết không hợp lệ hoặc đã hết hạn.' };
  }

  if (!record) {
    const dbRes = await supabaseRest(
      `users?reset_password_token=like.${expectedType}:${cleanToken}:*&select=id,email,reset_password_token,reset_password_expires_at`
    );

    if (!dbRes.ok) {
      const errText = await dbRes.text().catch(() => '');
      throw new Error(`[TOKEN_SERVICE] Failed querying token for consumption (HTTP ${dbRes.status}): ${errText}`);
    }

    const users = (await dbRes.json()) as any[];
    if (users && users.length > 0) {
      const parsed = parseDbTokenRecord(users[0], cleanToken);
      if (parsed && parsed.type === expectedType) {
        record = parsed;
      }
    }
  }

  if (!record) {
    return { valid: false, message: 'Liên kết không hợp lệ hoặc đã hết hạn.' };
  }

  if (Date.now() > record.expiresAt) {
    memoryTokenStore.delete(cleanToken);
    return { valid: false, message: 'Liên kết không hợp lệ hoặc đã hết hạn.' };
  }

  if (record.views > record.maxViews) {
    return { valid: false, message: 'Liên kết không hợp lệ hoặc đã hết hạn.' };
  }

  // Clear from DB first and verify ok before removing from memory
  const patchRes = await supabaseRest(`users?id=eq.${encodeURIComponent(record.userId)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      reset_password_token: null,
      reset_password_expires_at: null,
      updated_at: new Date().toISOString(),
    }),
  });

  if (!patchRes.ok) {
    const errText = await patchRes.text().catch(() => '');
    throw new Error(`[TOKEN_SERVICE] Failed consuming token in DB (HTTP ${patchRes.status}): ${errText}`);
  }

  memoryTokenStore.delete(cleanToken);

  return {
    valid: true,
    userId: record.userId,
    email: record.email,
  };
}

export const tokenService = {
  createVerificationToken,
  recordTokenView,
  consumeTokenFinal,
};
