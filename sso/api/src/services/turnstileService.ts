interface TurnstileVerificationResult {
  success: boolean;
  error?: string;
  errorCodes?: string[];
  hostname?: string;
}

/**
 * Service xác thực Cloudflare Turnstile token trên Backend API.
 * Gọi trực tiếp tới Cloudflare Siteverify Endpoint.
 */
export async function verifyTurnstileToken(
  token?: string,
  remoteIp?: string
): Promise<TurnstileVerificationResult> {
  const secretKey = process.env.TURNSTILE_SECRET_KEY?.trim();

  // 1. Fail-closed: bắt buộc phải cấu hình Secret Key
  if (!secretKey) {
    console.error('[TURNSTILE_CONFIG_ERROR] Missing required environment variable: TURNSTILE_SECRET_KEY');
    return {
      success: false,
      error: 'Hệ thống xác thực bảo mật chưa sẵn sàng. Vui lòng thử lại sau.',
    };
  }

  // 2. Kiểm tra token gửi lên
  if (!token || typeof token !== 'string' || token.trim().length === 0) {
    return {
      success: false,
      error: 'Xác thực không thành công, vui lòng thử lại.',
    };
  }

  try {
    const formData = new URLSearchParams();
    formData.append('secret', secretKey);
    formData.append('response', token.trim());
    if (remoteIp && typeof remoteIp === 'string') {
      formData.append('remoteip', remoteIp.trim());
    }

    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: formData,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    });

    if (!res.ok) {
      console.error(`[TURNSTILE_HTTP_ERROR] Cloudflare siteverify trả về HTTP status ${res.status}`);
      return {
        success: false,
        error: 'Xác thực không thành công, vui lòng thử lại.',
      };
    }

    const data = (await res.json()) as {
      success: boolean;
      'error-codes'?: string[];
      hostname?: string;
    };

    if (!data.success) {
      console.warn('[TURNSTILE_VERIFY_FAILED] Cloudflare từ chối token:', data['error-codes']);
      return {
        success: false,
        error: 'Xác thực không thành công, vui lòng thử lại.',
        errorCodes: data['error-codes'],
      };
    }

    return {
      success: true,
      hostname: data.hostname,
    };
  } catch (err: any) {
    console.error('[TURNSTILE_EXCEPTION]', err);
    return {
      success: false,
      error: 'Xác thực không thành công, vui lòng thử lại.',
    };
  }
}
