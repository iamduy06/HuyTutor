import React, { useMemo, useState } from 'react';
import { apiClient } from '../../../api/client';
import { AdminUserRecord, Product, UI_FORMATS, UiFormatCode } from '../../../types';
import { getClientErrorMessage } from '../../../utils/errorHandler';
import { AdminUserDocumentFilter, UserDocMatchMode } from '../AdminUserDocumentFilter';
import { AdminUserPurchasedModal } from '../AdminUserPurchasedModal';

interface AdminUsersTabProps {
  adminUsers: AdminUserRecord[];
  setAdminUsers: React.Dispatch<React.SetStateAction<AdminUserRecord[]>>;
  products: Product[];
  loadOverview: () => Promise<void>;
  showToast: (message: string) => void;
}

export const AdminUsersTab: React.FC<AdminUsersTabProps> = ({
  adminUsers,
  setAdminUsers,
  products,
  loadOverview,
  showToast,
}) => {
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'ALL' | 'admin' | 'subadmin' | 'user'>('ALL');
  const [userStatusFilter, setUserStatusFilter] = useState<'ALL' | 'active' | 'blocked'>('ALL');
  const [userPurchaseStatusFilter, setUserPurchaseStatusFilter] = useState<'ALL' | 'HAS_PURCHASED' | 'NO_PURCHASE'>('ALL');
  const [userSelectedDocIds, setUserSelectedDocIds] = useState<string[]>([]);
  const [userDocMatchMode, setUserDocMatchMode] = useState<UserDocMatchMode>('ALL');
  const [userFormatFilter, setUserFormatFilter] = useState<'ALL' | UiFormatCode>('ALL');
  const [userPage, setUserPage] = useState(1);
  const USERS_PER_PAGE = 20;
  const [selectedUserForPurchased, setSelectedUserForPurchased] = useState<AdminUserRecord | null>(null);

  const handleUpdateUserRole = async (
    u: AdminUserRecord,
    nextRole: 'admin' | 'subadmin' | 'user'
  ) => {
    try {
      const res = await apiClient.updateAdminUserRole(u.id, { role: nextRole });
      showToast(res.message);
      setAdminUsers((prev) =>
        prev.map((item) => (item.id === u.id ? { ...item, role: nextRole } : item))
      );
    } catch (err: any) {
      showToast(getClientErrorMessage(err, true) || err?.message || 'Lỗi đổi quyền thành viên.');
    }
  };

  const handleToggleUserActive = async (u: AdminUserRecord) => {
    try {
      const nextActive = !u.isActive;
      const res = await apiClient.updateAdminUserRole(u.id, { isActive: nextActive });
      showToast(res.message);
      setAdminUsers((prev) =>
        prev.map((item) => (item.id === u.id ? { ...item, isActive: nextActive } : item))
      );
    } catch (err: any) {
      showToast(getClientErrorMessage(err, true) || err?.message || 'Lỗi cập nhật trạng thái thành viên.');
    }
  };

  const handleRevokeAllUserSessions = async (u: AdminUserRecord) => {
    try {
      const res = await apiClient.revokeAdminUserSessions(u.id);
      showToast(res.message);
      setAdminUsers((prev) =>
        prev.map((item) => (item.id === u.id ? { ...item, activeSessions: 0 } : item))
      );
    } catch (err: any) {
      showToast(getClientErrorMessage(err, true) || err?.message || 'Lỗi thu hồi phiên đăng nhập.');
    }
  };

  const productByIdMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const prod of products) {
      map.set(prod.id, prod);
    }
    return map;
  }, [products]);

  const ownerCountByProductId = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const u of adminUsers) {
      const ownedKeys = new Set<string>();
      for (const doc of u.purchasedDocuments || []) {
        if (userFormatFilter !== 'ALL' && doc.formatCode !== userFormatFilter) continue;
        if (doc.productId) ownedKeys.add(String(doc.productId).toLowerCase().trim());
        if (doc.productSlug) ownedKeys.add(String(doc.productSlug).toLowerCase().trim());
      }
      if (ownedKeys.size === 0) continue;
      for (const prod of products) {
        const idKey = String(prod.id || '').toLowerCase().trim();
        const slugKey = String(prod.slug || '').toLowerCase().trim();
        if ((idKey && ownedKeys.has(idKey)) || (slugKey && ownedKeys.has(slugKey))) {
          counts[prod.id] = (counts[prod.id] || 0) + 1;
        }
      }
    }
    return counts;
  }, [adminUsers, products, userFormatFilter]);

  const filteredAdminUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return adminUsers.filter((u) => {
      const matchesSearch =
        !q ||
        (u.fullName || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.phone || '').includes(q);

      const matchesRole =
        userRoleFilter === 'ALL' || u.role === userRoleFilter;

      const matchesStatus =
        userStatusFilter === 'ALL' ||
        (userStatusFilter === 'active' && u.isActive) ||
        (userStatusFilter === 'blocked' && !u.isActive);

      if (!matchesSearch || !matchesRole || !matchesStatus) {
        return false;
      }

      const matchingDocs = (u.purchasedDocuments || []).filter(
        (d) => userFormatFilter === 'ALL' || d.formatCode === userFormatFilter
      );
      const ownedKeys = new Set<string>();
      for (const d of matchingDocs) {
        if (d.productId) ownedKeys.add(String(d.productId).toLowerCase().trim());
        if (d.productSlug) ownedKeys.add(String(d.productSlug).toLowerCase().trim());
      }

      if (userPurchaseStatusFilter === 'HAS_PURCHASED' && matchingDocs.length === 0) {
        return false;
      }
      if (userPurchaseStatusFilter === 'NO_PURCHASE' && matchingDocs.length > 0) {
        return false;
      }

      const ownsProductId = (prodId: string): boolean => {
        const idKey = String(prodId || '').toLowerCase().trim();
        if (idKey && ownedKeys.has(idKey)) return true;
        const slugKey = String(productByIdMap.get(prodId)?.slug || '').toLowerCase().trim();
        return Boolean(slugKey && ownedKeys.has(slugKey));
      };

      if (userSelectedDocIds.length > 0) {
        if (userDocMatchMode === 'ALL' && !userSelectedDocIds.every(ownsProductId)) {
          return false;
        }
        if (userDocMatchMode === 'ANY' && !userSelectedDocIds.some(ownsProductId)) {
          return false;
        }
        if (userDocMatchMode === 'NOT_OWNED' && userSelectedDocIds.some(ownsProductId)) {
          return false;
        }
      } else if (userFormatFilter !== 'ALL' && userPurchaseStatusFilter === 'ALL') {
        if (matchingDocs.length === 0) {
          return false;
        }
      }

      return true;
    });
  }, [
    adminUsers,
    userSearch,
    userRoleFilter,
    userStatusFilter,
    userPurchaseStatusFilter,
    userSelectedDocIds,
    userDocMatchMode,
    userFormatFilter,
    productByIdMap,
  ]);

  const totalUserPages = Math.max(1, Math.ceil(filteredAdminUsers.length / USERS_PER_PAGE));
  const paginatedUsers = useMemo(() => {
    const start = (userPage - 1) * USERS_PER_PAGE;
    return filteredAdminUsers.slice(start, start + USERS_PER_PAGE);
  }, [filteredAdminUsers, userPage]);

  return (
    <div className="bg-white border border-gray-200 rounded-md p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-purple-600 text-white">
              QUẢN TRỊ TÀI KHOẢN
            </span>
            <h2 className="text-sm font-black text-gray-900 uppercase">
              [QUẢN LÝ THÀNH VIÊN] - PHÂN QUYỀN &amp; PHIÊN ĐĂNG NHẬP
            </h2>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Đồng bộ người dùng hệ thống. Quản lý vai trò (Admin / Subadmin / User) và thu hồi phiên làm việc.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs bg-pink-50 text-[#e60049] font-bold px-2.5 py-1 rounded border border-pink-100">
            Tổng: {adminUsers.length} tài khoản
          </span>
          <button
            type="button"
            onClick={loadOverview}
            className="bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs px-3.5 py-1.5 rounded-sm transition shadow-sm"
          >
            Làm mới danh sách
          </button>
        </div>
      </div>

      {/* Bộ lọc & Tìm kiếm (1 hàng ngang trên desktop) */}
      <div className="bg-gray-50 p-3 rounded border border-gray-200 text-xs space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(180px,2.2fr)_minmax(115px,1.15fr)_minmax(120px,1.2fr)_minmax(130px,1.3fr)_minmax(210px,2.35fr)_minmax(125px,1.25fr)] gap-2.5 items-end">
          <div className="min-w-0">
            <label className="block text-[11px] font-bold text-gray-700 mb-1">Tìm kiếm</label>
            <input
              type="text"
              value={userSearch}
              onChange={(e) => {
                setUserSearch(e.target.value);
                setUserPage(1);
              }}
              placeholder="Họ tên, email, SĐT..."
              className="w-full bg-white border border-gray-300 rounded px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#e60049]"
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-bold text-gray-700 mb-1">Vai trò</label>
            <select
              value={userRoleFilter}
              onChange={(e) => {
                setUserRoleFilter(e.target.value as any);
                setUserPage(1);
              }}
              className="w-full border border-gray-300 rounded px-2 py-1.5 text-xs bg-white focus:outline-none focus:border-[#e60049]"
            >
              <option value="ALL">Tất cả vai trò</option>
              <option value="admin">Admin</option>
              <option value="subadmin">Subadmin</option>
              <option value="user">User</option>
            </select>
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-bold text-gray-700 mb-1">Trạng thái</label>
            <select
              value={userStatusFilter}
              onChange={(e) => {
                setUserStatusFilter(e.target.value as any);
                setUserPage(1);
              }}
              className="w-full border border-gray-300 rounded px-2 py-1.5 text-xs bg-white focus:outline-none focus:border-[#e60049]"
            >
              <option value="ALL">Tất cả trạng thái</option>
              <option value="active">Đang hoạt động</option>
              <option value="blocked">Đã khóa</option>
            </select>
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-bold text-gray-700 mb-1">Mua hàng</label>
            <select
              value={userPurchaseStatusFilter}
              onChange={(e) => {
                setUserPurchaseStatusFilter(e.target.value as 'ALL' | 'HAS_PURCHASED' | 'NO_PURCHASE');
                setUserPage(1);
              }}
              className={`w-full border rounded px-2 py-1.5 text-xs bg-white focus:outline-none focus:border-[#e60049] ${
                userPurchaseStatusFilter !== 'ALL'
                  ? 'border-[#e60049] font-semibold text-[#e60049]'
                  : 'border-gray-300'
              }`}
            >
              <option value="ALL">Tất cả</option>
              <option value="HAS_PURCHASED">Đã mua ≥ 1</option>
              <option value="NO_PURCHASE">Chưa mua gì</option>
            </select>
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-bold text-gray-700 mb-1">Tài liệu đã mua</label>
            <AdminUserDocumentFilter
              products={products}
              selectedIds={userSelectedDocIds}
              onChangeSelectedIds={(ids) => {
                setUserSelectedDocIds(ids);
                setUserPage(1);
              }}
              matchMode={userDocMatchMode}
              onChangeMatchMode={(mode) => {
                setUserDocMatchMode(mode);
                setUserPage(1);
              }}
              ownerCountByProductId={ownerCountByProductId}
            />
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-bold text-gray-700 mb-1">Định dạng</label>
            <select
              value={userFormatFilter}
              onChange={(e) => {
                setUserFormatFilter(e.target.value as 'ALL' | UiFormatCode);
                setUserPage(1);
              }}
              className={`w-full border rounded px-2 py-1.5 text-xs bg-white focus:outline-none focus:border-[#e60049] ${
                userFormatFilter !== 'ALL'
                  ? 'border-[#e60049] font-semibold text-[#e60049]'
                  : 'border-gray-300'
              }`}
            >
              <option value="ALL">Tất cả định dạng</option>
              {UI_FORMATS.map((fmt) => (
                <option key={fmt} value={fmt}>
                  {fmt}
                </option>
              ))}
            </select>
          </div>
        </div>

        {(userPurchaseStatusFilter !== 'ALL' ||
          userSelectedDocIds.length > 0 ||
          userFormatFilter !== 'ALL') && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-200 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              {userPurchaseStatusFilter === 'HAS_PURCHASED' && (
                <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold px-2 py-0.5 rounded-sm">
                  Đã mua ≥ 1 tài liệu
                </span>
              )}
              {userPurchaseStatusFilter === 'NO_PURCHASE' && (
                <span className="bg-amber-50 text-amber-800 border border-amber-200 font-bold px-2 py-0.5 rounded-sm">
                  Chưa mua tài liệu nào
                </span>
              )}
              {userSelectedDocIds.length > 0 && (
                <>
                  <span className="bg-[#e60049] text-white font-bold px-2 py-0.5 rounded-sm">
                    {userDocMatchMode === 'ALL'
                      ? 'AND: Đã mua tất cả'
                      : userDocMatchMode === 'ANY'
                        ? 'OR: Đã mua bất kỳ'
                        : 'Loại trừ: Chưa mua'}
                  </span>
                  {userSelectedDocIds.map((docId) => {
                    const doc = productByIdMap.get(docId);
                    const label = doc?.title || docId;
                    return (
                      <span
                        key={docId}
                        className="inline-flex items-center gap-1 bg-white border border-pink-300 text-gray-800 font-semibold px-2 py-0.5 rounded-sm"
                      >
                        <span className="max-w-[190px] truncate" title={label}>
                          {label}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setUserSelectedDocIds((prev) => prev.filter((id) => id !== docId));
                            setUserPage(1);
                          }}
                          className="text-[#e60049] font-bold hover:text-red-700 cursor-pointer"
                          title="Gỡ tài liệu này"
                        >
                          ×
                        </button>
                      </span>
                    );
                  })}
                </>
              )}
              {userFormatFilter !== 'ALL' && (
                <span className="inline-flex items-center gap-1 bg-blue-50 border border-blue-200 text-blue-800 font-bold px-2 py-0.5 rounded-sm">
                  <span>Định dạng: {userFormatFilter}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setUserFormatFilter('ALL');
                      setUserPage(1);
                    }}
                    className="text-blue-700 hover:text-blue-900 cursor-pointer"
                    title="Xóa lọc định dạng"
                  >
                    ×
                  </button>
                </span>
              )}
            </div>

            <div className="flex items-center gap-3 ml-auto shrink-0">
              <span className="text-gray-600 font-semibold">
                Khớp: {filteredAdminUsers.length} / {adminUsers.length} tài khoản
              </span>
              <button
                type="button"
                onClick={() => {
                  setUserPurchaseStatusFilter('ALL');
                  setUserSelectedDocIds([]);
                  setUserDocMatchMode('ALL');
                  setUserFormatFilter('ALL');
                  setUserPage(1);
                }}
                className="text-[#e60049] font-bold hover:underline cursor-pointer"
              >
                ✕ Xóa bộ lọc
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse border border-gray-200">
          <thead>
            <tr className="bg-gray-100 text-gray-800 font-bold">
              <th className="border border-gray-200 p-2.5 text-left">Họ tên &amp; Email</th>
              <th className="border border-gray-200 p-2.5 text-left">Nhóm / SĐT</th>
              <th className="border border-gray-200 p-2.5 text-center">Vai trò hiện tại</th>
              <th className="border border-gray-200 p-2.5 text-center">Phiên mở</th>
              <th className="border border-gray-200 p-2.5 text-center">Trạng thái</th>
              <th className="border border-gray-200 p-2.5 text-right">Phân quyền &amp; Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {paginatedUsers.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center py-8 text-gray-500">
                  Không tìm thấy tài khoản nào phù hợp với bộ lọc.
                </td>
              </tr>
            ) : (
              paginatedUsers.map((u) => (
                <tr key={u.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="border border-gray-200 p-2.5">
                    <div className="font-bold text-gray-900">{u.fullName || 'Chưa đặt tên'}</div>
                    <div className="text-[11px] text-gray-500">{u.email}</div>
                  </td>
                  <td className="border border-gray-200 p-2.5">
                    <div className="font-semibold text-gray-700">{u.customerGroup || 'Giáo viên'}</div>
                    <div className="text-[11px] text-gray-500">{u.phone || '—'}</div>
                  </td>
                  <td className="border border-gray-200 p-2.5 text-center">
                    {u.role === 'admin' && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase bg-[#e60049] text-white">
                        ADMIN
                      </span>
                    )}
                    {u.role === 'subadmin' && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase bg-purple-600 text-white">
                        SUBADMIN
                      </span>
                    )}
                    {u.role === 'user' && (
                      <span className="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase bg-gray-100 text-gray-700 border border-gray-300">
                        USER
                      </span>
                    )}
                  </td>
                  <td className="border border-gray-200 p-2.5 text-center font-bold text-gray-800">
                    {u.activeSessions} phiên
                  </td>
                  <td className="border border-gray-200 p-2.5 text-center">
                    <span
                      className={`px-2 py-0.5 rounded-sm text-[10px] font-bold ${
                        u.isActive
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {u.isActive ? 'HOẠT ĐỘNG' : 'ĐÃ KHÓA'}
                    </span>
                  </td>
                  <td className="border border-gray-200 p-2.5 text-right">
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedUserForPurchased(u)}
                        className="border border-blue-600 bg-blue-50 hover:bg-blue-600 hover:text-white text-blue-700 font-bold text-[11px] px-2.5 py-1 rounded-sm transition flex items-center gap-1 shadow-2xs cursor-pointer group"
                        title="Xem danh sách tài liệu"
                      >
                        <span>Tài liệu</span>
                        {typeof u.purchasedDocumentsCount === 'number' && (
                          <span className="bg-blue-600 text-white group-hover:bg-white group-hover:text-blue-600 px-1.5 py-0.2 rounded-full text-[10px] leading-tight font-extrabold">
                            {u.purchasedDocumentsCount}
                          </span>
                        )}
                      </button>

                      <select
                        value={u.role}
                        onChange={(e) =>
                          handleUpdateUserRole(
                            u,
                            e.target.value as 'admin' | 'subadmin' | 'user'
                          )
                        }
                        className="text-[11px] font-bold border border-gray-300 rounded px-2 py-1 bg-white hover:border-[#e60049] cursor-pointer focus:outline-none"
                      >
                        <option value="user">Gán: USER</option>
                        <option value="subadmin">Gán: SUBADMIN</option>
                        <option value="admin">Gán: ADMIN</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => handleToggleUserActive(u)}
                        className="border border-gray-300 bg-white hover:border-[#e60049] text-gray-700 font-bold text-[11px] px-2.5 py-1 rounded-sm transition"
                      >
                        {u.isActive ? 'Khóa' : 'Mở khóa'}
                      </button>

                      {u.activeSessions > 0 && (
                        <button
                          type="button"
                          onClick={() => handleRevokeAllUserSessions(u)}
                          className="border border-[#e60049] text-[#e60049] hover:bg-[#e60049] hover:text-white font-bold text-[11px] px-2.5 py-1 rounded-sm transition"
                        >
                          Thu hồi Session
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Phân trang */}
      {totalUserPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-gray-200 text-xs">
          <span className="text-gray-600">
            Hiển thị {(userPage - 1) * USERS_PER_PAGE + 1} -{' '}
            {Math.min(userPage * USERS_PER_PAGE, filteredAdminUsers.length)} trong tổng số{' '}
            <strong>{filteredAdminUsers.length}</strong> thành viên
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={userPage <= 1}
              onClick={() => setUserPage((p) => Math.max(1, p - 1))}
              className="border border-gray-300 px-2.5 py-1 rounded disabled:opacity-40 hover:bg-gray-100 font-medium"
            >
              ← Trước
            </button>
            <span className="px-2 font-bold text-gray-800">
              {userPage} / {totalUserPages}
            </span>
            <button
              type="button"
              disabled={userPage >= totalUserPages}
              onClick={() => setUserPage((p) => Math.min(totalUserPages, p + 1))}
              className="border border-gray-300 px-2.5 py-1 rounded disabled:opacity-40 hover:bg-gray-100 font-medium"
            >
              Sau →
            </button>
          </div>
        </div>
      )}

      {/* Modal Tủ sách thành viên: Xem danh sách tài liệu */}
      <AdminUserPurchasedModal
        isOpen={Boolean(selectedUserForPurchased)}
        user={selectedUserForPurchased}
        onClose={() => setSelectedUserForPurchased(null)}
        showToast={showToast}
      />
    </div>
  );
};
