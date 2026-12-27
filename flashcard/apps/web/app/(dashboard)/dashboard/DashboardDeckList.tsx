"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles, AlertTriangle, ExternalLink } from "lucide-react";
import { PaginationControls } from "@/components/common/PaginationControls";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/overlays/dialog";
import { useToast } from "@/hooks/use-toast";
import { getClientErrorMessage, parseApiErrorMessage } from "@/lib/errorHandler";
import { getShopUrl } from "@/lib/sso";
import { hasFullAccess } from "@/lib/utils";
import { FACEBOOK_URL } from "@/lib/constants";

interface DeckCardProps {
  title: string;
  description: string | null;
  accessLevel: any;
  active: boolean;
  words: number;
  streak: number;
  progressPercent: number;
  expiredAt: string | null;
  deckId: string;
  showExpiry: boolean;
  isAssigned: boolean;
  unlockedBySystem?: boolean;
  isLifetime?: boolean;
  renewHref: string;
}

function DeckCard({
  title,
  accessLevel,
  active,
  words,
  streak,
  progressPercent,
  expiredAt,
  deckId,
  showExpiry,
  isAssigned,
  unlockedBySystem,
  isLifetime,
  renewHref,
}: DeckCardProps) {
  const levels = accessLevel ?? {};

  return (
    <div
      className={`bg-white rounded-2xl border-2 p-5 flex flex-col transition-all hover:shadow-md ${
        active ? "border-[#f0e0e7] hover:border-brand" : "border-red-200"
      }`}
    >
      {/* Title + badges */}
      <div className="flex items-start justify-between gap-2 mb-3">
        <h3
          className="font-bold text-[#1a1a2e] text-sm leading-snug line-clamp-2 flex-1 min-w-0 cursor-default"
          title={title}
        >
          {title}
        </h3>
        <div className="flex flex-col items-end gap-1 flex-shrink-0">
          {unlockedBySystem ? (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap bg-purple-100 text-purple-800">
              Toàn hệ thống
            </span>
          ) : isAssigned && levels.paid === true ? (
            <span
              className={`text-xs font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${
                active ? "bg-green-100 text-green-700" : "bg-red-100 text-red-600"
              }`}
            >
              {active ? "Còn hạn" : "Hết hạn"}
            </span>
          ) : (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-green-100 text-green-700 whitespace-nowrap">
              Miễn phí
            </span>
          )}
        </div>
      </div>

      {/* Content */}
      <div className="flex flex-col gap-3 flex-1">
        <div className="text-xs text-muted-foreground flex gap-3">
          <span>{words} từ</span>
          {streak > 0 && <span>Streak: {streak} ngày</span>}
        </div>

        {progressPercent > 0 && (
          <div>
            <div className="flex justify-between text-xs text-muted-foreground mb-1">
              <span>Tiến độ</span>
              <span>{progressPercent}%</span>
            </div>
            <div className="h-1.5 bg-[#f0e0e7] rounded-full overflow-hidden">
              <div
                className="h-full bg-brand rounded-full transition-all"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        )}

        {isAssigned && !active ? (
          <div className="text-xs text-red-500 font-bold bg-red-50 p-2 rounded-lg border border-red-100">
            Đã hết hạn. Gia hạn để tiếp tục học đầy đủ.
          </div>
        ) : (
          <>
            {showExpiry && expiredAt && !isLifetime && (
              <div
                className={`text-xs font-medium ${
                  active ? "text-green-600" : "text-red-500"
                }`}
              >
                Hạn: {new Date(expiredAt).toLocaleDateString("vi-VN")}
              </div>
            )}
            {showExpiry && isLifetime && (
              <div className="text-xs text-green-600 font-medium">
                Không giới hạn thời gian
              </div>
            )}
          </>
        )}
      </div>

      {/* Button */}
      <div className="mt-3">
        {active ? (
          <Link
            href={`/learning/${deckId}`}
            className="flex w-full items-center justify-center gap-1 py-2 px-4 rounded-lg bg-brand text-white text-sm font-semibold hover:bg-[#c0003a] transition-colors"
          >
            Học ngay
          </Link>
        ) : renewHref ? (
          <a
            href={renewHref}
            target="_blank"
            rel="noreferrer"
            className="flex w-full items-center justify-center gap-1.5 py-2 px-4 rounded-lg border-2 border-[#f0e0e7] text-sm font-semibold hover:border-brand hover:text-brand transition-colors"
          >
            <span>Gia hạn ngay</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        ) : (
          <span className="flex w-full items-center justify-center py-2 px-4 rounded-lg border-2 border-gray-200 text-xs text-muted-foreground">
            Đã hết hạn
          </span>
        )}
      </div>
    </div>
  );
}

interface PendingActivationItem {
  id: string;
  order_id: string;
  activation_type: string;
  payload: Record<string, any>;
  status: string;
  paid_at: string;
}

interface SystemAccessInfo {
  hasAccess: boolean;
  source: "individual" | "group" | null;
  expiredAt: string | null;
  groupName?: string | null;
}

interface DashboardDeckListProps {
  filteredUserDecks: any[];
  extraPublicDecks: any[];
  wordCountMap: Record<string, number>;
  shopUrl?: string;
  systemAccess?: SystemAccessInfo | null;
  pendingActivations?: PendingActivationItem[];
  studentGroupMembership?: { group_id: string; group_name: string } | null;
}

export function DashboardDeckList({
  filteredUserDecks,
  extraPublicDecks,
  wordCountMap,
  shopUrl,
  systemAccess,
  pendingActivations = [],
  studentGroupMembership,
}: DashboardDeckListProps) {
  const router = useRouter();
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [confirmTarget, setConfirmTarget] = useState<PendingActivationItem | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);

  const resolvedShopBase = (shopUrl || getShopUrl() || "").replace(/\/+$/, "");
  const renewHref = resolvedShopBase ? `${resolvedShopBase}/flashcard/dang-ky` : FACEBOOK_URL || "";

  const handleConfirmPending = async (id: string) => {
    setIsConfirming(true);
    try {
      const res = await fetch(`/api/me/pending-activations/${encodeURIComponent(id)}/confirm`, {
        method: "POST",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(parseApiErrorMessage(json, "Không thể kích hoạt gói."));
      }
      toast({ title: json.message || "Đã xác nhận rời nhóm cũ và kích hoạt gói mới thành công!" });
      setConfirmTarget(null);
      router.refresh();
    } catch (err: any) {
      toast({
        title: getClientErrorMessage(err, "Đã có lỗi xảy ra, vui lòng thử lại sau."),
        variant: "destructive",
      });
    } finally {
      setIsConfirming(false);
    }
  };

  const allDecks = useMemo(() => {
    const list: DeckCardProps[] = [];

    filteredUserDecks.forEach((ud: any) => {
      const deck = ud.deck as any;
      if (!deck) return;
      const expired_at = ud.expired_at as string | null;
      const levels = deck?.access_level ?? {};
      const isFree = levels.public || levels.auth;
      const unlockedBySystem = Boolean(ud.unlocked_by_system || systemAccess?.hasAccess);
      const isLifetime = Boolean(ud.is_lifetime);
      const active = isFree || unlockedBySystem || hasFullAccess(expired_at, isLifetime);
      const words = wordCountMap[ud.deck_id as string] ?? 0;

      list.push({
        title: deck.title,
        description: deck.description,
        accessLevel: deck.access_level,
        active,
        words,
        streak: (ud.streak as number) ?? 0,
        progressPercent: (ud.progress_percent as number) ?? 0,
        expiredAt: isFree ? null : unlockedBySystem && systemAccess?.expiredAt ? systemAccess.expiredAt : expired_at,
        deckId: deck.id,
        showExpiry: !isFree,
        isAssigned: true,
        unlockedBySystem,
        isLifetime,
        renewHref,
      });
    });

    (extraPublicDecks ?? []).forEach((deck: any) => {
      list.push({
        title: deck.title,
        description: deck.description,
        accessLevel: deck.access_level,
        active: true,
        words: wordCountMap[deck.id] ?? 0,
        streak: 0,
        progressPercent: 0,
        expiredAt: null,
        deckId: deck.id,
        showExpiry: false,
        isAssigned: false,
        renewHref,
      });
    });

    return list;
  }, [filteredUserDecks, extraPublicDecks, wordCountMap, systemAccess, renewHref]);

  const totalPages = Math.ceil(allDecks.length / pageSize) || 1;
  const paginatedDecks = useMemo(() => {
    const from = (page - 1) * pageSize;
    return allDecks.slice(from, from + pageSize);
  }, [allDecks, page, pageSize]);

  return (
    <div className="space-y-6">
      {/* Banner Cách B: Gói đã thanh toán chờ xác nhận rời nhóm cũ */}
      {pendingActivations.length > 0 && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-amber-900 font-extrabold text-sm">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            <span>Bạn có {pendingActivations.length} gói mới đã thanh toán chờ kích hoạt</span>
          </div>
          {pendingActivations.map((act) => (
            <div
              key={act.id}
              className="bg-white border border-amber-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div>
                <div className="font-bold text-[#1a1a2e] text-sm">
                  {act.payload?.packageLabel ||
                    (act.activation_type === "word_document_decks"
                      ? `Nhóm Flashcard Tài liệu Word (${(act.payload?.productTitles || []).join(", ")})`
                      : act.activation_type)}
                </div>
                <div className="text-muted-foreground mt-0.5">
                  Hiện bạn đang thuộc nhóm{" "}
                  <strong>{studentGroupMembership?.group_name || "của giáo viên"}</strong>. Thời hạn sử dụng sẽ tính từ lúc bạn xác nhận kích hoạt.
                </div>
              </div>
              <Button variant="brand" size="sm" onClick={() => setConfirmTarget(act)}>
                Xác nhận rời nhóm cũ &amp; Kích hoạt ngay
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* Banner Quyền Toàn hệ thống */}
      {systemAccess?.hasAccess && (
        <div className="bg-purple-50 border-2 border-purple-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-purple-600 text-white flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="font-extrabold text-sm text-purple-900">
                Toàn bộ hệ thống (Mở khóa mọi bộ thẻ trả phí hiện có &amp; tương lai)
              </div>
              <div className="text-xs text-purple-700">
                Nguồn: {systemAccess.source === "individual" ? "Gói Cá nhân A.I" : `Nhóm ${systemAccess.groupName || ""}`}
                {systemAccess.expiredAt && (
                  <> • Hạn sử dụng: <strong>{new Date(systemAccess.expiredAt).toLocaleDateString("vi-VN")}</strong></>
                )}
              </div>
            </div>
          </div>
          {renewHref && (
            <Button variant="outline" size="sm" asChild>
              <a href={renewHref} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5">
                <span>Gia hạn / Nâng cấp tại Shop</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </Button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {paginatedDecks.map((deck) => (
          <DeckCard key={deck.deckId} {...deck} />
        ))}
      </div>

      {allDecks.length > 0 && (
        <div className="bg-white rounded-2xl border-2 border-[#f0e0e7] px-4 py-2 mt-4 shadow-sm">
          <PaginationControls
            currentPage={page}
            totalPages={totalPages}
            pageSize={pageSize}
            totalItems={allDecks.length}
            onPageChange={(p) => setPage(p)}
            onPageSizeChange={(s) => {
              setPageSize(s);
              setPage(1);
            }}
            itemName="bộ flashcard"
          />
        </div>
      )}

      {/* Modal xác nhận Cách B */}
      <Dialog open={!!confirmTarget} onOpenChange={(o) => !o && !isConfirming && setConfirmTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Xác nhận rời nhóm cũ &amp; Kích hoạt gói mới</DialogTitle>
            <DialogDescription>
              Gói mới đã được thanh toán thành công và đang chờ bạn xác nhận kích hoạt.
            </DialogDescription>
          </DialogHeader>
          <div className="text-sm space-y-2 text-[#1a1a2e]">
            <p>
              Khi bấm xác nhận, bạn sẽ rời khỏi nhóm{" "}
              <strong>{studentGroupMembership?.group_name || "hiện tại"}</strong> (trả lại slot cho giáo viên) và kích hoạt gói{" "}
              <strong>{confirmTarget?.payload?.packageLabel || "Flashcard mới"}</strong>.
            </p>
            <p className="text-xs text-muted-foreground">
              Thời hạn gói mới bắt đầu tính từ thời điểm bấm xác nhận. Toàn bộ tiến độ học tập và các bộ thẻ cá nhân bạn tự mua vẫn được bảo toàn 100%.
            </p>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" disabled={isConfirming} onClick={() => setConfirmTarget(null)}>
              Để sau
            </Button>
            <Button
              variant="brand"
              disabled={isConfirming}
              onClick={() => confirmTarget && handleConfirmPending(confirmTarget.id)}
            >
              {isConfirming && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              Xác nhận &amp; Kích hoạt ngay
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
