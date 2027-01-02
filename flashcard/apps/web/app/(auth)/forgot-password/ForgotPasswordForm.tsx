"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Loader2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getSsoUrl } from "@/lib/sso";

export function ForgotPasswordForm() {
  const ssoBase = getSsoUrl();
  const ssoForgotUrl = ssoBase ? `${ssoBase}/forgot-password` : "";

  useEffect(() => {
    if (ssoForgotUrl) {
      window.location.href = ssoForgotUrl;
    }
  }, [ssoForgotUrl]);

  if (!ssoForgotUrl) {
    return (
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border-2 border-[#f0e0e7] p-8 text-center py-12">
        <AlertCircle className="w-8 h-8 text-amber-500 mx-auto mb-4" />
        <h2 className="text-lg font-bold text-gray-800 mb-2">Hệ thống đăng nhập chưa khả dụng</h2>
        <p className="text-xs text-muted-foreground mb-6">
          Vui lòng thử lại sau hoặc quay về trang chủ.
        </p>
        <Button variant="brand-outline" size="sm" asChild>
          <Link href="/">Quay về trang chủ</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border-2 border-[#f0e0e7] p-8 text-center py-16">
      <Loader2 className="w-8 h-8 animate-spin text-brand mx-auto mb-4" />
      <h2 className="text-lg font-bold text-gray-800 mb-1">Đang chuyển hướng đến Huy Tutor SSO...</h2>
      <p className="text-xs text-muted-foreground mb-6">Khôi phục mật khẩu tài khoản hệ thống Huy Tutor.</p>

      <Button variant="brand-outline" size="sm" asChild>
        <a href={ssoForgotUrl}>Bấm vào đây nếu trình duyệt không tự chuyển</a>
      </Button>
    </div>
  );
}
