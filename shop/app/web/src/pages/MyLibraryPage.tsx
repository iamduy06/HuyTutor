import { getClientErrorMessage, sanitizeClientRejectionReason } from '../utils/errorHandler';
import { getSsoUrl } from '../utils/env';
import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiClient } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { buildProductUrl } from '../utils/urlHelper';
import {
  CUSTOMER_GROUP_OPTIONS,
  CustomerGroupType,
  FlashcardEntitlementSummary,
  formatVnd,
  OrderRecord,
  PaymentInstruction,
  UiFormatCode,
  UserLibraryItem,
} from '../types';

type LibraryTab = 'library' | 'orders' | 'profile';

export const MyLibraryPage: React.FC = () => {
  const { user, isAdmin, logout, logoutAllDevices, setUserState } = useAuth();
  const { showToast, products, setSampleModalProduct } = useStore();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = (searchParams.get('tab') as LibraryTab) || 'library';
  const [activeTab, setActiveTab] = useState<LibraryTab>(
    ['library', 'orders', 'profile'].includes(initialTab)
      ? initialTab
      : 'library'
  );

  const [libraryItems, setLibraryItems] = useState<UserLibraryItem[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [entitlements, setEntitlements] = useState<FlashcardEntitlementSummary | null>(null);
  const [confirmingActivationId, setConfirmingActivationId] = useState<string | null>(null);
  const [qrModalOrder, setQrModalOrder] = useState<{
    order: OrderRecord;
    paymentInstruction: PaymentInstruction | null;
  } | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [formatFilter, setFormatFilter] = useState<'ALL' | UiFormatCode>('ALL');

  // Form hồ sơ
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [customerGroup, setCustomerGroup] = useState<
    CustomerGroupType | 'Giáo viên' | 'Khác' | ''
  >(user?.customerGroup || '');
  const [schoolOrOrg, setSchoolOrOrg] = useState(user?.schoolOrOrg || '');
  const [defaultInvoiceAddress, setDefaultInvoiceAddress] = useState(
    user?.defaultInvoiceAddress || ''
  );
  const [savingProfile, setSavingProfile] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [libRes, ordRes, entRes] = await Promise.all([
        apiClient.getUserLibrary(),
        apiClient.getUserOrders(),
        apiClient.getMyFlashcardEntitlements().catch(() => null),
      ]);
      setLibraryItems(libRes.items);
      setOrders(ordRes.orders);
      setEntitlements(entRes);
    } catch (err: any) {
      showToast(getClientErrorMessage(err, 'Lỗi tải dữ liệu tài khoản.'));
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmPendingActivation = async (id: string) => {
    setConfirmingActivationId(id);
    try {
      const res = await apiClient.confirmFlashcardPendingActivation(id);
      showToast(res.message);
      await loadData();
    } catch (err: any) {
      showToast(getClientErrorMessage(err, 'Không thể kích hoạt gói Flashcard.'));
    } finally {
      setConfirmingActivationId(null);
    }
  };

  const handleOpenOrderQr = async (ord: OrderRecord) => {
    try {
      const res = await apiClient.getOrderStatus(ord.order_code, ord.view_token);
      setQrModalOrder({
        order: res.order,
        paymentInstruction: res.paymentInstruction,
      });
    } catch (err: any) {
      showToast(getClientErrorMessage(err, 'Không thể tải thông tin thanh toán đơn hàng.'));
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName || '');
      setPhone(user.phone || '');
      setCustomerGroup(user.customerGroup || '');
      setSchoolOrOrg(user.schoolOrOrg || '');
      setDefaultInvoiceAddress(user.defaultInvoiceAddress || '');
    }
  }, [user]);

  const handleSelectTab = (tab: LibraryTab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };



  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await apiClient.updateUserProfile({
        fullName,
        phone,
        customerGroup,
        schoolOrOrg,
        defaultInvoiceAddress,
      });
      setUserState(res.user);
      showToast(res.message);
    } catch (err: any) {
      showToast(getClientErrorMessage(err, 'Lỗi lưu thông tin hồ sơ.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const filteredLibrary =
    formatFilter === 'ALL'
      ? libraryItems
      : libraryItems.filter((item) => item.format_code === formatFilter);

  return (
    <main className="max-w-[1360px] mx-auto px-4 py-8 space-y-6">
      {/* Header Banner */}
      <div className="bg-[#fff5f7] border border-pink-200 rounded-md p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[10px] font-extrabold text-[#e60049] uppercase tracking-wider">
            TÀI KHOẢN HỌC TẬP &amp; GIẢNG DẠY • HUY TUTOR
          </div>
          <h1 className="text-base sm:text-lg font-extrabold text-gray-900 mt-0.5">
            Xin chào, {user?.fullName}{' '}
            <span className="inline-block ml-1.5 px-2 py-0.5 text-[10px] font-bold uppercase bg-[#e60049] text-white rounded-sm">
              {user?.role === 'admin' ? 'Admin' : user?.customerGroup || 'Thành viên'}
            </span>
          </h1>
          <p className="text-xs text-gray-600 mt-1">
            Gmail nhận tài liệu: <strong>{user?.email}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <Link
              to="/admin"
              className="bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs px-3.5 py-2 rounded-sm transition"
            >
              Mở Trang Quản trị
            </Link>
          )}
          <button
            type="button"
            onClick={() => logout()}
            className="border border-gray-300 bg-white hover:border-[#e60049] hover:text-[#e60049] text-gray-700 font-bold text-xs px-3.5 py-2 rounded-sm transition"
          >
            Đăng xuất
          </button>
        </div>
      </div>

      {/* Cách B: Thông báo gói Flashcard đang chờ xác nhận rời nhóm cũ */}
      {entitlements && entitlements.pendingActivations.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-sm p-4 space-y-3">
          <div className="text-xs font-extrabold text-amber-900 uppercase">
            Bạn có {entitlements.pendingActivations.length} gói Flashcard đã thanh toán đang chờ xác nhận rời nhóm cũ
          </div>
          {entitlements.pendingActivations.map((act) => (
            <div
              key={act.id}
              className="bg-white border border-amber-200 rounded-sm p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div>
                <div className="font-bold text-gray-900">
                  {act.payload?.packageLabel ||
                    (act.activation_type === 'word_document_decks'
                      ? `Nhóm Flashcard Tài liệu Word (${(act.payload?.productTitles || []).join(', ')})`
                      : act.activation_type)}
                </div>
                <div className="text-[11px] text-gray-600 mt-0.5">
                  Thời hạn gói mới sẽ bắt đầu tính từ thời điểm bạn bấm xác nhận rời nhóm cũ. Toàn bộ tiến độ học và bộ thẻ cá nhân tự mua được bảo toàn 100%.
                </div>
              </div>
              <button
                type="button"
                disabled={confirmingActivationId === act.id}
                onClick={() => handleConfirmPendingActivation(act.id)}
                className="bg-[#e60049] hover:bg-[#cc0041] disabled:opacity-50 text-white font-bold text-xs px-4 py-2 rounded-sm transition cursor-pointer shrink-0"
              >
                {confirmingActivationId === act.id
                  ? 'Đang kích hoạt...'
                  : 'Xác nhận rời nhóm hiện tại & Kích hoạt ngay'}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        <button
          type="button"
          onClick={() => handleSelectTab('library')}
          className={`px-4 py-2 rounded-sm text-xs font-bold transition ${activeTab === 'library'
              ? 'bg-[#e60049] text-white'
              : 'bg-white text-gray-700 border border-gray-300 hover:border-[#e60049]'
            }`}
        >
          Tủ sách đã mua ({libraryItems.length})
        </button>
        <button
          type="button"
          onClick={() => handleSelectTab('orders')}
          className={`px-4 py-2 rounded-sm text-xs font-bold transition ${activeTab === 'orders'
              ? 'bg-[#e60049] text-white'
              : 'bg-white text-gray-700 border border-gray-300 hover:border-[#e60049]'
            }`}
        >
          Lịch sử đơn hàng ({orders.length})
        </button>
        <button
          type="button"
          onClick={() => handleSelectTab('profile')}
          className={`px-4 py-2 rounded-sm text-xs font-bold transition ${activeTab === 'profile'
              ? 'bg-[#e60049] text-white'
              : 'bg-white text-gray-700 border border-gray-300 hover:border-[#e60049]'
            }`}
        >
          Hồ sơ &amp; Đổi mật khẩu
        </button>
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-gray-500">
          Đang đồng bộ dữ liệu từ hệ thống...
        </div>
      ) : (
        <>
          {/* TAB 1: TỦ SÁCH CÁ NHÂN */}
          {activeTab === 'library' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {(['ALL', 'Word', 'PDF', 'Flashcard'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setFormatFilter(fmt)}
                      className={`px-3 py-1.5 rounded-sm text-xs font-bold transition ${formatFilter === fmt
                          ? 'bg-[#e60049] text-white'
                          : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                        }`}
                    >
                      {fmt === 'ALL' ? 'Tất cả định dạng' : fmt}
                    </button>
                  ))}
                </div>
                <Link
                  to="/"
                  className="text-xs font-bold text-[#e60049] hover:underline"
                >
                  Khám phá thêm tài liệu mới
                </Link>
              </div>

              {filteredLibrary.length === 0 ? (
                <div className="bg-white border border-gray-200 rounded-md p-8 text-center space-y-3">
                  <div className="text-sm font-bold text-gray-800">
                    Chưa có tài liệu nào trong danh mục này
                  </div>
                  <p className="text-xs text-gray-600 max-w-md mx-auto">
                    Ngay sau khi đơn hàng của bạn được xác nhận thanh toán thành công, toàn bộ
                    tài liệu đã mua sẽ tự động xuất hiện tại đây.
                  </p>
                  <div className="pt-1">
                    <Link
                      to="/"
                      className="inline-block bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs px-4 py-2 rounded-sm transition"
                    >
                      Xem danh mục tài liệu
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredLibrary.map((item) => {
                    const matchedProd = products.find(
                      (p) =>
                        p.slug === item.product_slug ||
                        p.id === item.product_slug ||
                        p.title === item.product_title
                    );

                    const isWord = item.format_code === 'Word';
                    const isPdf = item.format_code === 'PDF';

                    // Tìm định dạng Word hoặc PDF tương ứng cùng sản phẩm trong Tủ sách
                    const siblingWord = isPdf
                      ? libraryItems.find(
                        (lib) =>
                          (lib.product_slug === item.product_slug ||
                            lib.product_title === item.product_title) &&
                          lib.format_code === 'Word' &&
                          lib.is_active
                      )
                      : null;

                    const siblingPdf = isWord
                      ? libraryItems.find(
                        (lib) =>
                          (lib.product_slug === item.product_slug ||
                            lib.product_title === item.product_title) &&
                          lib.format_code === 'PDF' &&
                          lib.is_active
                      )
                      : null;

                    // Link PDF chính thức của sản phẩm
                    const directPdfUrl =
                      isPdf
                        ? item.access_drive_url ||
                        item.watermarked_pdf_url ||
                        matchedProd?.formats.find((f) => f.format_code === 'PDF')?.drive_url ||
                        matchedProd?.sample_pdf_url ||
                        ''
                        : siblingPdf?.access_drive_url ||
                        siblingPdf?.watermarked_pdf_url ||
                        matchedProd?.formats.find((f) => f.format_code === 'PDF')?.drive_url ||
                        matchedProd?.sample_pdf_url ||
                        '';

                    // Link Google Drive tải bản Word gốc
                    const directWordUrl =
                      isWord
                        ? item.access_drive_url ||
                        matchedProd?.formats.find((f) => f.format_code === 'Word')?.drive_url ||
                        ''
                        : siblingWord?.access_drive_url ||
                        matchedProd?.formats.find((f) => f.format_code === 'Word')?.drive_url ||
                        '';

                    return (
                      <div
                        key={item.id}
                        className="bg-white border border-gray-200 rounded-md p-4 shadow-sm flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="bg-[#e60049] text-white text-[10px] font-bold px-2 py-0.5 rounded-sm">
                              {item.format_code}
                            </span>
                            <span className="text-[11px] text-gray-500 font-semibold">
                              Mã đơn: {item.order_code}
                            </span>
                          </div>
                          <h3 className="text-xs font-extrabold text-gray-900 leading-snug">
                            {item.product_title}
                          </h3>
                          <p className="text-[11px] text-gray-500">
                            Cấp quyền ngày:{' '}
                            {new Date(item.granted_at).toLocaleDateString('vi-VN')}
                          </p>

                          {/* Trạng thái nếu đã có đủ cả Word và PDF */}
                          {(siblingWord || siblingPdf) && (
                            <div className="text-[10px] text-emerald-800 font-bold bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-xs w-fit">
                              ✓ Đã nâng cấp (Sở hữu cả PDF và Word)
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100">
                          {/* 1. Nút tải file Word nếu là Word hoặc đã nâng cấp Word */}
                          {(isWord || siblingWord) && directWordUrl && (
                            <a
                              href={directWordUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs px-3 py-1.5 rounded-sm transition inline-flex items-center gap-1 shadow-xs"
                            >
                              Tải file Word
                            </a>
                          )}

                          {/* 2. Nút mở/tải PDF chính thức của sản phẩm */}
                          {(isPdf || siblingPdf) && directPdfUrl && (
                            <a
                              href={directPdfUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="bg-white border border-[#e60049] text-[#e60049] hover:bg-pink-50 font-bold text-xs px-3 py-1.5 rounded-sm transition inline-flex items-center gap-1"
                            >
                              Tải file PDF
                            </a>
                          )}

                          {/* 3. Nút Nâng cấp lên Word nếu mới chỉ có PDF */}
                          {isPdf && !siblingWord && matchedProd && (
                            <Link
                              to={`${buildProductUrl(matchedProd.category_slug, matchedProd.slug)}?format=Word`}
                              className="bg-emerald-50 border border-emerald-300 text-emerald-800 hover:bg-emerald-100 font-bold text-xs px-3 py-1.5 rounded-sm transition inline-flex items-center gap-1"
                            >
                              Nâng cấp tài liệu lên file Word
                            </Link>
                          )}

                          {/* 4. Đối với các định dạng khác (Flashcard, Trang tính, Thiết kế) */}
                          {!isWord && !isPdf && item.access_drive_url && (
                            <a
                              href={item.access_drive_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs px-3 py-1.5 rounded-sm transition inline-flex items-center gap-1.5"
                            >
                              Xem tài liệu ({item.format_code})
                            </a>
                          )}

                          {matchedProd && (
                            <Link
                              to={buildProductUrl(matchedProd.category_slug, matchedProd.slug)}
                              className="border border-gray-300 text-gray-700 hover:border-[#e60049] hover:text-[#e60049] font-bold text-xs px-3 py-1.5 rounded-sm transition"
                            >
                              Chi tiết tài liệu
                            </Link>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: LỊCH SỬ ĐƠN HÀNG */}
          {activeTab === 'orders' && (
            <div className="bg-white border border-gray-200 rounded-md p-4 shadow-sm overflow-x-auto">
              {orders.length === 0 ? (
                <div className="py-8 text-center text-xs text-gray-500">
                  Bạn chưa có đơn hàng nào gắn với tài khoản này.
                </div>
              ) : (
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-gray-100 text-gray-800 font-bold border-b border-gray-200">
                      <th className="p-2.5 text-left">Mã đơn</th>
                      <th className="p-2.5 text-left">Tài liệu đặt mua</th>
                      <th className="p-2.5 text-left">Định dạng</th>
                      <th className="p-2.5 text-right">Tổng thanh toán</th>
                      <th className="p-2.5 text-center">Trạng thái</th>
                      <th className="p-2.5 text-left">Thời gian</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((ord) => (
                      <tr key={ord.id} className="border-b border-gray-100">
                        <td className="p-2.5 font-extrabold text-[#e60049]">
                          {ord.order_code}
                        </td>
                        <td className="p-2.5">
                          {ord.items.map((it, idx) => (
                            <div key={idx} className="font-medium text-gray-800">
                              • {it.product_title} (x{it.quantity})
                            </div>
                          ))}
                        </td>
                        <td className="p-2.5 font-bold">{ord.selected_format}</td>
                        <td className="p-2.5 text-right font-extrabold text-gray-900">
                          {ord.payment_status === 'awaiting_quote'
                            ? 'Chờ báo giá'
                            : formatVnd(ord.total_amount)}
                        </td>
                        <td className="p-2.5 text-center">
                          {(() => {
                            const isPaid = ord.payment_status === 'paid';
                            const isRejected = ord.payment_status === 'rejected';
                            const isAwaitingQuote = ord.payment_status === 'awaiting_quote';
                            const safeReason = isRejected
                              ? sanitizeClientRejectionReason(ord.rejected_reason)
                              : '';
                            return (
                              <div className="flex flex-col items-center gap-1">
                                <span
                                  className={`px-2 py-0.5 rounded-sm text-[10px] font-bold ${
                                    isPaid
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : isRejected
                                      ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                      : isAwaitingQuote
                                      ? 'bg-purple-100 text-purple-800 border border-purple-200'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {isPaid
                                    ? 'ĐÃ THANH TOÁN'
                                    : isRejected
                                    ? 'ĐÃ TỪ CHỐI'
                                    : isAwaitingQuote
                                    ? 'CHỜ BÁO GIÁ'
                                    : 'CHỜ THANH TOÁN'}
                                </span>
                                {ord.payment_status === 'pending' && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenOrderQr(ord)}
                                    className="mt-0.5 bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-[10px] px-2.5 py-1 rounded-sm cursor-pointer"
                                  >
                                    Thanh toán VietQR
                                  </button>
                                )}
                                {isRejected && safeReason && (
                                  <span className="text-[10px] text-rose-700 font-medium max-w-[220px] break-words">
                                    Lý do: {safeReason}
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="p-2.5 text-gray-500">
                          {new Date(ord.created_at).toLocaleString('vi-VN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* TAB 3: HỒ SƠ CÁ NHÂN & ĐỔI MẬT KHẨU */}
          {activeTab === 'profile' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Cột trái: Thông tin cá nhân & Hóa đơn */}
              <form
                onSubmit={handleSaveProfile}
                className="lg:col-span-7 bg-white border border-gray-200 rounded-md p-5 shadow-sm space-y-3.5"
              >
                <h2 className="text-sm font-extrabold text-[#e60049] uppercase border-b border-gray-100 pb-2">
                  Thông tin cá nhân &amp; Xuất hóa đơn mặc định
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Họ và tên *
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full border border-gray-300 rounded-sm px-3 py-2 text-xs focus:outline-none focus:border-[#e60049]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Số điện thoại / Zalo
                    </label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full border border-gray-300 rounded-sm px-3 py-2 text-xs focus:outline-none focus:border-[#e60049]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Bạn là...
                    </label>
                    <select
                      value={customerGroup}
                      onChange={(e) =>
                        setCustomerGroup(
                          e.target.value as CustomerGroupType | 'Giáo viên' | 'Khác' | ''
                        )
                      }
                      className="w-full border border-gray-300 rounded-sm px-3 py-2 text-xs bg-white focus:outline-none focus:border-[#e60049]"
                    >
                      <option value="">-- Chọn đối tượng --</option>
                      {CUSTOMER_GROUP_OPTIONS.map((grp) => (
                        <option key={grp} value={grp}>
                          {grp}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingProfile}
                  className="bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs px-5 py-2.5 rounded-sm transition"
                >
                  {savingProfile ? 'Đang lưu...' : 'Lưu thông tin của bạn'}
                </button>
              </form>

              {/* Cột phải: Đổi mật khẩu qua SSO */}
              <div className="lg:col-span-5 bg-white border border-gray-200 rounded-md p-5 shadow-sm space-y-3.5">
                <h2 className="text-sm font-extrabold text-[#e60049] uppercase border-b border-gray-100 pb-2">
                  Đổi mật khẩu bảo mật
                </h2>
                <div className="pt-2">
                  {getSsoUrl() ? (
                    <a
                      href={`${getSsoUrl()}/change-password?redirect=${encodeURIComponent(
                        typeof window !== 'undefined' ? window.location.href : ''
                      )}`}
                      className="inline-flex items-center gap-2 bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs px-5 py-2.5 rounded-sm transition"
                    >
                      <span>Ấn vào đây để đổi mật khẩu</span>
                      <span>→</span>
                    </a>
                  ) : (
                    <p className="text-xs text-gray-500">
                      Cổng đổi mật khẩu SSO hiện chưa được cấu hình hoặc tạm thời không khả dụng.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal Thanh toán VietQR từ Lịch sử đơn hàng (Hỗ trợ đơn Hướng 2 sau khi Admin áp giá) */}
      {qrModalOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setQrModalOrder(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-gray-200 rounded-sm shadow-2xl max-w-lg w-full overflow-hidden"
          >
            <div className="bg-[#e60049] text-white px-4 py-3 flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase">
                Thanh toán VietQR — Đơn hàng {qrModalOrder.order.order_code}
              </span>
              <button
                type="button"
                onClick={() => setQrModalOrder(null)}
                className="text-white font-bold text-xs px-2 py-0.5 cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              {qrModalOrder.paymentInstruction?.sepay ? (
                <div className="flex flex-col items-center space-y-3">
                  <img
                    src={qrModalOrder.paymentInstruction.sepay.qrImageUrl}
                    alt="Mã VietQR"
                    className="w-48 h-48 object-contain border border-gray-200 p-1"
                  />
                  <div className="w-full bg-gray-50 border border-gray-200 rounded-sm p-3 space-y-1 text-gray-700">
                    <div>
                      Ngân hàng: <strong>{qrModalOrder.paymentInstruction.sepay.bankName}</strong>
                    </div>
                    <div>
                      Số tài khoản: <strong>{qrModalOrder.paymentInstruction.sepay.accountNumber}</strong>
                    </div>
                    <div>
                      Chủ tài khoản: <strong>{qrModalOrder.paymentInstruction.sepay.accountHolder}</strong>
                    </div>
                    <div>
                      Số tiền:{' '}
                      <strong className="text-[#e60049]">
                        {formatVnd(qrModalOrder.paymentInstruction.amountVnd)}
                      </strong>
                    </div>
                    <div>
                      Nội dung chuyển khoản:{' '}
                      <strong className="bg-yellow-100 text-[#e60049] px-1.5 py-0.5">
                        {qrModalOrder.paymentInstruction.sepay.transferContent}
                      </strong>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-center text-gray-600 py-4">
                  Chưa có thông tin mã thanh toán VietQR cho đơn hàng này.
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await loadData();
                    setQrModalOrder(null);
                  }}
                  className="bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs px-4 py-2 rounded-sm cursor-pointer"
                >
                  Kiểm tra lại trạng thái
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
