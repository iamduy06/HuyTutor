import React, { useRef, useState } from 'react';
import { apiClient } from '../../../api/client';
import { MenuItem } from '../../../types';
import { getClientErrorMessage } from '../../../utils/errorHandler';
import {
  addMainMenu,
  addSubmenu,
  applyPendingOrderDrafts,
  commitMenuOrderSave,
  deleteMainMenu,
  deleteSubmenu,
  generateMainMenuId,
  generateSubmenuId,
  moveMainMenu,
  moveSubmenu,
  parseOrderInput,
  reorderMainMenuToPosition,
  reorderSubmenuToPosition,
} from '../../../utils/menuOrderUtils';
import { AdminFooterBusinessInfoCms } from '../../AdminFooterBusinessInfoCms';
import { AdminGoogleAnalyticsCms } from '../../AdminGoogleAnalyticsCms';
import { AdminPageTitlesCms } from '../../AdminPageTitlesCms';
import { AdminTelegramConfigCms } from '../../AdminTelegramConfigCms';

interface AdminConfigsTabProps {
  adminMenus: MenuItem[];
  setAdminMenus: React.Dispatch<React.SetStateAction<MenuItem[]>>;
  refreshCatalog: () => Promise<void>;
  showToast: (message: string) => void;
}

export const AdminConfigsTab: React.FC<AdminConfigsTabProps> = ({
  adminMenus,
  setAdminMenus,
  refreshCatalog,
  showToast,
}) => {
  const [isHeaderMenusExpanded, setIsHeaderMenusExpanded] = useState<boolean>(false);
  const [expandedMenuId, setExpandedMenuId] = useState<string | null>(null);
  const [mainOrderDrafts, setMainOrderDrafts] = useState<Record<string, string>>({});
  const [subOrderDrafts, setSubOrderDrafts] = useState<Record<string, string>>({});
  const cancelingOrderDraftKeyRef = useRef<string | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);

  const handleMoveMainMenu = (menuId: string, direction: 'up' | 'down') => {
    setMainOrderDrafts({});
    setAdminMenus((prev) => {
      const currentIdx = prev.findIndex((m) => m.id === menuId);
      if (currentIdx < 0) return prev;
      return moveMainMenu(prev, currentIdx, direction);
    });
  };

  const handleCommitMainOrderDraft = (menuId: string) => {
    if (cancelingOrderDraftKeyRef.current === menuId) {
      cancelingOrderDraftKeyRef.current = null;
      return;
    }
    const rawDraft = mainOrderDrafts[menuId];
    if (rawDraft === undefined) return;

    setMainOrderDrafts((prev) => {
      const next = { ...prev };
      delete next[menuId];
      return next;
    });

    setAdminMenus((prev) => {
      const fromIndex = prev.findIndex((m) => m.id === menuId);
      if (fromIndex < 0) return prev;
      const targetPos = parseOrderInput(rawDraft, prev.length);
      if (targetPos === null) return prev;
      return reorderMainMenuToPosition(prev, fromIndex, targetPos);
    });
  };

  const handleMoveSubmenu = (
    parentMenuId: string,
    subId: string | undefined,
    fallbackIdx: number,
    direction: 'up' | 'down'
  ) => {
    setSubOrderDrafts((prev) => {
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith(`${parentMenuId}:`)) {
          next[k] = v;
        }
      }
      return next;
    });

    setAdminMenus((prev) => {
      const parent = prev.find((m) => m.id === parentMenuId);
      const children = Array.isArray(parent?.children) ? parent.children : [];
      const currentSubIdx = subId
        ? children.findIndex((c) => c.id === subId)
        : fallbackIdx;
      if (currentSubIdx < 0 || currentSubIdx >= children.length) return prev;
      return moveSubmenu(prev, parentMenuId, currentSubIdx, direction);
    });
  };

  const handleCommitSubOrderDraft = (
    parentMenuId: string,
    subId: string | undefined,
    fallbackIdx: number,
    subKey: string
  ) => {
    if (cancelingOrderDraftKeyRef.current === subKey) {
      cancelingOrderDraftKeyRef.current = null;
      return;
    }
    const rawDraft = subOrderDrafts[subKey];
    if (rawDraft === undefined) return;

    setSubOrderDrafts((prev) => {
      const next = { ...prev };
      delete next[subKey];
      return next;
    });

    setAdminMenus((prev) => {
      const parent = prev.find((m) => m.id === parentMenuId);
      const children = Array.isArray(parent?.children) ? parent.children : [];
      const fromSubIdx = subId
        ? children.findIndex((c) => c.id === subId)
        : fallbackIdx;
      if (fromSubIdx < 0 || fromSubIdx >= children.length) return prev;
      const targetPos = parseOrderInput(rawDraft, children.length);
      if (targetPos === null) return prev;
      return reorderSubmenuToPosition(prev, parentMenuId, fromSubIdx, targetPos);
    });
  };

  const handleSaveMenus = async () => {
    setSavingConfig(true);
    try {
      const preparedMenus = applyPendingOrderDrafts(
        adminMenus,
        mainOrderDrafts,
        subOrderDrafts
      );
      setMainOrderDrafts({});
      setSubOrderDrafts({});
      setAdminMenus(preparedMenus);

      const savedMenus = await commitMenuOrderSave(preparedMenus, (payload) =>
        apiClient.updateMenus(payload)
      );
      setAdminMenus(savedMenus);
      await refreshCatalog();
      showToast('Đã lưu cấu hình danh sách Menu Header thành công!');
    } catch (err: any) {
      showToast(getClientErrorMessage(err, true));
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cấu hình Thông báo Telegram */}
      <AdminTelegramConfigCms showToast={showToast} />

      {/* Cấu hình Google Analytics 4 */}
      <AdminGoogleAnalyticsCms showToast={showToast} />

      {/* Cấu hình Tiêu đề trang (Page Title) */}
      <AdminPageTitlesCms showToast={showToast} />

      {/* 1. Cấu hình Menu Header */}
      <div className="border border-gray-200 rounded-sm bg-white overflow-hidden shadow-2xs mb-6">
        <div
          role="button"
          tabIndex={0}
          onClick={() => setIsHeaderMenusExpanded(!isHeaderMenusExpanded)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsHeaderMenusExpanded(!isHeaderMenusExpanded);
            }
          }}
          className="w-full flex items-center justify-between p-4 bg-gray-50/70 border-b border-gray-200 cursor-pointer select-none transition hover:bg-gray-100/70"
        >
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-sm bg-[#e60049] text-white tracking-wider">
              MENU HEADER
            </span>
            <h2 className="text-xs sm:text-sm font-black text-gray-900 uppercase">
              [CẤU HÌNH DANH SÁCH MENU HEADER] - [QUẢN LÝ TOÀN BỘ MENU CHÍNH VÀ MENU CON HIỂN THỊ ĐA CẤP TRÊN THANH ĐIỀU HƯỚNG VÀ MOBILE NAV]
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-sm bg-blue-100 text-blue-800">
              {adminMenus.length} MỤC MENU
            </span>
            <span className="text-gray-600 p-1 flex items-center justify-center">
              <svg
                className={`w-4 h-4 transition-transform duration-200 ${isHeaderMenusExpanded ? 'rotate-180' : ''}`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </span>
          </div>
        </div>

        {isHeaderMenusExpanded && (
          <div className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
              <p className="text-xs text-gray-600">
                Toàn bộ menu trên thanh điều hướng chính và mobile nav được đồng bộ động từ cơ sở dữ liệu.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const newId = generateMainMenuId();
                    setMainOrderDrafts({});
                    setAdminMenus((prev) =>
                      addMainMenu(prev, {
                        id: newId,
                        title: 'MENU MỚI',
                        slug: '/new-menu',
                        parent_id: null,
                        is_active: true,
                        children: [],
                      })
                    );
                  }}
                  className="border border-gray-300 bg-white hover:border-[#e60049] text-gray-700 font-bold text-xs px-3 py-1.5 rounded-sm transition cursor-pointer"
                >
                  + Thêm mục Menu
                </button>
                <button
                  type="button"
                  onClick={handleSaveMenus}
                  disabled={savingConfig}
                  className="bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs px-4 py-1.5 rounded-sm transition disabled:opacity-50 cursor-pointer"
                >
                  {savingConfig ? 'Đang lưu...' : 'Lưu Danh Sách Menu'}
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border border-gray-200">
                <thead className="bg-[#fff0f3] text-gray-900 font-extrabold uppercase text-[10px]">
                  <tr>
                    <th className="border border-gray-200 p-2.5 w-32 text-center whitespace-nowrap">Thứ tự</th>
                    <th className="border border-gray-200 p-2.5">Tiêu đề Menu</th>
                    <th className="border border-gray-200 p-2.5">Đường dẫn (Slug/URL)</th>
                    <th className="border border-gray-200 p-2.5">Menu con (Submenus)</th>
                    <th className="border border-gray-200 p-2.5 w-24 text-center">Hiển thị</th>
                    <th className="border border-gray-200 p-2.5 w-20 text-center">Xóa</th>
                  </tr>
                </thead>
                <tbody>
                  {adminMenus.map((item, idx) => (
                    <React.Fragment key={item.id}>
                      <tr className="hover:bg-gray-50">
                        <td className="border border-gray-200 p-2 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <input
                              type="number"
                              min={1}
                              max={adminMenus.length}
                              step={1}
                              aria-label={`Thứ tự menu ${item.title}`}
                              value={mainOrderDrafts[item.id] ?? String(item.sort_order)}
                              onChange={(e) => {
                                const val = e.target.value;
                                setMainOrderDrafts((prev) => ({
                                  ...prev,
                                  [item.id]: val,
                                }));
                              }}
                              onBlur={() => handleCommitMainOrderDraft(item.id)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  e.currentTarget.blur();
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  cancelingOrderDraftKeyRef.current = item.id;
                                  setMainOrderDrafts((prev) => {
                                    const next = { ...prev };
                                    delete next[item.id];
                                    return next;
                                  });
                                  e.currentTarget.blur();
                                }
                              }}
                              title="Nhập số thứ tự rồi nhấn Enter hoặc rời ô để sắp xếp"
                              className="w-12 border border-gray-300 rounded-xs text-center py-1 text-xs font-bold text-[#e60049] bg-pink-50/30 focus:border-[#e60049] focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveMainMenu(item.id, 'up')}
                              title="Di chuyển lên"
                              aria-label={`Di chuyển menu ${item.title} lên`}
                              className="w-6 h-6 rounded-xs border border-gray-200 bg-gray-50 hover:bg-[#e60049] hover:text-white hover:border-[#e60049] text-gray-600 disabled:opacity-30 disabled:hover:bg-gray-50 disabled:hover:text-gray-600 disabled:hover:border-gray-200 text-xs font-bold transition flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                            >
                              ▲
                            </button>
                            <button
                              type="button"
                              disabled={idx === adminMenus.length - 1}
                              onClick={() => handleMoveMainMenu(item.id, 'down')}
                              title="Di chuyển xuống"
                              aria-label={`Di chuyển menu ${item.title} xuống`}
                              className="w-6 h-6 rounded-xs border border-gray-200 bg-gray-50 hover:bg-[#e60049] hover:text-white hover:border-[#e60049] text-gray-600 disabled:opacity-30 disabled:hover:bg-gray-50 disabled:hover:text-gray-600 disabled:hover:border-gray-200 text-xs font-bold transition flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                            >
                              ▼
                            </button>
                          </div>
                        </td>
                        <td className="border border-gray-200 p-2">
                          <input
                            type="text"
                            value={item.title}
                            onChange={(e) => {
                              const val = e.target.value;
                              setAdminMenus((prev) =>
                                prev.map((m, i) => (i === idx ? { ...m, title: val } : m))
                              );
                            }}
                            className="w-full border border-gray-300 rounded-sm px-2 py-1 text-xs font-semibold"
                          />
                        </td>
                        <td className="border border-gray-200 p-2">
                          <input
                            type="text"
                            value={item.slug}
                            onChange={(e) => {
                              const val = e.target.value;
                              setAdminMenus((prev) =>
                                prev.map((m, i) => (i === idx ? { ...m, slug: val } : m))
                              );
                            }}
                            className="w-full border border-gray-300 rounded-sm px-2 py-1 text-xs text-gray-700 font-mono"
                          />
                        </td>
                        <td className="border border-gray-200 p-2">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[11px] text-gray-600 font-medium">
                              {item.children && item.children.length > 0
                                ? `${item.children.length} mục con`
                                : 'Không có'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedMenuId(expandedMenuId === item.id ? null : item.id)
                              }
                              className="text-[10px] text-blue-600 hover:text-blue-800 font-bold underline cursor-pointer shrink-0"
                            >
                              {expandedMenuId === item.id ? 'Thu gọn ▲' : 'Quản lý (▼)'}
                            </button>
                          </div>
                        </td>
                        <td className="border border-gray-200 p-2 text-center">
                          <input
                            type="checkbox"
                            checked={item.is_active}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setAdminMenus((prev) =>
                                prev.map((m, i) => (i === idx ? { ...m, is_active: checked } : m))
                              );
                            }}
                            className="w-4 h-4 text-[#e60049] rounded-xs"
                          />
                        </td>
                        <td className="border border-gray-200 p-2 text-center">
                          <button
                            type="button"
                            onClick={() => {
                              setMainOrderDrafts({});
                              setSubOrderDrafts((prev) => {
                                const next: Record<string, string> = {};
                                for (const [k, v] of Object.entries(prev)) {
                                  if (!k.startsWith(`${item.id}:`)) {
                                    next[k] = v;
                                  }
                                }
                                return next;
                              });
                              if (expandedMenuId === item.id) {
                                setExpandedMenuId(null);
                              }
                              setAdminMenus((prev) => {
                                const targetIdx = prev.findIndex((m) => m.id === item.id);
                                return deleteMainMenu(prev, targetIdx >= 0 ? targetIdx : idx);
                              });
                            }}
                            className="text-red-600 hover:text-red-800 text-[11px] font-bold cursor-pointer"
                          >
                            Xóa
                          </button>
                        </td>
                      </tr>

                      {expandedMenuId === item.id && (
                        <tr className="bg-gray-50/80">
                          <td colSpan={6} className="border border-gray-200 p-3 pl-8">
                            <div className="bg-white border border-gray-200 rounded-sm p-3 space-y-3">
                              <div className="flex items-center justify-between">
                                <div className="text-xs font-bold text-gray-800">
                                  Danh sách Menu con cho:{' '}
                                  <span className="text-[#e60049]">{item.title}</span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSubOrderDrafts((prev) => {
                                      const next: Record<string, string> = {};
                                      for (const [k, v] of Object.entries(prev)) {
                                        if (!k.startsWith(`${item.id}:`)) {
                                          next[k] = v;
                                        }
                                      }
                                      return next;
                                    });
                                    setAdminMenus((prev) =>
                                      addSubmenu(prev, item.id, {
                                        id: generateSubmenuId(),
                                        label: 'Mục con mới',
                                        url: `${item.slug}/sub-link`,
                                        is_highlight: false,
                                      })
                                    );
                                  }}
                                  className="text-[11px] bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold px-2.5 py-1 rounded-sm border border-gray-300 cursor-pointer"
                                >
                                  + Thêm menu con
                                </button>
                              </div>

                              {!item.children || item.children.length === 0 ? (
                                <p className="text-xs text-gray-400 italic">
                                  Chưa có menu con nào. Bấm "+ Thêm menu con" để tạo.
                                </p>
                              ) : (
                                <div className="space-y-2">
                                  {item.children.map((sub, sIdx) => {
                                    const subKey = `${item.id}:${sub.id || sIdx}`;
                                    const currentSubOrder = sub.order_index ?? sIdx + 1;
                                    const childrenCount = item.children?.length ?? 0;
                                    return (
                                      <div
                                        key={sub.id || sIdx}
                                        className="flex items-center gap-2 text-xs"
                                      >
                                        <div className="flex items-center gap-1 shrink-0">
                                          <input
                                            type="number"
                                            min={1}
                                            max={childrenCount}
                                            step={1}
                                            aria-label={`Thứ tự menu con ${sub.label}`}
                                            value={subOrderDrafts[subKey] ?? String(currentSubOrder)}
                                            onChange={(e) => {
                                              const val = e.target.value;
                                              setSubOrderDrafts((prev) => ({
                                                ...prev,
                                                [subKey]: val,
                                              }));
                                            }}
                                            onBlur={() =>
                                              handleCommitSubOrderDraft(
                                                item.id,
                                                sub.id,
                                                sIdx,
                                                subKey
                                              )
                                            }
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                e.preventDefault();
                                                e.currentTarget.blur();
                                              } else if (e.key === 'Escape') {
                                                e.preventDefault();
                                                cancelingOrderDraftKeyRef.current = subKey;
                                                setSubOrderDrafts((prev) => {
                                                  const next = { ...prev };
                                                  delete next[subKey];
                                                  return next;
                                                });
                                                e.currentTarget.blur();
                                              }
                                            }}
                                            className="w-12 border border-gray-300 rounded-xs px-1 py-1 text-center font-mono font-bold text-[#e60049] bg-pink-50/30 focus:border-[#e60049] focus:outline-none"
                                            placeholder="STT"
                                            title="Nhập số thứ tự rồi nhấn Enter hoặc rời ô để sắp xếp"
                                          />
                                          <button
                                            type="button"
                                            disabled={sIdx === 0}
                                            onClick={() =>
                                              handleMoveSubmenu(item.id, sub.id, sIdx, 'up')
                                            }
                                            title="Di chuyển lên"
                                            aria-label={`Di chuyển menu con ${sub.label} lên`}
                                            className="w-6 h-6 rounded-xs border border-gray-200 bg-gray-50 hover:bg-[#e60049] hover:text-white hover:border-[#e60049] text-gray-600 disabled:opacity-30 disabled:hover:bg-gray-50 disabled:hover:text-gray-600 disabled:hover:border-gray-200 text-xs font-bold transition flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                                          >
                                            ▲
                                          </button>
                                          <button
                                            type="button"
                                            disabled={sIdx === childrenCount - 1}
                                            onClick={() =>
                                              handleMoveSubmenu(item.id, sub.id, sIdx, 'down')
                                            }
                                            title="Di chuyển xuống"
                                            aria-label={`Di chuyển menu con ${sub.label} xuống`}
                                            className="w-6 h-6 rounded-xs border border-gray-200 bg-gray-50 hover:bg-[#e60049] hover:text-white hover:border-[#e60049] text-gray-600 disabled:opacity-30 disabled:hover:bg-gray-50 disabled:hover:text-gray-600 disabled:hover:border-gray-200 text-xs font-bold transition flex items-center justify-center cursor-pointer disabled:cursor-not-allowed"
                                          >
                                            ▼
                                          </button>
                                        </div>
                                        <input
                                          type="text"
                                          value={sub.label}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setAdminMenus((prev) =>
                                              prev.map((m) =>
                                                m.id === item.id
                                                  ? {
                                                      ...m,
                                                      children: m.children?.map((c, ci) =>
                                                        ci === sIdx ? { ...c, label: val } : c
                                                      ),
                                                    }
                                                  : m
                                              )
                                            );
                                          }}
                                          className="flex-1 border border-gray-300 rounded-sm px-2 py-1 font-medium"
                                          placeholder="Tên nhãn menu con (VD: Tài liệu THPT)"
                                        />
                                        <input
                                          type="text"
                                          value={sub.url}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setAdminMenus((prev) =>
                                              prev.map((m) =>
                                                m.id === item.id
                                                  ? {
                                                      ...m,
                                                      children: m.children?.map((c, ci) =>
                                                        ci === sIdx ? { ...c, url: val } : c
                                                      ),
                                                    }
                                                  : m
                                              )
                                            );
                                          }}
                                          className="flex-1 border border-gray-300 rounded-sm px-2 py-1 font-mono text-gray-700"
                                          placeholder="Đường dẫn (VD: /tailieu/high-school)"
                                        />
                                        <label className="flex items-center gap-1 text-[11px] text-gray-600 font-bold shrink-0 cursor-pointer">
                                          <input
                                            type="checkbox"
                                            checked={Boolean(sub.is_highlight)}
                                            onChange={(e) => {
                                              const checked = e.target.checked;
                                              setAdminMenus((prev) =>
                                                prev.map((m) =>
                                                  m.id === item.id
                                                    ? {
                                                        ...m,
                                                        children: m.children?.map((c, ci) =>
                                                          ci === sIdx
                                                            ? { ...c, is_highlight: checked }
                                                            : c
                                                        ),
                                                      }
                                                    : m
                                                )
                                              );
                                            }}
                                            className="w-3.5 h-3.5 text-[#e60049] rounded-xs"
                                          />
                                          Nổi bật
                                        </label>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSubOrderDrafts((prev) => {
                                              const next: Record<string, string> = {};
                                              for (const [k, v] of Object.entries(prev)) {
                                                if (!k.startsWith(`${item.id}:`)) {
                                                  next[k] = v;
                                                }
                                              }
                                              return next;
                                            });
                                            setAdminMenus((prev) => {
                                              const parent = prev.find((m) => m.id === item.id);
                                              const children = Array.isArray(parent?.children)
                                                ? parent.children
                                                : [];
                                              const targetSubIdx = sub.id
                                                ? children.findIndex((c) => c.id === sub.id)
                                                : sIdx;
                                              return deleteSubmenu(
                                                prev,
                                                item.id,
                                                targetSubIdx >= 0 ? targetSubIdx : sIdx
                                              );
                                            });
                                          }}
                                          className="text-red-500 hover:text-red-700 text-xs font-bold px-2 py-1 cursor-pointer"
                                          title="Xóa menu con"
                                        >
                                          ✕
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Cấu hình Toàn diện Chân trang (Footer) - Đã gộp Logo, Slogan, Thông tin, Chính sách & Mạng xã hội */}
      <AdminFooterBusinessInfoCms showToast={showToast} />
    </div>
  );
};
