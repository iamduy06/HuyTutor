import { redirect } from "next/navigation";
import { getServerToken, getServerDeviceId } from "@/lib/serverAuth";
import { getApiUrl } from "@/lib/apiUrl";
import { getShopUrl } from "@/lib/sso";
import { Users, BookOpen, UserPlus, Sparkles, ExternalLink } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export default async function SubAdminPage() {
  const [token, deviceId] = await Promise.all([getServerToken(), getServerDeviceId()]);
  if (!token) redirect("/login");

  const apiUrl = getApiUrl();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (deviceId) headers["X-Device-Id"] = deviceId;

  const res = await fetch(`${apiUrl}/subadmin/overview`, {
    headers,
    cache: "no-store",
  });

  if (!res.ok) {
    redirect("/dashboard");
  }

  const {
    me,
    managedGroups,
    managedCount,
    activeStudentsCount,
    pendingRequestsCount,
    myDecks,
    totalMaxUsers,
    systemAccessSummary,
    wordPlanSummary,
    shopUrl: apiShopUrl,
  } = await res.json();

  const isAdmin = me.role === "ADMIN";
  const shopBaseUrl = (apiShopUrl || getShopUrl() || "").replace(/\/+$/, "");
  const shopFlashcardHref = shopBaseUrl ? `${shopBaseUrl}/flashcard/dang-ky` : "";

  const sysMax = Number(systemAccessSummary?.studentSlotsMax ?? 0);
  const sysUsed = Number(systemAccessSummary?.activeSystemStudentsCount ?? 0);
  const sysExp = systemAccessSummary?.expiredAt || null;
  const sysActive = sysMax > 0 && sysExp && new Date(sysExp) > new Date();

  return (
    <div className="p-6 max-w-5xl">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#1a1a2e]">
            Quản lý Nhóm — {me.email}
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            {isAdmin
              ? "Bạn đang xem giao diện Group Admin với quyền ADMIN đầy đủ."
              : "Quản lý học viên, phân bổ Flashcard và quyền Toàn hệ thống trong phạm vi nhóm."}
          </p>
        </div>

        {shopFlashcardHref && !isAdmin && (
          <Button variant="brand" asChild>
            <a href={shopFlashcardHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5">
              <span>Mua thêm slot / Gia hạn nhóm</span>
              <ExternalLink className="w-4 h-4" />
            </a>
          </Button>
        )}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="bg-white rounded-2xl border-2 border-[#f0e0e7] p-5">
          <div className="w-10 h-10 bg-blue-50 text-blue-500 rounded-xl flex items-center justify-center mb-3">
            <Users className="w-5 h-5" />
          </div>
          <div className="text-2xl font-extrabold text-[#1a1a2e]">
            {managedCount ?? 0}
            {!isAdmin && <span className="text-base font-medium text-muted-foreground"> / {totalMaxUsers}</span>}
          </div>
          <div className="text-xs text-muted-foreground font-medium mt-1">
            {isAdmin
              ? "Tổng người dùng"
              : `Học viên (${activeStudentsCount ?? 0} đang học + ${pendingRequestsCount ?? 0} chờ duyệt)`}
          </div>
          {!isAdmin && (
            <div className="mt-2 h-1.5 bg-[#f0e0e7] rounded-full overflow-hidden">
              <div
                className="h-full bg-brand rounded-full"
                style={{ width: `${Math.min(100, ((managedCount ?? 0) / (totalMaxUsers || 1)) * 100)}%` }}
              />
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border-2 border-[#f0e0e7] p-5">
          <div className="w-10 h-10 bg-brand-light text-brand rounded-xl flex items-center justify-center mb-3">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="text-2xl font-extrabold text-[#1a1a2e]">
            {(myDecks as any[])?.length ?? 0}
          </div>
          <div className="text-xs text-muted-foreground font-medium mt-1">
            Flashcard {isAdmin ? "trong hệ thống" : "của nhóm"}
          </div>
          {!isAdmin && wordPlanSummary?.wordPlanExpiredAt && (
            <div className="text-[11px] text-muted-foreground mt-1">
              Hạn gói Word: {new Date(wordPlanSummary.wordPlanExpiredAt).toLocaleDateString("vi-VN")}
            </div>
          )}
        </div>

        {!isAdmin && (
          <div className="bg-white rounded-2xl border-2 border-[#f0e0e7] p-5">
            <div className="w-10 h-10 bg-green-50 text-green-600 rounded-xl flex items-center justify-center mb-3">
              <UserPlus className="w-5 h-5" />
            </div>
            <div className="text-2xl font-extrabold text-[#1a1a2e]">
              {Math.max(0, totalMaxUsers - (managedCount ?? 0))}
            </div>
            <div className="text-xs text-muted-foreground font-medium mt-1">Slot học viên còn lại</div>
          </div>
        )}

        {!isAdmin && (
          <div className="bg-white rounded-2xl border-2 border-[#f0e0e7] p-5">
            <div className="w-10 h-10 bg-purple-50 text-purple-600 rounded-xl flex items-center justify-center mb-3">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="text-2xl font-extrabold text-[#1a1a2e]">
              {sysUsed} <span className="text-base font-medium text-muted-foreground">/ {sysMax}</span>
            </div>
            <div className="text-xs text-muted-foreground font-medium mt-1">
              Slot Toàn hệ thống (học viên)
            </div>
            {sysExp && (
              <div className={`text-[11px] font-semibold mt-1 ${sysActive ? "text-green-600" : "text-red-500"}`}>
                {sysActive ? "Hạn:" : "Hết hạn:"} {new Date(sysExp).toLocaleDateString("vi-VN")}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Quick actions */}
      <div className="bg-white rounded-2xl border-2 border-[#f0e0e7] p-5">
        <h2 className="font-bold text-[#1a1a2e] mb-4">Thao tác nhanh</h2>
        <div className="flex flex-col gap-3">
          <Link
            href="/subadmin/users"
            className="p-3 rounded-xl border-2 border-[#f0e0e7] hover:border-brand hover:bg-brand-light transition-all group"
          >
            <div className="font-semibold text-sm text-[#1a1a2e] group-hover:text-brand">
              Quản lý học viên &amp; Phân bổ quyền
            </div>
            <div className="text-xs text-muted-foreground">
              Thêm học viên mới, gửi yêu cầu thêm tài khoản có sẵn, giao bộ thẻ và bật/tắt quyền Toàn hệ thống
            </div>
          </Link>

          {/* My assigned decks preview */}
          {!isAdmin && (myDecks as any[])?.length > 0 && (
            <div className="p-3 rounded-xl border-2 border-[#f0e0e7]">
              <div className="font-semibold text-sm text-[#1a1a2e] mb-2">
                Bộ Flashcard nhóm đang sở hữu ({(managedGroups as any[])?.[0]?.groups?.name || "Nhóm của bạn"}):
              </div>
              <div className="flex flex-wrap gap-2">
                {(myDecks as any[]).map((ud: any) => {
                  const title = ud.deck?.title ?? ud.title ?? "?";
                  const used = ud.used_slots ?? 0;
                  const max = ud.max_users ?? 20;
                  const isFull = used >= max;
                  return (
                    <div
                      key={ud.deck?.id ?? ud.id}
                      className="flex items-center gap-2 bg-[#f8f9fa] border border-[#f0e0e7] rounded-xl px-3 py-1.5 shadow-sm"
                    >
                      <span className="text-xs font-bold text-[#1a1a2e]">{title}</span>
                      <span
                        className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                          isFull
                            ? "bg-red-100 text-red-700 border border-red-200"
                            : "bg-brand-light text-brand border border-brand/20"
                        }`}
                      >
                        Đã dùng {used} / {max} slots
                      </span>
                      {ud.group_expired_at && (
                        <span className="text-[10px] text-muted-foreground">
                          Hạn: {new Date(ud.group_expired_at).toLocaleDateString("vi-VN")}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
