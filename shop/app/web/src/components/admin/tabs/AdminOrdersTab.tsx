import React, { useEffect, useMemo, useState } from 'react';
import { apiClient } from '../../../api/client';
import {
  FORMAT_TO_GOOGLE_FORM_MAP,
  formatVnd,
  OrderRecord,
  SiteConfigs,
} from '../../../types';
import { getClientErrorMessage } from '../../../utils/errorHandler';
import { ManualOrderRejectModal } from '../ManualOrderRejectModal';
import { ManualPaymentConfirmModal } from '../ManualPaymentConfirmModal';

interface AdminOrdersTabProps {
  orders: OrderRecord[];
  siteConfigs: SiteConfigs;
  updateSiteConfig: (key: string, value: any) => Promise<void>;
  loadOverview: () => Promise<void>;
  showToast: (message: string) => void;
}

export const AdminOrdersTab: React.FC<AdminOrdersTabProps> = ({
  orders,
  siteConfigs,
  updateSiteConfig,
  loadOverview,
  showToast,
}) => {
  const [inspectedPayload, setInspectedPayload] = useState<Record<string, string> | null>(null);
  const [orderTimeFilter, setOrderTimeFilter] = useState<'ALL' | 'TODAY' | '7DAYS' | 'THIS_MONTH'>('ALL');
  const [orderStatusFilter, setOrderStatusFilter] = useState<'ALL' | 'awaiting_quote' | 'pending' | 'paid' | 'rejected'>('ALL');
  const [selectedOrderForPayment, setSelectedOrderForPayment] = useState<OrderRecord | null>(null);
  const [selectedOrderForReject, setSelectedOrderForReject] = useState<OrderRecord | null>(null);
  const [orderToReopen, setOrderToReopen] = useState<OrderRecord | null>(null);
  const [orderToQuote, setOrderToQuote] = useState<OrderRecord | null>(null);
  const [manualQuoteAmount, setManualQuoteAmount] = useState<string>('');
  const [manualQuoteNote, setManualQuoteNote] = useState<string>('');
  const [isApplyingQuote, setIsApplyingQuote] = useState<boolean>(false);
  const [quoteErrorMsg, setQuoteErrorMsg] = useState<string | null>(null);
  const [isReopeningOrder, setIsReopeningOrder] = useState<boolean>(false);
  const [reopenErrorMsg, setReopenErrorMsg] = useState<string | null>(null);
  const [resyncingOrderCode, setResyncingOrderCode] = useState<string | null>(null);

  const [enableVatInvoice, setEnableVatInvoice] = useState<boolean>(false);
  const [savingCheckoutConfig, setSavingCheckoutConfig] = useState(false);

  useEffect(() => {
    if (siteConfigs?.checkout_config !== undefined) {
      setEnableVatInvoice(Boolean(siteConfigs.checkout_config?.enable_vat_invoice));
    }
  }, [siteConfigs]);

  const handleSaveCheckoutConfig = async () => {
    setSavingCheckoutConfig(true);
    try {
      await updateSiteConfig('checkout_config', {
        enable_vat_invoice: enableVatInvoice,
      });
      showToast('Đã lưu cấu hình hiển thị tùy chọn Xuất hóa đơn VAT thành công!');
    } catch (err: any) {
      showToast(getClientErrorMessage(err, true) || err?.message || 'Lỗi lưu cấu hình Thanh toán.');
    } finally {
      setSavingCheckoutConfig(false);
    }
  };

  const handleResyncOrderForm = async (orderCode: string) => {
    setResyncingOrderCode(orderCode);
    try {
      const res = await apiClient.resyncOrderGoogleForm(orderCode);
      const firstSub = res?.syncResult?.submissions?.[0];
      if (firstSub) {
        setInspectedPayload(firstSub.payload);
      }
      showToast(`Đã kích hoạt gửi lại tài liệu cho đơn hàng ${orderCode} qua Google Form thành công!`);
      await loadOverview();
    } catch (err: any) {
      const detailed = getClientErrorMessage(err, true);
      showToast(detailed || 'Lỗi gửi lại tài liệu qua Google Form.');
    } finally {
      setResyncingOrderCode(null);
    }
  };

  const handleConfirmReopenOrder = async () => {
    if (!orderToReopen || isReopeningOrder) return;
    setIsReopeningOrder(true);
    setReopenErrorMsg(null);
    try {
      const res = await apiClient.reopenAdminOrder(orderToReopen.order_code);
      showToast(
        res?.message ||
          `Đã khôi phục đơn hàng ${orderToReopen.order_code} về trạng thái chờ duyệt (pending).`
      );
      setOrderToReopen(null);
      await loadOverview();
    } catch (err: any) {
      const detailed = getClientErrorMessage(err, true);
      setReopenErrorMsg(detailed);
      showToast(detailed);
    } finally {
      setIsReopeningOrder(false);
    }
  };

  // 1. Lọc đơn hàng theo mốc thời gian (Tất cả, Hôm nay, 7 ngày qua, Tháng này)
  const filteredOrders = useMemo(() => {
    if (orderTimeFilter === 'ALL') return orders;
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

    return orders.filter((ord) => {
      if (!ord.created_at) return false;
      const orderDate = new Date(ord.created_at);
      if (isNaN(orderDate.getTime())) return false;

      if (orderTimeFilter === 'TODAY') return orderDate >= todayStart;
      if (orderTimeFilter === '7DAYS') return orderDate >= sevenDaysAgo;
      if (orderTimeFilter === 'THIS_MONTH') return orderDate >= monthStart;
      return true;
    });
  }, [orders, orderTimeFilter]);

  // 2. Tính toán thống kê 2 tầng từ filteredOrders
  const orderStats = useMemo(() => {
    const total = filteredOrders.length;
    let paidRev = 0;
    let pendingRev = 0;
    let rejectedRev = 0;
    let paidCount = 0;
    let pendingCount = 0;
    let rejectedCount = 0;
    let syncedPaidCount = 0;

    const paymentBreakdown = {
      sepay: { count: 0, revenue: 0 },
    };

    const formatBreakdown: Record<string, { count: number; revenue: number }> = {
      Word: { count: 0, revenue: 0 },
      PDF: { count: 0, revenue: 0 },
      Flashcard: { count: 0, revenue: 0 },
      'Trang tính': { count: 0, revenue: 0 },
      'Thiết kế': { count: 0, revenue: 0 },
    };

    const customerGroupBreakdown: Record<string, number> = {};
    let vatRequestedCount = 0;

    for (const ord of filteredOrders) {
      const amount = Number(ord.total_amount) || 0;
      if (ord.payment_status === 'paid') {
        paidRev += amount;
        paidCount++;
        if (ord.google_form_submitted) {
          syncedPaidCount++;
        }
      } else if (ord.payment_status === 'pending') {
        pendingRev += amount;
        pendingCount++;
      } else if (ord.payment_status === 'rejected') {
        rejectedRev += amount;
        rejectedCount++;
      }

      paymentBreakdown.sepay.count++;
      paymentBreakdown.sepay.revenue += amount;

      const fmt = ord.selected_format || 'Word';
      if (!formatBreakdown[fmt]) formatBreakdown[fmt] = { count: 0, revenue: 0 };
      formatBreakdown[fmt].count++;
      formatBreakdown[fmt].revenue += amount;

      const grp = ord.customer_group || 'Khác';
      customerGroupBreakdown[grp] = (customerGroupBreakdown[grp] || 0) + 1;

      if (ord.need_invoice) {
        vatRequestedCount++;
      }
    }

    const conversionRate = total > 0 ? ((paidCount / total) * 100).toFixed(1) : '0';
    const deliveryRate = paidCount > 0 ? ((syncedPaidCount / paidCount) * 100).toFixed(1) : (total > 0 ? '0' : '100');

    return {
      total,
      paidRev,
      pendingRev,
      rejectedRev,
      paidCount,
      pendingCount,
      rejectedCount,
      syncedPaidCount,
      conversionRate,
      deliveryRate,
      paymentBreakdown,
      formatBreakdown,
      customerGroupBreakdown,
      vatRequestedCount,
      vatNotRequestedCount: total - vatRequestedCount,
    };
  }, [filteredOrders]);

  const orderStatusCounts = useMemo(() => {
    let awaiting_quote = 0;
    let pending = 0;
    let paid = 0;
    let rejected = 0;
    for (const ord of filteredOrders) {
      if (ord.payment_status === 'awaiting_quote') awaiting_quote++;
      else if (ord.payment_status === 'pending') pending++;
      else if (ord.payment_status === 'paid') paid++;
      else if (ord.payment_status === 'rejected') rejected++;
    }
    return {
      all: filteredOrders.length,
      awaiting_quote,
      pending,
      paid,
      rejected,
    };
  }, [filteredOrders]);

  const displayedOrders = useMemo(() => {
    if (orderStatusFilter === 'ALL') return filteredOrders;
    return filteredOrders.filter((ord) => ord.payment_status === orderStatusFilter);
  }, [filteredOrders, orderStatusFilter]);

  return (
    <div className="space-y-5">
      {/* KHỐI 1: BẢNG THỐNG KÊ DOANH THU & ĐƠN HÀNG TOÀN DIỆN */}
      <div className="bg-white border border-gray-200 rounded-sm p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-sm bg-[#e60049] text-white">
                THỐNG KÊ DOANH THU
              </span>
              <h2 className="text-xs sm:text-sm font-black text-gray-900 uppercase">
                [BẢNG THỐNG KÊ DOANH THU &amp; ĐƠN HÀNG TOÀN DIỆN] - [THEO DÕI VÀ PHÂN TÍCH CHỈ SỐ DOANH THU, TỶ LỆ CHUYỂN ĐỔI VÀ PHÂN BỔ ĐƠN HÀNG]
              </h2>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Dữ liệu doanh thu thực thu, doanh thu chờ đối soát và phân bổ chuyên sâu theo thời gian thực.
            </p>
          </div>

          {/* Time Filter Buttons */}
          <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-sm border border-gray-200 shrink-0">
            {(['ALL', 'TODAY', '7DAYS', 'THIS_MONTH'] as const).map((filter) => {
              const labels: Record<'ALL' | 'TODAY' | '7DAYS' | 'THIS_MONTH', string> = {
                ALL: 'Tất cả thời gian',
                TODAY: 'Hôm nay',
                '7DAYS': '7 ngày qua',
                THIS_MONTH: 'Tháng này',
              };
              return (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setOrderTimeFilter(filter)}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-sm transition cursor-pointer ${
                    orderTimeFilter === filter
                      ? 'bg-[#e60049] text-white shadow-xs'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200'
                  }`}
                >
                  {labels[filter]}
                </button>
              );
            })}
          </div>
        </div>

        {/* TẦNG 1: 5 CORE KPI CARDS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-emerald-50/50 border border-emerald-200 rounded-sm p-3.5 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
              Doanh thu thực thu
            </div>
            <div className="text-lg font-black text-emerald-700">
              {formatVnd(orderStats.paidRev)}
            </div>
            <div className="text-[10px] font-medium text-emerald-600">
              ({orderStats.paidCount} đơn đã hoàn tất)
            </div>
          </div>

          <div className="bg-amber-50/50 border border-amber-200 rounded-sm p-3.5 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
              Doanh thu chờ thu
            </div>
            <div className="text-lg font-black text-amber-700">
              {formatVnd(orderStats.pendingRev)}
            </div>
            <div className="text-[10px] font-medium text-amber-600">
              ({orderStats.pendingCount} đơn đang pending)
            </div>
          </div>

          <div className="bg-blue-50/50 border border-blue-200 rounded-sm p-3.5 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-blue-800">
              Tổng đơn đặt hàng
            </div>
            <div className="text-lg font-black text-blue-700">
              {orderStats.total} đơn
            </div>
            <div className="text-[10px] font-semibold text-blue-600">
              Tỷ lệ TT: {orderStats.conversionRate}% • Từ chối: {orderStats.rejectedCount} đơn
            </div>
          </div>

          <div className="bg-rose-50/50 border border-rose-200 rounded-sm p-3.5 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-rose-800">
              Đơn cần duyệt tay
            </div>
            <div className="text-lg font-black text-rose-700">
              {orderStats.pendingCount} đơn
            </div>
            <div className="text-[10px] font-bold text-rose-600">
              {orderStats.pendingCount > 0 ? '⚠️ Cần kiểm tra bank' : '✓ Đã đối soát hết'}
            </div>
          </div>

          <div className="bg-gray-50 border border-gray-200 rounded-sm p-3.5 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-700">
              Tiến độ gửi tài liệu
            </div>
            <div className="text-lg font-black text-gray-900">
              {orderStats.syncedPaidCount}/{orderStats.paidCount} đơn
            </div>
            <div className="text-[10px] font-semibold text-emerald-700">
              Đạt {orderStats.deliveryRate}% đơn paid
            </div>
          </div>
        </div>

        {/* TẦNG 2: 4 BREAKDOWN MINI-CARDS */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="border border-gray-200 rounded-sm p-3 bg-gray-50/60 space-y-1.5">
            <div className="font-bold text-[11px] text-gray-800 uppercase flex items-center justify-between">
              <span>Cổng thanh toán</span>
              <span className="text-[10px] text-gray-500 font-mono">VietQR (SePay)</span>
            </div>
            <div className="text-[11px] text-gray-600 space-y-1 pt-1 border-t border-gray-200">
              <div className="flex justify-between">
                <span>• VietQR (SePay):</span>
                <strong className="text-gray-900">
                  {orderStats.paymentBreakdown.sepay.count} đơn ({formatVnd(orderStats.paymentBreakdown.sepay.revenue)})
                </strong>
              </div>
            </div>
          </div>

          <div className="border border-gray-200 rounded-sm p-3 bg-gray-50/60 space-y-1.5">
            <div className="font-bold text-[11px] text-gray-800 uppercase flex items-center justify-between">
              <span>Định dạng tài liệu</span>
              <span className="text-[10px] text-gray-500 font-mono">Word/PDF/Flashcard</span>
            </div>
            <div className="text-[11px] text-gray-600 space-y-1 pt-1 border-t border-gray-200">
              <div className="flex justify-between">
                <span>• Word:</span>
                <strong className="text-gray-900">{orderStats.formatBreakdown.Word?.count || 0} đơn</strong>
              </div>
              <div className="flex justify-between">
                <span>• PDF:</span>
                <strong className="text-gray-900">{orderStats.formatBreakdown.PDF?.count || 0} đơn</strong>
              </div>
              <div className="flex justify-between">
                <span>• Flashcard / Khác:</span>
                <strong className="text-gray-900">
                  {(orderStats.formatBreakdown.Flashcard?.count || 0) +
                    (orderStats.formatBreakdown['Trang tính']?.count || 0) +
                    (orderStats.formatBreakdown['Thiết kế']?.count || 0)}{' '}
                  đơn
                </strong>
              </div>
            </div>
          </div>

          <div className="border border-gray-200 rounded-sm p-3 bg-gray-50/60 space-y-1.5">
            <div className="font-bold text-[11px] text-gray-800 uppercase flex items-center justify-between">
              <span>Nhóm khách hàng</span>
              <span className="text-[10px] text-gray-500 font-mono">Đối tượng</span>
            </div>
            <div className="text-[11px] text-gray-600 space-y-1 pt-1 border-t border-gray-200">
              {Object.entries(orderStats.customerGroupBreakdown).length > 0 ? (
                Object.entries(orderStats.customerGroupBreakdown).slice(0, 3).map(([grp, count]) => (
                  <div key={grp} className="flex justify-between">
                    <span>• {grp}:</span>
                    <strong className="text-gray-900">
                      {count} đơn ({orderStats.total > 0 ? ((count / orderStats.total) * 100).toFixed(1) : 0}%)
                    </strong>
                  </div>
                ))
              ) : (
                <div className="text-gray-400 italic">Chưa có dữ liệu</div>
              )}
            </div>
          </div>

          <div className="border border-gray-200 rounded-sm p-3 bg-gray-50/60 space-y-1.5">
            <div className="font-bold text-[11px] text-gray-800 uppercase flex items-center justify-between">
              <span>Hóa đơn VAT</span>
              <span className="text-[10px] text-gray-500 font-mono">Doanh nghiệp/CN</span>
            </div>
            <div className="text-[11px] text-gray-600 space-y-1 pt-1 border-t border-gray-200">
              <div className="flex justify-between">
                <span>• Yêu cầu VAT:</span>
                <strong className="text-[#e60049]">{orderStats.vatRequestedCount} đơn</strong>
              </div>
              <div className="flex justify-between">
                <span>• Không lấy VAT:</span>
                <strong className="text-gray-900">{orderStats.vatNotRequestedCount} đơn</strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* KHỐI CẤU HÌNH FORM THANH TOÁN & TÙY CHỌN XUẤT HÓA ĐƠN VAT */}
      <div className="bg-white border border-gray-200 rounded-sm p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-sm bg-[#e60049] text-white">
                CẤU HÌNH THANH TOÁN
              </span>
              <h2 className="text-xs sm:text-sm font-black text-gray-900 uppercase">
                [CẤU HÌNH TÙY CHỌN XUẤT HÓA ĐƠN VAT] - [BẬT HOẶC TẮT HIỂN THỊ TRƯỜNG YÊU CẦU XUẤT HÓA ĐƠN VAT ĐIỆN TỬ TRÊN GIAO DIỆN THANH TOÁN]
              </h2>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Điều khiển việc hiển thị mục &ldquo;Yêu cầu xuất hóa đơn VAT điện tử&rdquo; (MST/CCCD &amp; Địa chỉ) tại cửa sổ Thanh toán của khách hàng.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSaveCheckoutConfig}
            disabled={savingCheckoutConfig}
            className="bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs px-4 py-1.5 rounded-sm transition disabled:opacity-50 shrink-0 cursor-pointer"
          >
            {savingCheckoutConfig ? 'Đang lưu...' : 'Lưu Cấu Hình Thanh Toán'}
          </button>
        </div>

        <label className="flex items-center gap-2.5 cursor-pointer select-none text-xs font-bold text-gray-800 bg-gray-50 border border-gray-200 rounded-sm p-3">
          <input
            type="checkbox"
            checked={enableVatInvoice}
            onChange={(e) => setEnableVatInvoice(e.target.checked)}
            className="accent-[#e60049] w-4 h-4 cursor-pointer"
          />
          <span>
            Hiển thị tùy chọn &ldquo;Yêu cầu xuất hóa đơn VAT điện tử&rdquo; trên giao diện Thanh toán
          </span>
          <span
            className={`ml-auto px-2 py-0.5 rounded-sm text-[10px] font-extrabold uppercase ${
              enableVatInvoice
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-gray-200 text-gray-700'
            }`}
          >
            {enableVatInvoice ? 'ĐANG HIỂN THỊ' : 'ĐANG ẨN'}
          </span>
        </label>
      </div>

      {/* KHỐI 3: DANH SÁCH ĐƠN HÀNG */}
      <div className="bg-white border border-gray-200 rounded-sm p-5 shadow-sm space-y-4">
        <div className="border-b border-gray-100 pb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-sm bg-[#e60049] text-white">
                QUẢN LÝ ĐƠN HÀNG
              </span>
              <h2 className="text-xs sm:text-sm font-black text-gray-900 uppercase">
                [DANH SÁCH ĐƠN HÀNG] - [THEO DÕI KHÁCH HÀNG, DUYỆT THANH TOÁN THỦ CÔNG, TỪ CHỐI ĐƠN VÀ ĐỒNG BỘ 14 ENTRY GOOGLE FORM]
              </h2>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Theo dõi danh sách khách hàng đặt mua ({displayedOrders.length} đơn hiển thị), trạng thái thanh toán VietQR (SePay) và đồng bộ dữ liệu vào Google Sheet.
            </p>
          </div>

          {/* Status Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5 bg-gray-100 p-1 rounded-sm border border-gray-200">
            {(
              [
                { key: 'ALL', label: 'Tất cả', count: orderStatusCounts.all },
                { key: 'awaiting_quote', label: 'Chờ báo giá', count: orderStatusCounts.awaiting_quote },
                { key: 'pending', label: 'Chờ duyệt (Pending)', count: orderStatusCounts.pending },
                { key: 'paid', label: 'Đã TT (Paid)', count: orderStatusCounts.paid },
                { key: 'rejected', label: 'Đã từ chối (Rejected)', count: orderStatusCounts.rejected },
              ] as const
            ).map((pill) => (
              <button
                key={pill.key}
                type="button"
                onClick={() => setOrderStatusFilter(pill.key)}
                className={`px-2.5 py-1 text-[11px] font-bold rounded-sm transition cursor-pointer inline-flex items-center gap-1.5 ${
                  orderStatusFilter === pill.key
                    ? pill.key === 'rejected'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'bg-[#e60049] text-white shadow-xs'
                    : 'text-gray-700 hover:text-gray-900 hover:bg-gray-200'
                }`}
              >
                <span>{pill.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-sm text-[10px] font-extrabold ${
                    orderStatusFilter === pill.key
                      ? 'bg-white/20 text-white'
                      : 'bg-white text-gray-700 border border-gray-300'
                  }`}
                >
                  {pill.count}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse border border-gray-200">
            <thead>
              <tr className="bg-gray-100 text-gray-800 font-bold">
                <th className="border border-gray-200 p-2.5 text-left">Mã đơn</th>
                <th className="border border-gray-200 p-2.5 text-left">Khách hàng / Gmail</th>
                <th className="border border-gray-200 p-2.5 text-left">
                  Định dạng &rarr; Ghi chú Form
                </th>
                <th className="border border-gray-200 p-2.5 text-left">Xuất HĐ VAT</th>
                <th className="border border-gray-200 p-2.5 text-left">Tổng tiền</th>
                <th className="border border-gray-200 p-2.5 text-left">Trạng thái</th>
                <th className="border border-gray-200 p-2.5 text-center">Chuyển trạng thái</th>
                <th className="border border-gray-200 p-2.5 text-center">Gửi lại tài liệu</th>
              </tr>
            </thead>
            <tbody>
              {displayedOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="border border-gray-200 p-6 text-center text-gray-400 italic">
                    Không có đơn hàng nào phù hợp với bộ lọc đã chọn.
                  </td>
                </tr>
              ) : (
                displayedOrders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-gray-50">
                    <td className="border border-gray-200 p-2.5 font-extrabold text-[#e60049]">
                      {ord.order_code}
                    </td>
                    <td className="border border-gray-200 p-2.5">
                      <div className="font-bold text-gray-900">{ord.customer_name}</div>
                      <div className="text-[11px] text-gray-500">
                        {ord.customer_email} • {ord.customer_group}
                      </div>
                    </td>
                    <td className="border border-gray-200 p-2.5">
                      <span className="font-bold">{ord.selected_format}</span> &rarr;{' '}
                      <span className="text-[#e60049] font-bold">
                        {FORMAT_TO_GOOGLE_FORM_MAP[ord.selected_format]}
                      </span>
                    </td>
                    <td className="border border-gray-200 p-2.5 text-[11px]">
                      {ord.need_invoice ? (
                        <span className="text-gray-800">
                          MST/CCCD: {ord.invoice_tax_or_cccd}
                          <br />
                          Đ/c: {ord.invoice_address}
                        </span>
                      ) : (
                        <span className="text-gray-400">Không (Gửi trống "")</span>
                      )}
                    </td>
                    <td className="border border-gray-200 p-2.5 font-extrabold text-gray-900">
                      {ord.payment_status === 'awaiting_quote' ? (
                        <span className="text-[11px] font-bold text-purple-700 bg-purple-50 border border-purple-200 px-1.5 py-0.5 rounded-sm">
                          Chờ báo giá
                        </span>
                      ) : (
                        formatVnd(ord.total_amount)
                      )}
                    </td>
                    <td className="border border-gray-200 p-2.5">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-sm text-[10px] font-bold ${
                          ord.payment_status === 'paid'
                            ? 'bg-emerald-100 text-emerald-800'
                            : ord.payment_status === 'rejected'
                            ? 'bg-rose-100 text-rose-800 border border-rose-200'
                            : ord.payment_status === 'awaiting_quote'
                            ? 'bg-purple-100 text-purple-800 border border-purple-200'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {ord.payment_status === 'awaiting_quote'
                          ? 'CHỜ BÁO GIÁ'
                          : ord.payment_status.toUpperCase()}
                      </span>
                      <div className="text-[10px] mt-1">
                        Form:{' '}
                        <strong>
                          {ord.google_form_submitted ? 'Đã gửi 14 Entry' : 'Chưa gửi'}
                        </strong>
                      </div>
                    </td>

                    {/* CỘT 7: CHUYỂN TRẠNG THÁI */}
                    <td className="border border-gray-200 p-2.5 text-center">
                      {ord.payment_status === 'awaiting_quote' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setQuoteErrorMsg(null);
                            setManualQuoteAmount('');
                            setManualQuoteNote('');
                            setOrderToQuote(ord);
                          }}
                          className="bg-purple-700 hover:bg-purple-800 text-white font-bold text-[11px] px-2.5 py-1 rounded-sm shadow-xs transition cursor-pointer"
                        >
                          Áp giá thủ công
                        </button>
                      ) : ord.payment_status === 'pending' ? (
                        <div className="flex flex-wrap items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedOrderForPayment(ord)}
                            className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] px-2.5 py-1 rounded-sm shadow-xs transition inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <span>⚡</span> Duyệt TT
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedOrderForReject(ord)}
                            className="bg-white border border-rose-600 text-rose-700 hover:bg-rose-600 hover:text-white font-bold text-[11px] px-2.5 py-1 rounded-sm shadow-xs transition inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            ✕ Từ chối
                          </button>
                        </div>
                      ) : ord.payment_status === 'paid' ? (
                        <div className="flex flex-col items-center">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            ✓ Đã duyệt TT
                          </span>
                          {ord.paid_at && (
                            <span className="text-[9px] text-gray-500 mt-0.5" title={ord.paid_at}>
                              {new Date(ord.paid_at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
                            </span>
                          )}
                        </div>
                      ) : ord.payment_status === 'rejected' ? (
                        <div className="flex flex-col items-center gap-1 max-w-[210px] mx-auto">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[10px] font-extrabold bg-rose-100 text-rose-800 border border-rose-200">
                            ✕ Đã từ chối
                          </span>
                          {ord.rejected_reason && (
                            <span
                              className="text-[10px] text-rose-700 truncate max-w-full block"
                              title={ord.rejected_reason}
                            >
                              {ord.rejected_reason}
                            </span>
                          )}
                          {ord.rejected_at && (
                            <span className="text-[9px] text-gray-500" title={ord.rejected_at}>
                              {new Date(ord.rejected_at).toLocaleString('vi-VN', {
                                timeZone: 'Asia/Ho_Chi_Minh',
                              })}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setReopenErrorMsg(null);
                              setOrderToReopen(ord);
                            }}
                            className="mt-0.5 px-2 py-0.5 bg-white border border-gray-300 hover:border-[#e60049] hover:text-[#e60049] text-gray-700 font-bold text-[10px] rounded-sm transition cursor-pointer"
                          >
                            Khôi phục về Pending
                          </button>
                        </div>
                      ) : (
                        <span className="text-gray-400 text-xs italic">-</span>
                      )}
                    </td>

                    {/* CỘT 8: GỬI LẠI TÀI LIỆU (CHỈ HIỂN THỊ KHI PAID) */}
                    <td className="border border-gray-200 p-2.5 text-center">
                      {ord.payment_status === 'paid' ? (
                        <button
                          type="button"
                          onClick={() => handleResyncOrderForm(ord.order_code)}
                          disabled={resyncingOrderCode === ord.order_code}
                          className="bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-[11px] px-2.5 py-1 rounded-sm shadow-xs transition disabled:opacity-50 cursor-pointer"
                        >
                          {resyncingOrderCode === ord.order_code ? 'Đang gửi...' : 'Gửi lại tài liệu'}
                        </button>
                      ) : (
                        <span className="text-gray-400 text-xs italic font-medium">-</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {inspectedPayload && (
          <div className="bg-gray-900 text-emerald-400 p-4 rounded-md text-xs font-mono overflow-x-auto">
            <div className="text-white font-sans font-bold mb-2">
              Payload 14 Entry vừa gửi tới Google Form (`formResponse`):
            </div>
            <pre>{JSON.stringify(inspectedPayload, null, 2)}</pre>
          </div>
        )}
      </div>

      {/* Modal Xác thực Duyệt Thanh Toán Thủ Công 2 lần */}
      <ManualPaymentConfirmModal
        isOpen={Boolean(selectedOrderForPayment)}
        order={selectedOrderForPayment}
        onClose={() => setSelectedOrderForPayment(null)}
        onConfirmSuccess={loadOverview}
        showToast={showToast}
        onSwitchToReject={(ord) => {
          setSelectedOrderForPayment(null);
          setSelectedOrderForReject(ord);
        }}
      />

      {/* Modal Từ Chối Đơn Hàng (Reject) */}
      <ManualOrderRejectModal
        isOpen={Boolean(selectedOrderForReject)}
        order={selectedOrderForReject}
        onClose={() => setSelectedOrderForReject(null)}
        onRejectSuccess={loadOverview}
        showToast={showToast}
      />

      {/* Modal Xác Nhận Khôi Phục Đơn Hàng Đã Từ Chối Về Pending */}
      {orderToReopen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-2xs animate-fade-in"
          onClick={() => {
            if (!isReopeningOrder) setOrderToReopen(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-sm border border-gray-300 shadow-2xl max-w-md w-full overflow-hidden text-gray-800"
          >
            <div className="px-5 py-3.5 border-b border-gray-200 bg-gray-50 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-sm bg-amber-600 text-white shrink-0">
                  KHÔI PHỤC ĐƠN HÀNG
                </span>
                <h3 className="text-xs font-black text-gray-900 truncate">
                  [KHÔI PHỤC ĐƠN HÀNG VỀ PENDING] - [MÃ ĐƠN {orderToReopen.order_code}]
                </h3>
              </div>
              {!isReopeningOrder && (
                <button
                  type="button"
                  onClick={() => setOrderToReopen(null)}
                  className="text-gray-400 hover:text-gray-700 text-base font-bold px-1.5 py-0.5 rounded-sm cursor-pointer shrink-0"
                  aria-label="Đóng cửa sổ khôi phục đơn hàng"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="p-5 space-y-3 text-xs leading-relaxed">
              {reopenErrorMsg && (
                <div className="bg-red-50 border border-red-300 text-red-800 p-3 rounded-sm font-mono text-[11px] break-words">
                  <strong>Lỗi thực thi:</strong> {reopenErrorMsg}
                </div>
              )}

              <div className="border border-gray-200 rounded-sm p-3 bg-gray-50 space-y-1.5 text-[11px]">
                <div>
                  <span className="text-gray-500">Khách hàng:</span>{' '}
                  <strong className="text-gray-900">{orderToReopen.customer_name}</strong> ({orderToReopen.customer_email})
                </div>
                <div>
                  <span className="text-gray-500">Tổng tiền:</span>{' '}
                  <strong className="text-[#e60049]">{formatVnd(orderToReopen.total_amount)}</strong>
                </div>
                {orderToReopen.rejected_reason && (
                  <div>
                    <span className="text-gray-500">Lý do từ chối hiện tại:</span>{' '}
                    <span className="text-rose-700 font-semibold">{orderToReopen.rejected_reason}</span>
                  </div>
                )}
                {orderToReopen.rejected_at && (
                  <div>
                    <span className="text-gray-500">Thời điểm từ chối:</span>{' '}
                    <span className="text-gray-700">
                      {new Date(orderToReopen.rejected_at).toLocaleString('vi-VN', {
                        timeZone: 'Asia/Ho_Chi_Minh',
                      })}
                    </span>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-gray-700">
                Thao tác này sẽ chuyển đơn hàng về trạng thái <strong>PENDING</strong> và xóa lý do từ chối trước đó để bạn có thể duyệt thanh toán thủ công hoặc chờ đối soát lại. Không tự động cấp quyền tủ sách hay gửi form.
              </p>
            </div>

            <div className="px-5 py-3 border-t border-gray-200 bg-gray-50 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setOrderToReopen(null)}
                disabled={isReopeningOrder}
                className="px-3.5 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 font-bold text-xs rounded-sm transition cursor-pointer disabled:opacity-50"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleConfirmReopenOrder}
                disabled={isReopeningOrder}
                className="px-4 py-1.5 bg-[#e60049] hover:bg-[#cc0041] disabled:bg-gray-300 text-white font-bold text-xs rounded-sm transition cursor-pointer disabled:cursor-not-allowed shadow-xs"
              >
                {isReopeningOrder ? 'Đang khôi phục...' : 'Xác nhận Khôi phục về Pending'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Áp Giá Thủ Công Hướng 2 */}
      {orderToQuote && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
          onClick={() => {
            if (!isApplyingQuote) setOrderToQuote(null);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-sm border border-gray-300 shadow-2xl max-w-md w-full overflow-hidden text-gray-800"
          >
            <div className="px-5 py-3.5 border-b border-gray-200 bg-gray-50 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-xs font-black text-gray-900 uppercase">
                  ÁP GIÁ THỦ CÔNG (HƯỚNG 2) - MÃ ĐƠN {orderToQuote.order_code}
                </h3>
                <p className="text-[11px] text-gray-500 mt-0.5">
                  Nhập số tiền chốt để chuyển đơn sang trạng thái chờ thanh toán VietQR.
                </p>
              </div>
              {!isApplyingQuote && (
                <button
                  type="button"
                  onClick={() => setOrderToQuote(null)}
                  className="text-gray-400 hover:text-gray-700 text-base font-bold px-1.5 py-0.5 rounded-sm cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="p-5 space-y-3 text-xs">
              {quoteErrorMsg && (
                <div className="bg-red-50 border border-red-300 text-red-800 p-2.5 rounded-sm font-mono text-[11px]">
                  {quoteErrorMsg}
                </div>
              )}

              <div className="bg-gray-50 border border-gray-200 rounded-sm p-3 space-y-1 text-[11px]">
                <div>
                  <span className="text-gray-500">Khách hàng:</span>{' '}
                  <strong>{orderToQuote.customer_name}</strong> ({orderToQuote.customer_email})
                </div>
                <div>
                  <span className="text-gray-500">Gói đặt:</span>{' '}
                  <strong>{orderToQuote.items?.[0]?.product_title || 'Gói Flashcard'}</strong> (
                  {orderToQuote.flashcard_quantity || 1} tài khoản)
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Số tiền áp dụng (VNĐ) *
                </label>
                <input
                  type="number"
                  min={0}
                  value={manualQuoteAmount}
                  onChange={(e) => setManualQuoteAmount(e.target.value)}
                  placeholder="Ví dụ: 5500000"
                  className="w-full border border-gray-300 rounded-sm px-3 py-2 text-xs focus:outline-none focus:border-[#e60049]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Ghi chú báo giá (tùy chọn)
                </label>
                <input
                  type="text"
                  value={manualQuoteNote}
                  onChange={(e) => setManualQuoteNote(e.target.value)}
                  placeholder="Ví dụ: Đã thỏa thuận ưu đãi trường học qua Zalo"
                  className="w-full border border-gray-300 rounded-sm px-3 py-2 text-xs focus:outline-none focus:border-[#e60049]"
                />
              </div>
            </div>

            <div className="px-5 py-3 border-t border-gray-200 bg-gray-50 flex items-center justify-between">
              <button
                type="button"
                disabled={isApplyingQuote}
                onClick={() => setOrderToQuote(null)}
                className="px-3.5 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 font-bold text-xs rounded-sm cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={isApplyingQuote}
                onClick={async () => {
                  const amount = Number(manualQuoteAmount);
                  if (!Number.isFinite(amount) || amount < 0 || manualQuoteAmount.trim() === '') {
                    setQuoteErrorMsg('Vui lòng nhập số tiền hợp lệ >= 0.');
                    return;
                  }
                  setIsApplyingQuote(true);
                  setQuoteErrorMsg(null);
                  try {
                    const res = await apiClient.applyManualQuoteToOrder(orderToQuote.order_code, {
                      quotedAmount: amount,
                      quoteNote: manualQuoteNote,
                    });
                    showToast(res.message);
                    setOrderToQuote(null);
                    await loadOverview();
                  } catch (err: any) {
                    setQuoteErrorMsg(getClientErrorMessage(err, true) || err?.message || 'Lỗi áp giá thủ công.');
                  } finally {
                    setIsApplyingQuote(false);
                  }
                }}
                className="px-4 py-1.5 bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs rounded-sm cursor-pointer"
              >
                {isApplyingQuote ? 'Đang áp giá...' : 'Xác nhận Áp giá & Mở VietQR'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
