import React, { useEffect, useState } from 'react';
import { OrderRecord, formatVnd } from '../../types';
import { apiClient } from '../../api/client';
import { getClientErrorMessage } from '../../utils/errorHandler';

export interface ManualOrderRejectModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: OrderRecord | null;
  onRejectSuccess: () => Promise<void>;
  showToast: (message: string) => void;
}

const PRESET_REJECT_REASONS = [
  'Không nhận được tiền chuyển khoản khi đối soát sao kê',
  'Chuyển sai số tiền hoặc sai nội dung chuyển khoản',
  'Khách hàng yêu cầu hủy / Đơn đặt trùng',
  'Đơn hàng spam / Thông tin không hợp lệ',
];

export const ManualOrderRejectModal: React.FC<ManualOrderRejectModalProps> = ({
  isOpen,
  onClose,
  order,
  onRejectSuccess,
  showToast,
}) => {
  const [reason, setReason] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && order) {
      setReason('');
      setErrorMsg(null);
      setIsSubmitting(false);
    }
  }, [isOpen, order]);

  if (!isOpen || !order) return null;

  const productTitle = order.items?.[0]?.product_title || 'Tài liệu đặt mua';
  const trimmedReason = reason.trim();
  const trimmedLength = trimmedReason.length;
  const isReasonValid = trimmedLength >= 3 && trimmedLength <= 500;
  const canSubmit = isReasonValid && !isSubmitting;

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.rejectAdminOrder(order.order_code, {
        reason: trimmedReason,
      });
      showToast(res?.message || `Đã từ chối đơn hàng ${order.order_code}.`);
      await onRejectSuccess();
      onClose();
    } catch (err: any) {
      const detailed = getClientErrorMessage(err, true);
      setErrorMsg(detailed);
      showToast(detailed);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-2xs animate-fade-in"
      onClick={() => {
        if (!isSubmitting) onClose();
      }}
    >
      <form
        onSubmit={handleConfirmReject}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-sm border border-gray-300 shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden text-gray-800"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-gray-200 bg-gray-50 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-sm bg-rose-600 text-white shrink-0">
              TỪ CHỐI ĐƠN HÀNG
            </span>
            <h3 className="text-xs sm:text-sm font-black text-gray-900 truncate">
              [TỪ CHỐI ĐƠN HÀNG (REJECT)] - [MÃ ĐƠN {order.order_code}]
            </h3>
          </div>
          {!isSubmitting && (
            <button
              type="button"
              onClick={onClose}
              className="text-gray-400 hover:text-gray-700 text-base font-bold px-1.5 py-0.5 rounded-sm cursor-pointer shrink-0"
              aria-label="Đóng cửa sổ từ chối đơn hàng"
            >
              ✕
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs leading-relaxed flex-1">
          {errorMsg && (
            <div className="bg-red-50 border border-red-300 text-red-800 p-3 rounded-sm font-mono text-[11px] break-words">
              <strong>Lỗi thực thi:</strong> {errorMsg}
            </div>
          )}

          {/* Order Summary Box */}
          <div className="border border-gray-200 rounded-sm p-3.5 bg-gray-50 space-y-2">
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <span className="text-gray-500">Mã đơn hàng:</span>{' '}
                <strong className="text-[#e60049] font-mono">{order.order_code}</strong>
              </div>
              <div>
                <span className="text-gray-500">Tổng tiền đơn:</span>{' '}
                <strong className="text-gray-900 font-extrabold">{formatVnd(order.total_amount)}</strong>
              </div>
              <div>
                <span className="text-gray-500">Khách hàng:</span>{' '}
                <strong className="text-gray-800">{order.customer_name}</strong>
              </div>
              <div>
                <span className="text-gray-500">Nhóm:</span>{' '}
                <span className="font-semibold text-gray-700">{order.customer_group}</span>
              </div>
              <div className="col-span-2">
                <span className="text-gray-500">Email nhận tài liệu:</span>{' '}
                <span className="font-mono text-blue-700 font-semibold">{order.customer_email}</span>
              </div>
              {order.customer_phone && (
                <div className="col-span-2">
                  <span className="text-gray-500">Số điện thoại:</span>{' '}
                  <span className="font-mono text-gray-800">{order.customer_phone}</span>
                </div>
              )}
              <div className="col-span-2">
                <span className="text-gray-500">Sản phẩm &amp; Định dạng:</span>{' '}
                <span className="font-bold text-gray-900">{productTitle}</span>{' '}
                <span className="text-[#e60049] font-bold">({order.selected_format})</span>
              </div>
              <div className="col-span-2">
                <span className="text-gray-500">Cổng thanh toán:</span>{' '}
                <span className="font-semibold text-gray-800">
                  {order.payment_method === 'paypal' ? 'PayPal' : 'VietQR (SePay)'}
                </span>
              </div>
            </div>
          </div>

          {/* Preset Reasons */}
          <div className="space-y-2">
            <div className="text-[11px] font-bold text-gray-700 uppercase tracking-wide">
              Chọn nhanh lý do từ chối:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_REJECT_REASONS.map((preset) => {
                const isSelected = trimmedReason === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => setReason(preset)}
                    className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-sm border text-left transition cursor-pointer disabled:opacity-50 ${
                      isSelected
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white text-gray-700 border-gray-300 hover:border-rose-500 hover:text-rose-700'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Reason Textarea */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="manual-reject-reason"
                className="block text-xs font-bold text-gray-800"
              >
                Lý do từ chối đơn hàng (hiển thị an toàn cho khách hàng) *
              </label>
              <span
                className={`text-[10px] font-mono font-bold ${
                  trimmedLength > 500 || (trimmedLength > 0 && trimmedLength < 3)
                    ? 'text-rose-600'
                    : 'text-gray-500'
                }`}
              >
                {trimmedLength}/500
              </span>
            </div>
            <textarea
              id="manual-reject-reason"
              rows={3}
              required
              maxLength={600}
              disabled={isSubmitting}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Nhập hoặc chọn lý do từ chối (từ 3 đến 500 ký tự)..."
              className="w-full border border-gray-300 rounded-sm px-3 py-2 text-xs text-gray-900 focus:outline-none focus:border-rose-600 resize-y"
            />
            <p className="text-[10px] text-gray-500">
              Bắt buộc nhập từ 3 đến 500 ký tự (không tính khoảng trắng đầu/cuối). Hệ thống không cấp quyền tủ sách và không gửi Google Form khi đơn bị từ chối.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-gray-200 bg-gray-50 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-3.5 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 font-bold text-xs rounded-sm transition cursor-pointer disabled:opacity-50"
          >
            Hủy bỏ
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 disabled:bg-gray-300 text-white font-bold text-xs rounded-sm transition cursor-pointer disabled:cursor-not-allowed flex items-center gap-1.5 shadow-xs"
          >
            {isSubmitting ? 'Đang xử lý từ chối...' : '✕ Xác Nhận Từ Chối Đơn'}
          </button>
        </div>
      </form>
    </div>
  );
};
