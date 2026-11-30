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
} from '../types';

/**
 * Đảm bảo gói Combo luôn có cấu hình đủ 5 định dạng, khởi tạo giá trống '' (không hardcode số tiền)
 */
export function ensurePackageFormatPricings(pkg: ComboPackageItem): ComboFormatPricing[] {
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

export interface MatchedComboInfo {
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

export interface ExtraCartItemCalculation {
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

export interface CartItemPricingBreakdown {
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
export function allocateProportionalAmounts(weights: number[], totalPayable: number): number[] {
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
export function createFallbackCartEvaluation(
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

/**
 * Tra cứu giá bán lẻ của một sản phẩm theo định dạng cụ thể
 */
export function getProductRetailPrice(product: Product, formatCode: UiFormatCode): number {
  const fmt = (product.formats || []).find(
    (f) => f.format_code === formatCode && f.is_active && Number(f.price) > 0
  );
  return fmt ? Number(fmt.price) : 0;
}

/**
 * Thuật toán tự động ghép Gói Combo Lớn Nhất & Tối Ưu Nhất cho giỏ hàng
 * Ưu tiên:
 * 1. Gói có số lượng sản phẩm lớn nhất (pkg.product_ids.length lớn nhất)
 * 2. Khớp được nhiều sản phẩm trong giỏ nhất
 * 3. Tổng số tiền thanh toán thấp nhất (tiết kiệm nhất cho khách hàng)
 */
export function evaluateBestComboForCart(params: {
  selectedCartItems: CartItem[];
  activeFormat: UiFormatCode;
  allComboPackages: ComboPackageItem[];
  comboRules?: ComboRule[];
  allProducts: Product[];
  userLibrary: UserLibraryItem[];
}): ComboCartEvaluation {
  const {
    selectedCartItems,
    activeFormat,
    allComboPackages,
    comboRules = [],
    allProducts,
    userLibrary,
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

    let comboPrice = 0;
    if (formatPricing && typeof formatPricing.combo_price === 'number' && formatPricing.combo_price > 0) {
      comboPrice = formatPricing.combo_price;
    } else {
      // Tương thích ngược: nếu gói cũ dùng format_badge
      const badgeFormat = (pkg.format_badge || '').toLowerCase().includes('pdf') ? 'PDF' : 'Word';
      if (badgeFormat === activeFormat) {
        // Dự phòng tính từ discount_badge nếu chưa có format_pricings
        const match = (pkg.discount_badge || '').match(/(\d+)\s*%/);
        const discountPct = match ? parseInt(match[1], 10) : 0;
        const sumOrig = pkgProds.reduce((sum, p) => sum + getProductRetailPrice(p, activeFormat), 0);
        comboPrice = discountPct > 0 ? Math.round((sumOrig * (100 - discountPct)) / 100) : sumOrig;
      }
    }

    if (comboPrice <= 0) continue;

    // Kiểm tra xem tất cả các sản phẩm của pkg có được thỏa mãn không:
    // Mỗi sản phẩm trong pkg.product_ids:
    // - Phải đang nằm trong giỏ hàng (cartProductKeys), HOẶC
    // - Đã sở hữu trong Tủ sách (cùng định dạng activeFormat)
    const pkgProductIds = pkg.product_ids;
    let allAccountedFor = true;
    const cartProductIds: string[] = [];
    const ownedProductIds: string[] = [];
    const ownedProductTitles: string[] = [];
    let ownedOffsetAmount = 0;

    for (const prodKey of pkgProductIds) {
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
        // Nếu mua bản Word và khách đã có bản PDF trước đó -> Khấu trừ tiền PDF đã mua
        if (activeFormat === 'Word' && isOwnedPdfForWordUpgrade(prodKey)) {
          const paidPdf = getPaidAmountForOwnedItem(prodKey, 'PDF', pdfRetailPrice);
          ownedOffsetAmount += Math.min(paidPdf, retailPrice);
          ownedProductIds.push(prodKey);
          ownedProductTitles.push(`${title} (bản PDF)`);
        }
      } else if (isOwnedSameFormat(prodKey)) {
        // Đã sở hữu cùng định dạng -> Khấu trừ số tiền cuốn này vào giá combo
        const paidSame = getPaidAmountForOwnedItem(prodKey, activeFormat, retailPrice);
        ownedOffsetAmount += Math.min(paidSame, retailPrice);
        ownedProductIds.push(prodKey);
        ownedProductTitles.push(title);
      } else {
        // Sản phẩm này chưa có trong giỏ và cũng chưa sở hữu -> Không khớp trọn gói combo này
        allAccountedFor = false;
        break;
      }
    }

    // Điều kiện: Phải thỏa mãn toàn bộ sản phẩm của gói VÀ phải có ít nhất 1 sản phẩm của gói đang nằm trong giỏ
    if (!allAccountedFor || cartProductIds.length === 0) continue;

    // Tính tổng giá gốc của toàn bộ sản phẩm trong combo
    const totalOriginalPrice = pkgProds.reduce(
      (sum, p) => sum + getProductRetailPrice(p, activeFormat),
      0
    );
    const comboDiscountAmount = Math.max(0, totalOriginalPrice - comboPrice);
    const discountPercent =
      totalOriginalPrice > 0 ? Math.round((comboDiscountAmount / totalOriginalPrice) * 100) : 0;

    // Tính tổng giá bán lẻ sau khấu trừ nâng cấp PDF->Word của các tài liệu trong gói mà khách chưa sở hữu cùng định dạng
    const missingProds = pkgProds.filter((p) => {
      const cleanId = String(p.id || '').toLowerCase().trim();
      const cleanSlug = String(p.slug || '').toLowerCase().trim();
      return !pkgProductIds.some((oid) => {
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

    // Mức thanh toán ưu đãi combo sau khi khấu trừ tiền tài liệu đã mua
    const discountedComboPayable = comboPrice - ownedOffsetAmount;

    // Khách hàng luôn được hưởng mức giá tối ưu nhất:
    // - Nếu combo sau khấu trừ > 0: lấy mức tối ưu giữa (tổng giá sau nâng cấp các cuốn còn thiếu) và (combo sau khấu trừ)
    // - Nếu combo sau khấu trừ <= 0: khách chỉ cần thanh toán theo tổng giá sau nâng cấp các cuốn còn thiếu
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

    // Tính toán các sản phẩm còn dư nằm ngoài combo (tính giá lẻ bình thường hoặc giá nâng cấp lẻ)
    const comboKeySet = buildComboKeySet(pkgProductIds);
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
      matchedProductIds: pkgProductIds,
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
    if (b.pkg.product_ids.length !== a.pkg.product_ids.length) {
      return b.pkg.product_ids.length - a.pkg.product_ids.length;
    }
    if (b.cartProductIds.length !== a.cartProductIds.length) {
      return b.cartProductIds.length - a.cartProductIds.length;
    }
    return a.totalPayable - b.totalPayable;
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
export function detectComboTransitionNotice(params: {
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
