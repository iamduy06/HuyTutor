import { getApiUrl } from './apiUrl';
import { getDeviceId } from './device';
import { getClientToken, logoutApi } from './auth';
import { getSsoUrl } from './sso';

const BASE_URL = getApiUrl();

export class ApiHttpError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
    this.code = code;
  }
}

export interface ApiResponse<T> {
  success?: boolean;
  data?: T;
  error?: {
    code?: string;
    message?: string;
    ssoUrl?: string;
  } | string;
}

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getClientToken();

  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  // SEC-007: Attach device ID header to bind request to registered device
  if (typeof window !== 'undefined') {
    try {
      const devId = getDeviceId();
      if (devId) {
        headers.set('X-Device-Id', devId);
      }
    } catch {
      /* Browser storage access blocked or server environment */
    }
  }

  const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  let url = endpoint;
  if (!endpoint.startsWith('http')) {
    if (BASE_URL) {
      if (normalizedEndpoint.startsWith('/api/v1/')) {
        url = `${BASE_URL}${normalizedEndpoint.slice(7)}`;
      } else if (normalizedEndpoint.startsWith('/api/')) {
        url = `${BASE_URL}${normalizedEndpoint.slice(4)}`;
      } else {
        url = `${BASE_URL}${normalizedEndpoint}`;
      }
    } else if (normalizedEndpoint.startsWith('/api/')) {
      url = normalizedEndpoint;
    } else {
      url = `${typeof window !== 'undefined' ? '/api' : ''}${normalizedEndpoint}`;
    }
  }

  const response = await fetch(url, {
    ...options,
    credentials: options.credentials ?? 'include',
    headers,
    signal: options.signal ?? AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    const errJson = await response.json().catch(() => ({}));
    const code = typeof errJson?.error === 'object' ? errJson?.error?.code : undefined;
    const message =
      typeof errJson?.error === 'string'
        ? errJson.error
        : errJson?.error?.message || errJson?.message || `HTTP ${response.status}: Yêu cầu thất bại`;

    if (typeof window !== 'undefined') {
      const ssoBase = getSsoUrl();
      if (response.status === 401 && (code === 'DEVICE_REVOKED' || code === 'SESSION_REVOKED')) {
        logoutApi();
        const targetSsoUrl =
          (typeof errJson?.error === 'object' && errJson?.error?.ssoUrl) ||
          (ssoBase ? `${ssoBase}/login` : '/login');
        window.location.href = targetSsoUrl;
      } else if (response.status === 403 && code === 'DEVICE_LIMIT_EXCEEDED') {
        // Preserve SSO session/cookie so /devices remains authenticated
        const targetSsoUrl =
          (typeof errJson?.error === 'object' && errJson?.error?.ssoUrl) ||
          (ssoBase ? `${ssoBase}/devices` : '/devices');
        window.location.href = targetSsoUrl;
      }
    }

    throw new ApiHttpError(message, response.status, code);
  }

  const contentType = response.headers.get('content-type');
  if (contentType && contentType.includes('application/json')) {
    const json = (await response.json()) as ApiResponse<T>;
    return json.data !== undefined ? json.data : (json as unknown as T);
  }

  return (await response.blob()) as unknown as T;
}
