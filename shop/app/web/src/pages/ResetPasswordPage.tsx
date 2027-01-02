import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { getSsoUrl } from '../utils/env';

export const ResetPasswordPage: React.FC = () => {
  const ssoBase = getSsoUrl();

  useEffect(() => {
    if (typeof window !== 'undefined' && ssoBase) {
      const targetUrl = `${ssoBase}/reset-password${window.location.search || ''}`;
      window.location.href = targetUrl;
    }
  }, [ssoBase]);

  return (
    <main className="max-w-[460px] mx-auto px-4 py-16 text-center">
      <div className="bg-white border border-gray-200 rounded-sm p-8 shadow-sm space-y-3">
        {ssoBase ? (
          <>
            <h1 className="text-sm font-extrabold text-[#e60049] uppercase">
              Đang chuyển hướng đến Huy Tutor SSO...
            </h1>
            <p className="text-xs text-gray-600">
              Đặt lại mật khẩu tại SSO.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-sm font-extrabold text-[#e60049] uppercase">
              Không thể chuyển hướng đặt lại mật khẩu
            </h1>
            <p className="text-xs text-gray-600">
              Cổng xác thực SSO hiện chưa được cấu hình hoặc tạm thời không khả dụng. Vui lòng thử lại sau hoặc liên hệ hỗ trợ.
            </p>
            <div className="pt-2">
              <Link
                to="/"
                className="inline-block px-4 py-2 bg-[#e60049] text-white text-xs font-bold rounded-sm hover:bg-[#cc0041] transition"
              >
                Quay về trang chủ
              </Link>
            </div>
          </>
        )}
      </div>
    </main>
  );
};
