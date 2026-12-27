import {
  CartItem,
  ComboPackageItem,
  CompactCartItem,
  Product,
  UiFormatCode,
} from '../types';

const CART_STORAGE_KEY = 'ht_cart';
const OLD_CART_STORAGE_KEY = 'huytutor_cart_v1';

/**
 * Trích xuất danh sách CompactCartItem siêu nhẹ (<300 bytes) từ mảng CartItem đầy đủ
 */
function compactCart(items: CartItem[]): CompactCartItem[] {
  return items.map((it) => ({
    productId: it.productId || it.slug,
    formatCode: it.formatCode,
    quantity: it.formatCode === 'Flashcard' ? Math.max(1, it.quantity || 1) : 1,
    selected: it.selected !== false,
    comboPackageId: it.comboPackageId || null,
    isUpgrade: Boolean(it.isUpgrade),
  }));
}

/**
 * Tính toán chuỗi băm chuẩn hóa (Canonical Hash) xác định duy nhất trạng thái giỏ hàng
 */
function computeCartHash(items: CompactCartItem[]): string {
  const canonical = [...items]
    .map((it) => ({
      productId: String(it.productId || '').trim(),
      formatCode: String(it.formatCode || '').trim(),
      quantity: it.formatCode === 'Flashcard' ? Math.max(1, it.quantity || 1) : 1,
      selected: it.selected !== false,
      comboPackageId: it.comboPackageId ? String(it.comboPackageId).trim() : null,
      isUpgrade: Boolean(it.isUpgrade),
    }))
    .sort((a, b) => {
      const keyA = `${a.productId}:${a.formatCode}`;
      const keyB = `${b.productId}:${b.formatCode}`;
      return keyA.localeCompare(keyB);
    });

  const str = JSON.stringify(canonical);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c64e6d;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(16, '0');
}

/**
 * Tái tạo CartItem[] hoàn chỉnh từ CompactCartItem[] dựa trên danh mục sản phẩm trong RAM
 * Tuân thủ Kịch bản 8: Nếu sản phẩm hoặc định dạng tạm ngưng kinh doanh,
 * VẪN GIỮ NGUYÊN trong giỏ hàng và gán isInactive: true kèm inactiveReason.
 */
function hydrateCompactCart(
  compactItems: CompactCartItem[],
  products: Product[],
  isItemInLibrary?: (slug: string, format: UiFormatCode) => boolean,
  comboPackages?: ComboPackageItem[]
): CartItem[] {
  return compactItems.map((compact) => {
    const p = products.find(
      (prod) => prod.id === compact.productId || prod.slug === compact.productId
    );

    // Kịch bản 8A: Sản phẩm không tìm thấy hoặc đã bị tắt is_active
    if (!p || !p.is_active) {
      return {
        cartItemId: `${compact.productId}__${compact.formatCode}`,
        productId: compact.productId,
        slug: compact.productId,
        categorySlug: '',
        code: '',
        title: p ? p.title : `Sản phẩm (${compact.productId})`,
        googleFormProductName: p ? (p.google_form_product_name || p.title) : compact.productId,
        formatCode: compact.formatCode,
        unitPrice: 0,
        originalPrice: 0,
        upgradeOffset: 0,
        quantity: compact.formatCode === 'Flashcard' ? Math.max(1, compact.quantity || 1) : 1,
        selected: compact.selected !== false,
        isComboEligible: false,
        comboPackageId: compact.comboPackageId || undefined,
        isUpgrade: Boolean(compact.isUpgrade),
        isInactive: true,
        inactiveReason: 'Sản phẩm tạm ngưng kinh doanh',
      };
    }

    const fmt = (p.formats || []).find((f) => f.format_code === compact.formatCode);

    // Kịch bản 8B: Định dạng không tồn tại hoặc đã bị tắt is_active
    if (!fmt || !fmt.is_active) {
      return {
        cartItemId: `${p.slug}__${compact.formatCode}`,
        productId: p.id,
        slug: p.slug,
        categorySlug: p.category_slug || '',
        code: p.code || '',
        title: p.title,
        googleFormProductName: p.google_form_product_name || p.title,
        formatCode: compact.formatCode,
        unitPrice: fmt ? (Number(fmt.price) || 0) : 0,
        originalPrice: fmt ? (Number(fmt.price) || 0) : 0,
        upgradeOffset: 0,
        quantity: compact.formatCode === 'Flashcard' ? Math.max(1, compact.quantity || 1) : 1,
        selected: compact.selected !== false,
        isComboEligible: p.is_combo_eligible,
        comboPackageId: compact.comboPackageId || undefined,
        isUpgrade: Boolean(compact.isUpgrade),
        isInactive: true,
        inactiveReason: 'Định dạng sản phẩm tạm ngưng kinh doanh',
      };
    }

    // Sản phẩm và định dạng hoạt động bình thường
    const catalogPrice = Number(fmt.price) || 0;
    let unitPrice = catalogPrice;
    const originalPrice = catalogPrice;
    let upgradeOffset = 0;
    let isUpgrade = false;

    if (compact.isUpgrade && isItemInLibrary) {
      const ownsWord = isItemInLibrary(p.slug, 'Word');
      const ownsPdf = isItemInLibrary(p.slug, 'PDF');
      if (compact.formatCode === 'Word' && ownsPdf && !ownsWord) {
        isUpgrade = true;
        const pdfFmt = (p.formats || []).find((f) => f.format_code === 'PDF');
        const pdfPrice = pdfFmt ? (Number(pdfFmt.price) || 0) : 0;
        upgradeOffset = Math.min(pdfPrice, catalogPrice);
        unitPrice = Math.max(0, catalogPrice - upgradeOffset);
      }
    }

    let comboPackageTitle: string | undefined = undefined;
    if (compact.comboPackageId && comboPackages) {
      const pkg = comboPackages.find((pkgItem) => pkgItem.id === compact.comboPackageId);
      if (pkg) comboPackageTitle = pkg.title;
    }

    return {
      cartItemId: `${p.slug}__${compact.formatCode}`,
      productId: p.id,
      slug: p.slug,
      categorySlug: p.category_slug || '',
      code: p.code || '',
      title: p.title,
      googleFormProductName: p.google_form_product_name || p.title,
      formatCode: compact.formatCode,
      unitPrice,
      originalPrice,
      upgradeOffset,
      isUpgrade,
      upgradeFromFormat: isUpgrade ? 'PDF' : undefined,
      quantity: compact.formatCode === 'Flashcard' ? Math.max(1, compact.quantity || 1) : 1,
      selected: compact.selected !== false,
      isComboEligible: p.is_combo_eligible,
      comboPackageId: compact.comboPackageId || undefined,
      comboPackageTitle,
      isInactive: false,
    };
  });
}

export const cartSerialization = {
  CART_STORAGE_KEY,
  OLD_CART_STORAGE_KEY,
  compactCart,
  computeCartHash,
  hydrateCompactCart,
} as const;
