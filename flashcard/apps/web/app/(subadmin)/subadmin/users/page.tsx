"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus, UserMinus, BookOpen, Loader2,
  Copy, Check, Shield, Shuffle,
  ChevronDown, ChevronUp, TrendingUp, BarChart,
  Sparkles, ExternalLink, Clock, XCircle
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter
} from "@/components/ui/overlays/dialog";
import { getClientErrorMessage, parseApiErrorMessage } from "@/lib/errorHandler";
import { getShopUrl } from "@/lib/sso";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { PaginationControls } from "@/components/common/PaginationControls";
import type { PaginationMeta } from "@huytutor/shared";

// ── Types ─────────────────────────────────────────────────────────────────────
interface UserDevice { id: string; device_id: string; device_name: string | null; ip_address: string | null; last_seen: string; }
interface ManagedGroup { group_id: string; groups: { id: string; name: string; max_users: number; student_capacity?: number; max_device_per_user: number; } }
interface DeckItem {
  id: string;
  title: string;
  level?: string;
  word_count?: number;
  group_expired_at?: string | null;
  max_users?: number;
  used_slots?: number;
}
interface UserDeckItem {
  id: string;
  deck_id: string;
  expired_at: string | null;
  personal_expired_at?: string | null;
  group_expired_at?: string | null;
  is_lifetime?: boolean;
  learned_count?: number;
  progress_percent?: number;
  streak?: number;
  deck?: { title: string }
}
interface UserData {
  id: string; email: string; role: string; created_at: string; max_devices?: number;
  has_system_access?: boolean;
  group_id?: string | null;
  user_decks?: UserDeckItem[];
  user_devices?: UserDevice[];
}
interface MeInfo {
  id: string; email: string; role: string;
  max_managed_users: number; current_managed: number;
  active_students?: number;
  pending_requests_count?: number;
}
interface GroupQuotas {
  student_capacity: number;
  active_students: number;
  pending_requests: number;
  system_access_quota: number;
  system_student_slots_max: number;
  active_system_students: number;
  system_access_expired_at: string | null;
  word_member_quota: number;
  word_plan_expired_at: string | null;
}
interface PerGroupQuota extends GroupQuotas {
  group_id: string;
  group_name: string;
}
interface JoinRequestItem {
  id: string;
  group_id: string;
  status: string;
  assign_all_decks: boolean;
  reject_reason?: string;
  created_at: string;
  target_user?: { id: string; email: string; full_name?: string };
  group?: { id: string; name: string };
}

// ── API helpers ───────────────────────────────────────────────────────────────
async function fetchData(page: number, limit: number, search: string) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (search.trim()) {
    params.set("search", search.trim());
  }
  const [usersRes, decksRes, joinReqRes] = await Promise.all([
    fetch(`/api/subadmin/users?${params.toString()}`),
    fetch("/api/subadmin/decks"),
    fetch("/api/subadmin/join-requests"),
  ]);
  const usersJson = await usersRes.json();
  const decksJson = await decksRes.json();
  const joinReqJson = await joinReqRes.json().catch(() => ({ requests: [] }));
  return {
    users: (usersJson.users ?? []) as UserData[],
    managedGroups: (usersJson.managed_groups ?? []) as ManagedGroup[],
    me: usersJson.me as MeInfo,
    groupQuotas: (usersJson.group_quotas ?? null) as GroupQuotas | null,
    perGroupQuotas: (usersJson.per_group_quotas ?? {}) as Record<string, PerGroupQuota>,
    shopUrl: (usersJson.shopUrl || "") as string,
    decks: (decksJson.decks ?? []) as DeckItem[],
    joinRequests: (joinReqJson.requests ?? []) as JoinRequestItem[],
    pagination: usersJson.pagination as PaginationMeta | undefined,
  };
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function SubAdminUsersPage() {
  const qc = useQueryClient();
  const { toast } = useToast();

  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [showCreate, setShowCreate] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [selectedGroup, setSelectedGroup] = useState<string>("");
  const [assignAllDecks, setAssignAllDecks] = useState(true);
  const [createAssignExpiry, setCreateAssignExpiry] = useState("");
  const [tempPw, setTempPw] = useState("");
  const [copied, setCopied] = useState(false);

  const [showAssign, setShowAssign] = useState<string | null>(null);
  const [assignDeckIds, setAssignDeckIds] = useState<Set<string>>(new Set());
  const [assignExpiry, setAssignExpiry] = useState("");

  // User removal from group state (NEVER deletes user permanently)
  const [userToRemove, setUserToRemove] = useState<UserData | null>(null);

  // Progress & Flashcard Expansion State
  const [expandedProgress, setExpandedProgress] = useState<Set<string>>(new Set());
  const [expandedFlashcards, setExpandedFlashcards] = useState<Set<string>>(new Set());

  const toggleProgress = (userId: string) => {
    const next = new Set(expandedProgress);
    if (next.has(userId)) next.delete(userId);
    else next.add(userId);
    setExpandedProgress(next);
  };

  const toggleFlashcards = (userId: string) => {
    const next = new Set(expandedFlashcards);
    if (next.has(userId)) next.delete(userId);
    else next.add(userId);
    setExpandedFlashcards(next);
  };

  // Device Management State
  const [showDevices, setShowDevices] = useState<UserData | null>(null);
  const [editMaxDevicesLocal, setEditMaxDevicesLocal] = useState("");

  // ── Data ──────────────────────────────────────────────────────────────────
  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["subadmin-data", page, pageSize, search],
    queryFn: () => fetchData(page, pageSize, search),
    placeholderData: (prev) => prev,
  });
  const pagination = data?.pagination;
  const users = data?.users ?? [];
  const decks = data?.decks ?? [];
  const managedGroups = data?.managedGroups ?? [];
  const me = data?.me;
  const groupQuotas = data?.groupQuotas;
  const perGroupQuotas = data?.perGroupQuotas ?? {};
  const perGroupList = Object.values(perGroupQuotas);
  const joinRequests = data?.joinRequests ?? [];
  const pendingJoinRequests = joinRequests.filter((jr) => jr.status === "pending");

  const shopBaseUrl = (data?.shopUrl || getShopUrl() || "").replace(/\/+$/, "");
  const shopFlashcardHref = shopBaseUrl ? `${shopBaseUrl}/flashcard/dang-ky` : "";

  // ── Mutations ─────────────────────────────────────────────────────────────
  const createUser = useMutation({
    mutationFn: async ({ email, password, groupId, assignAllDecks, expiredAt }: {
      email: string; password?: string; groupId?: string; assignAllDecks?: boolean; expiredAt?: string;
    }) => {
      const res = await fetch("/api/subadmin/users", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          role: "USER",
          password: password?.trim() || undefined,
          group_id: groupId,
          assign_all_decks: assignAllDecks,
          expired_at: expiredAt ? expiredAt + "T23:59:59Z" : ""
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(parseApiErrorMessage(d, "Không thể thêm học viên. Vui lòng thử lại."));
      return d;
    },
    onSuccess: d => {
      qc.invalidateQueries({ queryKey: ["subadmin-data"] });
      if (d.queued) {
        setShowCreate(false);
        setNewEmail("");
        setNewPassword("");
        toast({
          title: "Đã gửi yêu cầu chờ Super Admin duyệt",
          description: d.message || "Tài khoản đã tồn tại trên hệ thống và đã tạm giữ 1 slot.",
        });
      } else {
        setTempPw(d.tempPassword);
        toast({ title: "Tạo tài khoản học viên thành công!" });
      }
    },
    onError: (e: any) =>
      toast({
        title: getClientErrorMessage(e, "Không thể thêm học viên. Vui lòng kiểm tra lại thông tin."),
        variant: "destructive",
      }),
  });

  const cancelJoinRequest = useMutation({
    mutationFn: async (requestId: string) => {
      const res = await fetch(`/api/subadmin/join-requests/${requestId}`, { method: "DELETE" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(parseApiErrorMessage(d, "Không thể hủy yêu cầu."));
      return d;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["subadmin-data"] });
      toast({ title: "Đã hủy yêu cầu và giải phóng slot." });
    },
    onError: (e: any) =>
      toast({
        title: getClientErrorMessage(e, "Không thể hủy yêu cầu."),
        variant: "destructive",
      }),
  });

  const toggleSystemAccess = useMutation({
    mutationFn: async ({ userId, enable, groupId }: { userId: string; enable: boolean; groupId?: string | null }) => {
      const res = await fetch(`/api/subadmin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_system_access",
          has_system_access: enable,
          group_id: groupId || undefined,
        }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(parseApiErrorMessage(d, "Không thể cập nhật quyền Toàn hệ thống."));
      return d;
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["subadmin-data"] });
      toast({
        title: vars.enable
          ? "Đã bật quyền Toàn hệ thống cho học viên"
          : "Đã thu hồi quyền Toàn hệ thống của học viên",
      });
    },
    onError: (e: any) =>
      toast({
        title: getClientErrorMessage(e, "Không thể cập nhật quyền Toàn hệ thống."),
        variant: "destructive",
      }),
  });

  const removeFromGroup = useMutation({
    mutationFn: async (userId: string) => {
      const res = await fetch(`/api/subadmin/users/${userId}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(parseApiErrorMessage(data, "Không thể gỡ học viên khỏi nhóm."));
      }
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["subadmin-data"] });
      setUserToRemove(null);
      toast({ title: "Đã gỡ học viên khỏi nhóm thành công" });
    },
    onError: (err: any) => {
      toast({
        title: getClientErrorMessage(err, "Không thể gỡ học viên khỏi nhóm. Vui lòng thử lại sau."),
        variant: "destructive",
      });
    },
  });

  const assignDeck = useMutation({
    mutationFn: async ({ userId, deckIds, expiredAt }: { userId: string; deckIds: string[]; expiredAt: string }) => {
      for (const deckId of deckIds) {
        const deckInfo = decks.find(d => d.id === deckId);
        if (deckInfo?.group_expired_at && expiredAt) {
          const groupExp = new Date(deckInfo.group_expired_at);
          const userExp = new Date(expiredAt);
          if (userExp > groupExp) {
            throw new Error(`Flashcard "${deckInfo.title}" hết hạn vào ${groupExp.toLocaleString()}. Bạn không thể gán quá hạn này.`);
          }
        }

        const res = await fetch(`/api/subadmin/users/${userId}`, {
          method: "PATCH", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "assign_deck", deck_id: deckId, expired_at: expiredAt || null }),
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(parseApiErrorMessage(d, "Giao Flashcard thất bại."));
        }
      }
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["subadmin-data"] });
      setShowAssign(null); setAssignDeckIds(new Set()); setAssignExpiry("");
      toast({ title: `Giao ${vars.deckIds.length} Flashcard thành công!` });
    },
    onError: (e: any) => toast({ title: getClientErrorMessage(e, "Giao Flashcard thất bại."), variant: "destructive" }),
  });

  const revokeDeck = useMutation({
    mutationFn: async ({ userId, deckId }: { userId: string; deckId: string }) => {
      const res = await fetch(`/api/subadmin/users/${userId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revoke_deck", deck_id: deckId }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(parseApiErrorMessage(d, "Thu hồi Flashcard thất bại."));
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["subadmin-data"] });
      toast({ title: "Đã thu hồi Flashcard nhóm (tiến độ học của học viên được bảo toàn)" });
    },
    onError: (e: any) => toast({ title: getClientErrorMessage(e, "Thu hồi Flashcard thất bại."), variant: "destructive" }),
  });

  const updateDeviceInfo = useMutation({
    mutationFn: async ({ userId, action, deviceId, maxDevices }: { userId: string, action: string, deviceId?: string, maxDevices?: number | null }) => {
      const res = await fetch(`/api/subadmin/users/${userId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, device_id: deviceId, max_devices: maxDevices })
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(parseApiErrorMessage(d, "Thao tác thiết bị thất bại."));
      }
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["subadmin-data"] });
      if (vars.action === "change_max_devices") {
        toast({ title: "Đã cập nhật giới hạn thiết bị" });
      } else {
        toast({ title: "Thao tác thành công" });
      }
    },
    onError: (e: any) => toast({ title: getClientErrorMessage(e, "Thao tác thiết bị thất bại."), variant: "destructive" }),
  });

  // ── Derived ───────────────────────────────────────────────────────────────
  const filtered: UserData[] = users;
  const assignedUser = users.find(u => u.id === showAssign);
  const maxUsers = me?.max_managed_users ?? 20;
  const isAdmin = me?.role === "ADMIN";
  const atLimit = !isAdmin && (me?.current_managed ?? 0) >= maxUsers;
  const hasSystemQuota = Boolean(groupQuotas && groupQuotas.system_student_slots_max > 0);
  const sysQuotaActive = Boolean(
    hasSystemQuota &&
      groupQuotas?.system_access_expired_at &&
      new Date(groupQuotas.system_access_expired_at) > new Date()
  );

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="p-6 max-w-6xl">
      {/* Header */}
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#1a1a2e]">Quản lý học viên nhóm</h1>
          {!isAdmin && me && (
            <p className="text-sm text-muted-foreground mt-0.5">
              Đã dùng <strong className="text-brand">{me.current_managed}</strong> / {maxUsers} slot học viên
              {(me.pending_requests_count ?? 0) > 0 && (
                <span className="ml-1.5 text-amber-600 font-semibold">
                  (gồm {me.pending_requests_count} yêu cầu chờ duyệt)
                </span>
              )}
              {atLimit && <span className="ml-2 text-red-500 font-semibold">Đã đạt giới hạn</span>}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {shopFlashcardHref && !isAdmin && (
            <Button variant="outline" asChild>
              <a href={shopFlashcardHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5">
                <span>Mua thêm slot / Gia hạn</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </Button>
          )}
          <Button
            variant="brand"
            disabled={atLimit}
            title={atLimit ? `Đã đạt giới hạn ${maxUsers} học viên` : ""}
            onClick={() => {
              setShowCreate(true);
              setTempPw("");
              setNewEmail("");
              setNewPassword("");
              setSelectedGroup(managedGroups[0]?.group_id || "");
            }}
          >
            <Plus className="w-4 h-4" /> Thêm học viên
          </Button>
        </div>
      </div>

      {/* 2 Thanh Hạn Mức Độc Lập */}
      {!isAdmin && me && (
        <div className="space-y-3 mb-5">
          <div className={`grid grid-cols-1 ${hasSystemQuota ? "md:grid-cols-2" : ""} gap-4`}>
            <div className="bg-white rounded-xl border-2 border-[#f0e0e7] p-4">
              <div className="flex justify-between text-sm mb-2">
                <span className="font-semibold text-[#1a1a2e]">
                  Sức chứa học viên nhóm (không tính chủ nhóm)
                </span>
                <span className="text-muted-foreground font-bold">
                  {me.current_managed} / {maxUsers}
                </span>
              </div>
              <div className="h-2 bg-[#f0e0e7] rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${atLimit ? "bg-red-500" : "bg-brand"}`}
                  style={{ width: `${Math.min(100, (me.current_managed / (maxUsers || 1)) * 100)}%` }}
                />
              </div>
              <div className="text-[11px] text-muted-foreground mt-1.5 flex justify-between">
                <span>Đang học: {me.active_students ?? users.length}</span>
                <span>Chờ Super Admin duyệt: {me.pending_requests_count ?? 0}</span>
              </div>
            </div>

            {hasSystemQuota && groupQuotas && (
              <div className="bg-white rounded-xl border-2 border-purple-200 p-4">
                <div className="flex justify-between text-sm mb-2">
                  <span className="font-semibold text-purple-900 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-purple-600" />
                    Slot Toàn hệ thống (học viên)
                  </span>
                  <span className="text-purple-800 font-bold">
                    {groupQuotas.active_system_students} / {groupQuotas.system_student_slots_max}
                  </span>
                </div>
                <div className="h-2 bg-purple-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-purple-600 rounded-full transition-all"
                    style={{
                      width: `${Math.min(
                        100,
                        (groupQuotas.active_system_students / (groupQuotas.system_student_slots_max || 1)) * 100
                      )}%`,
                    }}
                  />
                </div>
                <div className="text-[11px] mt-1.5 flex justify-between">
                  <span className={sysQuotaActive ? "text-green-700 font-semibold" : "text-red-600 font-semibold"}>
                    {groupQuotas.system_access_expired_at
                      ? `${sysQuotaActive ? "Còn hạn đến:" : "Đã hết hạn:"} ${new Date(
                          groupQuotas.system_access_expired_at
                        ).toLocaleDateString("vi-VN")}`
                      : "Chưa kích hoạt"}
                  </span>
                  <span className="text-muted-foreground">
                    Tổng gói: {groupQuotas.system_access_quota} TK (gồm chủ nhóm)
                  </span>
                </div>
              </div>
            )}
          </div>

          {perGroupList.length > 1 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {perGroupList.map((pg) => {
                const pgSysActive = Boolean(
                  pg.system_student_slots_max > 0 &&
                    pg.system_access_expired_at &&
                    new Date(pg.system_access_expired_at) > new Date()
                );
                return (
                  <div
                    key={pg.group_id}
                    className="bg-white rounded-lg border border-[#f0e0e7] px-3.5 py-2.5 text-xs flex flex-col gap-1"
                  >
                    <div className="flex items-center justify-between font-bold text-[#1a1a2e]">
                      <span className="truncate">{pg.group_name}</span>
                      <span>
                        Slot HV: {pg.active_students + pg.pending_requests}/{pg.student_capacity}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      {pg.word_member_quota > 0 && (
                        <span>
                          Deck Word: {pg.word_member_quota} HV
                          {pg.word_plan_expired_at
                            ? ` (hạn ${new Date(pg.word_plan_expired_at).toLocaleDateString("vi-VN")})`
                            : ""}
                        </span>
                      )}
                      {pg.system_student_slots_max > 0 && (
                        <span className={pgSysActive ? "text-purple-700 font-semibold" : "text-red-600 font-semibold"}>
                          Toàn HT: {pg.active_system_students}/{pg.system_student_slots_max} slot HV
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Yêu cầu đang chờ Super Admin duyệt */}
      {!isAdmin && pendingJoinRequests.length > 0 && (
        <div className="mb-5 bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-amber-900 uppercase flex items-center gap-1.5">
              <Clock className="w-4 h-4" />
              Yêu cầu thêm học viên đang chờ Super Admin duyệt ({pendingJoinRequests.length})
            </span>
            <span className="text-[11px] text-amber-800">
              Mỗi yêu cầu đang tạm giữ 1 slot học viên của nhóm
            </span>
          </div>
          <div className="space-y-1.5">
            {pendingJoinRequests.map((jr) => (
              <div
                key={jr.id}
                className="bg-white border border-amber-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-bold text-[#1a1a2e]">{jr.target_user?.email}</span>
                  <span className="text-muted-foreground ml-2">
                    Gửi lúc {new Date(jr.created_at).toLocaleString("vi-VN")}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs text-red-600 border-red-200 hover:bg-red-50"
                  disabled={cancelJoinRequest.isPending}
                  onClick={() => cancelJoinRequest.mutate(jr.id)}
                >
                  <XCircle className="w-3.5 h-3.5 mr-1" />
                  Hủy yêu cầu (trả slot)
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      <Input
        placeholder="Tìm theo email..."
        value={search}
        onChange={e => { setSearch(e.target.value); setPage(1); }}
        className="mb-4 max-w-sm"
      />

      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-brand" /></div>
      ) : (
        <div className="bg-white rounded-2xl border-2 border-[#f0e0e7] overflow-hidden relative">
          {isFetching && !isLoading && (
            <div className="absolute top-0 left-0 right-0 h-1 bg-brand-light overflow-hidden z-20">
              <div className="h-full bg-brand animate-pulse w-full" />
            </div>
          )}
          <div className={`overflow-x-auto transition-opacity duration-150 ${isFetching && !isLoading ? 'opacity-60' : ''}`}>
            <table className="w-full text-sm table-fixed min-w-[1050px]">
              <thead>
                <tr className="border-b-2 border-[#f0e0e7] bg-[#f8f9fa]">
                  <th className="text-left p-3 font-bold text-[#1a1a2e] w-[20%]">Email</th>
                  <th className="text-left p-3 font-bold text-[#1a1a2e] w-[12%]">Quyền học</th>
                  <th className="text-left p-3 font-bold text-[#1a1a2e] w-[10%]">Ngày tạo</th>
                  <th className="text-left p-3 font-bold text-[#1a1a2e] w-[14%]">Flashcard</th>
                  <th className="text-left p-3 font-bold text-[#1a1a2e] w-[32%]">Tiến độ học tập</th>
                  <th className="text-left p-3 font-bold text-[#1a1a2e] w-[12%]">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(u => (
                  <tr key={u.id} className="border-b border-[#f0e0e7] hover:bg-[#f8f9fa]">
                    <td className="p-3 font-medium text-[#1a1a2e] max-w-[200px] truncate">{u.email}</td>
                    <td className="p-3">
                      <div className="flex flex-col gap-1">
                        <span className="text-xs font-bold px-2 py-0.5 rounded-full w-fit bg-brand-light text-brand">
                          {u.role}
                        </span>
                        {(() => {
                          const uQuota =
                            (u.group_id && perGroupQuotas[u.group_id]) || groupQuotas;
                          const uHasSysQuota = Boolean(
                            uQuota && uQuota.system_student_slots_max > 0
                          );
                          const uSysActive = Boolean(
                            uHasSysQuota &&
                              uQuota?.system_access_expired_at &&
                              new Date(uQuota.system_access_expired_at) > new Date()
                          );
                          if (!uHasSysQuota) return null;
                          return (
                            <button
                              type="button"
                              disabled={!uSysActive || toggleSystemAccess.isPending}
                              onClick={() =>
                                toggleSystemAccess.mutate({
                                  userId: u.id,
                                  enable: !u.has_system_access,
                                  groupId: u.group_id,
                                })
                              }
                              className={`text-[10px] font-bold px-2 py-0.5 rounded border w-fit transition cursor-pointer ${
                                u.has_system_access
                                  ? "bg-purple-600 text-white border-purple-600 hover:bg-purple-700"
                                  : "bg-white text-gray-600 border-gray-300 hover:border-purple-500"
                              }`}
                              title="Bật/tắt quyền Toàn hệ thống cho học viên"
                            >
                              {u.has_system_access ? "Toàn HT: BẬT" : "Toàn HT: TẮT"}
                            </button>
                          );
                        })()}
                      </div>
                    </td>
                    <td className="p-3 text-xs text-muted-foreground">
                      {new Date(u.created_at).toLocaleDateString("vi-VN")}
                    </td>
                    <td className="p-3 text-xs text-muted-foreground align-middle">
                      {(() => {
                        const userDecks = u.user_decks ?? [];
                        const isExpanded = expandedFlashcards.has(u.id);

                        if (userDecks.length === 0) return <span className="italic opacity-60">Chưa có</span>;

                        return (
                          <div className="flex flex-col gap-1.5">
                            <button
                              onClick={() => toggleFlashcards(u.id)}
                              className="flex items-center gap-1.5 text-brand font-bold hover:underline bg-brand-light/50 px-2 py-1 rounded-lg w-fit"
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                              <span>{userDecks.length} bộ đề</span>
                              {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            </button>

                            {isExpanded && (
                              <div className="flex flex-wrap gap-1 mt-1 p-2 bg-gray-50 rounded-xl border border-dashed border-brand/30">
                                {userDecks.map(ud => (
                                  <span key={ud.id}
                                    className="inline-flex items-center gap-1 bg-white text-brand rounded px-1.5 py-0.5 text-[10px] font-bold border border-brand/20 shadow-sm">
                                    <span className="truncate max-w-[90px]">{ud.deck?.title ?? "?"}</span>
                                    <button
                                      onClick={() => revokeDeck.mutate({ userId: u.id, deckId: ud.deck_id })}
                                      className="hover:text-red-500 transition-colors ml-0.5 flex-shrink-0"
                                      title="Thu hồi quyền nhóm">×</button>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="p-3 align-middle">
                      <div className="flex items-center gap-4 bg-gray-50/50 p-2 rounded-xl border border-gray-100 mb-1">
                        <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg shadow-sm border border-brand/10">
                          <BarChart className="w-3.5 h-3.5 text-brand" />
                          <div className="flex flex-col">
                            <span className="text-[10px] text-muted-foreground leading-none">Tổng từ học được</span>
                            <span className="text-sm font-extrabold text-brand">
                              {u.user_decks?.reduce((s, ud) => s + (ud.learned_count ?? 0), 0) ?? 0}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-lg shadow-sm border border-orange-100">
                          <TrendingUp className="w-3.5 h-3.5 text-orange-500" />
                          <div className="flex flex-col">
                            <span className="text-[10px] text-muted-foreground leading-none">Streak cao nhất</span>
                            <span className="text-sm font-extrabold text-orange-600">
                              {Math.max(0, ...(u.user_decks?.map(ud => ud.streak ?? 0) ?? [0]))}
                            </span>
                          </div>
                        </div>

                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 text-xs font-bold text-brand hover:bg-brand-light ml-auto"
                          onClick={() => toggleProgress(u.id)}
                        >
                          {expandedProgress.has(u.id) ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                          {expandedProgress.has(u.id) ? "Đóng" : "Chi tiết"}
                        </Button>
                      </div>

                      {expandedProgress.has(u.id) && (
                        <div className="mt-2 space-y-1.5 border-2 border-brand-light/50 p-3 bg-white rounded-2xl shadow-inner">
                          <div className="flex items-center gap-2 mb-2">
                            <BarChart className="w-3 h-3 text-brand" />
                            <h4 className="text-[10px] font-black text-brand uppercase tracking-widest">Tiến độ từng bộ đề</h4>
                          </div>
                          <div className="grid grid-cols-1 gap-1.5">
                            {(u.user_decks ?? []).filter(ud => (ud.learned_count ?? 0) > 0).length > 0 ? (
                              (u.user_decks ?? [])
                                .filter(ud => (ud.learned_count ?? 0) > 0)
                                .map(ud => (
                                  <div key={ud.id} className="text-[11px] flex justify-between items-center p-2 bg-brand-light/20 rounded-lg border border-brand/5">
                                    <span className="font-bold text-[#1a1a2e] truncate">{ud.deck?.title}</span>
                                    <span className="bg-white px-2 py-0.5 rounded-full border border-brand/20 text-brand font-black whitespace-nowrap">
                                      {ud.learned_count} từ · {ud.streak} streak
                                    </span>
                                  </div>
                                ))
                            ) : (
                              <p className="text-[10px] italic text-muted-foreground text-center py-2">Chưa có tiến độ học tập nào</p>
                            )}
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="flex gap-1.5 flex-wrap">
                        <Button size="sm" variant="outline" className="w-8 h-8 p-0" title="Giao Flashcard"
                          onClick={() => { setShowAssign(u.id); setAssignDeckIds(new Set()); setAssignExpiry(""); }}>
                          <BookOpen className="w-4 h-4" />
                        </Button>
                        <Button size="sm" variant="outline" className="w-8 h-8 p-0 text-purple-700 hover:bg-purple-50" title="Quản lý thiết bị"
                          onClick={() => { setEditMaxDevicesLocal(u.max_devices?.toString() || ""); setShowDevices(u); }}>
                          <Shield className="w-4 h-4" />
                        </Button>
                        <Button size="sm" variant="outline" className="px-2 h-8 text-xs text-red-600 hover:text-red-700 hover:bg-red-50" title="Gỡ khỏi nhóm"
                          onClick={() => setUserToRemove(u)}>
                          <UserMinus className="w-3.5 h-3.5 mr-1" /> Gỡ
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={6} className="p-8 text-center text-muted-foreground">
                    {users.length === 0 ? "Chưa có học viên nào trong nhóm. Nhấn \"Thêm học viên\" để bắt đầu." : "Không tìm thấy."}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="border-t border-[#f0e0e7] px-4 py-2 bg-gray-50/50">
            <PaginationControls
              currentPage={page}
              totalPages={pagination?.totalPages ?? 1}
              pageSize={pageSize}
              totalItems={pagination?.totalItems ?? users.length}
              onPageChange={(p) => setPage(p)}
              onPageSizeChange={(s) => {
                setPageSize(s);
                setPage(1);
              }}
              isLoading={isFetching}
              itemName="học viên"
            />
          </div>
        </div>
      )}

      {/* ════ Dialog: Create / Add Student ════ */}
      <Dialog open={showCreate} onOpenChange={v => {
        setShowCreate(v);
        if (!v) {
          setTempPw("");
          setCreateAssignExpiry("");
        }
      }}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Thêm học viên vào nhóm</DialogTitle></DialogHeader>
          {tempPw ? (
            <div className="space-y-3">
              <p className="text-sm text-green-700 font-semibold">Tạo tài khoản thành công! Mật khẩu khởi tạo (chỉ hiển thị 1 lần):</p>
              <div className="bg-[#f8f9fa] border-2 border-[#f0e0e7] rounded-xl p-4 flex items-center gap-3">
                <code className="flex-1 font-mono text-brand font-bold text-xl tracking-wider select-all cursor-text"
                  onClick={e => {
                    const r = document.createRange();
                    r.selectNodeContents(e.currentTarget);
                    window.getSelection()?.removeAllRanges();
                    window.getSelection()?.addRange(r);
                  }}>{tempPw}</code>
                <Button variant="outline" size="sm"
                  onClick={() => { navigator.clipboard.writeText(tempPw); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>
                  {copied ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                </Button>
              </div>
              <Button className="w-full" variant="brand" onClick={() => { setShowCreate(false); setTempPw(""); setCreateAssignExpiry(""); }}>Đóng</Button>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-muted-foreground">
                Nếu email chưa có trên hệ thống, tài khoản mới sẽ được tạo ngay. Nếu email đã tồn tại và đang là tài khoản tự do, yêu cầu sẽ được gửi tới Super Admin duyệt (tạm giữ 1 slot).
              </p>
              <div>
                <Label>Email học viên</Label>
                <Input value={newEmail} onChange={e => setNewEmail(e.target.value)}
                  placeholder="hocvien@gmail.com" className="mt-1" />
              </div>
              <div>
                <Label>Mật khẩu khởi tạo (nếu là tài khoản mới)</Label>
                <div className="flex gap-2 mt-1">
                  <Input
                    type="text"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    placeholder="Để trống dùng mặc định"
                    className="flex-1 font-mono"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    title="Tạo mật khẩu ngẫu nhiên"
                    onClick={() => setNewPassword(Math.random().toString(36).slice(-8))}
                    className="flex-shrink-0"
                  >
                    <Shuffle className="w-4 h-4" />
                  </Button>
                </div>
              </div>
              {managedGroups.length > 1 && (
                <div>
                  <Label>Nhóm quản lý</Label>
                  <Select value={selectedGroup} onValueChange={setSelectedGroup}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {managedGroups.map(mg => (
                        <SelectItem key={mg.group_id} value={mg.group_id}>{mg.groups.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="pt-2 border-t space-y-3">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="assignAllGroupDecks"
                    checked={assignAllDecks}
                    onChange={e => setAssignAllDecks(e.target.checked)}
                    className="w-4 h-4 accent-brand cursor-pointer rounded"
                  />
                  <label htmlFor="assignAllGroupDecks" className="text-sm font-medium cursor-pointer select-none">
                    Gán tất cả Flashcard hiện có của nhóm
                  </label>
                </div>
                {assignAllDecks && (
                  <div className="pl-6 space-y-1">
                    <Label htmlFor="createAssignExpiry" className="text-xs font-medium">Ngày hết hạn Flashcard</Label>
                    <Input
                      id="createAssignExpiry"
                      type="date"
                      value={createAssignExpiry}
                      onChange={e => setCreateAssignExpiry(e.target.value)}
                      className="mt-1"
                    />
                    <p className="text-[11px] text-muted-foreground italic">
                      Để trống sẽ dùng thời gian mặc định của Flashcard nhóm.
                    </p>
                  </div>
                )}
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setShowCreate(false)}>Hủy</Button>
                <Button variant="brand" disabled={!newEmail || createUser.isPending}
                  onClick={() => createUser.mutate({
                    email: newEmail,
                    password: newPassword,
                    groupId: selectedGroup,
                    assignAllDecks,
                    expiredAt: createAssignExpiry,
                  })}>
                  {createUser.isPending && <Loader2 className="w-4 h-4 animate-spin mr-1" />} Xác nhận thêm
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ════ Dialog: Assign Decks ════ */}
      <Dialog open={!!showAssign} onOpenChange={() => setShowAssign(null)}>
        <DialogContent className="max-w-md max-h-[90vh] flex flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle>Giao Flashcard — {assignedUser?.email}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 overflow-y-auto flex-1 pr-1">
            {(assignedUser?.user_decks ?? []).length > 0 && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground mb-1.5">Bộ thẻ đang có:</p>
                <div className="flex flex-wrap gap-1.5">
                  {(assignedUser?.user_decks ?? []).map(ud => (
                    <span
                      key={ud.id}
                      className="text-xs bg-brand-light text-brand px-2.5 py-1 rounded-full font-semibold inline-flex items-center gap-1.5 border border-brand/20"
                    >
                      <span>{ud.deck?.title ?? "?"}</span>
                      <button
                        type="button"
                        onClick={() => {
                          if (assignedUser) {
                            revokeDeck.mutate({ userId: assignedUser.id, deckId: ud.deck_id });
                          }
                        }}
                        disabled={revokeDeck.isPending}
                        className="hover:text-red-600 font-bold text-sm leading-none ml-0.5 transition-colors"
                        title="Thu hồi quyền nhóm"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
            <SubAssignDeckList
              decks={decks}
              assignedUser={assignedUser}
              assignDeckIds={assignDeckIds}
              setAssignDeckIds={setAssignDeckIds}
              onRevokeDeck={(deckId) => {
                if (assignedUser) {
                  revokeDeck.mutate({ userId: assignedUser.id, deckId });
                }
              }}
            />
            <div>
              <Label>Ngày hết hạn</Label>
              <Input type="date" value={assignExpiry}
                onChange={e => setAssignExpiry(e.target.value)} className="mt-1" />
              <p className="text-xs text-muted-foreground mt-1 text-red-500 font-semibold italic">Không được vượt quá hạn của nhóm (nếu có)</p>
            </div>
          </div>
          <DialogFooter className="mt-3">
            <Button variant="outline" onClick={() => setShowAssign(null)}>Hủy</Button>
            <Button variant="brand"
              disabled={assignDeckIds.size === 0 || assignDeck.isPending}
              onClick={() => assignDeck.mutate({ userId: showAssign!, deckIds: Array.from(assignDeckIds), expiredAt: assignExpiry ? assignExpiry + "T23:59:59Z" : "" })}>
              {assignDeck.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              Giao {assignDeckIds.size > 0 ? `${assignDeckIds.size} đề` : ""}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ════ Dialog: Device Management ════ */}
      <Dialog open={!!showDevices} onOpenChange={() => setShowDevices(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="text-purple-700">Quản lý thiết bị: {showDevices?.email}</DialogTitle></DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="bg-purple-50 p-3 rounded-lg">
              <Label className="text-purple-800 text-xs font-bold uppercase">Giới hạn Max Devices</Label>
              <div className="flex gap-2 mt-1">
                <Input type="number" min="1" value={editMaxDevicesLocal} placeholder="Theo hạn của nhóm" className="h-8 text-sm" onChange={e => setEditMaxDevicesLocal(e.target.value)} />
                <Button variant="brand" size="sm" className="h-8" onClick={() => updateDeviceInfo.mutate({ userId: showDevices!.id, action: "change_max_devices", maxDevices: editMaxDevicesLocal ? parseInt(editMaxDevicesLocal) : null })}>Lưu</Button>
              </div>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {!showDevices?.user_devices?.length ? <p className="text-sm italic text-gray-400 text-center py-4">Chưa có thiết bị nào.</p> : (
                showDevices.user_devices.map(dev => (
                  <div key={dev.device_id} className="p-3 border rounded-lg bg-gray-50 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-sm">{dev.device_name || "Thiết bị không tên"}</p>
                      <p className="text-[10px] text-gray-500">Last seen: {new Date(dev.last_seen).toLocaleString()}</p>
                    </div>
                  </div>
                ))
              )}
            </div>

            <Button variant="destructive" className="w-full" disabled={!showDevices?.user_devices?.length}
              onClick={() => { if (confirm("Đăng xuất user khỏi tất cả thiết bị?")) updateDeviceInfo.mutate({ userId: showDevices!.id, action: "reset_devices" }); }}>
              Thu hồi phiên đăng nhập mọi nơi
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ════ Dialog: Confirm Remove From Group (KHÔNG xóa tài khoản) ════ */}
      <Dialog
        open={!!userToRemove}
        onOpenChange={open => {
          if (!open && !removeFromGroup.isPending) setUserToRemove(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-red-600">
              <UserMinus className="w-5 h-5 text-red-500" />
              Xác nhận gỡ học viên khỏi nhóm
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              Gỡ học viên khỏi nhóm để thu hồi slot cho người khác.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-sm text-[#1a1a2e]">
            <p>
              Bạn có chắc chắn muốn gỡ{" "}
              <strong className="font-bold text-red-600">{userToRemove?.email}</strong>{" "}
              khỏi nhóm?
            </p>
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 space-y-1.5 text-xs text-amber-900">
              <ul className="list-disc pl-4 space-y-1">
                <li>
                  Học viên sẽ bị ngắt quyền truy cập bộ thẻ và quyền Toàn hệ thống từ nhóm này, đồng thời trả lại 1 slot cho nhóm.
                </li>
                <li>
                  Tài khoản SSO, Tủ sách Shop, các bộ thẻ tự mua cá nhân và toàn bộ tiến độ học được <strong>bảo toàn 100%</strong>.
                </li>
              </ul>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setUserToRemove(null)}
              disabled={removeFromGroup.isPending}
            >
              Hủy bỏ
            </Button>
            <Button
              variant="destructive"
              disabled={removeFromGroup.isPending}
              onClick={() => {
                if (userToRemove) removeFromGroup.mutate(userToRemove.id);
              }}
            >
              {removeFromGroup.isPending && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              Xác nhận gỡ khỏi nhóm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Deck assign checkbox list ──────────────────────────────────────────────────
interface SubAssignDeckListProps {
  decks: DeckItem[];
  assignedUser: UserData | undefined;
  assignDeckIds: Set<string>;
  setAssignDeckIds: (s: Set<string>) => void;
  onRevokeDeck?: (deckId: string) => void;
}

function SubAssignDeckList({
  decks,
  assignedUser,
  assignDeckIds,
  setAssignDeckIds,
  onRevokeDeck,
}: SubAssignDeckListProps) {
  const assignable = decks.filter(d => {
    const ud = assignedUser?.user_decks?.find(x => x.deck_id === d.id);
    const alreadyHasGroupDeck = Boolean(ud && ud.group_expired_at);
    const max = d.max_users ?? 20;
    const used = d.used_slots ?? 0;
    const isFull = used >= max;
    return !alreadyHasGroupDeck && !isFull;
  });
  const allSelected = assignable.length > 0 && assignable.every(d => assignDeckIds.has(d.id));

  function toggleAll() {
    const next = new Set(assignDeckIds);
    if (allSelected) {
      assignable.forEach(d => next.delete(d.id));
    } else {
      assignable.forEach(d => next.add(d.id));
    }
    setAssignDeckIds(next);
  }

  function toggleOne(id: string, checked: boolean) {
    const next = new Set(assignDeckIds);
    if (checked) next.add(id);
    else next.delete(id);
    setAssignDeckIds(next);
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <Label>Chọn Flashcard <span className="font-normal text-muted-foreground">(có thể chọn nhiều)</span></Label>
        {assignable.length > 0 && (
          <button type="button" onClick={toggleAll}
            className="text-xs font-semibold text-brand hover:underline flex-shrink-0">
            {allSelected ? "Bỏ chọn tất cả" : "Chọn tất cả"}
          </button>
        )}
      </div>
      {decks.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nhóm chưa có bộ Flashcard nào.</p>
      ) : (
        <div className="max-h-56 overflow-y-auto border-2 border-[#f0e0e7] rounded-xl divide-y divide-[#f0e0e7]">
          {decks.map(d => {
            const ud = assignedUser?.user_decks?.find(x => x.deck_id === d.id);
            const alreadyHas = Boolean(ud && ud.group_expired_at);
            const max = d.max_users ?? 20;
            const used = d.used_slots ?? 0;
            const isFull = used >= max;
            const remaining = Math.max(0, max - used);
            const disabled = Boolean(alreadyHas || isFull);
            const checked = assignDeckIds.has(d.id);

            return (
              <div
                key={d.id}
                className={[
                  "flex items-center justify-between px-3 py-2.5 transition-colors gap-2",
                  alreadyHas ? "bg-gray-50/70 opacity-60" : isFull ? "bg-red-50/40 opacity-70" : "hover:bg-brand-light/30",
                  checked && !alreadyHas ? "bg-brand-light/50" : "",
                ].join(" ")}
              >
                <label className={`flex items-center gap-3 flex-1 min-w-0 select-none ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}>
                  <input
                    type="checkbox"
                    disabled={disabled}
                    checked={checked}
                    onChange={e => toggleOne(d.id, e.target.checked)}
                    className="w-4 h-4 accent-brand flex-shrink-0 disabled:cursor-not-allowed"
                  />
                  <div className="flex-1 min-w-0">
                    <div className={`text-sm font-semibold truncate ${checked ? "text-brand" : "text-[#1a1a2e]"}`}>
                      {alreadyHas ? "✓ " : ""}{d.title}
                    </div>
                    {d.level && (
                      <div className="text-xs text-muted-foreground">
                        {d.level}
                      </div>
                    )}
                  </div>
                </label>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {alreadyHas ? (
                    <div className="flex items-center gap-1">
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-700 border border-green-200">
                        Đã gán
                      </span>
                      {onRevokeDeck && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-6 px-1.5 text-xs text-red-600 hover:text-red-700 hover:bg-red-50 font-semibold"
                          title="Gỡ bộ thẻ để giải phóng slot"
                          onClick={() => onRevokeDeck(d.id)}
                        >
                          Gỡ
                        </Button>
                      )}
                    </div>
                  ) : isFull ? (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700 border border-red-200">
                      Hết slot ({used}/{max})
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                      Còn {remaining} / {max} slots
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {assignDeckIds.size > 0 && (
        <p className="text-xs text-brand font-semibold mt-1.5">Đã chọn {assignDeckIds.size} Flashcard</p>
      )}
    </div>
  );
}
