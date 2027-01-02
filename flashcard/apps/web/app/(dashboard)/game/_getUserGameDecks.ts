import { redirect } from "next/navigation";
import { getServerToken, getServerDeviceId } from "@/lib/serverAuth";
import { getApiUrl } from "@/lib/apiUrl";

/**
 * Lấy danh sách deck mà user có quyền truy cập qua Backend API (Render Express 5).
 * Dùng chung cho tất cả game pages.
 * Redirect về /login nếu chưa đăng nhập hoặc hết quyền.
 */
export async function getUserGameDecks() {
  const [token, deviceId] = await Promise.all([getServerToken(), getServerDeviceId()]);
  if (!token) redirect("/login");

  const apiUrl = getApiUrl();

  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };
    if (deviceId) headers["X-Device-Id"] = deviceId;

    const res = await fetch(`${apiUrl}/game/decks`, {
      headers,
      cache: "no-store",
    });

    if (!res.ok) {
      if (res.status === 401) redirect("/login");
      if (res.status === 403) {
        const errJson = await res.json().catch(() => ({}));
        if (errJson?.error?.code === "DEVICE_LIMIT_EXCEEDED" && errJson?.error?.ssoUrl) {
          redirect(errJson.error.ssoUrl);
        }
      }
      redirect("/dashboard");
    }

    const data = await res.json();
    if (!data.decks || data.decks.length === 0) {
      redirect("/dashboard");
    }
    return data.decks;
  } catch (err: any) {
    if (err?.digest?.startsWith("NEXT_REDIRECT")) throw err;
    console.error("Failed to fetch game decks from backend:", err);
    redirect("/dashboard");
  }
}
