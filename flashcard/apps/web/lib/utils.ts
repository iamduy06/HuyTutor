import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Tab, FlashcardRow, VocabItem, DeckContent } from "@/types";

// ─── Tailwind ──────────────────────────────────────────────────────────────

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// ─── Misc ──────────────────────────────────────────────────────────────────

export function generatePassword(length = 8): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$";
  return Array.from({ length }, () =>
    chars[Math.floor(Math.random() * chars.length)]
  ).join("");
}

export function formatDate(dateStr?: string | null): string {
  if (!dateStr) return "Chưa cập nhật";
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return "Chưa cập nhật";
  return date.toLocaleDateString("vi-VN", {
    year: "numeric", month: "long", day: "numeric",
  });
}

/**
 * Hết hạn khi:
 *   - expired_at có giá trị VÀ thời điểm đó ≤ now()
 * KHÔNG hết hạn khi:
 *   - expired_at là NULL → học mãi mãi
 */
export function isExpired(expiredAt: string | null): boolean {
  if (!expiredAt) return false;           // ← NULL = không hết hạn
  return new Date(expiredAt) <= new Date();
}

/**
 * Có quyền học đầy đủ khi:
 *   - Có record trong user_decks VÀ chưa hết hạn
 */
export function hasFullAccess(
  expiredAt: string | null | undefined,
  isLifetime?: boolean
): boolean {
  if (isLifetime === true) return true;
  if (expiredAt === undefined) return false;
  return !isExpired(expiredAt);
}

export interface DeckAccess {
  canView: boolean;
  canLearnFull: boolean;
  isPreview: boolean;
  previewLimit: number | null;
}

export interface Deck {
  id: string;
  title: string;
  description: string | null;
  level: string | null;
  level_min: string | null;
  level_max: string | null;
  access_level: {
    public: boolean;
    auth: boolean;
    paid: boolean;
    preview: boolean;
    preview_word_limit: number;
  };
  group_id: string | null;
  created_at: string;
  word_count?: number;
}

/**
 * Hàm kiểm tra quyền truy cập bộ đề trung tâm
 */
export function getDeckAccess(
  user: { role: string } | null,
  deck: { access_level: any },
  userDeck: { expired_at: string | null; is_lifetime?: boolean } | null,
  options?: { hasSystemAccess?: boolean }
): DeckAccess {
  // Admin có toàn quyền
  if ((user?.role || '').toUpperCase() === "ADMIN") {
    return { canView: true, canLearnFull: true, isPreview: false, previewLimit: null };
  }

  const levels = deck.access_level || {};
  const hasAssignment =
    userDeck !== null &&
    (userDeck.is_lifetime === true || !isExpired(userDeck.expired_at));
  const hasSystemAccess = Boolean(options?.hasSystemAccess);
  const isLoggedIn = user !== null;

  let canView = false;
  let canLearnFull = false;

  // Rule 1: Public - Không cần đăng nhập
  if (levels.public === true) {
    canView = true;
    canLearnFull = true;
  }
  // Rule 2: Auth - Dành cho thành viên đăng nhập
  else if (levels.auth === true && isLoggedIn) {
    canView = true;
    canLearnFull = true;
  }
  // Rule 3: Paid - Dành cho người mua (Toàn hệ thống hoặc deck còn hạn)
  else if (levels.paid === true && (hasSystemAccess || hasAssignment)) {
    canView = true;
    canLearnFull = true;
  }
  // Rule 4: Preview - Cho phép xem thử một phần
  else if (levels.preview === true) {
    canView = true;
    // canLearnFull remains false
  }

  return {
    canView,
    canLearnFull,
    isPreview: levels.preview === true && !canLearnFull,
    previewLimit: levels.preview_word_limit ?? 10
  };
}

export function getCefrColor(cefr: string): string {
  const map: Record<string, string> = {
    A1: "bg-green-100 text-green-800",
    A2: "bg-blue-100 text-blue-800",
    B1: "bg-yellow-100 text-yellow-800",
    B2: "bg-orange-100 text-orange-800",
    C1: "bg-purple-100 text-purple-800",
    C2: "bg-red-100 text-red-800",
  };
  return map[cefr] ?? "bg-gray-100 text-gray-700";
}

// ─── JSONB Normalisation ───────────────────────────────────────────────────
//
// 3 format có thể có trong DB:
//   Format A (mới): { tabs: [{ id, label, desc, vocabulary: [...] }, ...] }
//   Format B (cũ) : { id, label, vocabulary: [...] }   ← single unit object
//   Format C (cũ) : [{ id, label, vocabulary: [...] }] ← array of unit objects
//   Format D (cũ) : { word, phonetic, ... }             ← flat word object (row per word)
//
// extractTabs() luôn trả về Tab[] bất kể format nào.

export function extractTabs(raw: unknown): Tab[] {
  if (!raw) return [];

  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return [];
    }
  }

  if (!parsed || typeof parsed !== "object") return [];

  // Format A: { tabs: [...] }
  if (!Array.isArray(parsed) && "tabs" in parsed && Array.isArray((parsed as any).tabs)) {
    return ((parsed as any).tabs as any[])
      .filter((t) => t && typeof t === "object")
      .map((t) => ({
        ...t,
        vocabulary: Array.isArray(t.vocabulary) ? t.vocabulary : [],
      }));
  }

  // Format C: [{ id, label, vocabulary }, ...]
  if (Array.isArray(parsed)) {
    // Mảng unit
    if (parsed.length > 0 && typeof parsed[0] === "object" && parsed[0] !== null && "vocabulary" in parsed[0]) {
      return parsed.map((t: any) => ({
        ...t,
        vocabulary: Array.isArray(t?.vocabulary) ? t.vocabulary : [],
      }));
    }
    // Mảng flat word (rất hiếm)
    return [{ vocabulary: parsed as unknown as VocabItem[] }];
  }

  // Format B: { id, label, vocabulary }
  if ("vocabulary" in parsed && Array.isArray((parsed as any).vocabulary)) {
    return [parsed as Tab];
  }

  // Format D: { word, phonetic, meaning, ... } ← flat word row
  if ("word" in parsed) {
    return [{ vocabulary: [parsed as unknown as VocabItem] }];
  }

  return [];
}

/**
 * Lấy tất cả từ vựng flatten từ 1 row DB
 */
export function extractVocab(row: FlashcardRow): VocabItem[] {
  return extractTabs(row.content).flatMap(t => t.vocabulary ?? []);
}

/**
 * Đếm tổng số từ trong 1 row DB
 */
export function countWords(row: FlashcardRow): number {
  return extractVocab(row).length;
}

/**
 * Chuẩn hoá synonyms/antonyms:
 *   "word1, word2" → ["word1", "word2"]
 *   ["word1", "word2"] → ["word1", "word2"]
 */
export function toArray(val: string | string[] | undefined | null): string[] {
  if (!val) return [];
  if (Array.isArray(val)) return val.filter(Boolean);
  return val.split(",").map(s => s.trim()).filter(Boolean);
}
