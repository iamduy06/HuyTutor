import React from 'react';
import {
  FlashcardFeaturesBlockConfig,
  FlashcardFreeTierBlockConfig,
  FlashcardGroupPricingBlockConfig,
  FlashcardIndividualPackageItem,
  FlashcardPricingBlockConfig,
} from '../../../types';
import { NumericInput } from '../../common/NumericInput';
import { FormatModeSwitcher, RichTextBlockInput } from '../RichTextBlockInput';
import { UniversalBlockEditorProps } from './editorTypes';

export const FlashcardBlockEditors: React.FC<UniversalBlockEditorProps> = ({
  block,
  onUpdateConfig,
}) => {
  const cfg = block.config || {};

  // ==========================================
  // KHỐI BẢNG GIÁ FLASHCARD CÁ NHÂN: flashcard_pricing_packages
  // ==========================================
  if (block.type === 'flashcard_pricing_packages') {
    const priceCfg = cfg as FlashcardPricingBlockConfig;
    const pkgs = Array.isArray(priceCfg.packages) ? priceCfg.packages : [];

    return (
      <div className="space-y-4">
        <div>
          <label className="block font-bold text-gray-700 mb-1">Tiêu đề bảng giá</label>
          <input
            type="text"
            value={priceCfg.title || ''}
            onChange={(e) => onUpdateConfig({ title: e.target.value })}
            className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
            placeholder="BẢNG GIÁ FLASHCARD CÁ NHÂN"
          />
        </div>

        <RichTextBlockInput
          label="Mô tả quyền lợi chung"
          value={priceCfg.benefit_text || ''}
          format={priceCfg.benefit_format}
          onChangeValue={(val) => onUpdateConfig({ benefit_text: val })}
          onChangeFormat={(fmt) => onUpdateConfig({ benefit_format: fmt })}
          rows={2}
          placeholder="Đầy đủ tính năng học thông minh Spaced Repetition"
        />

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-800">
              Các gói Flashcard cá nhân ({pkgs.length} gói):
            </span>
            <button
              type="button"
              onClick={() => {
                const newPkg: FlashcardIndividualPackageItem = {
                  id: `pkg_${Date.now()}`,
                  label: 'Gói mới',
                  price: 99000,
                  badge_text: '',
                  is_popular: false,
                };
                onUpdateConfig({ packages: [...pkgs, newPkg] });
              }}
              className="text-[11px] font-bold text-[#e60049] bg-white hover:bg-pink-50 border border-pink-200 px-2 py-0.5 rounded"
            >
              + Thêm gói
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {pkgs.map((pkg, idx) => (
              <div key={pkg.id || idx} className="border border-gray-200 rounded p-3 bg-gray-50 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <input
                    type="text"
                    value={pkg.label}
                    onChange={(e) => {
                      const next = [...pkgs];
                      next[idx] = { ...next[idx], label: e.target.value };
                      onUpdateConfig({ packages: next });
                    }}
                    placeholder="Tên gói (VD: Gói 1 Năm)"
                    className="font-bold border border-gray-300 rounded px-2 py-1 bg-white flex-1 mr-2"
                  />
                  <button
                    type="button"
                    onClick={() => onUpdateConfig({ packages: pkgs.filter((_, i) => i !== idx) })}
                    className="text-red-600 font-bold px-1"
                  >
                    ✕
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-gray-500 font-bold">Giá bán (VNĐ)</label>
                    <NumericInput
                      min={0}
                      value={pkg.price}
                      fallbackValue={0}
                      onValueChange={(val) => {
                        const next = [...pkgs];
                        next[idx] = { ...next[idx], price: val };
                        onUpdateConfig({ packages: next });
                      }}
                      className="w-full border border-gray-300 rounded px-2 py-1 bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-gray-500 font-bold">Huy hiệu</label>
                    <input
                      type="text"
                      value={pkg.badge_text || ''}
                      onChange={(e) => {
                        const next = [...pkgs];
                        next[idx] = { ...next[idx], badge_text: e.target.value };
                        onUpdateConfig({ packages: next });
                      }}
                      placeholder="Phổ biến / Tiết kiệm"
                      className="w-full border border-gray-300 rounded px-2 py-1 bg-white"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-1.5 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={pkg.is_popular ?? false}
                    onChange={(e) => {
                      const next = [...pkgs];
                      next[idx] = { ...next[idx], is_popular: e.target.checked };
                      onUpdateConfig({ packages: next });
                    }}
                    className="accent-[#e60049]"
                  />
                  <span className="text-[11px] font-semibold text-gray-700">Đánh dấu gói Nổi bật (Viền hồng nổi)</span>
                </label>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // KHỐI BẢNG GIÁ MUA THEO NHÓM: flashcard_group_pricing
  // ==========================================
  if (block.type === 'flashcard_group_pricing') {
    const grpCfg = cfg as FlashcardGroupPricingBlockConfig;
    const columns = grpCfg.columns || ['2 - 3 Người', '4 - 5 Người', '6 - 10 Người'];
    const tiers = grpCfg.tiers || [];

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Tiêu đề bảng giá nhóm</label>
            <input
              type="text"
              value={grpCfg.default_title || 'BẢNG GIÁ MUA THEO NHÓM'}
              onChange={(e) => onUpdateConfig({ default_title: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Chữ trên nút đăng ký nhóm</label>
            <input
              type="text"
              value={grpCfg.cta_button_text || 'Đăng ký nhóm ngay'}
              onChange={(e) => onUpdateConfig({ cta_button_text: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
            />
          </div>
        </div>

        <div>
          <label className="block font-bold text-gray-700 mb-1">Các cột số lượng nhóm (phân cách bằng dấu phẩy)</label>
          <input
            type="text"
            value={columns.join(', ')}
            onChange={(e) =>
              onUpdateConfig({
                columns: e.target.value.split(',').map((c) => c.trim()).filter(Boolean),
              })
            }
            className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
            placeholder="2 - 3 Người, 4 - 5 Người, 6 - 10 Người"
          />
        </div>

        <div className="space-y-2">
          <label className="block font-bold text-gray-700">Các gói thời hạn ({tiers.length} gói):</label>
          {tiers.map((tr, idx) => (
            <div key={idx} className="flex items-center gap-2 border border-gray-200 rounded p-2 bg-gray-50 text-xs">
              <input
                type="text"
                value={tr.tier_name}
                onChange={(e) => {
                  const next = [...tiers];
                  next[idx] = { ...next[idx], tier_name: e.target.value };
                  onUpdateConfig({ tiers: next });
                }}
                className="w-32 border border-gray-300 rounded px-2 py-1 bg-white font-bold"
                placeholder="Tên gói (1 Tháng...)"
              />
              <input
                type="text"
                value={(tr.prices || []).join(', ')}
                onChange={(e) => {
                  const next = [...tiers];
                  next[idx] = {
                    ...next[idx],
                    prices: e.target.value.split(',').map((p) => p.trim()),
                  };
                  onUpdateConfig({ tiers: next });
                }}
                className="flex-1 border border-gray-300 rounded px-2 py-1 bg-white"
                placeholder="Giá từng cột tương ứng (VD: 99.000đ, 89.000đ, 79.000đ)"
              />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ==========================================
  // KHỐI TÍNH NĂNG & DEMO FLASHCARD: flashcard_features
  // ==========================================
  if (block.type === 'flashcard_features') {
    const featCfg = cfg as FlashcardFeaturesBlockConfig;
    const features = featCfg.features || [];

    return (
      <div className="space-y-4">
        <div>
          <label className="block font-bold text-gray-700 mb-1">Màu nền khối tính năng</label>
          <input
            type="text"
            value={featCfg.bg_color || '#fafafa'}
            onChange={(e) => onUpdateConfig({ bg_color: e.target.value })}
            className="w-40 border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
            placeholder="#fafafa"
          />
        </div>

        {/* Demo thẻ flashcard */}
        <div className="border border-gray-200 rounded-md p-3.5 bg-gray-50/50 space-y-3">
          <span className="block font-bold text-xs text-gray-800">Thẻ Flashcard Demo mô phỏng:</span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-medium text-gray-700 mb-0.5">Tiêu đề bài học / Unit</label>
              <input
                type="text"
                value={featCfg.demo_card?.unit_title || ''}
                onChange={(e) =>
                  onUpdateConfig({
                    demo_card: { ...(featCfg.demo_card || {}), unit_title: e.target.value },
                  })
                }
                className="w-full border border-gray-300 rounded px-2 py-1 bg-white"
                placeholder="Unit 1: Life Stories"
              />
            </div>
            <div>
              <label className="block font-medium text-gray-700 mb-0.5">Từ vựng (Word)</label>
              <input
                type="text"
                value={featCfg.demo_card?.word || ''}
                onChange={(e) =>
                  onUpdateConfig({
                    demo_card: { ...(featCfg.demo_card || {}), word: e.target.value },
                  })
                }
                className="w-full border border-gray-300 rounded px-2 py-1 bg-white font-bold"
                placeholder="Perseverance"
              />
            </div>
            <div>
              <label className="block font-medium text-gray-700 mb-0.5">Phiên âm (Phonetic)</label>
              <input
                type="text"
                value={featCfg.demo_card?.phonetic || ''}
                onChange={(e) =>
                  onUpdateConfig({
                    demo_card: { ...(featCfg.demo_card || {}), phonetic: e.target.value },
                  })
                }
                className="w-full border border-gray-300 rounded px-2 py-1 bg-white"
                placeholder="/ˌpɜːsɪˈvɪərəns/"
              />
            </div>
            <div>
              <label className="block font-medium text-gray-700 mb-0.5">Định nghĩa / Nghĩa tiếng Việt</label>
              <input
                type="text"
                value={featCfg.demo_card?.meaning || ''}
                onChange={(e) =>
                  onUpdateConfig({
                    demo_card: { ...(featCfg.demo_card || {}), meaning: e.target.value },
                  })
                }
                className="w-full border border-gray-300 rounded px-2 py-1 bg-white"
                placeholder="Tính kiên trì, bền chí"
              />
            </div>
          </div>
        </div>

        {/* Danh sách các tính năng nổi bật */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label className="font-bold text-gray-700">
              Danh sách tính năng nổi bật (mỗi dòng một tính năng)
            </label>
            <FormatModeSwitcher
              value={featCfg.features_format}
              onChange={(fmt) => onUpdateConfig({ features_format: fmt })}
            />
          </div>
          <textarea
            rows={5}
            value={features.join('\n')}
            onChange={(e) =>
              onUpdateConfig({
                features: e.target.value.split('\n'),
              })
            }
            className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] focus:outline-none bg-white text-xs"
            placeholder="Thuật toán lặp lại ngắt quãng Spaced Repetition&#10;Phát âm chuẩn giọng bản xứ Anh - Mỹ&#10;Theo dõi tiến độ học tập hàng ngày..."
          />
        </div>
      </div>
    );
  }

  // ==========================================
  // KHỐI CHÍNH SÁCH DÙNG THỬ: flashcard_free_tier
  // ==========================================
  if (block.type === 'flashcard_free_tier') {
    const freeCfg = cfg as FlashcardFreeTierBlockConfig;
    const rules = freeCfg.rules || [];

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Tiêu đề chính</label>
            <input
              type="text"
              value={freeCfg.title || ''}
              onChange={(e) => onUpdateConfig({ title: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
              placeholder="Trải nghiệm Flashcard Miễn Phí"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Tiêu đề phần quy định</label>
            <input
              type="text"
              value={freeCfg.rules_title || 'Điều kiện & Quyền lợi dùng thử'}
              onChange={(e) => onUpdateConfig({ rules_title: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
            />
          </div>
        </div>

        <RichTextBlockInput
          label="Mô tả chi tiết"
          value={freeCfg.description || ''}
          format={freeCfg.content_format}
          onChangeValue={(val) => onUpdateConfig({ description: val })}
          onChangeFormat={(fmt) => onUpdateConfig({ content_format: fmt })}
          rows={3}
          placeholder="Bạn có thể học thử miễn phí các bộ từ vựng căn bản trước khi nâng cấp gói PRO..."
        />

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label className="font-bold text-gray-700">
              Các điều khoản / gạch đầu dòng (mỗi dòng một ý)
            </label>
            <FormatModeSwitcher
              value={freeCfg.rules_format}
              onChange={(fmt) => onUpdateConfig({ rules_format: fmt })}
            />
          </div>
          <textarea
            rows={4}
            value={rules.join('\n')}
            onChange={(e) =>
              onUpdateConfig({
                rules: e.target.value.split('\n'),
              })
            }
            className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] focus:outline-none bg-white text-xs"
            placeholder="Miễn phí trọn đời cho 2 bộ từ vựng đầu tiên&#10;Được truy cập đầy đủ âm thanh và ví dụ..."
          />
        </div>
      </div>
    );
  }

  return null;
};
