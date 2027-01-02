function readDeviceIdCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|;\s*)hut_device_id=([^;]*)/);
  if (!match || !match[1]) return null;
  try {
    const decoded = decodeURIComponent(match[1]).trim();
    return decoded || null;
  } catch {
    return match[1].trim() || null;
  }
}

function writeDeviceIdCookie(id: string): void {
  if (typeof document === "undefined") return;
  const cookieDomain =
    typeof process !== "undefined" && process.env?.COOKIE_DOMAIN
      ? process.env.COOKIE_DOMAIN.trim()
      : "";
  const isHttps =
    typeof window !== "undefined" && window.location.protocol === "https:";
  const domainPart = cookieDomain ? `; domain=${cookieDomain}` : "";
  const securePart = isHttps ? "; Secure" : "";
  document.cookie = `hut_device_id=${encodeURIComponent(id)}; path=/; max-age=31536000; SameSite=Lax${domainPart}${securePart}`;
}

/**
 * Tạo hoặc đồng bộ device fingerprint từ cookie dùng chung (SSO -> Flashcard) và localStorage.
 */
export function getDeviceId(): string {
  if (typeof window === "undefined") return "server";

  // 1. Ưu tiên đọc cookie hut_device_id trước để tái sử dụng ID do SSO cấp trên COOKIE_DOMAIN
  const cookieId = readDeviceIdCookie();
  const stored = localStorage.getItem("hut_device_id");

  if (cookieId) {
    if (stored !== cookieId) {
      localStorage.setItem("hut_device_id", cookieId);
    }
    return cookieId;
  }

  // 2. Fallback sang localStorage nếu chưa có cookie, đồng thời ghi lại cookie chia sẻ
  if (stored) {
    writeDeviceIdCookie(stored);
    return stored;
  }

  // 3. Tạo mới từ browser fingerprint
  const parts = [
    navigator.userAgent,
    navigator.language,
    screen.colorDepth,
    screen.width + "x" + screen.height,
    new Date().getTimezoneOffset(),
    navigator.hardwareConcurrency ?? 0,
  ].join("|");

  let hash = 0;
  for (let i = 0; i < parts.length; i++) {
    hash = ((hash << 5) - hash) + parts.charCodeAt(i);
    hash |= 0;
  }
  const id = Math.abs(hash).toString(36) + "-" + Date.now().toString(36);
  localStorage.setItem("hut_device_id", id);
  writeDeviceIdCookie(id);
  return id;
}

export function getDeviceName(): string {
  if (typeof window === "undefined") return "Unknown";
  const ua = navigator.userAgent;
  let browser = "Browser";
  let os = "Unknown OS";

  if (ua.includes("Chrome") && !ua.includes("Edg")) browser = "Chrome";
  else if (ua.includes("Firefox")) browser = "Firefox";
  else if (ua.includes("Safari") && !ua.includes("Chrome")) browser = "Safari";
  else if (ua.includes("Edg")) browser = "Edge";

  if (ua.includes("Windows")) os = "Windows";
  else if (ua.includes("Mac")) os = "Mac";
  else if (ua.includes("iPhone") || ua.includes("iPad")) os = "iOS";
  else if (ua.includes("Android")) os = "Android";
  else if (ua.includes("Linux")) os = "Linux";

  return `${browser} on ${os}`;
}
