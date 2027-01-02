import React, { useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { getSsoUrl } from '../../utils/env';

export const AuthModal: React.FC = () => {
  const { isAuthModalOpen, authModalTab, closeAuthModal } = useAuth();
  const ssoBase = getSsoUrl();

  useEffect(() => {
    if (isAuthModalOpen && typeof window !== 'undefined' && ssoBase) {
      const path = authModalTab === 'register' ? '/register' : authModalTab === 'forgot' ? '/forgot-password' : '/login';
      const redirectUrl = encodeURIComponent(window.location.href);
      window.location.href = `${ssoBase}${path}?app=shop&redirect=${redirectUrl}`;
    }
  }, [isAuthModalOpen, authModalTab, ssoBase]);

  if (!isAuthModalOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-sm border border-gray-200 shadow-2xl max-w-sm w-full p-6 text-center space-y-3">
        {ssoBase ? (
          <>
            <div className="text-sm font-bold text-gray-900">Đang chuyển hướng đến Huy Tutor SSO...</div>
            <p className="text-xs text-gray-500">Đăng nhập tài khoản dùng chung trên toàn hệ thống.</p>
          </>
        ) : (
          <>
            <div className="text-sm font-bold text-[#e60049]">Cổng đăng nhập SSO hiện chưa sẵn sàng</div>
            <p className="text-xs text-gray-600">
              Tính năng đăng nhập qua SSO hiện chưa được cấu hình hoặc tạm thời không khả dụng. Vui lòng thử lại sau hoặc liên hệ hỗ trợ.
            </p>
          </>
        )}
        <button
          type="button"
          onClick={closeAuthModal}
          className="px-4 py-1.5 border border-gray-300 rounded-sm text-xs font-bold text-gray-700 hover:border-[#e60049] hover:text-[#e60049] transition cursor-pointer"
        >
          Đóng
        </button>
      </div>
    </div>
  );
};
