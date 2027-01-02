const DEVICE_KEY = 'hut_device_id';
const ONE_YEAR_SECONDS = 31536000;

function readDeviceCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const cookies = document.cookie ? document.cookie.split(';') : [];
  for (const part of cookies) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name === DEVICE_KEY) {
      const rawVal = part.slice(idx + 1).trim();
      if (!rawVal) return null;
      try {
        return decodeURIComponent(rawVal).trim() || null;
      } catch {
        return rawVal;
      }
    }
  }
  return null;
}

function persistDeviceCookie(id: string): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const cookieDomain = (process.env.COOKIE_DOMAIN || '').trim();
  const domainAttr = cookieDomain ? `Domain=${cookieDomain}; ` : '';
  const secureAttr = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie = `${DEVICE_KEY}=${encodeURIComponent(id)}; ${domainAttr}Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax${secureAttr}`;
}

export function getDeviceId(): string {
  if (typeof window === 'undefined') return 'server';

  // Read cookie first (cross-subdomain unified ID), then localStorage
  let id = readDeviceCookie();
  if (!id) {
    try {
      id = localStorage.getItem(DEVICE_KEY)?.trim() || null;
    } catch {
      id = null;
    }
  }

  if (!id) {
    id = 'dev_' + Math.random().toString(36).substring(2, 12) + Date.now().toString(36);
  }

  // Persist to BOTH localStorage and shared cookie
  try {
    localStorage.setItem(DEVICE_KEY, id);
  } catch {
    // Ignore storage quota / private mode restrictions
  }
  persistDeviceCookie(id);

  return id;
}

export function getDeviceName(): string {
  if (typeof window === 'undefined') return 'Trình duyệt Web';
  const ua = navigator.userAgent;
  let os = 'Thiết bị';
  if (/Windows/i.test(ua)) os = 'Windows PC';
  else if (/Macintosh|Mac OS/i.test(ua)) os = 'Mac';
  else if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = '';
  if (/Edg/i.test(ua)) browser = 'Edge';
  else if (/Chrome/i.test(ua)) browser = 'Chrome';
  else if (/Safari/i.test(ua)) browser = 'Safari';
  else if (/Firefox/i.test(ua)) browser = 'Firefox';

  return `${browser ? browser + ' ' : ''}${os}`.trim();
}

