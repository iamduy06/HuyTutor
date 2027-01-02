import { redirect } from "next/navigation";
import Link from "next/link";
import { getServerToken, getServerDeviceId } from "@/lib/serverAuth";
import { hasFullAccess, formatDate } from "@/lib/utils";
import { getApiUrl } from "@/lib/apiUrl";
import { getShopUrl } from "@/lib/sso";
import { Flame, BookOpen, Trophy, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DashboardDeckList } from "./DashboardDeckList";

const GAMES = [
  { href: "/game/listening",       icon: "🎧", title: "Nghe & Viết",       desc: "Nghe phát âm, gõ lại từ tiếng Anh" },
  { href: "/game/multiple-choice", icon: "📝", title: "Chọn Nghĩa",        desc: "4 đáp án, chọn nghĩa đúng nhất" },
  { href: "/game/matching",        icon: "🔗", title: "Nối Từ",            desc: "Nối từ tiếng Anh với nghĩa" },
  { href: "/game/syn-ant",         icon: "↔️", title: "Đồng/Trái Nghĩa",  desc: "Nối từ đồng nghĩa, trái nghĩa" },
] as const;

export const dynamic = "force-dynamic";


export default async function DashboardPage() {
  const [token, deviceId] = await Promise.all([getServerToken(), getServerDeviceId()]);
  if (!token) redirect("/login");

  const apiUrl = getApiUrl();
  let dashboardData: any = null;

  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
    };
    if (deviceId) headers["X-Device-Id"] = deviceId;

    const res = await fetch(`${apiUrl}/me/dashboard`, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    });

    if (res.ok) {
      dashboardData = await res.json();
    } else if (res.status === 401) {
      redirect("/login");
    } else if (res.status === 403) {
      const errJson = await res.json().catch(() => ({}));
      if (errJson?.error?.code === "DEVICE_LIMIT_EXCEEDED" && errJson?.error?.ssoUrl) {
        redirect(errJson.error.ssoUrl);
      }
    }
  } catch (err: any) {
    if (err?.digest?.startsWith("NEXT_REDIRECT")) throw err;
    console.error("[Dashboard] Failed to fetch /me/dashboard:", err);
  }

  const profile = dashboardData?.profile ?? { email: "" };
  const filteredUserDecks = dashboardData?.userDecks ?? [];
  const extraPublicDecks = dashboardData?.extraPublicDecks ?? [];
  const wordCountMap = dashboardData?.wordCountMap ?? {};
  const systemAccess = dashboardData?.systemAccess ?? null;
  const pendingActivations = dashboardData?.pendingActivations ?? [];
  const studentGroupMembership = dashboardData?.studentGroupMembership ?? null;
  const shopUrl = (dashboardData?.shopUrl || getShopUrl() || "").replace(/\/+$/, "");
  const shopFlashcardHref = shopUrl ? `${shopUrl}/flashcard/dang-ky` : "";

  // Stats: count active = assigned có hạn + tất cả public
  const maxStreak = filteredUserDecks.reduce((s: number, ud: any) => Math.max(s, (ud.streak as number) ?? 0), 0);
  const totalLearned = filteredUserDecks.reduce((s: number, ud: any) => s + ((ud.learned_count as number) ?? 0), 0);
  
  const activeAssigned = filteredUserDecks.filter((ud: any) => {
    const levels = ud.deck?.access_level ?? {};
    if (levels.public === true || levels.auth === true) return true;
    if (systemAccess?.hasAccess || ud.unlocked_by_system) return true;
    return hasFullAccess(ud.expired_at as string | null, Boolean(ud.is_lifetime));
  }).length;

  const activeCount = activeAssigned + extraPublicDecks.length;
  const totalDecks = filteredUserDecks.length + extraPublicDecks.length;

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-[5%] py-10">
      <div className="mb-8">
        <h1 className="text-3xl font-extrabold text-[#1a1a2e]">
          Xin chào, <span className="text-brand">{profile?.email?.split("@")[0]}</span> 👋
        </h1>
        <p className="text-muted-foreground mt-1">Tiếp tục hành trình học từ vựng</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-10">
        {[
          { icon: <Flame className="w-5 h-5" />, label: "Streak cao nhất", value: `${maxStreak} ngày`, color: "text-orange-500", bg: "bg-orange-50" },
          { icon: <BookOpen className="w-5 h-5" />, label: "Đang học", value: `${activeCount}`, color: "text-blue-500", bg: "bg-blue-50" },
          { icon: <Trophy className="w-5 h-5" />, label: "Từ đã học", value: `${totalLearned}`, color: "text-brand", bg: "bg-brand-light" },
          { icon: <Clock className="w-5 h-5" />, label: "Tham gia", value: formatDate(profile?.created_at ?? ""), color: "text-green-500", bg: "bg-green-50" },
        ].map(s => (
          <div key={s.label} className="bg-white rounded-2xl border-2 border-[#f0e0e7] p-4 flex flex-col gap-2">
            <div className={`w-10 h-10 ${s.bg} ${s.color} rounded-xl flex items-center justify-center`}>{s.icon}</div>
            <div className="text-2xl font-extrabold text-[#1a1a2e]">{s.value}</div>
            <div className="text-xs text-muted-foreground font-medium">{s.label}</div>
          </div>
        ))}
      </div>

      {/* No decks at all */}
      {totalDecks === 0 ? (
        <div className="bg-white rounded-2xl border-2 border-dashed border-[#f0e0e7] p-10 text-center">
          <div className="text-4xl mb-3">📚</div>
          <h3 className="font-bold text-[#1a1a2e] mb-2">Bạn chưa có Flashcard nào</h3>
          <p className="text-muted-foreground text-sm mb-4">Đăng ký gói hoặc mua tài liệu có Flashcard tại Shop để bắt đầu học</p>
          <div className="flex gap-3 justify-center flex-wrap">
            {shopFlashcardHref && (
              <Button variant="brand" asChild><a href={shopFlashcardHref} target="_blank" rel="noreferrer">Đăng ký gói Flashcard</a></Button>
            )}
          </div>
          {pendingActivations.length > 0 && (
            <div className="mt-6 text-left">
              <DashboardDeckList
                filteredUserDecks={[]}
                extraPublicDecks={[]}
                wordCountMap={{}}
                shopUrl={shopUrl}
                systemAccess={systemAccess}
                pendingActivations={pendingActivations}
                studentGroupMembership={studentGroupMembership}
              />
            </div>
          )}
        </div>
      ) : (
        <>
          {/* ── Mục I: Luyện tập (Game modes) ── */}
          {filteredUserDecks.length > 0 && (
            <section className="mb-10">
              <h2 className="text-xl font-extrabold text-[#1a1a2e] mb-5">🎮 Luyện tập</h2>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {GAMES.map(game => (
                  <Link
                    key={game.href}
                    href={game.href}
                    className="bg-white rounded-2xl border-2 border-[#f0e0e7] p-5 flex flex-col gap-3
                               hover:border-brand hover:shadow-md transition-all group"
                  >
                    <div className="text-4xl">{game.icon}</div>
                    <div>
                      <div className="font-extrabold text-[#1a1a2e] text-sm group-hover:text-brand transition-colors">
                        {game.title}
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5">{game.desc}</div>
                    </div>
                    <div className="mt-auto text-xs font-bold text-brand group-hover:underline">
                      Luyện ngay →
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* ── Mục II: Học từ vựng ── */}
          <h2 className="text-xl font-extrabold text-[#1a1a2e] mb-5">📖 Bộ Flashcard của tôi</h2>
          <DashboardDeckList
            filteredUserDecks={filteredUserDecks}
            extraPublicDecks={extraPublicDecks}
            wordCountMap={wordCountMap}
            shopUrl={shopUrl}
            systemAccess={systemAccess}
            pendingActivations={pendingActivations}
            studentGroupMembership={studentGroupMembership}
          />
        </>
      )}
    </div>
  );
}
