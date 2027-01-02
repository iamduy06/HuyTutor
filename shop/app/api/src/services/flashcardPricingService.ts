/**
 * Flashcard Dynamic Pricing & Validation Engine (Shop Backend)
 * Tuân thủ 100% thiết kế động từ site_configs.flashcard_pricing_engine_config
 * - Không hardcode bảng giá cố định trong công thức
 * - Hỗ trợ thêm/xóa/sửa bậc quy mô và mốc thời hạn tự do
 * - Kiểm tra toàn vẹn khoảng bậc (Range Integrity Validator) chống overlap / gap
 * - Không làm tròn số tiền VND trong phép tính
 */

export type TierCalculationMode = 'flat_tier' | 'progressive';
export type AddSlotTierBasis = 'new_total' | 'added_quantity';
export type AddSlotDurationPricingMode = 'covering_milestone' | 'prorated';
export type ExistingSystemGroupPurchaseMode = 'force_new_group' | 'allow_user_choice';

export interface FlashcardIndividualPricingItem {
  id: string;
  label: string;
  duration_months: number;
  base_price: number;
  renewal_price: number;
  monthly_display_text: string;
  google_form_product_name: string;
  require_manual_quote?: boolean;
}

export interface FlashcardDurationColumn {
  id: string;
  label: string;
  duration_months: number;
  added_months?: number;
  google_form_product_name?: string;
}

export interface FlashcardGroupSystemTier {
  id: string;
  tier_label: string;
  min_accounts: number;
  max_accounts: number | null;
  new_prices: Record<string, number>;
  renewal_prices: Record<string, number>;
  require_manual_quote?: boolean;
}

export interface FlashcardWordTier {
  id: string;
  tier_label: string;
  min_accounts: number;
  max_accounts: number | null;
  prices: Record<string, number>;
  require_manual_quote?: boolean;
}

export interface FlashcardPricingEngineConfig {
  word_default_student_slots: number;
  sync_word_default_slots_with_b1_first_tier: boolean;
  word_default_duration_months: number;
  pdf_default_duration_months: number;
  default_group_max_devices: number;
  default_allow_custom_branding: boolean;
  word_new_deck_sync_threshold_percent: number;
  renewal_grace_days: number;
  tier_calculation_mode: TierCalculationMode;
  add_slot_tier_basis: AddSlotTierBasis;
  add_slot_duration_pricing_mode: AddSlotDurationPricingMode;
  existing_system_group_purchase_mode: ExistingSystemGroupPurchaseMode;
  individual_to_group_offset_ratios: Record<string, number>;

  a1_individual: {
    is_active: boolean;
    packages: FlashcardIndividualPricingItem[];
  };

  a2_a3_group_system: {
    require_manual_quote: boolean;
    duration_columns: FlashcardDurationColumn[];
    tiers: FlashcardGroupSystemTier[];
  };

  b1_first_year: {
    require_manual_quote: boolean;
    duration_columns: FlashcardDurationColumn[];
    tiers: FlashcardWordTier[];
  };

  b2_renewal: {
    require_manual_quote: boolean;
    duration_columns: FlashcardDurationColumn[];
    tiers: FlashcardWordTier[];
  };
}

export const DEFAULT_FLASHCARD_PRICING_CONFIG: FlashcardPricingEngineConfig = {
  word_default_student_slots: 20,
  sync_word_default_slots_with_b1_first_tier: true,
  word_default_duration_months: 12,
  pdf_default_duration_months: 12,
  default_group_max_devices: 3,
  default_allow_custom_branding: true,
  word_new_deck_sync_threshold_percent: 50,
  renewal_grace_days: 14,
  tier_calculation_mode: 'flat_tier',
  add_slot_tier_basis: 'new_total',
  add_slot_duration_pricing_mode: 'covering_milestone',
  existing_system_group_purchase_mode: 'force_new_group',
  individual_to_group_offset_ratios: {
    '6': 0.5,
  },

  a1_individual: {
    is_active: true,
    packages: [
      {
        id: 'a1-6m',
        label: '6 tháng',
        duration_months: 6,
        base_price: 60000,
        renewal_price: 48000,
        monthly_display_text: '10.000đ/tháng',
        google_form_product_name: 'Flashcard Cá nhân Toàn hệ thống - 6 tháng',
        require_manual_quote: false,
      },
      {
        id: 'a1-1y',
        label: '1 năm',
        duration_months: 12,
        base_price: 100000,
        renewal_price: 80000,
        monthly_display_text: '8.333đ/tháng',
        google_form_product_name: 'Flashcard Cá nhân Toàn hệ thống - 1 năm',
        require_manual_quote: false,
      },
      {
        id: 'a1-2y',
        label: '2 năm',
        duration_months: 24,
        base_price: 150000,
        renewal_price: 120000,
        monthly_display_text: '6.250đ/tháng',
        google_form_product_name: 'Flashcard Cá nhân Toàn hệ thống - 2 năm',
        require_manual_quote: false,
      },
      {
        id: 'a1-3y',
        label: '3 năm',
        duration_months: 36,
        base_price: 200000,
        renewal_price: 160000,
        monthly_display_text: '5.555đ/tháng',
        google_form_product_name: 'Flashcard Cá nhân Toàn hệ thống - 3 năm',
        require_manual_quote: false,
      },
    ],
  },

  a2_a3_group_system: {
    require_manual_quote: false,
    duration_columns: [
      { id: 'col-12', label: 'Gói 1 năm', duration_months: 12, google_form_product_name: 'Flashcard Nhóm Toàn hệ thống - 1 năm' },
      { id: 'col-24', label: 'Gói 2 năm', duration_months: 24, google_form_product_name: 'Flashcard Nhóm Toàn hệ thống - 2 năm' },
      { id: 'col-36', label: 'Gói 3 năm', duration_months: 36, google_form_product_name: 'Flashcard Nhóm Toàn hệ thống - 3 năm' },
    ],
    tiers: [
      {
        id: 'a-tier-1',
        tier_label: '2–10 tài khoản',
        min_accounts: 2,
        max_accounts: 10,
        new_prices: { '12': 90000, '24': 130000, '36': 175000 },
        renewal_prices: { '12': 72000, '24': 104000, '36': 140000 },
        require_manual_quote: false,
      },
      {
        id: 'a-tier-2',
        tier_label: '11–50 tài khoản',
        min_accounts: 11,
        max_accounts: 50,
        new_prices: { '12': 80000, '24': 115000, '36': 155000 },
        renewal_prices: { '12': 64000, '24': 92000, '36': 124000 },
        require_manual_quote: false,
      },
      {
        id: 'a-tier-3',
        tier_label: '51–100 tài khoản',
        min_accounts: 51,
        max_accounts: 100,
        new_prices: { '12': 70000, '24': 100000, '36': 135000 },
        renewal_prices: { '12': 56000, '24': 80000, '36': 108000 },
        require_manual_quote: false,
      },
      {
        id: 'a-tier-4',
        tier_label: 'Trên 100 tài khoản',
        min_accounts: 101,
        max_accounts: null,
        new_prices: { '12': 55000, '24': 80000, '36': 105000 },
        renewal_prices: { '12': 44000, '24': 64000, '36': 84000 },
        require_manual_quote: false,
      },
    ],
  },

  b1_first_year: {
    require_manual_quote: false,
    duration_columns: [
      { id: 'b1-12', label: 'Gói 1 năm (năm đầu)', duration_months: 12, added_months: 0, google_form_product_name: 'Flashcard Nhóm Tài liệu - Mở rộng năm đầu' },
      { id: 'b1-24', label: 'Gói 2 năm (+1 năm)', duration_months: 24, added_months: 12, google_form_product_name: 'Flashcard Nhóm Tài liệu - Nâng gói 2 năm' },
      { id: 'b1-36', label: 'Gói 3 năm (+2 năm)', duration_months: 36, added_months: 24, google_form_product_name: 'Flashcard Nhóm Tài liệu - Nâng gói 3 năm' },
    ],
    tiers: [
      {
        id: 'b1-tier-1',
        tier_label: '1–20 học viên',
        min_accounts: 1,
        max_accounts: 20,
        prices: { '12': 0, '24': 8000, '36': 12000 },
        require_manual_quote: false,
      },
      {
        id: 'b1-tier-2',
        tier_label: '21–100 học viên',
        min_accounts: 21,
        max_accounts: 100,
        prices: { '12': 5000, '24': 7500, '36': 10000 },
        require_manual_quote: false,
      },
      {
        id: 'b1-tier-3',
        tier_label: '101–200 học viên',
        min_accounts: 101,
        max_accounts: 200,
        prices: { '12': 4000, '24': 6000, '36': 8000 },
        require_manual_quote: false,
      },
      {
        id: 'b1-tier-4',
        tier_label: '201–500 học viên',
        min_accounts: 201,
        max_accounts: 500,
        prices: { '12': 3000, '24': 4500, '36': 6000 },
        require_manual_quote: false,
      },
      {
        id: 'b1-tier-5',
        tier_label: 'Trên 500 học viên',
        min_accounts: 501,
        max_accounts: null,
        prices: { '12': 2000, '24': 3000, '36': 4000 },
        require_manual_quote: false,
      },
    ],
  },

  b2_renewal: {
    require_manual_quote: false,
    duration_columns: [
      { id: 'b2-12', label: 'Gia hạn 1 năm (+1 năm)', duration_months: 12, added_months: 12, google_form_product_name: 'Flashcard Tài liệu - Gia hạn 1 năm' },
      { id: 'b2-24', label: 'Gia hạn 2 năm (+2 năm)', duration_months: 24, added_months: 24, google_form_product_name: 'Flashcard Tài liệu - Gia hạn 2 năm' },
      { id: 'b2-36', label: 'Gia hạn 3 năm (+3 năm)', duration_months: 36, added_months: 36, google_form_product_name: 'Flashcard Tài liệu - Gia hạn 3 năm' },
    ],
    tiers: [
      {
        id: 'b2-tier-1',
        tier_label: '1–20 học viên',
        min_accounts: 1,
        max_accounts: 20,
        prices: { '12': 5000, '24': 8000, '36': 12000 },
        require_manual_quote: false,
      },
      {
        id: 'b2-tier-2',
        tier_label: '21–100 học viên',
        min_accounts: 21,
        max_accounts: 100,
        prices: { '12': 5000, '24': 7500, '36': 10000 },
        require_manual_quote: false,
      },
      {
        id: 'b2-tier-3',
        tier_label: '101–200 học viên',
        min_accounts: 101,
        max_accounts: 200,
        prices: { '12': 4000, '24': 6000, '36': 8000 },
        require_manual_quote: false,
      },
      {
        id: 'b2-tier-4',
        tier_label: '201–500 học viên',
        min_accounts: 201,
        max_accounts: 500,
        prices: { '12': 3000, '24': 4500, '36': 6000 },
        require_manual_quote: false,
      },
      {
        id: 'b2-tier-5',
        tier_label: 'Trên 500 học viên',
        min_accounts: 501,
        max_accounts: null,
        prices: { '12': 2000, '24': 3000, '36': 4000 },
        require_manual_quote: false,
      },
    ],
  },
};

export function normalizePricingConfig(raw?: Partial<FlashcardPricingEngineConfig> | null): FlashcardPricingEngineConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const merged: FlashcardPricingEngineConfig = {
    word_default_student_slots:
      typeof src.word_default_student_slots === 'number' && src.word_default_student_slots >= 1
        ? Math.floor(src.word_default_student_slots)
        : DEFAULT_FLASHCARD_PRICING_CONFIG.word_default_student_slots,
    sync_word_default_slots_with_b1_first_tier:
      src.sync_word_default_slots_with_b1_first_tier !== undefined
        ? Boolean(src.sync_word_default_slots_with_b1_first_tier)
        : DEFAULT_FLASHCARD_PRICING_CONFIG.sync_word_default_slots_with_b1_first_tier,
    word_default_duration_months:
      typeof src.word_default_duration_months === 'number' && src.word_default_duration_months >= 1
        ? Math.floor(src.word_default_duration_months)
        : DEFAULT_FLASHCARD_PRICING_CONFIG.word_default_duration_months,
    pdf_default_duration_months:
      typeof src.pdf_default_duration_months === 'number' && src.pdf_default_duration_months >= 1
        ? Math.floor(src.pdf_default_duration_months)
        : DEFAULT_FLASHCARD_PRICING_CONFIG.pdf_default_duration_months,
    default_group_max_devices:
      typeof src.default_group_max_devices === 'number' && src.default_group_max_devices >= 1
        ? Math.floor(src.default_group_max_devices)
        : DEFAULT_FLASHCARD_PRICING_CONFIG.default_group_max_devices,
    default_allow_custom_branding:
      src.default_allow_custom_branding !== undefined
        ? Boolean(src.default_allow_custom_branding)
        : DEFAULT_FLASHCARD_PRICING_CONFIG.default_allow_custom_branding,
    word_new_deck_sync_threshold_percent:
      typeof src.word_new_deck_sync_threshold_percent === 'number' &&
      src.word_new_deck_sync_threshold_percent >= 0 &&
      src.word_new_deck_sync_threshold_percent <= 100
        ? src.word_new_deck_sync_threshold_percent
        : DEFAULT_FLASHCARD_PRICING_CONFIG.word_new_deck_sync_threshold_percent,
    renewal_grace_days:
      typeof src.renewal_grace_days === 'number' && src.renewal_grace_days >= 0
        ? Math.floor(src.renewal_grace_days)
        : DEFAULT_FLASHCARD_PRICING_CONFIG.renewal_grace_days,
    tier_calculation_mode:
      src.tier_calculation_mode === 'progressive' ? 'progressive' : 'flat_tier',
    add_slot_tier_basis:
      src.add_slot_tier_basis === 'added_quantity' ? 'added_quantity' : 'new_total',
    add_slot_duration_pricing_mode:
      src.add_slot_duration_pricing_mode === 'prorated' ? 'prorated' : 'covering_milestone',
    existing_system_group_purchase_mode:
      src.existing_system_group_purchase_mode === 'allow_user_choice'
        ? 'allow_user_choice'
        : 'force_new_group',
    individual_to_group_offset_ratios:
      src.individual_to_group_offset_ratios && typeof src.individual_to_group_offset_ratios === 'object'
        ? { ...src.individual_to_group_offset_ratios }
        : { ...DEFAULT_FLASHCARD_PRICING_CONFIG.individual_to_group_offset_ratios },

    a1_individual: {
      is_active:
        src.a1_individual?.is_active !== undefined
          ? Boolean(src.a1_individual.is_active)
          : DEFAULT_FLASHCARD_PRICING_CONFIG.a1_individual.is_active,
      packages:
        Array.isArray(src.a1_individual?.packages) && src.a1_individual.packages.length > 0
          ? src.a1_individual.packages
          : DEFAULT_FLASHCARD_PRICING_CONFIG.a1_individual.packages,
    },

    a2_a3_group_system: {
      require_manual_quote: Boolean(src.a2_a3_group_system?.require_manual_quote),
      duration_columns:
        Array.isArray(src.a2_a3_group_system?.duration_columns) &&
        src.a2_a3_group_system.duration_columns.length > 0
          ? src.a2_a3_group_system.duration_columns
          : DEFAULT_FLASHCARD_PRICING_CONFIG.a2_a3_group_system.duration_columns,
      tiers:
        Array.isArray(src.a2_a3_group_system?.tiers) && src.a2_a3_group_system.tiers.length > 0
          ? src.a2_a3_group_system.tiers
          : DEFAULT_FLASHCARD_PRICING_CONFIG.a2_a3_group_system.tiers,
    },

    b1_first_year: {
      require_manual_quote: Boolean(src.b1_first_year?.require_manual_quote),
      duration_columns:
        Array.isArray(src.b1_first_year?.duration_columns) &&
        src.b1_first_year.duration_columns.length > 0
          ? src.b1_first_year.duration_columns
          : DEFAULT_FLASHCARD_PRICING_CONFIG.b1_first_year.duration_columns,
      tiers:
        Array.isArray(src.b1_first_year?.tiers) && src.b1_first_year.tiers.length > 0
          ? src.b1_first_year.tiers
          : DEFAULT_FLASHCARD_PRICING_CONFIG.b1_first_year.tiers,
    },

    b2_renewal: {
      require_manual_quote: Boolean(src.b2_renewal?.require_manual_quote),
      duration_columns:
        Array.isArray(src.b2_renewal?.duration_columns) &&
        src.b2_renewal.duration_columns.length > 0
          ? src.b2_renewal.duration_columns
          : DEFAULT_FLASHCARD_PRICING_CONFIG.b2_renewal.duration_columns,
      tiers:
        Array.isArray(src.b2_renewal?.tiers) && src.b2_renewal.tiers.length > 0
          ? src.b2_renewal.tiers
          : DEFAULT_FLASHCARD_PRICING_CONFIG.b2_renewal.tiers,
    },
  };

  if (
    merged.sync_word_default_slots_with_b1_first_tier &&
    merged.b1_first_year.tiers.length > 0
  ) {
    const sortedB1 = [...merged.b1_first_year.tiers].sort(
      (a, b) => a.min_accounts - b.min_accounts
    );
    const firstMax = sortedB1[0]?.max_accounts;
    if (typeof firstMax === 'number' && firstMax >= 1) {
      merged.word_default_student_slots = firstMax;
    }
  }

  return merged;
}

export interface RangeValidationResult {
  valid: boolean;
  errors: string[];
}

function validateTierList(
  tableName: string,
  tiers: Array<{ min_accounts: number; max_accounts: number | null; tier_label?: string }>,
  requireContainOneAccount = false
): string[] {
  const errors: string[] = [];
  if (!Array.isArray(tiers) || tiers.length === 0) {
    errors.push(`${tableName}: Phải có ít nhất 1 bậc quy mô.`);
    return errors;
  }

  const sorted = [...tiers].sort((a, b) => Number(a.min_accounts) - Number(b.min_accounts));

  if (requireContainOneAccount && Number(sorted[0].min_accounts) > 1) {
    errors.push(
      `${tableName}: Bậc quy mô đầu tiên phải bắt đầu từ 1 tài khoản để hỗ trợ gia hạn PDF cá nhân / nhóm nhỏ.`
    );
  }

  for (let i = 0; i < sorted.length; i++) {
    const t = sorted[i];
    const min = Number(t.min_accounts);
    const max = t.max_accounts === null || t.max_accounts === undefined ? null : Number(t.max_accounts);
    const label = t.tier_label || `Bậc #${i + 1}`;

    if (!Number.isInteger(min) || min < 1) {
      errors.push(`${tableName} (${label}): Mốc tối thiểu (min_accounts) phải là số nguyên >= 1.`);
      continue;
    }

    if (max !== null) {
      if (!Number.isInteger(max) || max < min) {
        errors.push(
          `${tableName} (${label}): Mốc tối đa (${max}) phải là số nguyên >= mốc tối thiểu (${min}).`
        );
      }
    } else if (i < sorted.length - 1) {
      errors.push(
        `${tableName} (${label}): Chỉ bậc quy mô cuối cùng mới được để trống mốc tối đa ("Trên X").`
      );
    }

    if (i > 0) {
      const prev = sorted[i - 1];
      const prevMax = prev.max_accounts === null || prev.max_accounts === undefined ? null : Number(prev.max_accounts);
      const prevLabel = prev.tier_label || `Bậc #${i}`;
      if (prevMax === null) {
        errors.push(
          `${tableName}: "${prevLabel}" là bậc mở vô hạn nên không thể có "${label}" phía sau.`
        );
      } else if (min <= prevMax) {
        errors.push(
          `${tableName}: "${label}" (từ ${min}) bị chồng lấn (overlap) với "${prevLabel}" (đến ${prevMax}).`
        );
      } else if (min > prevMax + 1) {
        errors.push(
          `${tableName}: Bị hở khoảng (gap) giữa "${prevLabel}" (đến ${prevMax}) và "${label}" (từ ${min}). Phải bắt đầu từ ${prevMax + 1}.`
        );
      }
    }
  }

  return errors;
}

export function validateFlashcardPricingConfig(
  cfg: FlashcardPricingEngineConfig
): RangeValidationResult {
  const errors: string[] = [];

  if (!Number.isFinite(cfg.word_default_student_slots) || cfg.word_default_student_slots < 1) {
    errors.push('Thông số mặc định: Số học viên mặc định gói Word phải >= 1.');
  }
  if (!Number.isFinite(cfg.word_default_duration_months) || cfg.word_default_duration_months < 1) {
    errors.push('Thông số mặc định: Thời hạn mặc định gói Word phải >= 1 tháng.');
  }
  if (!Number.isFinite(cfg.pdf_default_duration_months) || cfg.pdf_default_duration_months < 1) {
    errors.push('Thông số mặc định: Thời hạn mặc định gói PDF phải >= 1 tháng.');
  }
  if (!Number.isFinite(cfg.renewal_grace_days) || cfg.renewal_grace_days < 0) {
    errors.push('Thông số mặc định: Số ngày ân hạn X phải >= 0.');
  }
  if (
    !Number.isFinite(cfg.word_new_deck_sync_threshold_percent) ||
    cfg.word_new_deck_sync_threshold_percent < 0 ||
    cfg.word_new_deck_sync_threshold_percent > 100
  ) {
    errors.push('Thông số mặc định: Ngưỡng đồng bộ hạn Deck mới (%) phải nằm trong khoảng 0 - 100.');
  }

  if (!Array.isArray(cfg.a1_individual?.packages) || cfg.a1_individual.packages.length === 0) {
    errors.push('Bảng A.I: Phải có ít nhất 1 gói thời hạn Cá nhân.');
  } else {
    for (const p of cfg.a1_individual.packages) {
      if (!Number.isFinite(p.duration_months) || p.duration_months < 1) {
        errors.push(`Bảng A.I (${p.label || p.id}): Số tháng phải >= 1.`);
      }
      if (!Number.isFinite(p.base_price) || p.base_price < 0 || !Number.isFinite(p.renewal_price) || p.renewal_price < 0) {
        errors.push(`Bảng A.I (${p.label || p.id}): Giá gốc và phí gia hạn không được âm.`);
      }
    }
  }

  if (!Array.isArray(cfg.a2_a3_group_system?.duration_columns) || cfg.a2_a3_group_system.duration_columns.length === 0) {
    errors.push('Bảng A.II/A.III: Phải có ít nhất 1 cột thời hạn.');
  }
  errors.push(...validateTierList('Bảng A.II & A.III', cfg.a2_a3_group_system?.tiers || [], false));

  if (!Array.isArray(cfg.b1_first_year?.duration_columns) || cfg.b1_first_year.duration_columns.length === 0) {
    errors.push('Bảng B1: Phải có ít nhất 1 cột thời hạn.');
  }
  errors.push(...validateTierList('Bảng B1', cfg.b1_first_year?.tiers || [], true));

  if (!Array.isArray(cfg.b2_renewal?.duration_columns) || cfg.b2_renewal.duration_columns.length === 0) {
    errors.push('Bảng B2: Phải có ít nhất 1 cột thời hạn.');
  }
  errors.push(...validateTierList('Bảng B2', cfg.b2_renewal?.tiers || [], true));

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function addMonthsSafe(baseDate: Date, months: number): Date {
  const d = new Date(baseDate.getTime());
  const wholeMonths = Math.floor(months);
  const targetDay = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + wholeMonths);
  if (d.getUTCDate() !== targetDay) {
    d.setUTCDate(0);
  }
  return d;
}

export function isWithinGraceDays(
  expiredAtIso: string | null | undefined,
  graceDays: number,
  now: Date = new Date()
): { isActive: boolean; isInGrace: boolean; isEligibleForRenewalPrice: boolean } {
  if (!expiredAtIso) {
    return { isActive: false, isInGrace: false, isEligibleForRenewalPrice: false };
  }
  const exp = new Date(expiredAtIso);
  if (isNaN(exp.getTime())) {
    return { isActive: false, isInGrace: false, isEligibleForRenewalPrice: false };
  }
  const nowMs = now.getTime();
  const expMs = exp.getTime();
  if (expMs > nowMs) {
    return { isActive: true, isInGrace: false, isEligibleForRenewalPrice: true };
  }
  const graceMs = Math.max(0, graceDays) * 24 * 60 * 60 * 1000;
  const isInGrace = nowMs - expMs <= graceMs;
  return {
    isActive: false,
    isInGrace,
    isEligibleForRenewalPrice: isInGrace,
  };
}

export function findCoveringTier<
  T extends { min_accounts: number; max_accounts: number | null }
>(tiers: T[], quantity: number): T | null {
  const sorted = [...tiers].sort((a, b) => a.min_accounts - b.min_accounts);
  for (const tier of sorted) {
    if (quantity >= tier.min_accounts && (tier.max_accounts === null || quantity <= tier.max_accounts)) {
      return tier;
    }
  }
  return null;
}

export function findCoveringDurationColumn(
  columns: FlashcardDurationColumn[],
  remainingMonths: number
): FlashcardDurationColumn | null {
  if (!columns || columns.length === 0) return null;
  const sorted = [...columns].sort((a, b) => a.duration_months - b.duration_months);
  for (const col of sorted) {
    if (remainingMonths <= col.duration_months) {
      return col;
    }
  }
  return sorted[sorted.length - 1];
}

function computeTieredPriceForRange<
  T extends { min_accounts: number; max_accounts: number | null; require_manual_quote?: boolean }
>(params: {
  tiers: T[];
  mode: TierCalculationMode;
  addSlotBasis: AddSlotTierBasis;
  isAddSlot: boolean;
  previousTotal: number;
  newTotal: number;
  durationKey: string;
  getUnitPrice: (tier: T, durationKey: string) => number;
  tableRequireManualQuote: boolean;
}): {
  grossAmount: number;
  isManualQuote: boolean;
  coveringTier: T | null;
  breakdown: Array<{ tierLabel: string; units: number; unitPrice: number; subtotal: number }>;
} {
  const sorted = [...params.tiers].sort((a, b) => a.min_accounts - b.min_accounts);
  const delta = params.isAddSlot ? params.newTotal - params.previousTotal : params.newTotal;
  if (delta <= 0) {
    return {
      grossAmount: 0,
      isManualQuote: params.tableRequireManualQuote,
      coveringTier: null,
      breakdown: [],
    };
  }

  if (params.mode === 'progressive') {
    const startIdx = params.isAddSlot ? params.previousTotal + 1 : 1;
    const endIdx = params.newTotal;
    let total = 0;
    let manualQuote = params.tableRequireManualQuote;
    const breakdown: Array<{ tierLabel: string; units: number; unitPrice: number; subtotal: number }> = [];

    for (const tier of sorted) {
      const tierMin = tier.min_accounts;
      const tierMax = tier.max_accounts === null ? Infinity : tier.max_accounts;

      // For tier 1 (e.g. min=2 for A.II when buying new group of N>=2), if !isAddSlot,
      // the owner + students count starts from 1..tierMax when quantity >= tierMin so all N accounts are charged.
      const effectiveTierMin = !params.isAddSlot && tier === sorted[0] ? 1 : tierMin;
      const overlapStart = Math.max(startIdx, effectiveTierMin);
      const overlapEnd = Math.min(endIdx, tierMax);

      if (overlapStart <= overlapEnd) {
        const units = overlapEnd - overlapStart + 1;
        const unitPrice = Number(params.getUnitPrice(tier, params.durationKey) ?? 0);
        const subtotal = units * unitPrice;
        total += subtotal;
        if (tier.require_manual_quote) manualQuote = true;
        breakdown.push({
          tierLabel: (tier as any).tier_label || `${tier.min_accounts}-${tier.max_accounts ?? '+'}`,
          units,
          unitPrice,
          subtotal,
        });
      }
    }

    const coveringTier = findCoveringTier(sorted, params.newTotal);
    return {
      grossAmount: total,
      isManualQuote: manualQuote,
      coveringTier,
      breakdown,
    };
  }

  // flat_tier mode
  const lookupQty =
    params.isAddSlot && params.addSlotBasis === 'added_quantity'
      ? delta
      : params.newTotal;

  let tier = findCoveringTier(sorted, lookupQty);
  if (!tier && params.isAddSlot && params.addSlotBasis === 'added_quantity') {
    // If added quantity is smaller than sorted[0].min_accounts (e.g. adding 1 slot on A.II where min=2),
    // fallback to the first tier.
    tier = sorted[0] || null;
  }

  if (!tier) {
    return {
      grossAmount: 0,
      isManualQuote: params.tableRequireManualQuote,
      coveringTier: null,
      breakdown: [],
    };
  }

  const unitPrice = Number(params.getUnitPrice(tier, params.durationKey) ?? 0);
  const grossAmount = delta * unitPrice;
  const isManualQuote = params.tableRequireManualQuote || Boolean(tier.require_manual_quote);

  return {
    grossAmount,
    isManualQuote,
    coveringTier: tier,
    breakdown: [
      {
        tierLabel: (tier as any).tier_label || `${tier.min_accounts}-${tier.max_accounts ?? '+'}`,
        units: delta,
        unitPrice,
        subtotal: grossAmount,
      },
    ],
  };
}

export type FlashcardTransactionType =
  | 'a1_individual_new_or_renew'
  | 'a2_group_system_new'
  | 'a3_group_system_renew'
  | 'a2_group_system_add_slots'
  | 'b1_word_add_slots'
  | 'b1_word_upgrade_duration'
  | 'b2_word_renew'
  | 'b2_pdf_individual_renew';

export interface CalculateFlashcardQuoteInput {
  transactionType: FlashcardTransactionType;
  durationMonths?: number;
  accountCount?: number; // Total accounts (A.II) or total student capacity (B1 add slots)
  groupId?: string;
  targetGroupChoice?: 'new_group' | 'add_to_existing';
  now?: Date;
}

export interface FlashcardUserContextForQuote {
  userId: string;
  individualSystemSub?: {
    last_duration_months: number;
    expired_at: string;
  } | null;
  ownedGroup?: {
    id: string;
    name: string;
    student_capacity: number;
    word_member_quota: number;
    word_tier_upgraded: boolean;
    word_plan_expired_at: string | null;
    system_access_quota: number;
    system_access_expired_at: string | null;
  } | null;
  allOwnedGroups?: Array<{
    id: string;
    name: string;
    student_capacity: number;
    word_member_quota: number;
    word_tier_upgraded: boolean;
    word_plan_expired_at: string | null;
    system_access_quota: number;
    system_access_expired_at: string | null;
  }>;
  hasWordProductWithDecks: boolean;
  ownedPdfDeckCount: number;
}

export interface FlashcardQuoteResult {
  ok: boolean;
  error?: string;
  transactionType: FlashcardTransactionType;
  packageLabel: string;
  googleFormProductName: string;
  durationMonths: number;
  addedMonths: number;
  accountCount: number;
  deltaAccounts: number;
  grossAmount: number;
  offsetAmount: number;
  finalAmount: number; // Exact VND without arbitrary rounding
  isRenewalPriceApplied: boolean;
  isManualQuote: boolean;
  expectedExpiredAt: string | null;
  targetGroupId: string | null;
  targetGroupChoice: 'new_group' | 'add_to_existing';
  breakdown: Array<{ tierLabel: string; units: number; unitPrice: number; subtotal: number }>;
  offsetDetails?: string;
}

export function calculateFlashcardQuote(
  rawConfig: FlashcardPricingEngineConfig,
  input: CalculateFlashcardQuoteInput,
  ctx: FlashcardUserContextForQuote
): FlashcardQuoteResult {
  const cfg = normalizePricingConfig(rawConfig);
  const now = input.now || new Date();

  const makeErr = (msg: string): FlashcardQuoteResult => ({
    ok: false,
    error: msg,
    transactionType: input.transactionType,
    packageLabel: '',
    googleFormProductName: '',
    durationMonths: Number(input.durationMonths || 0),
    addedMonths: 0,
    accountCount: Number(input.accountCount || 0),
    deltaAccounts: 0,
    grossAmount: 0,
    offsetAmount: 0,
    finalAmount: 0,
    isRenewalPriceApplied: false,
    isManualQuote: false,
    expectedExpiredAt: null,
    targetGroupId: null,
    targetGroupChoice: input.targetGroupChoice || 'new_group',
    breakdown: [],
  });

  const targetGroup =
    (input.groupId &&
      ctx.allOwnedGroups?.find((g) => g.id === input.groupId)) ||
    ctx.ownedGroup ||
    null;

  // ── 1. Bảng A.I: Cá nhân Toàn hệ thống (Đăng ký mới / Gia hạn) ──
  if (input.transactionType === 'a1_individual_new_or_renew') {
    const dur = Number(input.durationMonths || 12);
    const pkg = cfg.a1_individual.packages.find((p) => p.duration_months === dur);
    if (!pkg) {
      return makeErr(`Không tìm thấy gói Cá nhân Toàn hệ thống thời hạn ${dur} tháng.`);
    }

    const graceStatus = isWithinGraceDays(
      ctx.individualSystemSub?.expired_at,
      cfg.renewal_grace_days,
      now
    );
    const unitPrice = graceStatus.isEligibleForRenewalPrice ? pkg.renewal_price : pkg.base_price;
    const baseDate =
      graceStatus.isActive && ctx.individualSystemSub?.expired_at
        ? new Date(ctx.individualSystemSub.expired_at)
        : now;
    const expectedExp = addMonthsSafe(baseDate, dur);

    return {
      ok: true,
      transactionType: input.transactionType,
      packageLabel: `Cá nhân Toàn hệ thống - ${pkg.label}${
        graceStatus.isEligibleForRenewalPrice ? ' (Phí gia hạn)' : ''
      }`,
      googleFormProductName: pkg.google_form_product_name || `Flashcard Cá nhân - ${pkg.label}`,
      durationMonths: dur,
      addedMonths: dur,
      accountCount: 1,
      deltaAccounts: 1,
      grossAmount: unitPrice,
      offsetAmount: 0,
      finalAmount: unitPrice,
      isRenewalPriceApplied: graceStatus.isEligibleForRenewalPrice,
      isManualQuote: Boolean(pkg.require_manual_quote),
      expectedExpiredAt: expectedExp.toISOString(),
      targetGroupId: null,
      targetGroupChoice: 'new_group',
      breakdown: [
        {
          tierLabel: pkg.label,
          units: 1,
          unitPrice,
          subtotal: unitPrice,
        },
      ],
    };
  }

  // ── 2. Bảng A.II: Đăng ký Nhóm Toàn hệ thống (Mua mới / Nâng từ A.I) ──
  if (input.transactionType === 'a2_group_system_new') {
    const dur = Number(input.durationMonths || 12);
    const col = cfg.a2_a3_group_system.duration_columns.find((c) => c.duration_months === dur);
    if (!col) {
      return makeErr(`Không tìm thấy cột thời hạn ${dur} tháng cho Bảng A.II.`);
    }
    const sortedTiers = [...cfg.a2_a3_group_system.tiers].sort(
      (a, b) => a.min_accounts - b.min_accounts
    );
    const minAcc = sortedTiers[0]?.min_accounts ?? 2;
    const parsedAcc = Number(input.accountCount);
    if (!Number.isFinite(parsedAcc) || !Number.isInteger(parsedAcc)) {
      return makeErr('Số lượng tài khoản phải là số nguyên hợp lệ.');
    }
    const accountCount = parsedAcc;
    if (accountCount < minAcc) {
      return makeErr(`Gói Nhóm Toàn hệ thống yêu cầu tối thiểu ${minAcc} tài khoản (gồm cả chủ nhóm).`);
    }

    const calc = computeTieredPriceForRange({
      tiers: sortedTiers,
      mode: cfg.tier_calculation_mode,
      addSlotBasis: cfg.add_slot_tier_basis,
      isAddSlot: false,
      previousTotal: 0,
      newTotal: accountCount,
      durationKey: String(dur),
      getUnitPrice: (t, k) => t.new_prices[k] ?? 0,
      tableRequireManualQuote: cfg.a2_a3_group_system.require_manual_quote,
    });

    // Khấu trừ 1 suất chủ nhóm nếu đang có gói Cá nhân A.I còn hạn (Công thức 2b)
    let offsetAmount = 0;
    let offsetDetails: string | undefined;
    const activeInd =
      ctx.individualSystemSub && new Date(ctx.individualSystemSub.expired_at) > now
        ? ctx.individualSystemSub
        : null;

    if (activeInd && calc.coveringTier) {
      const indMonths = activeInd.last_duration_months;
      const directCol = cfg.a2_a3_group_system.duration_columns.find(
        (c) => c.duration_months === indMonths
      );
      if (directCol) {
        offsetAmount = Number(calc.coveringTier.new_prices[String(indMonths)] ?? 0);
        offsetDetails = `Khấu trừ 1 suất gói Cá nhân ${indMonths} tháng đang còn hạn theo đơn giá bậc ${calc.coveringTier.tier_label}`;
      } else {
        const ratio = Number(cfg.individual_to_group_offset_ratios[String(indMonths)] ?? 0.5);
        const col1y =
          cfg.a2_a3_group_system.duration_columns.find((c) => c.duration_months === 12) ||
          cfg.a2_a3_group_system.duration_columns[0];
        const price1y = col1y ? Number(calc.coveringTier.new_prices[String(col1y.duration_months)] ?? 0) : 0;
        offsetAmount = Math.round(ratio * price1y);
        offsetDetails = `Khấu trừ ${Math.round(ratio * 100)}% đơn giá 1 năm của 1 suất bậc ${calc.coveringTier.tier_label} (nâng từ gói Cá nhân ${indMonths} tháng)`;
      }
    }

    offsetAmount = Math.min(calc.grossAmount, Math.max(0, offsetAmount));
    const finalAmount = Math.max(0, calc.grossAmount - offsetAmount);
    const expectedExp = addMonthsSafe(now, dur);

    // Kiểm tra chế độ khi đã có Group Toàn hệ thống
    const hasExistingSysGroup = Boolean(
      targetGroup && targetGroup.system_access_quota > 0
    );
    const resolvedChoice: 'new_group' | 'add_to_existing' =
      hasExistingSysGroup &&
      cfg.existing_system_group_purchase_mode === 'allow_user_choice' &&
      input.targetGroupChoice === 'add_to_existing'
        ? 'add_to_existing'
        : 'new_group';

    return {
      ok: true,
      transactionType: input.transactionType,
      packageLabel: `Nhóm Toàn hệ thống (${accountCount} tài khoản) - ${col.label}`,
      googleFormProductName: col.google_form_product_name || `Flashcard Nhóm Toàn hệ thống - ${col.label}`,
      durationMonths: dur,
      addedMonths: dur,
      accountCount,
      deltaAccounts: accountCount,
      grossAmount: calc.grossAmount,
      offsetAmount,
      finalAmount,
      isRenewalPriceApplied: false,
      isManualQuote: calc.isManualQuote,
      expectedExpiredAt: expectedExp.toISOString(),
      targetGroupId: resolvedChoice === 'add_to_existing' ? targetGroup?.id || null : null,
      targetGroupChoice: resolvedChoice,
      breakdown: calc.breakdown,
      offsetDetails,
    };
  }

  // ── 3. Bảng A.III: Gia hạn Nhóm Toàn hệ thống ──
  if (input.transactionType === 'a3_group_system_renew') {
    if (!targetGroup || targetGroup.system_access_quota <= 0) {
      return makeErr('Bạn chưa có nhóm gói Toàn hệ thống để gia hạn.');
    }
    const dur = Number(input.durationMonths || 12);
    const col = cfg.a2_a3_group_system.duration_columns.find((c) => c.duration_months === dur);
    if (!col) {
      return makeErr(`Không tìm thấy cột thời hạn ${dur} tháng cho Bảng A.III.`);
    }
    const accountCount = targetGroup.system_access_quota;
    const graceStatus = isWithinGraceDays(
      targetGroup.system_access_expired_at,
      cfg.renewal_grace_days,
      now
    );

    const calc = computeTieredPriceForRange({
      tiers: cfg.a2_a3_group_system.tiers,
      mode: cfg.tier_calculation_mode,
      addSlotBasis: cfg.add_slot_tier_basis,
      isAddSlot: false,
      previousTotal: 0,
      newTotal: accountCount,
      durationKey: String(dur),
      getUnitPrice: (t, k) =>
        graceStatus.isEligibleForRenewalPrice ? t.renewal_prices[k] ?? 0 : t.new_prices[k] ?? 0,
      tableRequireManualQuote: cfg.a2_a3_group_system.require_manual_quote,
    });

    const baseDate =
      graceStatus.isActive && targetGroup.system_access_expired_at
        ? new Date(targetGroup.system_access_expired_at)
        : now;
    const expectedExp = addMonthsSafe(baseDate, dur);

    return {
      ok: true,
      transactionType: input.transactionType,
      packageLabel: `Gia hạn Nhóm Toàn hệ thống (${accountCount} tài khoản) - ${col.label}`,
      googleFormProductName: col.google_form_product_name || `Gia hạn Nhóm Toàn hệ thống - ${col.label}`,
      durationMonths: dur,
      addedMonths: dur,
      accountCount,
      deltaAccounts: accountCount,
      grossAmount: calc.grossAmount,
      offsetAmount: 0,
      finalAmount: calc.grossAmount,
      isRenewalPriceApplied: graceStatus.isEligibleForRenewalPrice,
      isManualQuote: calc.isManualQuote,
      expectedExpiredAt: expectedExp.toISOString(),
      targetGroupId: targetGroup.id,
      targetGroupChoice: 'add_to_existing',
      breakdown: calc.breakdown,
    };
  }

  // ── 4. Bảng A.II: Mua thêm slot cho Nhóm Toàn hệ thống đang có ──
  if (input.transactionType === 'a2_group_system_add_slots') {
    if (!targetGroup || targetGroup.system_access_quota <= 0 || !targetGroup.system_access_expired_at) {
      return makeErr('Nhóm chưa có gói Toàn hệ thống đang hoạt động để mở rộng slot.');
    }
    const expDate = new Date(targetGroup.system_access_expired_at);
    if (expDate <= now) {
      return makeErr('Gói Nhóm Toàn hệ thống đã hết hạn. Vui lòng gia hạn gói trước khi mua thêm slot.');
    }

    const currentQuota = targetGroup.system_access_quota;
    const parsedTotal = Number(input.accountCount);
    if (!Number.isFinite(parsedTotal) || !Number.isInteger(parsedTotal)) {
      return makeErr('Số lượng tài khoản phải là số nguyên hợp lệ.');
    }
    const newTotal = parsedTotal;
    if (newTotal <= currentQuota) {
      return makeErr(`Tổng số tài khoản mới (${newTotal}) phải lớn hơn quy mô hiện tại (${currentQuota}).`);
    }

    const remainingMs = Math.max(0, expDate.getTime() - now.getTime());
    const remainingMonths = remainingMs / (30.4375 * 24 * 60 * 60 * 1000);
    const coveringCol = findCoveringDurationColumn(
      cfg.a2_a3_group_system.duration_columns,
      remainingMonths
    );
    if (!coveringCol) {
      return makeErr('Không xác định được cột thời hạn Bảng A.II.');
    }

    const calc = computeTieredPriceForRange({
      tiers: cfg.a2_a3_group_system.tiers,
      mode: cfg.tier_calculation_mode,
      addSlotBasis: cfg.add_slot_tier_basis,
      isAddSlot: true,
      previousTotal: currentQuota,
      newTotal,
      durationKey: String(coveringCol.duration_months),
      getUnitPrice: (t, k) => t.new_prices[k] ?? 0,
      tableRequireManualQuote: cfg.a2_a3_group_system.require_manual_quote,
    });

    let finalAmount = calc.grossAmount;
    if (cfg.add_slot_duration_pricing_mode === 'prorated') {
      const colMs = coveringCol.duration_months * 30.4375 * 24 * 60 * 60 * 1000;
      const factor = Math.min(1, remainingMs / Math.max(1, colMs));
      finalAmount = Math.round(calc.grossAmount * factor);
    }

    const delta = newTotal - currentQuota;
    return {
      ok: true,
      transactionType: input.transactionType,
      packageLabel: `Mở rộng +${delta} tài khoản Nhóm Toàn hệ thống (lên ${newTotal})`,
      googleFormProductName: `Mở rộng slot Nhóm Toàn hệ thống - ${coveringCol.label}`,
      durationMonths: coveringCol.duration_months,
      addedMonths: 0,
      accountCount: newTotal,
      deltaAccounts: delta,
      grossAmount: calc.grossAmount,
      offsetAmount: 0,
      finalAmount,
      isRenewalPriceApplied: false,
      isManualQuote: calc.isManualQuote,
      expectedExpiredAt: targetGroup.system_access_expired_at,
      targetGroupId: targetGroup.id,
      targetGroupChoice: 'add_to_existing',
      breakdown: calc.breakdown,
    };
  }

  // ── 5. Bảng B1: Mở rộng slot học viên cho Nhóm Tài liệu Word ──
  if (input.transactionType === 'b1_word_add_slots') {
    if (!ctx.hasWordProductWithDecks || !targetGroup) {
      return makeErr('Chỉ tài khoản đã mua tài liệu Word có gắn Flashcard mới được mở rộng slot Bảng B.');
    }

    const currentQuota =
      targetGroup.word_member_quota > 0
        ? targetGroup.word_member_quota
        : cfg.word_default_student_slots;
    const parsedTotal = Number(input.accountCount);
    if (!Number.isFinite(parsedTotal) || !Number.isInteger(parsedTotal)) {
      return makeErr('Số lượng học viên phải là số nguyên hợp lệ.');
    }
    const newTotal = parsedTotal;
    if (newTotal <= currentQuota) {
      return makeErr(`Số học viên mới (${newTotal}) phải lớn hơn hạn mức hiện tại (${currentQuota}).`);
    }

    const expStr = targetGroup.word_plan_expired_at;
    const expDate = expStr ? new Date(expStr) : addMonthsSafe(now, cfg.word_default_duration_months);
    if (expDate <= now) {
      return makeErr('Nhóm tài liệu Word đã hết hạn. Vui lòng gia hạn ở Bảng B2 trước hoặc cùng lúc.');
    }

    const remainingMs = Math.max(0, expDate.getTime() - now.getTime());
    const remainingMonths = remainingMs / (30.4375 * 24 * 60 * 60 * 1000);
    const coveringCol = findCoveringDurationColumn(
      cfg.b1_first_year.duration_columns,
      remainingMonths
    );
    if (!coveringCol) {
      return makeErr('Không xác định được cột thời hạn Bảng B1.');
    }

    const calc = computeTieredPriceForRange({
      tiers: cfg.b1_first_year.tiers,
      mode: cfg.tier_calculation_mode,
      addSlotBasis: cfg.add_slot_tier_basis,
      isAddSlot: true,
      previousTotal: currentQuota,
      newTotal,
      durationKey: String(coveringCol.duration_months),
      getUnitPrice: (t, k) => t.prices[k] ?? 0,
      tableRequireManualQuote: cfg.b1_first_year.require_manual_quote,
    });

    let finalAmount = calc.grossAmount;
    if (cfg.add_slot_duration_pricing_mode === 'prorated') {
      const colMs = coveringCol.duration_months * 30.4375 * 24 * 60 * 60 * 1000;
      const factor = Math.min(1, remainingMs / Math.max(1, colMs));
      finalAmount = Math.round(calc.grossAmount * factor);
    }

    const delta = newTotal - currentQuota;
    return {
      ok: true,
      transactionType: input.transactionType,
      packageLabel: `Mở rộng +${delta} học viên Nhóm Tài liệu Word (lên ${newTotal} học viên)`,
      googleFormProductName: coveringCol.google_form_product_name || `Mở rộng slot Nhóm Tài liệu Word`,
      durationMonths: coveringCol.duration_months,
      addedMonths: 0,
      accountCount: newTotal,
      deltaAccounts: delta,
      grossAmount: calc.grossAmount,
      offsetAmount: 0,
      finalAmount,
      isRenewalPriceApplied: false,
      isManualQuote: calc.isManualQuote,
      expectedExpiredAt: expDate.toISOString(),
      targetGroupId: targetGroup.id,
      targetGroupChoice: 'add_to_existing',
      breakdown: calc.breakdown,
    };
  }

  // ── 6. Bảng B1: Nâng thời hạn ngay từ năm đầu miễn phí (2 năm +1 năm / 3 năm +2 năm) ──
  if (input.transactionType === 'b1_word_upgrade_duration') {
    if (!ctx.hasWordProductWithDecks || !targetGroup) {
      return makeErr('Chỉ tài khoản đã mua tài liệu Word có gắn Flashcard mới được nâng hạn Bảng B1.');
    }
    const dur = Number(input.durationMonths || 24);
    const col = cfg.b1_first_year.duration_columns.find((c) => c.duration_months === dur);
    if (!col) {
      return makeErr(`Không tìm thấy cột thời hạn ${dur} tháng trong Bảng B1.`);
    }
    const addedMonths = col.added_months !== undefined ? col.added_months : Math.max(0, dur - 12);
    if (addedMonths <= 0) {
      return makeErr('Vui lòng chọn gói nâng hạn (VD: 2 năm hoặc 3 năm) để cộng thêm thời hạn.');
    }

    const quota =
      targetGroup.word_member_quota > 0
        ? targetGroup.word_member_quota
        : cfg.word_default_student_slots;

    const calc = computeTieredPriceForRange({
      tiers: cfg.b1_first_year.tiers,
      mode: cfg.tier_calculation_mode,
      addSlotBasis: cfg.add_slot_tier_basis,
      isAddSlot: false,
      previousTotal: 0,
      newTotal: quota,
      durationKey: String(dur),
      getUnitPrice: (t, k) => t.prices[k] ?? 0,
      tableRequireManualQuote: cfg.b1_first_year.require_manual_quote,
    });

    const baseDate =
      targetGroup.word_plan_expired_at && new Date(targetGroup.word_plan_expired_at) > now
        ? new Date(targetGroup.word_plan_expired_at)
        : now;
    const expectedExp = addMonthsSafe(baseDate, addedMonths);

    return {
      ok: true,
      transactionType: input.transactionType,
      packageLabel: `Nâng hạn năm đầu lên ${col.label} (${quota} học viên)`,
      googleFormProductName: col.google_form_product_name || `Nâng hạn Nhóm Tài liệu - ${col.label}`,
      durationMonths: dur,
      addedMonths,
      accountCount: quota,
      deltaAccounts: quota,
      grossAmount: calc.grossAmount,
      offsetAmount: 0,
      finalAmount: calc.grossAmount,
      isRenewalPriceApplied: false,
      isManualQuote: calc.isManualQuote,
      expectedExpiredAt: expectedExp.toISOString(),
      targetGroupId: targetGroup.id,
      targetGroupChoice: 'add_to_existing',
      breakdown: calc.breakdown,
    };
  }

  // ── 7. Bảng B2: Gia hạn chu kỳ tiếp theo cho Nhóm Word ──
  if (input.transactionType === 'b2_word_renew') {
    if (!ctx.hasWordProductWithDecks || !targetGroup) {
      return makeErr('Chỉ tài khoản đã mua tài liệu Word có gắn Flashcard mới được gia hạn Bảng B2.');
    }
    const dur = Number(input.durationMonths || 12);
    const col = cfg.b2_renewal.duration_columns.find((c) => c.duration_months === dur);
    if (!col) {
      return makeErr(`Không tìm thấy cột thời hạn ${dur} tháng trong Bảng B2.`);
    }
    const addedMonths = col.added_months !== undefined ? col.added_months : dur;
    const quota =
      targetGroup.word_member_quota > 0
        ? targetGroup.word_member_quota
        : cfg.word_default_student_slots;

    const calc = computeTieredPriceForRange({
      tiers: cfg.b2_renewal.tiers,
      mode: cfg.tier_calculation_mode,
      addSlotBasis: cfg.add_slot_tier_basis,
      isAddSlot: false,
      previousTotal: 0,
      newTotal: quota,
      durationKey: String(dur),
      getUnitPrice: (t, k) => t.prices[k] ?? 0,
      tableRequireManualQuote: cfg.b2_renewal.require_manual_quote,
    });

    const baseDate =
      targetGroup.word_plan_expired_at && new Date(targetGroup.word_plan_expired_at) > now
        ? new Date(targetGroup.word_plan_expired_at)
        : now;
    const expectedExp = addMonthsSafe(baseDate, addedMonths);

    return {
      ok: true,
      transactionType: input.transactionType,
      packageLabel: `Gia hạn Nhóm Tài liệu Word ${col.label} (${quota} học viên)`,
      googleFormProductName: col.google_form_product_name || `Gia hạn Nhóm Tài liệu - ${col.label}`,
      durationMonths: dur,
      addedMonths,
      accountCount: quota,
      deltaAccounts: quota,
      grossAmount: calc.grossAmount,
      offsetAmount: 0,
      finalAmount: calc.grossAmount,
      isRenewalPriceApplied: true,
      isManualQuote: calc.isManualQuote,
      expectedExpiredAt: expectedExp.toISOString(),
      targetGroupId: targetGroup.id,
      targetGroupChoice: 'add_to_existing',
      breakdown: calc.breakdown,
    };
  }

  // ── 8. Bảng B2: Gia hạn đồng loạt các bộ deck PDF cá nhân (bậc đầu tiên × 1 tài khoản) ──
  if (input.transactionType === 'b2_pdf_individual_renew') {
    if (ctx.ownedPdfDeckCount <= 0) {
      return makeErr('Bạn chưa sở hữu bộ thẻ PDF cá nhân nào để gia hạn.');
    }
    const dur = Number(input.durationMonths || 12);
    const col = cfg.b2_renewal.duration_columns.find((c) => c.duration_months === dur);
    if (!col) {
      return makeErr(`Không tìm thấy cột thời hạn ${dur} tháng trong Bảng B2.`);
    }
    const sortedTiers = [...cfg.b2_renewal.tiers].sort((a, b) => a.min_accounts - b.min_accounts);
    const firstTier = findCoveringTier(sortedTiers, 1) || sortedTiers[0];
    if (!firstTier) {
      return makeErr('Chưa cấu hình bậc quy mô đầu tiên trong Bảng B2.');
    }

    const unitPrice = Number(firstTier.prices[String(dur)] ?? 0);
    const addedMonths = col.added_months !== undefined ? col.added_months : dur;
    const isManualQuote = cfg.b2_renewal.require_manual_quote || Boolean(firstTier.require_manual_quote);

    return {
      ok: true,
      transactionType: input.transactionType,
      packageLabel: `Gia hạn toàn bộ ${ctx.ownedPdfDeckCount} bộ Flashcard PDF cá nhân (${col.label})`,
      googleFormProductName: col.google_form_product_name || `Gia hạn PDF Cá nhân - ${col.label}`,
      durationMonths: dur,
      addedMonths,
      accountCount: 1,
      deltaAccounts: 1,
      grossAmount: unitPrice,
      offsetAmount: 0,
      finalAmount: unitPrice,
      isRenewalPriceApplied: true,
      isManualQuote,
      expectedExpiredAt: addMonthsSafe(now, addedMonths).toISOString(),
      targetGroupId: null,
      targetGroupChoice: 'new_group',
      breakdown: [
        {
          tierLabel: firstTier.tier_label,
          units: 1,
          unitPrice,
          subtotal: unitPrice,
        },
      ],
    };
  }

  return makeErr('Loại giao dịch Flashcard không hợp lệ.');
}
