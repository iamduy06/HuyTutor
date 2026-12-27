import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '../../../context/StoreContext';
import { CustomRouteTitleItem, PageTitlesConfig } from '../../../types';
import { getClientErrorMessage } from '../../../utils/errorHandler';
import { seoService } from '../../../seo/seoService';

interface AdminPageTitlesCmsProps {
  showToast?: (msg: string) => void;
}

const EMPTY_CONFIG: PageTitlesConfig = {
  brand_name: '',
  home: '',
  blog: '',
  flashcard_register: '',
  my_library: '',
  admin: '',
  reset_password: '',
  not_found: '',
  custom_routes: [],
};

const SYSTEM_ROUTE_FIELDS: Array<{
  key: keyof Omit<PageTitlesConfig, 'brand_name' | 'custom_routes'>;
  label: string;
  routeHint: string;
  note?: string;
}> = [
  {
    key: 'home',
    label: 'Trang chủ',
    routeHint: '/ , /home',
  },
  {
    key: 'blog',
    label: 'Danh sách Blog',
    routeHint: '/blog',
    note: 'Ưu tiên menus.title nếu có menu /blog; nếu không có sẽ dùng giá trị này.',
  },
  {
    key: 'flashcard_register',
    label: 'Đăng ký Flashcard',
    routeHint: '/flashcard/dang-ky , /flashcard/register',
  },
  {
    key: 'my_library',
    label: 'Tủ sách cá nhân',
    routeHint: '/my-library',
  },
  {
    key: 'admin',
    label: 'Quản trị hệ thống',
    routeHint: '/admin',
  },
  {
    key: 'reset_password',
    label: 'Đặt lại mật khẩu',
    routeHint: '/reset-password',
  },
  {
    key: 'not_found',
    label: 'Trang không tồn tại (404)',
    routeHint: '404 / Không tìm thấy dữ liệu',
  },
];

export const AdminPageTitlesCms: React.FC<AdminPageTitlesCmsProps> = ({
  showToast: propShowToast,
}) => {
  const { siteConfigs, updateSiteConfig, showToast: storeShowToast } = useStore();
  const showToast = propShowToast || storeShowToast;

  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [formConfig, setFormConfig] = useState<PageTitlesConfig>(EMPTY_CONFIG);

  useEffect(() => {
    const incoming = siteConfigs?.page_titles;
    if (incoming) {
      setFormConfig({
        brand_name: incoming.brand_name || '',
        home: incoming.home || '',
        blog: incoming.blog || '',
        flashcard_register: incoming.flashcard_register || '',
        my_library: incoming.my_library || '',
        admin: incoming.admin || '',
        reset_password: incoming.reset_password || '',
        not_found: incoming.not_found || '',
        custom_routes: Array.isArray(incoming.custom_routes)
          ? incoming.custom_routes.map((item, idx) => ({
              id: item.id || `cr_${idx}_${Date.now()}`,
              path: item.path || '',
              title: item.title || '',
            }))
          : [],
      });
    } else {
      setFormConfig(EMPTY_CONFIG);
    }
  }, [siteConfigs?.page_titles]);

  const footerLogoAlt = (siteConfigs?.footer_brand?.logo_alt || '').trim();
  const effectiveBrand = (formConfig.brand_name || '').trim() || footerLogoAlt;

  const configuredCount = useMemo(() => {
    const systemFilled = SYSTEM_ROUTE_FIELDS.filter((f) =>
      Boolean((formConfig[f.key] || '').trim())
    ).length;
    const customFilled = (formConfig.custom_routes || []).filter(
      (item) => Boolean(item.path?.trim()) && Boolean(item.title?.trim())
    ).length;
    return systemFilled + customFilled;
  }, [formConfig]);

  const handleAddCustomRoute = () => {
    const newItem: CustomRouteTitleItem = {
      id: `cr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      path: '',
      title: '',
    };
    setFormConfig((prev) => ({
      ...prev,
      custom_routes: [...(prev.custom_routes || []), newItem],
    }));
  };

  const handleUpdateCustomRoute = (
    id: string,
    field: 'path' | 'title',
    value: string
  ) => {
    setFormConfig((prev) => ({
      ...prev,
      custom_routes: (prev.custom_routes || []).map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      ),
    }));
  };

  const handleRemoveCustomRoute = (id: string) => {
    setFormConfig((prev) => ({
      ...prev,
      custom_routes: (prev.custom_routes || []).filter((item) => item.id !== id),
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();

    const rawCustomRoutes = formConfig.custom_routes || [];
    const nonEmptyRoutes = rawCustomRoutes.filter(
      (item) => Boolean(item.path?.trim()) || Boolean(item.title?.trim())
    );

    const normalizedCustomRoutes: CustomRouteTitleItem[] = [];
    const seenPaths = new Set<string>();

    for (const item of nonEmptyRoutes) {
      const trimmedPath = (item.path || '').trim();
      const trimmedTitle = (item.title || '').trim();
      if (!trimmedPath || !trimmedTitle) {
        showToast(
          'Lỗi kiểm tra dữ liệu: Mỗi dòng đường dẫn tùy chỉnh phải nhập đầy đủ cả Đường dẫn và Tên trang.'
        );
        return;
      }
      const normalizedPath = seoService.normalizeRoutePath(trimmedPath);
      if (seenPaths.has(normalizedPath)) {
        showToast(
          `Lỗi kiểm tra dữ liệu: Đường dẫn tùy chỉnh "${normalizedPath}" bị trùng lặp.`
        );
        return;
      }
      seenPaths.add(normalizedPath);
      normalizedCustomRoutes.push({
        id: item.id || `cr_${Date.now()}_${normalizedCustomRoutes.length}`,
        path: normalizedPath,
        title: trimmedTitle,
      });
    }

    const normalizedConfig: PageTitlesConfig = {
      brand_name: (formConfig.brand_name || '').trim(),
      home: (formConfig.home || '').trim(),
      blog: (formConfig.blog || '').trim(),
      flashcard_register: (formConfig.flashcard_register || '').trim(),
      my_library: (formConfig.my_library || '').trim(),
      admin: (formConfig.admin || '').trim(),
      reset_password: (formConfig.reset_password || '').trim(),
      not_found: (formConfig.not_found || '').trim(),
      custom_routes: normalizedCustomRoutes,
    };

    setIsSaving(true);
    try {
      await updateSiteConfig('page_titles', normalizedConfig);
      setFormConfig(normalizedConfig);
      showToast('Đã lưu cấu hình Tiêu đề trang (Page Title) thành công!');
    } catch (err: any) {
      const errorMsg = getClientErrorMessage(err, true);
      showToast(errorMsg || 'Lỗi khi lưu cấu hình Tiêu đề trang.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="border border-gray-200 rounded-sm bg-white overflow-hidden shadow-2xs mb-6">
      {/* Header Khối CMS */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => setIsExpanded(!isExpanded)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setIsExpanded(!isExpanded);
          }
        }}
        className="w-full flex items-center justify-between p-4 bg-gray-50/70 border-b border-gray-200 cursor-pointer select-none transition hover:bg-gray-100/70"
      >
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-sm bg-[#e60049] text-white tracking-wider">
            SEO &amp; TITLE
          </span>
          <h2 className="text-xs sm:text-sm font-black text-gray-900 uppercase">
            [CẤU HÌNH TIÊU ĐỀ TRANG (PAGE TITLE)] - [ĐẶT TÊN HIỂN THỊ TRÊN TAB TRÌNH DUYỆT CHO CÁC TRANG HỆ THỐNG THEO ĐỊNH DẠNG THƯƠNG HIỆU | TÊN TRANG]
          </h2>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-sm bg-pink-50 text-[#e60049] border border-pink-200">
            {configuredCount} ĐÃ CẤU HÌNH
          </span>
          <span className="text-gray-600 p-1 flex items-center justify-center">
            <svg
              className={`w-4 h-4 transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} d="M19 9l-7 7-7-7" />
            </svg>
          </span>
        </div>
      </div>

      {/* Nội dung khối */}
      {isExpanded && (
        <form onSubmit={handleSave} className="p-4 sm:p-5 space-y-5">
          {/* Hộp thông tin read-only */}
          <div className="p-3.5 bg-gray-50 border border-gray-200 rounded-sm text-xs text-gray-700 space-y-1">
            <div className="font-bold text-gray-900">
              Cơ chế tự động lấy tên từ Database (không cần cấu hình lại):
            </div>
            <p className="text-[11px] text-gray-600 leading-relaxed">
              Các trang Danh mục (<code className="bg-white px-1 border border-gray-200 rounded-xs">categories.name</code>), Chi tiết sản phẩm (<code className="bg-white px-1 border border-gray-200 rounded-xs">products.title</code>), Menu trang Hub (<code className="bg-white px-1 border border-gray-200 rounded-xs">menus.title</code>), Bài viết &amp; Chuyên mục Blog (<code className="bg-white px-1 border border-gray-200 rounded-xs">blog_posts.title</code>, <code className="bg-white px-1 border border-gray-200 rounded-xs">blog_categories.name</code>) và Trang tùy biến (<code className="bg-white px-1 border border-gray-200 rounded-xs">custom_pages.title</code>) tự động đồng bộ tên trực tiếp từ cơ sở dữ liệu.
            </p>
          </div>

          {/* Tiền tố thương hiệu */}
          <div className="p-3.5 border border-gray-200 rounded-sm space-y-1.5">
            <label className="block text-xs font-bold text-gray-800">
              Tiền tố thương hiệu (<code className="font-mono text-[11px]">brand_name</code> — Tùy chọn)
            </label>
            <input
              type="text"
              value={formConfig.brand_name || ''}
              onChange={(e) =>
                setFormConfig((prev) => ({ ...prev, brand_name: e.target.value }))
              }
              placeholder={
                footerLogoAlt
                  ? `Đang lấy tự động từ Logo Alt: ${footerLogoAlt}`
                  : 'Nhập tên thương hiệu...'
              }
              className="w-full text-xs px-3 py-2 border border-gray-300 rounded-sm focus:outline-none focus:border-[#e60049]"
            />
            <p className="text-[11px] text-gray-500">
              Để trống sẽ tự động lấy từ Logo Alt ở cấu hình Chân trang (hiện tại:{' '}
              <strong className="text-gray-800">{footerLogoAlt || 'Chưa thiết lập'}</strong>).
            </p>
          </div>

          {/* Lưới các route hệ thống */}
          <div className="space-y-2">
            <div className="text-xs font-extrabold text-gray-900 uppercase">
              Tiêu đề các tuyến đường hệ thống
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {SYSTEM_ROUTE_FIELDS.map((field) => {
                const currentValue = (formConfig[field.key] as string) || '';
                const previewText = seoService.formatDocumentTitle(effectiveBrand, currentValue);
                return (
                  <div
                    key={field.key}
                    className="p-3 border border-gray-200 rounded-sm bg-white space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold text-gray-800">
                        {field.label}
                      </label>
                      <code className="text-[10px] font-mono px-1.5 py-0.5 bg-gray-100 border border-gray-200 rounded-xs text-gray-700">
                        {field.routeHint}
                      </code>
                    </div>
                    <input
                      type="text"
                      value={currentValue}
                      onChange={(e) =>
                        setFormConfig((prev) => ({
                          ...prev,
                          [field.key]: e.target.value,
                        }))
                      }
                      placeholder="Nhập phần tên trang sau dấu |..."
                      className="w-full text-xs px-3 py-2 border border-gray-300 rounded-sm focus:outline-none focus:border-[#e60049]"
                    />
                    {field.note && (
                      <p className="text-[11px] text-gray-500">{field.note}</p>
                    )}
                    <div className="text-[11px] text-gray-600 pt-0.5">
                      Preview:{' '}
                      <span className="font-semibold text-[#e60049]">
                        {previewText || '—'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Ghi đè theo đường dẫn tùy chỉnh */}
          <div className="space-y-3 pt-2 border-t border-gray-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold text-gray-900 uppercase">
                  Ghi đè theo đường dẫn tùy chỉnh (custom_routes)
                </div>
                <p className="text-[11px] text-gray-500">
                  Ưu tiên cao nhất cho các đường dẫn khớp chính xác; cho phép thêm mới hoặc ghi đè tiêu đề bất kỳ route nào mà không cần sửa code.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddCustomRoute}
                className="px-3 py-1.5 text-xs font-bold border border-gray-300 rounded-sm bg-white text-gray-800 hover:border-[#e60049] hover:text-[#e60049] transition cursor-pointer"
              >
                + Thêm đường dẫn
              </button>
            </div>

            {(formConfig.custom_routes || []).length === 0 ? (
              <div className="p-4 border border-dashed border-gray-300 rounded-sm bg-gray-50 text-center text-xs text-gray-500">
                Chưa có đường dẫn tùy chỉnh nào. Bấm &ldquo;+ Thêm đường dẫn&rdquo; để bổ sung.
              </div>
            ) : (
              <div className="space-y-2.5">
                {(formConfig.custom_routes || []).map((item) => {
                  const preview = seoService.formatDocumentTitle(effectiveBrand, item.title);
                  return (
                    <div
                      key={item.id}
                      className="p-3 border border-gray-200 rounded-sm bg-gray-50/50 space-y-2"
                    >
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                        <div className="md:col-span-4">
                          <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">
                            Đường dẫn (vd: /combo-thpt)
                          </label>
                          <input
                            type="text"
                            value={item.path}
                            onChange={(e) =>
                              handleUpdateCustomRoute(item.id, 'path', e.target.value)
                            }
                            placeholder="/duong-dan"
                            className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded-sm bg-white font-mono focus:outline-none focus:border-[#e60049]"
                          />
                        </div>
                        <div className="md:col-span-7">
                          <label className="block text-[10px] font-bold text-gray-600 uppercase mb-1">
                            Tên trang (chỉ nhập phần sau dấu |)
                          </label>
                          <input
                            type="text"
                            value={item.title}
                            onChange={(e) =>
                              handleUpdateCustomRoute(item.id, 'title', e.target.value)
                            }
                            placeholder="Nhập tên trang hiển thị..."
                            className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded-sm bg-white focus:outline-none focus:border-[#e60049]"
                          />
                        </div>
                        <div className="md:col-span-1 flex justify-end pt-4 md:pt-5">
                          <button
                            type="button"
                            onClick={() => handleRemoveCustomRoute(item.id)}
                            title="Xóa đường dẫn"
                            aria-label="Xóa đường dẫn"
                            className="w-7 h-7 inline-flex items-center justify-center border border-red-200 bg-white text-red-600 hover:bg-red-600 hover:text-white rounded-sm text-xs font-bold transition cursor-pointer"
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                      <div className="text-[11px] text-gray-600">
                        Preview:{' '}
                        <span className="font-semibold text-[#e60049]">
                          {preview || '—'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Nút Lưu */}
          <div className="flex justify-end pt-2 border-t border-gray-100">
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-sm bg-[#e60049] text-white hover:bg-[#cc0041] shadow-2xs transition disabled:opacity-50 cursor-pointer"
            >
              {isSaving ? (
                <>
                  <svg className="w-3.5 h-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
                  <span>Đang lưu...</span>
                </>
              ) : (
                <span>Lưu cấu hình Tiêu đề trang</span>
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
