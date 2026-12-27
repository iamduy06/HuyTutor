import {
  CartItem,
  ComboFormatPricing,
  ComboPackageItem,
  ComboRule,
  Product,
  UiFormatCode,
  UI_FORMATS,
  UserLibraryItem,
  formatVnd,
} from '../../types';

/**
 * Đảm bảo gói Combo luôn có cấu hình đủ 5 định dạng, khởi tạo giá trống '' (không hardcode số tiền)
 */
function ensurePackageFormatPricings(pkg: ComboPackageItem): ComboFormatPricing[] {
  const existing = pkg.format_pricings || [];
  return UI_FORMATS.map((fmt) => {
    const found = existing.find((f) => f.format_code === fmt);
    if (found) {
      return {
        format_code: fmt,
        is_enabled: Boolean(found.is_enabled),
        combo_price: found.combo_price !== undefined ? found.combo_price : '',
      };
    }
    const isLegacyPdf = (pkg.format_badge || '').toLowerCase().includes('pdf');
    const defaultEnabled = isLegacyPdf ? fmt === 'PDF' : fmt === 'Word';
    return {
      format_code: fmt,
      is_enabled: defaultEnabled,
      combo_price: '',
    };
  });
}

interface MatchedComboInfo {
  packageId: string;
  title: string;
  formatCode: UiFormatCode;
  comboPrice: number;
  totalOriginalPrice: number;
  comboDiscountAmount: number;
  discountPercent: number;
  matchedProductIds: string[]; // Tất cả product ID của gói combo
  cartProductIds: string[]; // Các product ID đang nằm trong giỏ hàng
  ownedProductIds: string[]; // Các product ID khách đã sở hữu trước đó (cùng định dạng hoặc PDF)
  ownedOffsetAmount: number; // Tổng số tiền khấu trừ từ tài liệu đã mua
  ownedProductTitles: string[]; // Tên các tài liệu đã sở hữu được khấu trừ
  comboPayable: number; // Math.max(0, comboPrice - ownedOffsetAmount)
}

interface ExtraCartItemCalculation {
  cartItemId: string;
  productId: string;
  slug: string;
  title: string;
  formatCode: UiFormatCode;
  unitPrice: number;
  quantity: number;
  isUpgrade: boolean;
  upgradeOffset: number;
  payableAmount: number;
}

interface CartItemPricingBreakdown {
  cartItemId: string;
  productId: string;
  slug: string;
  title: string;
  formatCode: UiFormatCode;
  quantity: number;
  originalUnitPrice: number;
  originalLinePrice: number;
  upgradeOffsetAmount: number;
  preComboLinePrice: number;
  comboDiscountAmount: number;
  totalDiscountAmount: number;
  discountPercent: number;
  finalLinePrice: number;
  finalUnitPrice: number;
  isInMatchedCombo: boolean;
  appliedComboTitle: string | null;
  discountSource: 'combo_package' | 'combo_rule' | 'upgrade' | 'none';
  isUpgrade: boolean;
}

export interface ComboCartEvaluation {
  matchedCombo: MatchedComboInfo | null;
  matchedComboRule: ComboRule | null;
  comboProductIds: string[];
  extraItems: ExtraCartItemCalculation[];
  itemBreakdowns: Record<string, CartItemPricingBreakdown>;
  originalSubtotal: number; // Tổng giá gốc của toàn bộ sản phẩm đang chọn trong giỏ
  comboDiscountAmount: number; // Tiền tiết kiệm từ gói Combo
  cartComboSavingsAmount: number; // Tổng tiền tiết kiệm combo trên các sản phẩm trong giỏ
  ownedOffsetAmount: number; // Tiền khấu trừ tài liệu đã sở hữu
  discountPercent: number; // Phần trăm giảm giá hiệu lực
  finalPayableAmount: number; // Tổng số tiền thực thanh toán
  hasExtraItems: boolean;
}

function matchesProductKey(prod: Product, key: string): boolean {
  const clean = String(key || '').toLowerCase().trim();
  if (!clean) return false;
  return (
    String(prod.id || '').toLowerCase().trim() === clean ||
    String(prod.slug || '').toLowerCase().trim() === clean
  );
}

/**
 * Phân bổ số tiền nguyên (VND) theo tỷ lệ trọng số bằng phương pháp Hamilton (Largest Remainder)
 * Đảm bảo sum(allocated) === Math.max(0, Math.round(totalPayable)) với sai số 0đ.
 */
function allocateProportionalAmounts(weights: number[], totalPayable: number): number[] {
  if (weights.length === 0) return [];
  const target = Math.max(0, Math.round(totalPayable));
  const safeWeights = weights.map((w) => Math.max(0, Number(w) || 0));
  const totalWeight = safeWeights.reduce((sum, w) => sum + w, 0);

  if (totalWeight <= 0) {
    const n = safeWeights.length;
    const base = Math.floor(target / n);
    const rem = target - base * n;
    return safeWeights.map((_, idx) => base + (idx < rem ? 1 : 0));
  }

  const exactShares = safeWeights.map((w) => (target * w) / totalWeight);
  const floored = exactShares.map((s) => Math.floor(s));
  const remainder = target - floored.reduce((sum, v) => sum + v, 0);

  if (remainder > 0) {
    const ranked = exactShares
      .map((s, idx) => ({ idx, frac: s - floored[idx] }))
      .sort((a, b) => {
        if (Math.abs(b.frac - a.frac) > 1e-12) return b.frac - a.frac;
        return a.idx - b.idx;
      });
    for (let i = 0; i < remainder; i++) {
      floored[ranked[i].idx] += 1;
    }
  }

  return floored;
}

interface ItemBasePricing {
  item: CartItem;
  qty: number;
  originalUnitPrice: number;
  originalLinePrice: number;
  upgradeUnitOffset: number;
  upgradeOffsetAmount: number;
  preComboLinePrice: number;
  isUpgrade: boolean;
  isComboEligible: boolean;
}

function buildItemBasePricings(
  items: CartItem[],
  allProducts: Product[],
  userLibrary: UserLibraryItem[]
): ItemBasePricing[] {
  const resolveKeys = (prodIdOrSlug: string) => {
    const clean = String(prodIdOrSlug || '').toLowerCase().trim();
    const prod = allProducts.find((p) => matchesProductKey(p, clean));
    return {
      id: prod ? String(prod.id).toLowerCase().trim() : clean,
      slug: prod ? String(prod.slug).toLowerCase().trim() : clean,
    };
  };

  const getPaidPdfAmount = (prodIdOrSlug: string, fallbackPrice: number): number => {
    const { id, slug } = resolveKeys(prodIdOrSlug);
    const matchedLib = userLibrary.find(
      (lib) =>
        lib.is_active &&
        lib.format_code === 'PDF' &&
        (String(lib.product_slug || '').toLowerCase().trim() === slug ||
          String(lib.product_slug || '').toLowerCase().trim() === id ||
          String(lib.id || '').toLowerCase().trim() === id)
    );
    if (matchedLib && typeof matchedLib.paid_amount === 'number' && matchedLib.paid_amount > 0) {
      return matchedLib.paid_amount;
    }
    return fallbackPrice;
  };

  const ownsPdfForWordUpgrade = (prodIdOrSlug: string): boolean => {
    const { id, slug } = resolveKeys(prodIdOrSlug);
    return userLibrary.some(
      (lib) =>
        lib.is_active &&
        lib.format_code === 'PDF' &&
        (String(lib.product_slug || '').toLowerCase().trim() === slug ||
          String(lib.product_slug || '').toLowerCase().trim() === id ||
          String(lib.id || '').toLowerCase().trim() === id)
    );
  };

  return items.map((it) => {
    const qty = Math.max(1, Number(it.quantity) || 1);
    const dbProd = allProducts.find(
      (p) => matchesProductKey(p, it.productId) || matchesProductKey(p, it.slug)
    );
    const fallbackOrig =
      Number(it.originalPrice) > 0
        ? Number(it.originalPrice)
        : Math.max(0, Number(it.unitPrice || 0) + (it.isUpgrade ? Number(it.upgradeOffset || 0) : 0));
    const catalogPrice =
      dbProd && it.formatCode !== 'Flashcard' ? getProductRetailPrice(dbProd, it.formatCode) : 0;
    const originalUnitPrice = catalogPrice > 0 ? catalogPrice : fallbackOrig;
    const originalLinePrice = originalUnitPrice * qty;

    let upgradeUnitOffset = 0;
    if (it.formatCode === 'Word' && ownsPdfForWordUpgrade(it.slug || it.productId)) {
      const pdfRetailPrice = dbProd ? getProductRetailPrice(dbProd, 'PDF') : 0;
      const fallbackPdf = pdfRetailPrice > 0 ? pdfRetailPrice : Number(it.upgradeOffset || 0);
      const paidPdf = getPaidPdfAmount(it.slug || it.productId, fallbackPdf);
      upgradeUnitOffset = Math.min(Math.max(0, paidPdf), originalUnitPrice);
    } else if (it.isUpgrade) {
      upgradeUnitOffset = Math.min(Math.max(0, Number(it.upgradeOffset || 0)), originalUnitPrice);
    }

    const isUpgrade = upgradeUnitOffset > 0 || Boolean(it.isUpgrade);
    const upgradeOffsetAmount = upgradeUnitOffset * qty;
    const preComboLinePrice = Math.max(0, originalUnitPrice - upgradeUnitOffset) * qty;
    const isComboEligible = dbProd ? Boolean(dbProd.is_combo_eligible) : Boolean(it.isComboEligible);

    return {
      item: it,
      qty,
      originalUnitPrice,
      originalLinePrice,
      upgradeUnitOffset,
      upgradeOffsetAmount,
      preComboLinePrice,
      isUpgrade,
      isComboEligible,
    };
  });
}

function buildBreakdownEntry(params: {
  base: ItemBasePricing;
  finalLinePrice: number;
  isInMatchedCombo: boolean;
  appliedComboTitle: string | null;
  discountSource: 'combo_package' | 'combo_rule' | 'upgrade' | 'none';
}): CartItemPricingBreakdown {
  const { base, finalLinePrice, isInMatchedCombo, appliedComboTitle, discountSource } = params;
  const { item, qty, originalUnitPrice, originalLinePrice, upgradeOffsetAmount, preComboLinePrice, isUpgrade } = base;
  const safeFinal = Math.max(0, Math.round(finalLinePrice));
  const comboDiscountAmount = Math.max(0, preComboLinePrice - safeFinal);
  const totalDiscountAmount = Math.max(0, originalLinePrice - safeFinal);
  const discountPercent =
    originalLinePrice > 0 && totalDiscountAmount > 0
      ? Math.round((totalDiscountAmount / originalLinePrice) * 100)
      : 0;
  const finalUnitPrice = qty > 0 ? Math.round(safeFinal / qty) : safeFinal;

  return {
    cartItemId: item.cartItemId,
    productId: item.productId,
    slug: item.slug,
    title: item.title,
    formatCode: item.formatCode,
    quantity: qty,
    originalUnitPrice,
    originalLinePrice,
    upgradeOffsetAmount,
    preComboLinePrice,
    comboDiscountAmount,
    totalDiscountAmount,
    discountPercent,
    finalLinePrice: safeFinal,
    finalUnitPrice,
    isInMatchedCombo,
    appliedComboTitle,
    discountSource,
    isUpgrade,
  };
}

/**
 * Tạo đánh giá dự phòng đầy đủ itemBreakdowns khi giỏ hàng trống hoặc xung đột định dạng
 */
function createFallbackCartEvaluation(
  items: CartItem[],
  allProducts: Product[],
  userLibrary: UserLibraryItem[]
): ComboCartEvaluation {
  if (!items || items.length === 0) {
    return {
      matchedCombo: null,
      matchedComboRule: null,
      comboProductIds: [],
      extraItems: [],
      itemBreakdowns: {},
      originalSubtotal: 0,
      comboDiscountAmount: 0,
      cartComboSavingsAmount: 0,
      ownedOffsetAmount: 0,
      discountPercent: 0,
      finalPayableAmount: 0,
      hasExtraItems: false,
    };
  }

  const bases = buildItemBasePricings(items, allProducts, userLibrary);
  const itemBreakdowns: Record<string, CartItemPricingBreakdown> = {};
  const extraItems: ExtraCartItemCalculation[] = [];

  let originalSubtotal = 0;
  let ownedOffsetAmount = 0;
  let finalPayableAmount = 0;

  for (const base of bases) {
    originalSubtotal += base.originalLinePrice;
    ownedOffsetAmount += base.upgradeOffsetAmount;
    finalPayableAmount += base.preComboLinePrice;

    itemBreakdowns[base.item.cartItemId] = buildBreakdownEntry({
      base,
      finalLinePrice: base.preComboLinePrice,
      isInMatchedCombo: false,
      appliedComboTitle: null,
      discountSource: base.isUpgrade ? 'upgrade' : 'none',
    });

    extraItems.push({
      cartItemId: base.item.cartItemId,
      productId: base.item.productId,
      slug: base.item.slug,
      title: base.item.title,
      formatCode: base.item.formatCode,
      unitPrice: base.originalUnitPrice,
      quantity: base.qty,
      isUpgrade: base.isUpgrade,
      upgradeOffset: base.upgradeUnitOffset,
      payableAmount: base.preComboLinePrice,
    });
  }

  return {
    matchedCombo: null,
    matchedComboRule: null,
    comboProductIds: [],
    extraItems,
    itemBreakdowns,
    originalSubtotal,
    comboDiscountAmount: 0,
    cartComboSavingsAmount: 0,
    ownedOffsetAmount,
    discountPercent: 0,
    finalPayableAmount,
    hasExtraItems: false,
  };
}

interface ComboSelectionConfig {
  fixedIds: string[];
  optionalIds: string[];
  pickCount: number;
  hasOptionalSelection: boolean;
  effectiveProductCount: number;
}

/**
 * Chuẩn hóa cấu hình sản phẩm Cố định / Tự chọn của một gói Combo
 */
function getComboSelectionConfig(pkg: ComboPackageItem): ComboSelectionConfig {
  const allIds = Array.isArray(pkg?.product_ids) ? pkg.product_ids : [];
  const rawOptional = Array.isArray(pkg?.optional_product_ids) ? pkg.optional_product_ids : [];
  const optSet = new Set(
    rawOptional.map((id) => String(id || '').toLowerCase().trim()).filter(Boolean)
  );

  const fixedIds = allIds.filter((id) => !optSet.has(String(id || '').toLowerCase().trim()));
  const optionalIds = allIds.filter((id) => optSet.has(String(id || '').toLowerCase().trim()));
  const hasOptionalSelection = optionalIds.length > 0;
  const rawPick = Math.floor(Number(pkg?.optional_pick_count) || 0);
  const pickCount = hasOptionalSelection
    ? Math.min(optionalIds.length, Math.max(1, rawPick > 0 ? rawPick : optionalIds.length))
    : 0;

  return {
    fixedIds,
    optionalIds,
    pickCount,
    hasOptionalSelection,
    effectiveProductCount: fixedIds.length + pickCount,
  };
}

/**
 * Tính giá gốc tham chiếu cao nhất (Cố định + K cuốn tự chọn có giá lẻ cao nhất)
 * dùng cho thẻ gói Combo & validate giá ưu đãi trong Admin CMS.
 */
function getComboMaxReferenceOriginalPrice(
  pkg: ComboPackageItem,
  formatCode: UiFormatCode,
  allProducts: Product[]
): {
  maxOriginalPrice: number;
  minOriginalPrice: number;
  hasPriceVariance: boolean;
  hasMissingFormat: boolean;
} {
  const { fixedIds, optionalIds, pickCount } = getComboSelectionConfig(pkg);

  const resolvePrice = (key: string): number => {
    const prod = allProducts.find((p) => matchesProductKey(p, key));
    return prod ? getProductRetailPrice(prod, formatCode) : 0;
  };

  const fixedPrices = fixedIds.map(resolvePrice);
  const optionalPrices = optionalIds.map(resolvePrice);

  const hasMissingFormat =
    (fixedPrices.length > 0 || optionalPrices.length > 0) &&
    (fixedPrices.some((pr) => pr <= 0) || optionalPrices.some((pr) => pr <= 0));

  const fixedSum = fixedPrices.reduce((sum, pr) => sum + pr, 0);
  const optDesc = [...optionalPrices].sort((a, b) => b - a);
  const optAsc = [...optionalPrices].sort((a, b) => a - b);

  const maxOptionalSum = optDesc.slice(0, pickCount).reduce((sum, pr) => sum + pr, 0);
  const minOptionalSum = optAsc.slice(0, pickCount).reduce((sum, pr) => sum + pr, 0);

  return {
    maxOriginalPrice: fixedSum + maxOptionalSum,
    minOriginalPrice: fixedSum + minOptionalSum,
    hasPriceVariance: pickCount > 0 && maxOptionalSum !== minOptionalSum,
    hasMissingFormat,
  };
}

/**
 * Tra cứu giá bán lẻ của một sản phẩm theo định dạng cụ thể
 */
function getProductRetailPrice(product: Product, formatCode: UiFormatCode): number {
  const fmt = (product.formats || []).find(
    (f) => f.format_code === formatCode && f.is_active && Number(f.price) > 0
  );
  return fmt ? Number(fmt.price) : 0;
}

/**
 * Thuật toán tự động ghép Gói Combo Tối Ưu Nhất cho giỏ hàng (hỗ trợ cả gói cố định và gói tự chọn K trong N)
 * Ưu tiên:
 * 1. Tổng số tiền thanh toán thấp nhất (tiết kiệm nhất cho khách hàng)
 * 2. Số lượng sản phẩm của combo lớn nhất
 * 3. Khớp được nhiều sản phẩm trong giỏ nhất
 */
function evaluateBestComboForCart(params: {
  selectedCartItems: CartItem[];
  activeFormat: UiFormatCode;
  allComboPackages: ComboPackageItem[];
  comboRules?: ComboRule[];
  allProducts: Product[];
  userLibrary: UserLibraryItem[];
  keptOwnedOptionalByCombo?: Record<string, string[]>;
}): ComboCartEvaluation {
  const {
    selectedCartItems,
    activeFormat,
    allComboPackages,
    comboRules = [],
    allProducts,
    userLibrary,
    keptOwnedOptionalByCombo = {},
  } = params;

  if (selectedCartItems.length === 0) {
    return createFallbackCartEvaluation([], allProducts, userLibrary);
  }

  const bases = buildItemBasePricings(selectedCartItems, allProducts, userLibrary);
  const originalSubtotal = bases.reduce((acc, b) => acc + b.originalLinePrice, 0);

  // Tập sản phẩm trong giỏ (chuẩn hóa về slug và id)
  const cartProductKeys = new Set(
    selectedCartItems.flatMap((it) => [
      String(it.productId || '').toLowerCase().trim(),
      String(it.slug || '').toLowerCase().trim(),
    ]).filter(Boolean)
  );

  // Ánh xạ linh hoạt giữa Product ID (UUID) và Product Slug
  const resolveProductKeys = (prodIdOrSlug: string) => {
    const clean = String(prodIdOrSlug || '').toLowerCase().trim();
    const prod = allProducts.find((p) => matchesProductKey(p, clean));
    return {
      id: prod ? String(prod.id).toLowerCase().trim() : clean,
      slug: prod ? String(prod.slug).toLowerCase().trim() : clean,
    };
  };

  // Tập sản phẩm đã sở hữu trong Tủ sách cá nhân (So khớp cả Slug và ID)
  const isOwnedSameFormat = (prodIdOrSlug: string): boolean => {
    const { id, slug } = resolveProductKeys(prodIdOrSlug);
    return userLibrary.some(
      (lib) =>
        lib.is_active &&
        lib.format_code === activeFormat &&
        (String(lib.product_slug || '').toLowerCase().trim() === slug ||
          String(lib.product_slug || '').toLowerCase().trim() === id ||
          String(lib.id || '').toLowerCase().trim() === id)
    );
  };

  const isOwnedPdfForWordUpgrade = (prodIdOrSlug: string): boolean => {
    if (activeFormat !== 'Word') return false;
    const { id, slug } = resolveProductKeys(prodIdOrSlug);
    return userLibrary.some(
      (lib) =>
        lib.is_active &&
        lib.format_code === 'PDF' &&
        (String(lib.product_slug || '').toLowerCase().trim() === slug ||
          String(lib.product_slug || '').toLowerCase().trim() === id ||
          String(lib.id || '').toLowerCase().trim() === id)
    );
  };

  const getPaidAmountForOwnedItem = (
    prodIdOrSlug: string,
    fmt: UiFormatCode,
    fallbackPrice: number
  ): number => {
    const { id, slug } = resolveProductKeys(prodIdOrSlug);
    const matchedLib = userLibrary.find(
      (lib) =>
        lib.is_active &&
        lib.format_code === fmt &&
        (String(lib.product_slug || '').toLowerCase().trim() === slug ||
          String(lib.product_slug || '').toLowerCase().trim() === id ||
          String(lib.id || '').toLowerCase().trim() === id)
    );
    if (matchedLib && typeof matchedLib.paid_amount === 'number' && matchedLib.paid_amount > 0) {
      return matchedLib.paid_amount;
    }
    return fallbackPrice;
  };

  const buildComboKeySet = (pkgProductIds: string[]) =>
    new Set(
      pkgProductIds.flatMap((id) => {
        const prod = allProducts.find((p) => matchesProductKey(p, id));
        return [
          String(id || '').toLowerCase().trim(),
          prod ? String(prod.id).toLowerCase().trim() : '',
          prod ? String(prod.slug).toLowerCase().trim() : '',
        ].filter(Boolean);
      })
    );

  // Quét các gói combo ứng viên khớp với định dạng activeFormat
  interface CandidateCombo {
    pkg: ComboPackageItem;
    comboPrice: number;
    totalOriginalPrice: number;
    comboDiscountAmount: number;
    discountPercent: number;
    matchedProductIds: string[];
    cartProductIds: string[];
    ownedProductIds: string[];
    ownedOffsetAmount: number;
    ownedProductTitles: string[];
    comboPayable: number;
    comboKeySet: Set<string>;
    extraItems: ExtraCartItemCalculation[];
    totalPayable: number;
  }

  const candidateCombos: CandidateCombo[] = [];

  for (const pkg of allComboPackages) {
    if (!pkg.product_ids || pkg.product_ids.length === 0) continue;

    const pricings = ensurePackageFormatPricings(pkg);
    const formatPricing = pricings.find((fp) => fp.format_code === activeFormat && fp.is_enabled);

    const pkgProds = allProducts.filter((p) =>
      pkg.product_ids.some((pid) => matchesProductKey(p, pid))
    );

    const selectionCfg = getComboSelectionConfig(pkg);
    const { fixedIds, optionalIds, pickCount } = selectionCfg;
    const refOrigPrice = getComboMaxReferenceOriginalPrice(pkg, activeFormat, allProducts).maxOriginalPrice;

    let comboPrice = 0;
    if (formatPricing && typeof formatPricing.combo_price === 'number' && formatPricing.combo_price > 0) {
      comboPrice = formatPricing.combo_price;
    } else {
      const badgeFormat = (pkg.format_badge || '').toLowerCase().includes('pdf') ? 'PDF' : 'Word';
      if (badgeFormat === activeFormat) {
        const match = (pkg.discount_badge || '').match(/(\d+)\s*%/);
        const discountPct = match ? parseInt(match[1], 10) : 0;
        comboPrice = discountPct > 0 ? Math.round((refOrigPrice * (100 - discountPct)) / 100) : refOrigPrice;
      }
    }

    if (comboPrice <= 0) continue;

    let allAccountedFor = true;
    const cartProductIds: string[] = [];
    const ownedProductIds: string[] = [];
    const ownedProductTitles: string[] = [];
    let ownedOffsetAmount = 0;

    // 1. Nhóm sản phẩm CỐ ĐỊNH
    for (const prodKey of fixedIds) {
      const cleanKey = String(prodKey || '').toLowerCase().trim();
      const dbProd = allProducts.find((p) => matchesProductKey(p, cleanKey));
      const resolved = resolveProductKeys(prodKey);
      const inCart =
        cartProductKeys.has(cleanKey) ||
        cartProductKeys.has(resolved.id) ||
        cartProductKeys.has(resolved.slug);
      const retailPrice = dbProd ? getProductRetailPrice(dbProd, activeFormat) : 0;
      const pdfRetailPrice = dbProd ? getProductRetailPrice(dbProd, 'PDF') : 0;
      const title = dbProd?.title || prodKey;

      if (inCart) {
        cartProductIds.push(prodKey);
        if (activeFormat === 'Word' && isOwnedPdfForWordUpgrade(prodKey)) {
          const paidPdf = getPaidAmountForOwnedItem(prodKey, 'PDF', pdfRetailPrice);
          ownedOffsetAmount += Math.min(paidPdf, retailPrice);
          ownedProductIds.push(prodKey);
          ownedProductTitles.push(`${title} (bản PDF)`);
        }
      } else if (isOwnedSameFormat(prodKey)) {
        const paidSame = getPaidAmountForOwnedItem(prodKey, activeFormat, retailPrice);
        ownedOffsetAmount += Math.min(paidSame, retailPrice);
        ownedProductIds.push(prodKey);
        ownedProductTitles.push(title);
      } else {
        allAccountedFor = false;
        break;
      }
    }

    if (!allAccountedFor) continue;

    // 2. Nhóm sản phẩm TỰ CHỌN (không tự động kéo cuốn đã sở hữu nếu khách không chủ động giữ qua Modal)
    const chosenOptionalIds: string[] = [];
    if (optionalIds.length > 0 && pickCount > 0) {
      const explicitKeptList = keptOwnedOptionalByCombo?.[pkg.id] || [];
      const explicitKeptSet = new Set(
        explicitKeptList.flatMap((key) => {
          const clean = String(key || '').toLowerCase().trim();
          const r = resolveProductKeys(clean);
          return [clean, r.id, r.slug].filter(Boolean);
        })
      );

      interface OptionalCandidate {
        prodKey: string;
        orderIdx: number;
        retailPrice: number;
        pdfRetailPrice: number;
        paidSame: number;
        title: string;
      }

      const optInCart: OptionalCandidate[] = [];
      const optKeptOwned: OptionalCandidate[] = [];

      optionalIds.forEach((prodKey, orderIdx) => {
        const cleanKey = String(prodKey || '').toLowerCase().trim();
        const dbProd = allProducts.find((p) => matchesProductKey(p, cleanKey));
        const resolved = resolveProductKeys(prodKey);
        const inCart =
          cartProductKeys.has(cleanKey) ||
          cartProductKeys.has(resolved.id) ||
          cartProductKeys.has(resolved.slug);
        const retailPrice = dbProd ? getProductRetailPrice(dbProd, activeFormat) : 0;
        const pdfRetailPrice = dbProd ? getProductRetailPrice(dbProd, 'PDF') : 0;
        const paidSame = isOwnedSameFormat(prodKey)
          ? getPaidAmountForOwnedItem(prodKey, activeFormat, retailPrice)
          : 0;
        const title = dbProd?.title || prodKey;

        if (inCart) {
          optInCart.push({ prodKey, orderIdx, retailPrice, pdfRetailPrice, paidSame, title });
        } else if (
          isOwnedSameFormat(prodKey) &&
          (explicitKeptSet.has(cleanKey) ||
            explicitKeptSet.has(resolved.id) ||
            explicitKeptSet.has(resolved.slug))
        ) {
          optKeptOwned.push({ prodKey, orderIdx, retailPrice, pdfRetailPrice, paidSame, title });
        }
      });

      if (optInCart.length + optKeptOwned.length < pickCount) {
        continue;
      }

      optInCart.sort((a, b) => {
        if (b.retailPrice !== a.retailPrice) return b.retailPrice - a.retailPrice;
        return a.orderIdx - b.orderIdx;
      });
      const fromCart = optInCart.slice(0, pickCount);
      const remainingSlots = pickCount - fromCart.length;

      optKeptOwned.sort((a, b) => {
        if (b.paidSame !== a.paidSame) return b.paidSame - a.paidSame;
        return a.orderIdx - b.orderIdx;
      });
      const fromKeptOwned = optKeptOwned.slice(0, remainingSlots);

      for (const item of fromCart) {
        chosenOptionalIds.push(item.prodKey);
        cartProductIds.push(item.prodKey);
        if (activeFormat === 'Word' && isOwnedPdfForWordUpgrade(item.prodKey)) {
          const paidPdf = getPaidAmountForOwnedItem(item.prodKey, 'PDF', item.pdfRetailPrice);
          ownedOffsetAmount += Math.min(paidPdf, item.retailPrice);
          ownedProductIds.push(item.prodKey);
          ownedProductTitles.push(`${item.title} (bản PDF)`);
        }
      }

      for (const item of fromKeptOwned) {
        chosenOptionalIds.push(item.prodKey);
        ownedOffsetAmount += Math.min(item.paidSame, item.retailPrice);
        ownedProductIds.push(item.prodKey);
        ownedProductTitles.push(item.title);
      }
    }

    const activeComboProductIds = [...fixedIds, ...chosenOptionalIds];
    if (cartProductIds.length === 0) continue;

    const activeComboProds = allProducts.filter((p) =>
      activeComboProductIds.some((pid) => matchesProductKey(p, pid))
    );

    const totalOriginalPrice = activeComboProds.reduce(
      (sum, p) => sum + getProductRetailPrice(p, activeFormat),
      0
    );
    const comboDiscountAmount = Math.max(0, totalOriginalPrice - comboPrice);
    const discountPercent =
      totalOriginalPrice > 0 ? Math.round((comboDiscountAmount / totalOriginalPrice) * 100) : 0;

    const missingProds = activeComboProds.filter((p) => {
      const cleanId = String(p.id || '').toLowerCase().trim();
      const cleanSlug = String(p.slug || '').toLowerCase().trim();
      return !activeComboProductIds.some((oid) => {
        const { id, slug } = resolveProductKeys(oid);
        return isOwnedSameFormat(oid) && (slug === cleanSlug || id === cleanId);
      });
    });

    let missingPreComboSum = 0;
    for (const p of missingProds) {
      const retailPrice = getProductRetailPrice(p, activeFormat);
      const matchingCartBase = bases.find(
        (b) =>
          matchesProductKey(p, b.item.slug || b.item.productId) ||
          matchesProductKey(p, b.item.productId)
      );
      const qty = matchingCartBase ? matchingCartBase.qty : 1;
      let itemUpgradeOffset = 0;
      if (activeFormat === 'Word' && isOwnedPdfForWordUpgrade(p.slug || p.id)) {
        const pdfRetailPrice = getProductRetailPrice(p, 'PDF');
        const paidPdf = getPaidAmountForOwnedItem(p.slug || p.id, 'PDF', pdfRetailPrice);
        itemUpgradeOffset = Math.min(Math.max(0, paidPdf), retailPrice);
      } else if (matchingCartBase?.isUpgrade) {
        itemUpgradeOffset = matchingCartBase.upgradeUnitOffset;
      }
      missingPreComboSum += Math.max(0, retailPrice - itemUpgradeOffset) * qty;
    }

    const discountedComboPayable = comboPrice - ownedOffsetAmount;

    let comboPayable = 0;
    if (missingProds.length > 0) {
      if (discountedComboPayable > 0) {
        comboPayable = Math.min(missingPreComboSum, discountedComboPayable);
      } else {
        comboPayable = missingPreComboSum;
      }
    } else {
      comboPayable = discountedComboPayable > 0 ? discountedComboPayable : 0;
    }

    const comboKeySet = buildComboKeySet(activeComboProductIds);
    const extraItems: ExtraCartItemCalculation[] = [];
    let comboItemsPreComboSum = 0;
    let extraItemsPayable = 0;

    for (const base of bases) {
      const it = base.item;
      const itSlug = String(it.slug || it.productId || '').toLowerCase().trim();
      const itId = String(it.productId || '').toLowerCase().trim();
      const isPartOfCombo = comboKeySet.has(itSlug) || comboKeySet.has(itId);

      if (isPartOfCombo) {
        comboItemsPreComboSum += base.preComboLinePrice;
      } else {
        extraItems.push({
          cartItemId: it.cartItemId,
          productId: it.productId,
          slug: it.slug,
          title: it.title,
          formatCode: it.formatCode,
          unitPrice: base.originalUnitPrice,
          quantity: base.qty,
          isUpgrade: base.isUpgrade,
          upgradeOffset: base.upgradeUnitOffset,
          payableAmount: base.preComboLinePrice,
        });
        extraItemsPayable += base.preComboLinePrice;
      }
    }

    if (comboItemsPreComboSum >= 0 && comboPayable > comboItemsPreComboSum) {
      comboPayable = comboItemsPreComboSum;
    }

    const totalPayable = comboPayable + extraItemsPayable;

    candidateCombos.push({
      pkg,
      comboPrice,
      totalOriginalPrice,
      comboDiscountAmount,
      discountPercent,
      matchedProductIds: activeComboProductIds,
      cartProductIds,
      ownedProductIds,
      ownedOffsetAmount,
      ownedProductTitles,
      comboPayable,
      comboKeySet,
      extraItems,
      totalPayable,
    });
  }

  // Nếu không khớp gói combo nào: áp dụng comboRules (chiết khấu % theo số lượng) hoặc tính theo giá lẻ / nâng cấp lẻ
  if (candidateCombos.length === 0) {
    const runningTotal = bases.reduce((sum, b) => sum + b.preComboLinePrice, 0);
    const totalOwnedOffset = bases.reduce((sum, b) => sum + b.upgradeOffsetAmount, 0);
    const totalEligibleBooks = bases.reduce(
      (sum, b) => sum + (b.isComboEligible ? b.qty : 0),
      0
    );

    let bestRule: ComboRule | null = null;
    for (const rule of comboRules) {
      if (rule.is_active === false) continue;
      if (
        totalEligibleBooks >= rule.min_quantity &&
        rule.discount_percent > (bestRule ? bestRule.discount_percent : 0)
      ) {
        bestRule = rule;
      }
    }

    if (bestRule && bestRule.discount_percent > 0) {
      const legacyDiscountAmt = Math.round((runningTotal * bestRule.discount_percent) / 100);
      const finalPayableAmount = Math.max(0, runningTotal - legacyDiscountAmt);
      const allocatedAmounts = allocateProportionalAmounts(
        bases.map((b) => b.preComboLinePrice),
        finalPayableAmount
      );

      const itemBreakdowns: Record<string, CartItemPricingBreakdown> = {};
      const extraItems: ExtraCartItemCalculation[] = [];

      bases.forEach((base, idx) => {
        const allocated = allocatedAmounts[idx];
        itemBreakdowns[base.item.cartItemId] = buildBreakdownEntry({
          base,
          finalLinePrice: allocated,
          isInMatchedCombo: false,
          appliedComboTitle: bestRule!.name || `Ưu đãi Combo (-${bestRule!.discount_percent}%)`,
          discountSource: 'combo_rule',
        });

        extraItems.push({
          cartItemId: base.item.cartItemId,
          productId: base.item.productId,
          slug: base.item.slug,
          title: base.item.title,
          formatCode: base.item.formatCode,
          unitPrice: base.originalUnitPrice,
          quantity: base.qty,
          isUpgrade: base.isUpgrade,
          upgradeOffset: base.upgradeUnitOffset,
          payableAmount: allocated,
        });
      });

      const cartComboSavingsAmount = Object.values(itemBreakdowns).reduce(
        (sum, b) => sum + b.comboDiscountAmount,
        0
      );

      return {
        matchedCombo: null,
        matchedComboRule: bestRule,
        comboProductIds: [],
        extraItems,
        itemBreakdowns,
        originalSubtotal,
        comboDiscountAmount: legacyDiscountAmt,
        cartComboSavingsAmount,
        ownedOffsetAmount: totalOwnedOffset,
        discountPercent: bestRule.discount_percent,
        finalPayableAmount,
        hasExtraItems: false,
      };
    }

    const itemBreakdowns: Record<string, CartItemPricingBreakdown> = {};
    const extraItems: ExtraCartItemCalculation[] = bases.map((base) => {
      itemBreakdowns[base.item.cartItemId] = buildBreakdownEntry({
        base,
        finalLinePrice: base.preComboLinePrice,
        isInMatchedCombo: false,
        appliedComboTitle: null,
        discountSource: base.isUpgrade ? 'upgrade' : 'none',
      });
      return {
        cartItemId: base.item.cartItemId,
        productId: base.item.productId,
        slug: base.item.slug,
        title: base.item.title,
        formatCode: base.item.formatCode,
        unitPrice: base.originalUnitPrice,
        quantity: base.qty,
        isUpgrade: base.isUpgrade,
        upgradeOffset: base.upgradeUnitOffset,
        payableAmount: base.preComboLinePrice,
      };
    });

    return {
      matchedCombo: null,
      matchedComboRule: null,
      comboProductIds: [],
      extraItems,
      itemBreakdowns,
      originalSubtotal,
      comboDiscountAmount: 0,
      cartComboSavingsAmount: 0,
      ownedOffsetAmount: totalOwnedOffset,
      discountPercent: 0,
      finalPayableAmount: Math.max(0, runningTotal),
      hasExtraItems: false,
    };
  }

  // Sắp xếp các gói combo ứng viên:
  // 1. Số lượng sản phẩm của combo lớn nhất (pkg.product_ids.length giảm dần)
  // 2. Số lượng sản phẩm trong giỏ được ghép vào combo nhiều nhất (cartProductIds.length giảm dần)
  // 3. Tổng số tiền thanh toán thấp nhất (totalPayable tăng dần)
  candidateCombos.sort((a, b) => {
    if (a.totalPayable !== b.totalPayable) {
      return a.totalPayable - b.totalPayable;
    }
    if (b.matchedProductIds.length !== a.matchedProductIds.length) {
      return b.matchedProductIds.length - a.matchedProductIds.length;
    }
    return b.cartProductIds.length - a.cartProductIds.length;
  });

  const best = candidateCombos[0];

  // Phân bổ comboPayable cho từng sản phẩm thuộc gói Combo trong giỏ bằng Hamilton largest-remainder
  const comboBases: ItemBasePricing[] = [];
  const isComboFlags = bases.map((base) => {
    const itSlug = String(base.item.slug || base.item.productId || '').toLowerCase().trim();
    const itId = String(base.item.productId || '').toLowerCase().trim();
    const inCombo = best.comboKeySet.has(itSlug) || best.comboKeySet.has(itId);
    if (inCombo) {
      comboBases.push(base);
    }
    return inCombo;
  });

  const allocatedComboAmounts = allocateProportionalAmounts(
    comboBases.map((b) => b.preComboLinePrice),
    best.comboPayable
  );

  const itemBreakdowns: Record<string, CartItemPricingBreakdown> = {};
  let comboAllocIdx = 0;

  bases.forEach((base, idx) => {
    if (isComboFlags[idx]) {
      const allocated = allocatedComboAmounts[comboAllocIdx++];
      itemBreakdowns[base.item.cartItemId] = buildBreakdownEntry({
        base,
        finalLinePrice: allocated,
        isInMatchedCombo: true,
        appliedComboTitle: best.pkg.title,
        discountSource: 'combo_package',
      });
    } else {
      itemBreakdowns[base.item.cartItemId] = buildBreakdownEntry({
        base,
        finalLinePrice: base.preComboLinePrice,
        isInMatchedCombo: false,
        appliedComboTitle: null,
        discountSource: base.isUpgrade ? 'upgrade' : 'none',
      });
    }
  });

  const cartComboSavingsAmount = Object.values(itemBreakdowns).reduce(
    (sum, b) => sum + b.comboDiscountAmount,
    0
  );

  // Tổng tiền khấu trừ bao gồm: khấu trừ tài liệu combo + khấu trừ nâng cấp của sách lẻ ngoài combo
  const extraUpgradeOffset = best.extraItems.reduce(
    (sum, it) => sum + (it.isUpgrade ? it.upgradeOffset * it.quantity : 0),
    0
  );
  const totalOwnedOffset = best.ownedOffsetAmount + extraUpgradeOffset;

  return {
    matchedCombo: {
      packageId: best.pkg.id,
      title: best.pkg.title,
      formatCode: activeFormat,
      comboPrice: best.comboPrice,
      totalOriginalPrice: best.totalOriginalPrice,
      comboDiscountAmount: best.comboDiscountAmount,
      discountPercent: best.discountPercent,
      matchedProductIds: best.matchedProductIds,
      cartProductIds: best.cartProductIds,
      ownedProductIds: best.ownedProductIds,
      ownedOffsetAmount: best.ownedOffsetAmount,
      ownedProductTitles: best.ownedProductTitles,
      comboPayable: best.comboPayable,
    },
    matchedComboRule: null,
    comboProductIds: best.matchedProductIds,
    extraItems: best.extraItems,
    itemBreakdowns,
    originalSubtotal,
    comboDiscountAmount: best.comboDiscountAmount,
    cartComboSavingsAmount,
    ownedOffsetAmount: totalOwnedOffset,
    discountPercent: best.discountPercent,
    finalPayableAmount: Math.max(0, best.totalPayable),
    hasExtraItems: best.extraItems.length > 0,
  };
}

/**
 * Phát hiện và trả về đúng câu thông báo chuyển đổi trạng thái Combo chuẩn (Mục 3.1)
 */
function detectComboTransitionNotice(params: {
  prevComboId: string | null;
  prevComboTitle: string | null;
  prevComboProductCount: number;
  newEvaluation: ComboCartEvaluation;
}): string | null {
  const { prevComboId, prevComboTitle, prevComboProductCount, newEvaluation } = params;
  const newCombo = newEvaluation.matchedCombo;

  // 1. Nhặt lẻ đủ sách khớp với 1 gói Combo lần đầu
  if (!prevComboId && newCombo) {
    return `Đã áp dụng ưu đãi gói "${newCombo.title}" (Tiết kiệm ${formatVnd(newCombo.comboDiscountAmount)} so với mua lẻ).`;
  }

  // 2. Chuyển đổi từ Combo nhỏ lên Combo lớn hơn
  if (
    prevComboId &&
    newCombo &&
    prevComboId !== newCombo.packageId &&
    newCombo.matchedProductIds.length > prevComboProductCount
  ) {
    return `Đã chuyển đổi lên gói "${newCombo.title}" với mức ưu đãi tốt hơn (Tiết kiệm ${formatVnd(newCombo.comboDiscountAmount)}).`;
  }

  // 5. Xóa bớt sách của Combo lớn nhưng vẫn khớp Combo nhỏ
  if (
    prevComboId &&
    newCombo &&
    prevComboId !== newCombo.packageId &&
    newCombo.matchedProductIds.length < prevComboProductCount
  ) {
    return `Đã chuyển đổi sang gói "${newCombo.title}" phù hợp với các tài liệu hiện có trong giỏ hàng.`;
  }

  // 4. Xóa bớt sách khiến không còn đủ điều kiện gói Combo nào
  if (prevComboId && !newCombo) {
    return `Giỏ hàng không còn đủ tài liệu của gói "${prevComboTitle || 'Combo'}". Các tài liệu hiện tại được tính theo giá lẻ.`;
  }

  return null;
}

export const comboPricingEngine = {
  ensurePackageFormatPricings,
  createFallbackCartEvaluation,
  getComboSelectionConfig,
  getComboMaxReferenceOriginalPrice,
  getProductRetailPrice,
  evaluateBestComboForCart,
  detectComboTransitionNotice,
};
