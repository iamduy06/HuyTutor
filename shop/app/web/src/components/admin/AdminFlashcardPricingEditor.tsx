import React, { useEffect, useState } from 'react';
import { apiClient } from '../../api/client';
import { useStore } from '../../context/StoreContext';
import { NumericInput } from '../common/NumericInput';
import {
  AddSlotDurationPricingMode,
  AddSlotTierBasis,
  ExistingSystemGroupPurchaseMode,
  FlashcardDurationColumn,
  FlashcardGroupSystemTier,
  FlashcardIndividualPricingItem,
  FlashcardPricingEngineConfig,
  FlashcardWordTier,
  TierCalculationMode,
} from '../../types';

const ChevronIcon: React.FC<{ isOpen: boolean }> = ({ isOpen }) => (
  <svg
    className={`w-4 h-4 text-gray-500 transition-transform duration-200 shrink-0 ${
      isOpen ? 'rotate-180' : ''
    }`}
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
  >
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
  </svg>
);

function validateTierRangesClient(
  tableName: string,
  tiers: Array<{ min_accounts: number; max_accounts: number | null; tier_label?: string }>,
  requireContainOne = false
): string[] {
  const errs: string[] = [];
  if (!Array.isArray(tiers) || tiers.length === 0) {
    errs.push(`${tableName}: Cần ít nhất 1 bậc quy mô.`);
    return errs;
  }
  const sorted = [...tiers].sort((a, b) => Number(a.min_accounts) - Number(b.min_accounts));
  if (requireContainOne && Number(sorted[0].min_accounts) > 1) {
    errs.push(`${tableName}: Bậc quy mô đầu tiên phải bắt đầu từ 1 tài khoản.`);
  }
  for (let i = 0; i < sorted.length; i++) {
    const t = sorted[i];
    const min = Number(t.min_accounts);
    const max = t.max_accounts === null || t.max_accounts === undefined ? null : Number(t.max_accounts);
    const label = t.tier_label || `Bậc #${i + 1}`;
    if (!Number.isInteger(min) || min < 1) {
      errs.push(`${tableName} (${label}): Mốc từ phải là số nguyên >= 1.`);
      continue;
    }
    if (max !== null) {
      if (!Number.isInteger(max) || max < min) {
        errs.push(`${tableName} (${label}): Mốc đến (${max}) phải >= mốc từ (${min}).`);
      }
    } else if (i < sorted.length - 1) {
      errs.push(`${tableName} (${label}): Chỉ bậc cuối cùng mới được để trống mốc tối đa.`);
    }
    if (i > 0) {
      const prev = sorted[i - 1];
      const prevMax = prev.max_accounts === null || prev.max_accounts === undefined ? null : Number(prev.max_accounts);
      const prevLabel = prev.tier_label || `Bậc #${i}`;
      if (prevMax === null) {
        errs.push(`${tableName}: Không thể thêm "${label}" sau bậc mở "${prevLabel}".`);
      } else if (min <= prevMax) {
        errs.push(`${tableName}: "${label}" (từ ${min}) bị chồng lấn với "${prevLabel}" (đến ${prevMax}).`);
      } else if (min > prevMax + 1) {
        errs.push(`${tableName}: Bị hở khoảng giữa "${prevLabel}" (${prevMax}) và "${label}" (${min}). Cần bắt đầu từ ${prevMax + 1}.`);
      }
    }
  }
  return errs;
}

export const AdminFlashcardPricingEditor: React.FC = () => {
  const { updateSiteConfig, showToast } = useStore();
  const [config, setConfig] = useState<FlashcardPricingEngineConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [openBlocks, setOpenBlocks] = useState<Record<string, boolean>>({
    defaults: true,
    a1: false,
    a2a3: false,
    b1: false,
    b2: false,
  });

  const loadConfig = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.getFlashcardPricingConfig();
      setConfig(res.config);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Lỗi tải cấu hình bảng giá Flashcard từ máy chủ.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConfig();
  }, []);

  const toggleBlock = (key: string) => {
    setOpenBlocks((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const applySyncB1FirstTier = (next: FlashcardPricingEngineConfig): FlashcardPricingEngineConfig => {
    if (next.sync_word_default_slots_with_b1_first_tier && next.b1_first_year.tiers.length > 0) {
      const sorted = [...next.b1_first_year.tiers].sort((a, b) => a.min_accounts - b.min_accounts);
      const firstMax = sorted[0]?.max_accounts;
      if (typeof firstMax === 'number' && firstMax >= 1) {
        return { ...next, word_default_student_slots: firstMax };
      }
    }
    return next;
  };

  const updateConfigState = (updater: (prev: FlashcardPricingEngineConfig) => FlashcardPricingEngineConfig) => {
    setConfig((prev) => {
      if (!prev) return prev;
      return applySyncB1FirstTier(updater(prev));
    });
  };

  const clientValidationErrors = config
    ? [
        ...validateTierRangesClient('Bảng A.II & A.III', config.a2_a3_group_system.tiers, false),
        ...validateTierRangesClient('Bảng B1', config.b1_first_year.tiers, true),
        ...validateTierRangesClient('Bảng B2', config.b2_renewal.tiers, true),
      ]
    : [];

  const handleSave = async () => {
    if (!config) return;
    setErrorMsg(null);
    if (clientValidationErrors.length > 0) {
      setErrorMsg(clientValidationErrors.join(' | '));
      return;
    }
    setSaving(true);
    try {
      await updateSiteConfig('flashcard_pricing_engine_config', config);
      showToast('Đã lưu cấu hình 5 khối bảng giá & quy tắc Flashcard thành công!');
      await loadConfig();
    } catch (err: any) {
      const detail = err?.message || 'Lỗi lưu cấu hình bảng giá Flashcard.';
      setErrorMsg(detail);
      showToast(detail);
    } finally {
      setSaving(false);
    }
  };

  if (loading || !config) {
    return (
      <div className="bg-white border border-gray-200 rounded-sm p-6 text-xs text-gray-500">
        Đang tải cấu hình bảng giá &amp; quy tắc vận hành Flashcard...
      </div>
    );
  }

  // Helper add/remove column for tiered tables
  const addColumnToA2A3 = () => {
    const nextMonths =
      Math.max(0, ...config.a2_a3_group_system.duration_columns.map((c) => c.duration_months)) + 12;
    const newCol: FlashcardDurationColumn = {
      id: `col-${Date.now()}`,
      label: `Gói ${Math.round(nextMonths / 12)} năm`,
      duration_months: nextMonths,
      google_form_product_name: `Flashcard Nhóm Toàn hệ thống - ${nextMonths} tháng`,
    };
    updateConfigState((prev) => ({
      ...prev,
      a2_a3_group_system: {
        ...prev.a2_a3_group_system,
        duration_columns: [...prev.a2_a3_group_system.duration_columns, newCol],
        tiers: prev.a2_a3_group_system.tiers.map((t) => ({
          ...t,
          new_prices: { ...t.new_prices, [String(nextMonths)]: 0 },
          renewal_prices: { ...t.renewal_prices, [String(nextMonths)]: 0 },
        })),
      },
    }));
  };

  const addTierToA2A3 = () => {
    const sorted = [...config.a2_a3_group_system.tiers].sort(
      (a, b) => a.min_accounts - b.min_accounts
    );
    const last = sorted[sorted.length - 1];
    const nextMin = last && last.max_accounts ? last.max_accounts + 1 : 101;
    const newPrices: Record<string, number> = {};
    const renPrices: Record<string, number> = {};
    config.a2_a3_group_system.duration_columns.forEach((c) => {
      newPrices[String(c.duration_months)] = 0;
      renPrices[String(c.duration_months)] = 0;
    });
    const newTier: FlashcardGroupSystemTier = {
      id: `a-tier-${Date.now()}`,
      tier_label: `Từ ${nextMin} tài khoản`,
      min_accounts: nextMin,
      max_accounts: null,
      new_prices: newPrices,
      renewal_prices: renPrices,
      require_manual_quote: false,
    };
    updateConfigState((prev) => ({
      ...prev,
      a2_a3_group_system: {
        ...prev.a2_a3_group_system,
        tiers: [...prev.a2_a3_group_system.tiers, newTier],
      },
    }));
  };

  const addColumnToWordTable = (tableKey: 'b1_first_year' | 'b2_renewal') => {
    const cols = config[tableKey].duration_columns;
    const nextMonths = Math.max(0, ...cols.map((c) => c.duration_months)) + 12;
    const addedMonths = tableKey === 'b1_first_year' ? Math.max(0, nextMonths - 12) : nextMonths;
    const newCol: FlashcardDurationColumn = {
      id: `${tableKey}-col-${Date.now()}`,
      label: `${tableKey === 'b2_renewal' ? 'Gia hạn' : 'Gói'} ${Math.round(nextMonths / 12)} năm`,
      duration_months: nextMonths,
      added_months: addedMonths,
      google_form_product_name: `Flashcard Tài liệu - ${nextMonths} tháng`,
    };
    updateConfigState((prev) => ({
      ...prev,
      [tableKey]: {
        ...prev[tableKey],
        duration_columns: [...prev[tableKey].duration_columns, newCol],
        tiers: prev[tableKey].tiers.map((t) => ({
          ...t,
          prices: { ...t.prices, [String(nextMonths)]: 0 },
        })),
      },
    }));
  };

  const addTierToWordTable = (tableKey: 'b1_first_year' | 'b2_renewal') => {
    const sorted = [...config[tableKey].tiers].sort((a, b) => a.min_accounts - b.min_accounts);
    const last = sorted[sorted.length - 1];
    const nextMin = last && last.max_accounts ? last.max_accounts + 1 : 1;
    const prices: Record<string, number> = {};
    config[tableKey].duration_columns.forEach((c) => {
      prices[String(c.duration_months)] = 0;
    });
    const newTier: FlashcardWordTier = {
      id: `${tableKey}-tier-${Date.now()}`,
      tier_label: `Từ ${nextMin} học viên`,
      min_accounts: nextMin,
      max_accounts: null,
      prices,
      require_manual_quote: false,
    };
    updateConfigState((prev) => ({
      ...prev,
      [tableKey]: {
        ...prev[tableKey],
        tiers: [...prev[tableKey].tiers, newTier],
      },
    }));
  };

  const copyTiersToB1FromA = () => {
    const copied: FlashcardWordTier[] = config.a2_a3_group_system.tiers.map((t, idx) => {
      const prices: Record<string, number> = {};
      config.b1_first_year.duration_columns.forEach((c) => {
        prices[String(c.duration_months)] = 0;
      });
      return {
        id: `b1-copy-${Date.now()}-${idx}`,
        tier_label: idx === 0 ? `1–${t.max_accounts ?? 20} học viên` : t.tier_label,
        min_accounts: idx === 0 ? 1 : t.min_accounts,
        max_accounts: t.max_accounts,
        prices,
        require_manual_quote: Boolean(t.require_manual_quote),
      };
    });
    updateConfigState((prev) => ({
      ...prev,
      b1_first_year: { ...prev.b1_first_year, tiers: copied },
    }));
    showToast('Đã sao chép các bậc quy mô từ Bảng A.II/A.III sang Bảng B1.');
  };

  const copyTiersToB2FromB1 = () => {
    const copied: FlashcardWordTier[] = config.b1_first_year.tiers.map((t, idx) => {
      const prices: Record<string, number> = {};
      config.b2_renewal.duration_columns.forEach((c) => {
        prices[String(c.duration_months)] = Number(t.prices[String(c.duration_months)] ?? 0);
      });
      return {
        id: `b2-copy-${Date.now()}-${idx}`,
        tier_label: t.tier_label,
        min_accounts: t.min_accounts,
        max_accounts: t.max_accounts,
        prices,
        require_manual_quote: Boolean(t.require_manual_quote),
      };
    });
    updateConfigState((prev) => ({
      ...prev,
      b2_renewal: { ...prev.b2_renewal, tiers: copied },
    }));
    showToast('Đã sao chép bậc quy mô và đơn giá từ Bảng B1 sang Bảng B2.');
  };

  return (
    <div className="space-y-4">
      {/* Action Header */}
      <div className="bg-white border border-gray-200 rounded-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-sm bg-[#e60049] text-white">
              PRICING ENGINE CMS
            </span>
            <h2 className="text-xs sm:text-sm font-black text-gray-900 uppercase">
              [BẢNG GIÁ &amp; QUY TẮC FLASHCARD ĐỘNG] - [CẤU HÌNH 100% THÔNG SỐ TÍNH GIÁ, BẬC QUY MÔ, THỜI HẠN VÀ BÁO GIÁ THỦ CÔNG HƯỚNG 2]
            </h2>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Mọi chỉnh sửa tại đây cập nhật đồng bộ ngay lập tức cho cả trang /flashcard và công thức tính tiền Backend.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadConfig}
            className="border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 font-bold text-xs px-3 py-1.5 rounded-sm transition cursor-pointer"
          >
            Tải lại từ DB
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="bg-[#e60049] hover:bg-[#cc0041] disabled:opacity-50 text-white font-bold text-xs px-4 py-1.5 rounded-sm transition cursor-pointer"
          >
            {saving ? 'Đang lưu...' : 'Lưu Toàn Bộ 5 Khối Cấu Hình'}
          </button>
        </div>
      </div>

      {(errorMsg || clientValidationErrors.length > 0) && (
        <div className="bg-rose-50 border border-rose-300 text-rose-800 rounded-sm p-3 text-xs space-y-1">
          <div className="font-bold uppercase">Chi tiết lỗi kiểm tra tính toàn vẹn cấu hình (/admin):</div>
          {errorMsg && <div className="font-mono text-[11px]">{errorMsg}</div>}
          {clientValidationErrors.map((err, i) => (
            <div key={i} className="font-mono text-[11px]">• {err}</div>
          ))}
        </div>
      )}

      {/* KHỐI 1: THÔNG SỐ MẶC ĐỊNH & QUY TẮC VẬN HÀNH */}
      <div className="bg-white border border-gray-200 rounded-sm">
        <div
          onClick={() => toggleBlock('defaults')}
          className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-gray-50 select-none"
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-sm bg-gray-900 text-white">
                KHỐI 1
              </span>
              <h3 className="text-xs font-black text-gray-900 uppercase">
                THÔNG SỐ MẶC ĐỊNH &amp; QUY TẮC VẬN HÀNH - CẤU HÌNH SLOT TẶNG KÈM KHI MUA TÀI LIỆU, ÂN HẠN VÀ PHƯƠNG THỨC TÍNH BẬC
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-sm bg-gray-100 text-gray-700 border border-gray-200">
                Word: {config.word_default_student_slots} HV / {config.word_default_duration_months}T • Ân hạn: {config.renewal_grace_days} ngày
              </span>
            </div>
          </div>
          <ChevronIcon isOpen={Boolean(openBlocks.defaults)} />
        </div>

        {openBlocks.defaults && (
          <div className="p-4 border-t border-gray-200 space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Số học viên tặng kèm gói Word
                </label>
                <NumericInput
                  min={1}
                  value={config.word_default_student_slots}
                  fallbackValue={20}
                  disabled={config.sync_word_default_slots_with_b1_first_tier}
                  onValueChange={(val) =>
                    updateConfigState((prev) => ({ ...prev, word_default_student_slots: val }))
                  }
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs disabled:bg-gray-100"
                />
                <label className="flex items-center gap-1.5 mt-1.5 text-[11px] text-gray-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.sync_word_default_slots_with_b1_first_tier}
                    onChange={(e) =>
                      updateConfigState((prev) => ({
                        ...prev,
                        sync_word_default_slots_with_b1_first_tier: e.target.checked,
                      }))
                    }
                    className="accent-[#e60049]"
                  />
                  <span>Đồng bộ theo max bậc 1 Bảng B1</span>
                </label>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Thời hạn mặc định Word (tháng)
                </label>
                <NumericInput
                  min={1}
                  value={config.word_default_duration_months}
                  fallbackValue={12}
                  onValueChange={(val) =>
                    updateConfigState((prev) => ({ ...prev, word_default_duration_months: val }))
                  }
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Thời hạn mặc định PDF (tháng)
                </label>
                <NumericInput
                  min={1}
                  value={config.pdf_default_duration_months}
                  fallbackValue={12}
                  onValueChange={(val) =>
                    updateConfigState((prev) => ({ ...prev, pdf_default_duration_months: val }))
                  }
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Số ngày ân hạn X (hưởng phí gia hạn)
                </label>
                <NumericInput
                  min={0}
                  value={config.renewal_grace_days}
                  fallbackValue={14}
                  onValueChange={(val) =>
                    updateConfigState((prev) => ({ ...prev, renewal_grace_days: val }))
                  }
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Ngưỡng % đồng bộ hạn Deck Word mới
                </label>
                <NumericInput
                  min={0}
                  max={100}
                  value={config.word_new_deck_sync_threshold_percent}
                  fallbackValue={50}
                  onValueChange={(val) =>
                    updateConfigState((prev) => ({
                      ...prev,
                      word_new_deck_sync_threshold_percent: val,
                    }))
                  }
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Giới hạn thiết bị/HV mặc định
                </label>
                <NumericInput
                  min={1}
                  value={config.default_group_max_devices}
                  fallbackValue={3}
                  onValueChange={(val) =>
                    updateConfigState((prev) => ({ ...prev, default_group_max_devices: val }))
                  }
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Tỷ lệ khấu trừ 6T A.I -&gt; A.II (0..1)
                </label>
                <input
                  type="number"
                  step="0.05"
                  min={0}
                  max={1}
                  value={config.individual_to_group_offset_ratios['6'] ?? 0.5}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    updateConfigState((prev) => ({
                      ...prev,
                      individual_to_group_offset_ratios: {
                        ...prev.individual_to_group_offset_ratios,
                        '6': Number.isFinite(num) ? Math.max(0, Math.min(1, num)) : 0.5,
                      },
                    }));
                  }}
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs"
                />
              </div>

              <div className="flex items-end pb-1">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-gray-700">
                  <input
                    type="checkbox"
                    checked={config.default_allow_custom_branding}
                    onChange={(e) =>
                      updateConfigState((prev) => ({
                        ...prev,
                        default_allow_custom_branding: e.target.checked,
                      }))
                    }
                    className="accent-[#e60049]"
                  />
                  <span>Mặc định bật Custom Branding</span>
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-gray-100">
              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Chế độ tính bậc quy mô
                </label>
                <select
                  value={config.tier_calculation_mode}
                  onChange={(e) =>
                    updateConfigState((prev) => ({
                      ...prev,
                      tier_calculation_mode: e.target.value as TierCalculationMode,
                    }))
                  }
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="flat_tier">Nhân thẳng bậc (Flat Tier)</option>
                  <option value="progressive">Lũy tiến bậc thang (Progressive)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Xét bậc khi mua thêm slot (Flat)
                </label>
                <select
                  value={config.add_slot_tier_basis}
                  onChange={(e) =>
                    updateConfigState((prev) => ({
                      ...prev,
                      add_slot_tier_basis: e.target.value as AddSlotTierBasis,
                    }))
                  }
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="new_total">Theo tổng quy mô mới (Mặc định)</option>
                  <option value="added_quantity">Theo số lượng mua thêm</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Áp giá thời hạn khi mua thêm slot
                </label>
                <select
                  value={config.add_slot_duration_pricing_mode}
                  onChange={(e) =>
                    updateConfigState((prev) => ({
                      ...prev,
                      add_slot_duration_pricing_mode: e.target.value as AddSlotDurationPricingMode,
                    }))
                  }
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="covering_milestone">Nguyên giá mốc năm bao phủ (Mặc định)</option>
                  <option value="prorated">Theo tỷ lệ thời gian còn lại (Prorated)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">
                  Mua tiếp A.II khi đã có Group Toàn HT
                </label>
                <select
                  value={config.existing_system_group_purchase_mode}
                  onChange={(e) =>
                    updateConfigState((prev) => ({
                      ...prev,
                      existing_system_group_purchase_mode: e.target
                        .value as ExistingSystemGroupPurchaseMode,
                    }))
                  }
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs bg-white"
                >
                  <option value="force_new_group">Luôn tạo Group mới độc lập (Mặc định)</option>
                  <option value="allow_user_choice">Cho phép khách chọn thêm slot hoặc tạo mới</option>
                </select>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* KHỐI 2: BẢNG GIÁ A.I CÁ NHÂN TOÀN HỆ THỐNG */}
      <div className="bg-white border border-gray-200 rounded-sm">
        <div
          onClick={() => toggleBlock('a1')}
          className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-gray-50 select-none"
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-sm bg-[#e60049] text-white">
                BẢNG A.I
              </span>
              <h3 className="text-xs font-black text-gray-900 uppercase">
                BẢNG GIÁ A.I: CÁ NHÂN TOÀN HỆ THỐNG - CẤU HÌNH CÁC GÓI ĐĂNG KÝ MỚI VÀ GIA HẠN CHO 1 TÀI KHOẢN
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-sm bg-gray-100 text-gray-700 border border-gray-200">
                {config.a1_individual.packages.length} mốc thời hạn
              </span>
            </div>
          </div>
          <ChevronIcon isOpen={Boolean(openBlocks.a1)} />
        </div>

        {openBlocks.a1 && (
          <div className="p-4 border-t border-gray-200 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-gray-500">
                Thêm/sửa/xóa các mốc thời hạn, giá gốc, phí gia hạn độc lập và công tắc Hướng 2.
              </span>
              <button
                type="button"
                onClick={() => {
                  const nextDur =
                    Math.max(0, ...config.a1_individual.packages.map((p) => p.duration_months)) + 12;
                  const newPkg: FlashcardIndividualPricingItem = {
                    id: `a1-${Date.now()}`,
                    label: `${nextDur} tháng`,
                    duration_months: nextDur,
                    base_price: 0,
                    renewal_price: 0,
                    monthly_display_text: '',
                    google_form_product_name: `Flashcard Cá nhân Toàn hệ thống - ${nextDur} tháng`,
                    require_manual_quote: false,
                  };
                  updateConfigState((prev) => ({
                    ...prev,
                    a1_individual: {
                      ...prev.a1_individual,
                      packages: [...prev.a1_individual.packages, newPkg],
                    },
                  }));
                }}
                className="bg-gray-900 hover:bg-gray-800 text-white font-bold text-[11px] px-3 py-1 rounded-sm cursor-pointer"
              >
                + Thêm mốc thời hạn
              </button>
            </div>

            <div className="overflow-x-auto border border-gray-200 rounded-sm">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-gray-100 text-gray-700 font-bold border-b border-gray-200">
                    <th className="p-2 text-left">Tên gói</th>
                    <th className="p-2 text-left w-24">Số tháng</th>
                    <th className="p-2 text-left w-32">Giá gốc (đ)</th>
                    <th className="p-2 text-left w-32">Phí gia hạn (đ)</th>
                    <th className="p-2 text-left">Hiển thị / tháng</th>
                    <th className="p-2 text-left">Tên Google Form</th>
                    <th className="p-2 text-center w-24">Hướng 2</th>
                    <th className="p-2 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {config.a1_individual.packages.map((pkg, idx) => (
                    <tr key={pkg.id || idx}>
                      <td className="p-1.5">
                        <input
                          type="text"
                          value={pkg.label}
                          onChange={(e) => {
                            const next = [...config.a1_individual.packages];
                            next[idx] = { ...pkg, label: e.target.value };
                            updateConfigState((prev) => ({
                              ...prev,
                              a1_individual: { ...prev.a1_individual, packages: next },
                            }));
                          }}
                          className="w-full border border-gray-300 rounded-sm px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="p-1.5">
                        <NumericInput
                          min={1}
                          value={pkg.duration_months}
                          fallbackValue={12}
                          onValueChange={(val) => {
                            const next = [...config.a1_individual.packages];
                            next[idx] = { ...pkg, duration_months: val };
                            updateConfigState((prev) => ({
                              ...prev,
                              a1_individual: { ...prev.a1_individual, packages: next },
                            }));
                          }}
                          className="w-full border border-gray-300 rounded-sm px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="p-1.5">
                        <NumericInput
                          min={0}
                          value={pkg.base_price}
                          fallbackValue={0}
                          onValueChange={(val) => {
                            const next = [...config.a1_individual.packages];
                            next[idx] = { ...pkg, base_price: val };
                            updateConfigState((prev) => ({
                              ...prev,
                              a1_individual: { ...prev.a1_individual, packages: next },
                            }));
                          }}
                          className="w-full border border-gray-300 rounded-sm px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="p-1.5">
                        <NumericInput
                          min={0}
                          value={pkg.renewal_price}
                          fallbackValue={0}
                          onValueChange={(val) => {
                            const next = [...config.a1_individual.packages];
                            next[idx] = { ...pkg, renewal_price: val };
                            updateConfigState((prev) => ({
                              ...prev,
                              a1_individual: { ...prev.a1_individual, packages: next },
                            }));
                          }}
                          className="w-full border border-gray-300 rounded-sm px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="text"
                          value={pkg.monthly_display_text}
                          onChange={(e) => {
                            const next = [...config.a1_individual.packages];
                            next[idx] = { ...pkg, monthly_display_text: e.target.value };
                            updateConfigState((prev) => ({
                              ...prev,
                              a1_individual: { ...prev.a1_individual, packages: next },
                            }));
                          }}
                          className="w-full border border-gray-300 rounded-sm px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="text"
                          value={pkg.google_form_product_name}
                          onChange={(e) => {
                            const next = [...config.a1_individual.packages];
                            next[idx] = { ...pkg, google_form_product_name: e.target.value };
                            updateConfigState((prev) => ({
                              ...prev,
                              a1_individual: { ...prev.a1_individual, packages: next },
                            }));
                          }}
                          className="w-full border border-gray-300 rounded-sm px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="p-1.5 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(pkg.require_manual_quote)}
                          onChange={(e) => {
                            const next = [...config.a1_individual.packages];
                            next[idx] = { ...pkg, require_manual_quote: e.target.checked };
                            updateConfigState((prev) => ({
                              ...prev,
                              a1_individual: { ...prev.a1_individual, packages: next },
                            }));
                          }}
                          className="accent-[#e60049]"
                          title="Chờ báo giá thủ công"
                        />
                      </td>
                      <td className="p-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            const next = config.a1_individual.packages.filter((_, i) => i !== idx);
                            updateConfigState((prev) => ({
                              ...prev,
                              a1_individual: { ...prev.a1_individual, packages: next },
                            }));
                          }}
                          className="text-gray-400 hover:text-red-600 font-bold cursor-pointer"
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* KHỐI 3: BẢNG GIÁ A.II & A.III NHÓM TOÀN HỆ THỐNG */}
      <div className="bg-white border border-gray-200 rounded-sm">
        <div
          onClick={() => toggleBlock('a2a3')}
          className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-gray-50 select-none"
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-sm bg-blue-600 text-white">
                BẢNG A.II &amp; A.III
              </span>
              <h3 className="text-xs font-black text-gray-900 uppercase">
                BẢNG GIÁ A.II &amp; A.III: NHÓM TOÀN HỆ THỐNG - CẤU HÌNH BẬC QUY MÔ NHÓM ĐỘNG CHO ĐĂNG KÝ MỚI VÀ GIA HẠN
              </h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-sm bg-gray-100 text-gray-700 border border-gray-200">
                {config.a2_a3_group_system.tiers.length} bậc • {config.a2_a3_group_system.duration_columns.length} cột thời hạn
              </span>
            </div>
          </div>
          <ChevronIcon isOpen={Boolean(openBlocks.a2a3)} />
        </div>

        {openBlocks.a2a3 && (
          <div className="p-4 border-t border-gray-200 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 font-bold text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(config.a2_a3_group_system.require_manual_quote)}
                  onChange={(e) =>
                    updateConfigState((prev) => ({
                      ...prev,
                      a2_a3_group_system: {
                        ...prev.a2_a3_group_system,
                        require_manual_quote: e.target.checked,
                      },
                    }))
                  }
                  className="accent-[#e60049]"
                />
                <span>Bật Hướng 2 (Chờ báo giá thủ công) cho toàn Bảng A.II &amp; A.III</span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={addColumnToA2A3}
                  className="border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 font-bold text-[11px] px-2.5 py-1 rounded-sm cursor-pointer"
                >
                  + Thêm cột thời hạn
                </button>
                <button
                  type="button"
                  onClick={addTierToA2A3}
                  className="bg-gray-900 hover:bg-gray-800 text-white font-bold text-[11px] px-3 py-1 rounded-sm cursor-pointer"
                >
                  + Thêm bậc quy mô
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-gray-200 rounded-sm">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-gray-100 text-gray-700 font-bold border-b border-gray-200">
                    <th className="p-2 text-left">Nhãn bậc</th>
                    <th className="p-2 text-left w-20">Từ (Min)</th>
                    <th className="p-2 text-left w-24">Đến (Max)</th>
                    {config.a2_a3_group_system.duration_columns.map((col, cIdx) => (
                      <th key={col.id || cIdx} className="p-2 text-left min-w-[160px]">
                        <div className="flex items-center gap-1 mb-1">
                          <input
                            type="text"
                            value={col.label}
                            onChange={(e) => {
                              const nextCols = [...config.a2_a3_group_system.duration_columns];
                              nextCols[cIdx] = { ...col, label: e.target.value };
                              updateConfigState((prev) => ({
                                ...prev,
                                a2_a3_group_system: {
                                  ...prev.a2_a3_group_system,
                                  duration_columns: nextCols,
                                },
                              }));
                            }}
                            className="w-full border border-gray-300 rounded-sm px-1.5 py-0.5 text-[11px] bg-white"
                          />
                          {config.a2_a3_group_system.duration_columns.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const nextCols = config.a2_a3_group_system.duration_columns.filter(
                                  (_, i) => i !== cIdx
                                );
                                updateConfigState((prev) => ({
                                  ...prev,
                                  a2_a3_group_system: {
                                    ...prev.a2_a3_group_system,
                                    duration_columns: nextCols,
                                  },
                                }));
                              }}
                              className="text-gray-400 hover:text-red-600 cursor-pointer"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-1 text-[10px] text-gray-500">
                          <span>Tháng:</span>
                          <input
                            type="number"
                            min={1}
                            value={col.duration_months}
                            onChange={(e) => {
                              const oldKey = String(col.duration_months);
                              const newDur = Math.max(1, Number(e.target.value) || 12);
                              const newKey = String(newDur);
                              const nextCols = [...config.a2_a3_group_system.duration_columns];
                              nextCols[cIdx] = { ...col, duration_months: newDur };
                              const nextTiers = config.a2_a3_group_system.tiers.map((t) => {
                                const np = { ...t.new_prices };
                                const rp = { ...t.renewal_prices };
                                if (oldKey !== newKey) {
                                  np[newKey] = np[oldKey] ?? 0;
                                  rp[newKey] = rp[oldKey] ?? 0;
                                  delete np[oldKey];
                                  delete rp[oldKey];
                                }
                                return { ...t, new_prices: np, renewal_prices: rp };
                              });
                              updateConfigState((prev) => ({
                                ...prev,
                                a2_a3_group_system: {
                                  ...prev.a2_a3_group_system,
                                  duration_columns: nextCols,
                                  tiers: nextTiers,
                                },
                              }));
                            }}
                            className="w-14 border border-gray-300 rounded-sm px-1 py-0.5 bg-white"
                          />
                        </div>
                        <div className="text-[10px] text-gray-500 mt-0.5">Mới (A.II) / Gia hạn (A.III)</div>
                      </th>
                    ))}
                    <th className="p-2 text-center w-20">Hướng 2</th>
                    <th className="p-2 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {config.a2_a3_group_system.tiers.map((tier, tIdx) => (
                    <tr key={tier.id || tIdx}>
                      <td className="p-1.5">
                        <input
                          type="text"
                          value={tier.tier_label}
                          onChange={(e) => {
                            const next = [...config.a2_a3_group_system.tiers];
                            next[tIdx] = { ...tier, tier_label: e.target.value };
                            updateConfigState((prev) => ({
                              ...prev,
                              a2_a3_group_system: { ...prev.a2_a3_group_system, tiers: next },
                            }));
                          }}
                          className="w-full border border-gray-300 rounded-sm px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="p-1.5">
                        <NumericInput
                          min={1}
                          value={tier.min_accounts}
                          fallbackValue={2}
                          onValueChange={(val) => {
                            const next = [...config.a2_a3_group_system.tiers];
                            next[tIdx] = { ...tier, min_accounts: val };
                            updateConfigState((prev) => ({
                              ...prev,
                              a2_a3_group_system: { ...prev.a2_a3_group_system, tiers: next },
                            }));
                          }}
                          className="w-full border border-gray-300 rounded-sm px-2 py-1 text-xs"
                        />
                      </td>
                      <td className="p-1.5">
                        <input
                          type="number"
                          min={tier.min_accounts}
                          value={tier.max_accounts === null ? '' : tier.max_accounts}
                          placeholder="Mở (Trên)"
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            const next = [...config.a2_a3_group_system.tiers];
                            next[tIdx] = {
                              ...tier,
                              max_accounts: raw === '' ? null : Math.max(1, Number(raw)),
                            };
                            updateConfigState((prev) => ({
                              ...prev,
                              a2_a3_group_system: { ...prev.a2_a3_group_system, tiers: next },
                            }));
                          }}
                          className="w-full border border-gray-300 rounded-sm px-2 py-1 text-xs"
                        />
                      </td>
                      {config.a2_a3_group_system.duration_columns.map((col, cIdx) => {
                        const k = String(col.duration_months);
                        return (
                          <td key={col.id || cIdx} className="p-1.5">
                            <div className="grid grid-cols-2 gap-1">
                              <NumericInput
                                min={0}
                                value={tier.new_prices[k] ?? 0}
                                fallbackValue={0}
                                onValueChange={(val) => {
                                  const next = [...config.a2_a3_group_system.tiers];
                                  next[tIdx] = {
                                    ...tier,
                                    new_prices: { ...tier.new_prices, [k]: val },
                                  };
                                  updateConfigState((prev) => ({
                                    ...prev,
                                    a2_a3_group_system: { ...prev.a2_a3_group_system, tiers: next },
                                  }));
                                }}
                                className="w-full border border-gray-300 rounded-sm px-1.5 py-1 text-xs"
                              />
                              <NumericInput
                                min={0}
                                value={tier.renewal_prices[k] ?? 0}
                                fallbackValue={0}
                                onValueChange={(val) => {
                                  const next = [...config.a2_a3_group_system.tiers];
                                  next[tIdx] = {
                                    ...tier,
                                    renewal_prices: { ...tier.renewal_prices, [k]: val },
                                  };
                                  updateConfigState((prev) => ({
                                    ...prev,
                                    a2_a3_group_system: { ...prev.a2_a3_group_system, tiers: next },
                                  }));
                                }}
                                className="w-full border border-blue-200 bg-blue-50/40 rounded-sm px-1.5 py-1 text-xs"
                              />
                            </div>
                          </td>
                        );
                      })}
                      <td className="p-1.5 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(tier.require_manual_quote)}
                          onChange={(e) => {
                            const next = [...config.a2_a3_group_system.tiers];
                            next[tIdx] = { ...tier, require_manual_quote: e.target.checked };
                            updateConfigState((prev) => ({
                              ...prev,
                              a2_a3_group_system: { ...prev.a2_a3_group_system, tiers: next },
                            }));
                          }}
                          className="accent-[#e60049]"
                        />
                      </td>
                      <td className="p-1.5 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            const next = config.a2_a3_group_system.tiers.filter((_, i) => i !== tIdx);
                            updateConfigState((prev) => ({
                              ...prev,
                              a2_a3_group_system: { ...prev.a2_a3_group_system, tiers: next },
                            }));
                          }}
                          className="text-gray-400 hover:text-red-600 font-bold cursor-pointer"
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* KHỐI 4 & KHỐI 5: BẢNG GIÁ B1 & B2 */}
      {(
        [
          {
            blockKey: 'b1',
            tableKey: 'b1_first_year' as const,
            badge: 'BẢNG B1',
            badgeCls: 'bg-emerald-600 text-white',
            title:
              'BẢNG GIÁ B1: MỞ RỘNG SLOT & NÂNG HẠN NĂM ĐẦU (TÀI LIỆU ĐÃ MUA) - CẤU HÌNH BẬC QUY MÔ ĐỘNG VÀ ĐƠN GIÁ NĂM ĐẦU',
            copyLabel: 'Sao chép bậc từ Bảng A.II/A.III',
            onCopy: copyTiersToB1FromA,
          },
          {
            blockKey: 'b2',
            tableKey: 'b2_renewal' as const,
            badge: 'BẢNG B2',
            badgeCls: 'bg-amber-600 text-white',
            title:
              'BẢNG GIÁ B2: GIA HẠN CHU KỲ TIẾP THEO (NHÓM WORD & PDF CÁ NHÂN) - CẤU HÌNH BẬC QUY MÔ ĐỘNG VÀ ĐƠN GIÁ GIA HẠN',
            copyLabel: 'Sao chép bậc & giá từ Bảng B1',
            onCopy: copyTiersToB2FromB1,
          },
        ] as const
      ).map((section) => {
        const tbl = config[section.tableKey];
        const isOpen = Boolean(openBlocks[section.blockKey]);
        return (
          <div key={section.blockKey} className="bg-white border border-gray-200 rounded-sm">
            <div
              onClick={() => toggleBlock(section.blockKey)}
              className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-gray-50 select-none"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-sm ${section.badgeCls}`}>
                    {section.badge}
                  </span>
                  <h3 className="text-xs font-black text-gray-900 uppercase">{section.title}</h3>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-sm bg-gray-100 text-gray-700 border border-gray-200">
                    {tbl.tiers.length} bậc • {tbl.duration_columns.length} cột thời hạn
                  </span>
                </div>
              </div>
              <ChevronIcon isOpen={isOpen} />
            </div>

            {isOpen && (
              <div className="p-4 border-t border-gray-200 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 font-bold text-gray-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(tbl.require_manual_quote)}
                      onChange={(e) =>
                        updateConfigState((prev) => ({
                          ...prev,
                          [section.tableKey]: {
                            ...prev[section.tableKey],
                            require_manual_quote: e.target.checked,
                          },
                        }))
                      }
                      className="accent-[#e60049]"
                    />
                    <span>Bật Hướng 2 (Chờ báo giá thủ công) cho toàn {section.badge}</span>
                  </label>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={section.onCopy}
                      className="border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 font-bold text-[11px] px-2.5 py-1 rounded-sm cursor-pointer"
                    >
                      {section.copyLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => addColumnToWordTable(section.tableKey)}
                      className="border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 font-bold text-[11px] px-2.5 py-1 rounded-sm cursor-pointer"
                    >
                      + Thêm cột thời hạn
                    </button>
                    <button
                      type="button"
                      onClick={() => addTierToWordTable(section.tableKey)}
                      className="bg-gray-900 hover:bg-gray-800 text-white font-bold text-[11px] px-3 py-1 rounded-sm cursor-pointer"
                    >
                      + Thêm bậc quy mô
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto border border-gray-200 rounded-sm">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-gray-100 text-gray-700 font-bold border-b border-gray-200">
                        <th className="p-2 text-left">Nhãn bậc (Học viên)</th>
                        <th className="p-2 text-left w-20">Từ (Min)</th>
                        <th className="p-2 text-left w-24">Đến (Max)</th>
                        {tbl.duration_columns.map((col, cIdx) => (
                          <th key={col.id || cIdx} className="p-2 text-left min-w-[140px]">
                            <div className="flex items-center gap-1 mb-1">
                              <input
                                type="text"
                                value={col.label}
                                onChange={(e) => {
                                  const nextCols = [...tbl.duration_columns];
                                  nextCols[cIdx] = { ...col, label: e.target.value };
                                  updateConfigState((prev) => ({
                                    ...prev,
                                    [section.tableKey]: {
                                      ...prev[section.tableKey],
                                      duration_columns: nextCols,
                                    },
                                  }));
                                }}
                                className="w-full border border-gray-300 rounded-sm px-1.5 py-0.5 text-[11px] bg-white"
                              />
                              {tbl.duration_columns.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextCols = tbl.duration_columns.filter((_, i) => i !== cIdx);
                                    updateConfigState((prev) => ({
                                      ...prev,
                                      [section.tableKey]: {
                                        ...prev[section.tableKey],
                                        duration_columns: nextCols,
                                      },
                                    }));
                                  }}
                                  className="text-gray-400 hover:text-red-600 cursor-pointer"
                                >
                                  ✕
                                </button>
                              )}
                            </div>
                            <div className="flex items-center gap-1 text-[10px] text-gray-500">
                              <span>Mốc(T):</span>
                              <input
                                type="number"
                                min={1}
                                value={col.duration_months}
                                onChange={(e) => {
                                  const oldKey = String(col.duration_months);
                                  const newDur = Math.max(1, Number(e.target.value) || 12);
                                  const newKey = String(newDur);
                                  const nextCols = [...tbl.duration_columns];
                                  nextCols[cIdx] = { ...col, duration_months: newDur };
                                  const nextTiers = tbl.tiers.map((t) => {
                                    const np = { ...t.prices };
                                    if (oldKey !== newKey) {
                                      np[newKey] = np[oldKey] ?? 0;
                                      delete np[oldKey];
                                    }
                                    return { ...t, prices: np };
                                  });
                                  updateConfigState((prev) => ({
                                    ...prev,
                                    [section.tableKey]: {
                                      ...prev[section.tableKey],
                                      duration_columns: nextCols,
                                      tiers: nextTiers,
                                    },
                                  }));
                                }}
                                className="w-12 border border-gray-300 rounded-sm px-1 py-0.5 bg-white"
                              />
                              <span>+T:</span>
                              <input
                                type="number"
                                min={0}
                                value={col.added_months ?? col.duration_months}
                                onChange={(e) => {
                                  const nextCols = [...tbl.duration_columns];
                                  nextCols[cIdx] = {
                                    ...col,
                                    added_months: Math.max(0, Number(e.target.value) || 0),
                                  };
                                  updateConfigState((prev) => ({
                                    ...prev,
                                    [section.tableKey]: {
                                      ...prev[section.tableKey],
                                      duration_columns: nextCols,
                                    },
                                  }));
                                }}
                                className="w-12 border border-gray-300 rounded-sm px-1 py-0.5 bg-white"
                              />
                            </div>
                          </th>
                        ))}
                        <th className="p-2 text-center w-20">Hướng 2</th>
                        <th className="p-2 w-8"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {tbl.tiers.map((tier, tIdx) => (
                        <tr key={tier.id || tIdx}>
                          <td className="p-1.5">
                            <input
                              type="text"
                              value={tier.tier_label}
                              onChange={(e) => {
                                const next = [...tbl.tiers];
                                next[tIdx] = { ...tier, tier_label: e.target.value };
                                updateConfigState((prev) => ({
                                  ...prev,
                                  [section.tableKey]: { ...prev[section.tableKey], tiers: next },
                                }));
                              }}
                              className="w-full border border-gray-300 rounded-sm px-2 py-1 text-xs"
                            />
                          </td>
                          <td className="p-1.5">
                            <NumericInput
                              min={1}
                              value={tier.min_accounts}
                              fallbackValue={1}
                              onValueChange={(val) => {
                                const next = [...tbl.tiers];
                                next[tIdx] = { ...tier, min_accounts: val };
                                updateConfigState((prev) => ({
                                  ...prev,
                                  [section.tableKey]: { ...prev[section.tableKey], tiers: next },
                                }));
                              }}
                              className="w-full border border-gray-300 rounded-sm px-2 py-1 text-xs"
                            />
                          </td>
                          <td className="p-1.5">
                            <input
                              type="number"
                              min={tier.min_accounts}
                              value={tier.max_accounts === null ? '' : tier.max_accounts}
                              placeholder="Mở (Trên)"
                              onChange={(e) => {
                                const raw = e.target.value.trim();
                                const next = [...tbl.tiers];
                                next[tIdx] = {
                                  ...tier,
                                  max_accounts: raw === '' ? null : Math.max(1, Number(raw)),
                                };
                                updateConfigState((prev) => ({
                                  ...prev,
                                  [section.tableKey]: { ...prev[section.tableKey], tiers: next },
                                }));
                              }}
                              className="w-full border border-gray-300 rounded-sm px-2 py-1 text-xs"
                            />
                          </td>
                          {tbl.duration_columns.map((col, cIdx) => {
                            const k = String(col.duration_months);
                            return (
                              <td key={col.id || cIdx} className="p-1.5">
                                <NumericInput
                                  min={0}
                                  value={tier.prices[k] ?? 0}
                                  fallbackValue={0}
                                  onValueChange={(val) => {
                                    const next = [...tbl.tiers];
                                    next[tIdx] = {
                                      ...tier,
                                      prices: { ...tier.prices, [k]: val },
                                    };
                                    updateConfigState((prev) => ({
                                      ...prev,
                                      [section.tableKey]: { ...prev[section.tableKey], tiers: next },
                                    }));
                                  }}
                                  className="w-full border border-gray-300 rounded-sm px-2 py-1 text-xs"
                                />
                              </td>
                            );
                          })}
                          <td className="p-1.5 text-center">
                            <input
                              type="checkbox"
                              checked={Boolean(tier.require_manual_quote)}
                              onChange={(e) => {
                                const next = [...tbl.tiers];
                                next[tIdx] = { ...tier, require_manual_quote: e.target.checked };
                                updateConfigState((prev) => ({
                                  ...prev,
                                  [section.tableKey]: { ...prev[section.tableKey], tiers: next },
                                }));
                              }}
                              className="accent-[#e60049]"
                            />
                          </td>
                          <td className="p-1.5 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                const next = tbl.tiers.filter((_, i) => i !== tIdx);
                                updateConfigState((prev) => ({
                                  ...prev,
                                  [section.tableKey]: { ...prev[section.tableKey], tiers: next },
                                }));
                              }}
                              className="text-gray-400 hover:text-red-600 font-bold cursor-pointer"
                            >
                              ✕
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
