"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, CheckCircle2, XCircle, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/overlays/dialog";
import { useToast } from "@/hooks/use-toast";
import { parseApiErrorMessage } from "@/lib/errorHandler";

interface JoinRequestRow {
  id: string;
  group_id: string;
  target_user_id: string;
  requested_by: string;
  assign_all_decks: boolean;
  custom_expired_at: string | null;
  status: "pending" | "approved" | "rejected" | "cancelled";
  reviewed_at: string | null;
  reject_reason: string | null;
  created_at: string;
  target_user?: { id: string; email: string; full_name?: string; role?: string };
  requester?: { id: string; email: string; full_name?: string };
  group?: { id: string; name: string; student_capacity?: number; max_users?: number };
}

async function fetchJoinRequests(statusFilter: string) {
  const res = await fetch(
    `/api/admin/join-requests?status=${encodeURIComponent(statusFilter)}`
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(parseApiErrorMessage(json, `HTTP ${res.status}: Không thể tải hàng đợi.`));
  }
  return {
    requests: (json.requests ?? []) as JoinRequestRow[],
    pendingCount: Number(json.pendingCount ?? 0),
  };
}

export default function AdminJoinRequestsPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState<string>("pending");
  const [rejectTarget, setRejectTarget] = useState<JoinRequestRow | null>(null);
  const [rejectReason, setRejectReason] = useState<string>("");

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-join-requests", statusFilter],
    queryFn: () => fetchJoinRequests(statusFilter),
  });

  const reviewMutation = useMutation({
    mutationFn: async ({
      id,
      decision,
      reject_reason,
    }: {
      id: string;
      decision: "approve" | "reject";
      reject_reason?: string;
    }) => {
      const res = await fetch(`/api/admin/join-requests/${id}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, reject_reason }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          parseApiErrorMessage(json, `HTTP ${res.status}: Thao tác duyệt thất bại.`)
        );
      }
      return json;
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["admin-join-requests"] });
      qc.invalidateQueries({ queryKey: ["admin-join-requests-badge"] });
      setRejectTarget(null);
      setRejectReason("");
      toast({ title: res.message || "Đã xử lý yêu cầu thành công." });
    },
    onError: (err: any) => {
      toast({
        title: err?.message || "Lỗi xử lý yêu cầu hàng đợi.",
        variant: "destructive",
      });
    },
  });

  const requests = data?.requests ?? [];
  const pendingCount = data?.pendingCount ?? 0;

  return (
    <div className="p-6 max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#1a1a2e]">
            Hàng đợi duyệt học viên vào nhóm
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Xét duyệt các yêu cầu của Group Admin muốn thêm tài khoản đã tồn tại trên hệ thống vào nhóm.
          </p>
        </div>
        <div className="text-xs font-bold px-3 py-1.5 rounded-sm bg-amber-100 text-amber-900 border border-amber-200">
          Đang chờ duyệt: {pendingCount}
        </div>
      </div>

      {/* Bộ lọc trạng thái */}
      <div className="flex flex-wrap gap-2">
        {[
          { key: "pending", label: "Chờ duyệt" },
          { key: "approved", label: "Đã duyệt" },
          { key: "rejected", label: "Đã từ chối" },
          { key: "cancelled", label: "Đã hủy" },
          { key: "ALL", label: "Tất cả" },
        ].map((tab) => (
          <Button
            key={tab.key}
            size="sm"
            variant={statusFilter === tab.key ? "brand" : "outline"}
            onClick={() => setStatusFilter(tab.key)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-300 text-red-800 rounded-sm text-xs font-mono">
          {(error as Error).message}
        </div>
      )}

      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-brand" />
        </div>
      ) : (
        <div className="bg-white rounded-xl border-2 border-[#f0e0e7] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#f8f9fa] border-b-2 border-[#f0e0e7] text-left">
                  <th className="p-3 font-bold text-[#1a1a2e]">Tài khoản học viên</th>
                  <th className="p-3 font-bold text-[#1a1a2e]">Nhóm đích</th>
                  <th className="p-3 font-bold text-[#1a1a2e]">Group Admin yêu cầu</th>
                  <th className="p-3 font-bold text-[#1a1a2e]">Gán bộ đề</th>
                  <th className="p-3 font-bold text-[#1a1a2e]">Trạng thái</th>
                  <th className="p-3 font-bold text-[#1a1a2e]">Thời gian gửi</th>
                  <th className="p-3 font-bold text-[#1a1a2e] text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {requests.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-muted-foreground text-xs">
                      Không có yêu cầu nào trong mục này.
                    </td>
                  </tr>
                ) : (
                  requests.map((jr) => (
                    <tr key={jr.id} className="border-b border-[#f0e0e7] hover:bg-[#f8f9fa]">
                      <td className="p-3 font-semibold text-[#1a1a2e]">
                        <div>{jr.target_user?.email || jr.target_user_id}</div>
                        <div className="text-[11px] text-muted-foreground">
                          Role hiện tại: {jr.target_user?.role || "USER"}
                        </div>
                      </td>
                      <td className="p-3 text-xs font-semibold text-gray-800">
                        {jr.group?.name || jr.group_id}
                      </td>
                      <td className="p-3 text-xs text-gray-600">
                        {jr.requester?.email || jr.requested_by}
                      </td>
                      <td className="p-3 text-xs">
                        {jr.assign_all_decks ? "Tự động gán deck nhóm" : "Chưa gán deck"}
                      </td>
                      <td className="p-3 text-xs">
                        {jr.status === "pending" ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-amber-100 text-amber-800 font-bold">
                            <Clock className="w-3 h-3" /> Chờ duyệt
                          </span>
                        ) : jr.status === "approved" ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-emerald-100 text-emerald-800 font-bold">
                            <CheckCircle2 className="w-3 h-3" /> Đã duyệt
                          </span>
                        ) : jr.status === "rejected" ? (
                          <div>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-rose-100 text-rose-800 font-bold">
                              <XCircle className="w-3 h-3" /> Từ chối
                            </span>
                            {jr.reject_reason && (
                              <div className="text-[10px] text-rose-700 mt-0.5">
                                {jr.reject_reason}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="px-2 py-0.5 rounded-sm bg-gray-100 text-gray-600 font-bold">
                            Đã hủy
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-xs text-muted-foreground">
                        {new Date(jr.created_at).toLocaleString("vi-VN")}
                      </td>
                      <td className="p-3 text-right">
                        {jr.status === "pending" ? (
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="brand"
                              disabled={reviewMutation.isPending}
                              onClick={() =>
                                reviewMutation.mutate({ id: jr.id, decision: "approve" })
                              }
                            >
                              Phê duyệt
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-red-600 border-red-200 hover:bg-red-50"
                              disabled={reviewMutation.isPending}
                              onClick={() => {
                                setRejectReason("");
                                setRejectTarget(jr);
                              }}
                            >
                              Từ chối
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">-</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Dialog open={!!rejectTarget} onOpenChange={(o) => !o && setRejectTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Từ chối yêu cầu thêm học viên</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <p>
              Từ chối đưa <strong>{rejectTarget?.target_user?.email}</strong> vào nhóm{" "}
              <strong>{rejectTarget?.group?.name}</strong> (slot sẽ được trả lại cho nhóm).
            </p>
            <Input
              placeholder="Lý do từ chối (tùy chọn)..."
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              Hủy
            </Button>
            <Button
              variant="destructive"
              disabled={reviewMutation.isPending}
              onClick={() => {
                if (rejectTarget) {
                  reviewMutation.mutate({
                    id: rejectTarget.id,
                    decision: "reject",
                    reject_reason: rejectReason,
                  });
                }
              }}
            >
              Xác nhận từ chối
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
