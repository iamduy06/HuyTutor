import { useEffect, useMemo, useRef, useState } from 'react';
import { apiClient, buildApiUrl, buildAuthHeaders } from '../api/client';
import {
  CartItem,
  ComboPackageItem,
  ComboRule,
  CompactCartItem,
  Product,
  UiFormatCode,
  UserLibraryItem,
  UserProfile,
  formatVnd,
} from '../types';
import { comboPricingEngine } from '../domain/pricing/comboPricingEngine';
import { analytics } from '../integrations/analytics';
import { cartSerialization } from './cartSerialization';

const {
  CART_STORAGE_KEY,
  OLD_CART_STORAGE_KEY,
  compactCart,
  computeCartHash,
  hydrateCompactCart,
} = cartSerialization;

interface UseCartOperationsParams {
  products: Product[];
  comboRules: ComboRule[];
  comboPackages: ComboPackageItem[];
  user: UserProfile | null;
  userLibrary: UserLibraryItem[];
  isLibraryLoaded: boolean;
  isItemInLibrary: (slugOrId: string, formatCode: UiFormatCode) => boolean;
  showToast: (msg: string) => void;
  setIsCartOpen: (open: boolean) => void;
  setIsCheckoutOpen: (open: boolean) => void;
  openAuthPrompt: (items: CartItem[]) => void;
  savePendingCheckout: (items: CartItem[], source?: 'cart' | 'buy_now') => void;
}

export function useCartOperations({
  products,
  comboRules,
  comboPackages,
  user,
  userLibrary,
  isLibraryLoaded,
  isItemInLibrary,
  showToast,
  setIsCartOpen,
  setIsCheckoutOpen,
  openAuthPrompt,
  savePendingCheckout,
}: UseCartOperationsParams) {
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw =
        localStorage.getItem(CART_STORAGE_KEY) ||
        localStorage.getItem(OLD_CART_STORAGE_KEY);
      if (raw) {
        if (localStorage.getItem(OLD_CART_STORAGE_KEY)) {
          localStorage.removeItem(OLD_CART_STORAGE_KEY);
        }
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed as CartItem[];
        }
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const [keptOwnedOptionalByCombo, setKeptOwnedOptionalByCombo] = useState<
    Record<string, string[]>
  >(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = sessionStorage.getItem('ht_kept_owned_combo_optional');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, string[]>;
        }
      }
    } catch {
      // ignore storage errors
    }
    return {};
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      sessionStorage.setItem(
        'ht_kept_owned_combo_optional',
        JSON.stringify(keptOwnedOptionalByCombo)
      );
    } catch {
      // ignore storage errors
    }
  }, [keptOwnedOptionalByCombo]);

  const [checkoutItems, setCheckoutItems] = useState<CartItem[]>([]);
  const [cartMutationNonce, setCartMutationNonce] = useState<number>(0);

  // ====================================================================
  // CART SYNC ENGINE: REFS & PERSISTENCE
  // ====================================================================
  const cartItemsRef = useRef(cartItems);
  cartItemsRef.current = cartItems;

  const userRef = useRef(user);
  userRef.current = user;

  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSyncedHashRef = useRef<string | null>(null);
  const isReconcilingRef = useRef<boolean>(false);

  // Kịch bản 1: Khách vãng lai & đồng bộ LocalStorage tức thì (ht_cart)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
    } catch {
      // ignore storage errors
    }
  }, [cartItems]);

  // Kịch bản 7: Sudden Unload Keepalive Flush
  const flushCartImmediately = () => {
    if (!userRef.current || isReconcilingRef.current) return;
    const currentCompact = compactCart(cartItemsRef.current);
    const currentHash = computeCartHash(currentCompact);

    if (lastSyncedHashRef.current === currentHash) return;

    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }

    lastSyncedHashRef.current = currentHash;

    try {
      const url = buildApiUrl('/api/cart');
      const headers = buildAuthHeaders({ 'Content-Type': 'application/json' });
      const body = JSON.stringify({ items: currentCompact, cartHash: currentHash });

      fetch(url, {
        method: 'PUT',
        keepalive: true,
        credentials: 'include',
        headers,
        body,
      }).catch(() => {});
    } catch {
      // ignore unload errors
    }
  };

  // Kịch bản 7 & 9: Bắt W3C visibilitychange (hidden), beforeunload, và online recovery
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushCartImmediately();
      }
    };

    const handleBeforeUnload = () => {
      flushCartImmediately();
    };

    const handleOnline = () => {
      if (userRef.current && !isReconcilingRef.current) {
        const currentCompact = compactCart(cartItemsRef.current);
        const currentHash = computeCartHash(currentCompact);
        if (lastSyncedHashRef.current !== currentHash) {
          apiClient
            .saveUserCart(currentCompact, currentHash)
            .then(() => {
              lastSyncedHashRef.current = currentHash;
            })
            .catch(() => {});
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('online', handleOnline);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  // Kịch bản 6: Multi-Tab Sync qua window.addEventListener('storage') & custom reset
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.storageArea !== window.localStorage) return;
      if (e.key === CART_STORAGE_KEY || e.key === OLD_CART_STORAGE_KEY) {
        if (e.newValue === null) {
          setCartItems([]);
          lastSyncedHashRef.current = null;
          if (syncTimerRef.current) {
            clearTimeout(syncTimerRef.current);
            syncTimerRef.current = null;
          }
        } else {
          try {
            const parsed = JSON.parse(e.newValue);
            if (Array.isArray(parsed)) {
              const rehydrated = hydrateCompactCart(
                compactCart(parsed),
                products,
                isItemInLibrary,
                comboPackages
              );
              setCartItems(rehydrated);
              const newHash = computeCartHash(compactCart(rehydrated));
              lastSyncedHashRef.current = newHash;
              if (syncTimerRef.current) {
                clearTimeout(syncTimerRef.current);
                syncTimerRef.current = null;
              }
            }
          } catch {
            // ignore
          }
        }
      }
    };

    const handleCustomReset = () => {
      setCartItems([]);
      lastSyncedHashRef.current = null;
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('ht_cart_reset', handleCustomReset);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('ht_cart_reset', handleCustomReset);
    };
  }, [products, isItemInLibrary, comboPackages]);

  // Kịch bản 4: 10-second Debounce Sync (chỉ chạy khi user đã đăng nhập)
  useEffect(() => {
    if (!user || isReconcilingRef.current) return;

    const currentCompact = compactCart(cartItems);
    const currentHash = computeCartHash(currentCompact);

    if (lastSyncedHashRef.current === currentHash) {
      return;
    }

    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }

    syncTimerRef.current = setTimeout(async () => {
      try {
        await apiClient.saveUserCart(currentCompact, currentHash);
        lastSyncedHashRef.current = currentHash;
      } catch (err) {
        console.error('[StoreContext] Failed to sync cart to server:', err);
      }
    }, 10000);

    return () => {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
      }
    };
  }, [cartItems, user]);

  // Kịch bản 3, 5, 10: Auth State Transitions (Reconciliation, Logout, User Switch)
  // Chờ isLibraryLoaded && products.length > 0 trước khi chạy reconcile để không mất cảnh báo trùng / upgrade PDF→Word
  const prevUserIdRef = useRef<string | null>(user?.id ?? null);
  const reconciledUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    const prevUserId = prevUserIdRef.current;
    const currentUserId = user?.id ?? null;

    // Kịch bản 5: Đăng xuất (prevUser != null && user == null)
    if (prevUserId && !currentUserId) {
      prevUserIdRef.current = null;
      reconciledUserIdRef.current = null;
      setCartItems([]);
      lastSyncedHashRef.current = null;
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      if (typeof window !== 'undefined') {
        try {
          localStorage.removeItem(CART_STORAGE_KEY);
          localStorage.removeItem(OLD_CART_STORAGE_KEY);
        } catch {}
      }
      return;
    }

    if (!currentUserId) return;
    if (!isLibraryLoaded || products.length === 0) return;
    if (reconciledUserIdRef.current === currentUserId) return;

    const isAccountSwitch = Boolean(prevUserId && prevUserId !== currentUserId);
    prevUserIdRef.current = currentUserId;
    reconciledUserIdRef.current = currentUserId;

    // Kịch bản 10: Chuyển đổi tài khoản (userA -> userB)
    if (isAccountSwitch) {
      setCartItems([]);
      lastSyncedHashRef.current = null;
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
      (async () => {
        try {
          const res = await apiClient.getUserCart();
          const serverItems = (res.cart?.items || []) as CompactCartItem[];
          const hydrated = hydrateCompactCart(
            serverItems,
            products,
            isItemInLibrary,
            comboPackages
          );
          setCartItems(hydrated);
          lastSyncedHashRef.current = computeCartHash(serverItems);
        } catch (err) {
          console.error('[StoreContext] Error loading user cart on account switch:', err);
        }
      })();
      return;
    }

    // Kịch bản 3: Đăng nhập (chưa reconcile cho currentUserId)
    (async () => {
      if (isReconcilingRef.current) return;
      isReconcilingRef.current = true;
      try {
        const res = await apiClient.getUserCart();
        const serverItems = (res.cart?.items || []) as CompactCartItem[];
        const localItems = cartItemsRef.current;
        const localCompact = compactCart(localItems);

        // Nhánh 1: Server rỗng, Local có món
        if (serverItems.length === 0 && localCompact.length > 0) {
          const hydrated = hydrateCompactCart(
            localCompact,
            products,
            isItemInLibrary,
            comboPackages
          );
          setCartItems(hydrated);
          const hash = computeCartHash(localCompact);
          await apiClient.saveUserCart(localCompact, hash);
          lastSyncedHashRef.current = hash;
          return;
        }

        // Nhánh 2: Server có món, Local rỗng
        if (serverItems.length > 0 && localCompact.length === 0) {
          const hydrated = hydrateCompactCart(
            serverItems,
            products,
            isItemInLibrary,
            comboPackages
          );
          setCartItems(hydrated);
          lastSyncedHashRef.current = computeCartHash(serverItems);
          return;
        }

        // Nhánh 3: Cả Server và Local đều có món -> Hợp nhất
        if (serverItems.length > 0 && localCompact.length > 0) {
          // Flashcard: Union theo productId
          const flashcardMap = new Map<string, CompactCartItem>();
          for (const item of serverItems.filter((i) => i.formatCode === 'Flashcard')) {
            flashcardMap.set(item.productId, { ...item });
          }
          for (const item of localCompact.filter((i) => i.formatCode === 'Flashcard')) {
            if (flashcardMap.has(item.productId)) {
              const sItem = flashcardMap.get(item.productId)!;
              flashcardMap.set(item.productId, {
                ...item,
                quantity: Math.max(item.quantity, sItem.quantity),
                selected: item.selected || sItem.selected,
              });
            } else {
              flashcardMap.set(item.productId, { ...item });
            }
          }
          const flashcards = Array.from(flashcardMap.values());

          // Phi Flashcard: Ưu tiên Local nhưng bảo toàn toàn bộ combo nhiều sản phẩm (khử trùng theo productId:formatCode, qty = 1)
          const localNonFc = localCompact.filter((i) => i.formatCode !== 'Flashcard');
          const serverNonFc = serverItems.filter((i) => i.formatCode !== 'Flashcard');

          const dedupeNonFc = (list: CompactCartItem[]): CompactCartItem[] => {
            const map = new Map<string, CompactCartItem>();
            for (const item of list) {
              const key = `${item.productId}:${item.formatCode}`;
              if (!map.has(key)) {
                map.set(key, { ...item, quantity: 1 });
              }
            }
            return Array.from(map.values());
          };

          const winningNonFc = localNonFc.length > 0 ? dedupeNonFc(localNonFc) : dedupeNonFc(serverNonFc);
          const localKeys = new Set(localNonFc.map((i) => `${i.productId}:${i.formatCode}`));
          const serverKeys = new Set(serverNonFc.map((i) => `${i.productId}:${i.formatCode}`));
          const hadConflict =
            localNonFc.length > 0 &&
            serverNonFc.length > 0 &&
            (localKeys.size !== serverKeys.size ||
              Array.from(serverKeys).some((k) => !localKeys.has(k)));

          const mergedCompact: CompactCartItem[] = [...flashcards, ...winningNonFc];

          if (hadConflict) {
            showToastRef.current('Đã đồng bộ giỏ hàng theo lựa chọn mới nhất của bạn.');
          }

          // Kiểm tra Tủ sách cá nhân
          if (isItemInLibrary) {
            for (const item of mergedCompact) {
              if (!item.isUpgrade && isItemInLibrary(item.productId, item.formatCode)) {
                const p = products.find(
                  (prod) => prod.id === item.productId || prod.slug === item.productId
                );
                const title = p?.title || item.productId;
                showToastRef.current(
                  `Bạn đã sở hữu tài liệu "${title}" (${item.formatCode}) trong Tủ sách cá nhân.`
                );
              }
            }
          }

          // Hydrate & Save ngay lập tức lên server
          const hydrated = hydrateCompactCart(
            mergedCompact,
            products,
            isItemInLibrary,
            comboPackages
          );
          setCartItems(hydrated);
          const hash = computeCartHash(mergedCompact);
          await apiClient.saveUserCart(mergedCompact, hash);
          lastSyncedHashRef.current = hash;
        }
      } catch (err) {
        console.error('[StoreContext] Error during cart reconciliation on login:', err);
      } finally {
        isReconcilingRef.current = false;
      }
    })();
  }, [user?.id, isLibraryLoaded, products, comboPackages]);

  // Kịch bản 8: Tự động rehydrate giỏ hàng khi products hoặc comboPackages cập nhật từ backend
  useEffect(() => {
    if (products.length === 0) return;
    setCartItems((prevItems) => {
      if (prevItems.length === 0) return prevItems;
      return prevItems.map((item) => {
        const p = products.find(
          (prod) => prod.id === item.productId || prod.slug === item.slug
        );
        const matchedCombo = item.comboPackageId
          ? comboPackages.find((cp) => cp.id === item.comboPackageId)
          : undefined;
        if (!p || !p.is_active) {
          return {
            ...item,
            comboPackageTitle: matchedCombo?.title || item.comboPackageTitle,
            isInactive: true,
            inactiveReason: 'Sản phẩm tạm ngưng kinh doanh',
          };
        }
        const fmt = (p.formats || []).find((f) => f.format_code === item.formatCode);
        if (!fmt || !fmt.is_active) {
          return {
            ...item,
            comboPackageTitle: matchedCombo?.title || item.comboPackageTitle,
            isInactive: true,
            inactiveReason: 'Định dạng sản phẩm tạm ngưng kinh doanh',
          };
        }
        const catalogPrice = Number(fmt.price) || 0;
        let unitPrice = catalogPrice;
        let upgradeOffset = item.upgradeOffset || 0;
        if (item.isUpgrade) {
          const pdfFmt = (p.formats || []).find((f) => f.format_code === 'PDF');
          const pdfPrice = pdfFmt ? (Number(pdfFmt.price) || 0) : 0;
          upgradeOffset = Math.min(pdfPrice, catalogPrice);
          unitPrice = Math.max(0, catalogPrice - upgradeOffset);
        }
        return {
          ...item,
          productId: p.id,
          slug: p.slug,
          categorySlug: p.category_slug || item.categorySlug,
          code: p.code || item.code,
          title: p.title,
          googleFormProductName: p.google_form_product_name || p.title,
          comboPackageTitle: matchedCombo?.title || item.comboPackageTitle,
          unitPrice,
          originalPrice: catalogPrice,
          upgradeOffset,
          isInactive: false,
          inactiveReason: undefined,
        };
      });
    });
  }, [products, comboPackages]);

  const resolveFormatPrice = (product: Product, formatCode: UiFormatCode): number => {
    const found = product.formats.find((f) => f.format_code === formatCode);
    if (found) return Number(found.price) || 0;
    const firstActive = product.formats.find((f) => f.is_active) || product.formats[0];
    return firstActive ? (Number(firstActive.price) || 0) : 0;
  };

  const checkOwnershipStatus = (
    slug: string,
    formatCode: UiFormatCode
  ): {
    canPurchase: boolean;
    isUpgrade: boolean;
    errorMessage?: string;
    warningMessage?: string;
  } => {
    if (!isItemInLibrary) return { canPurchase: true, isUpgrade: false };

    const ownsWord = isItemInLibrary(slug, 'Word');
    const ownsPdf = isItemInLibrary(slug, 'PDF');
    const ownsCurrent = isItemInLibrary(slug, formatCode);

    // Tình huống 1: Mua PDF mà đã có Word -> Chặn chuyên biệt
    if (formatCode === 'PDF' && ownsWord) {
      return {
        canPurchase: false,
        isUpgrade: false,
        errorMessage: 'Bạn đã sở hữu định dạng Word, không cần mua thêm bản PDF vì nội dung chúng là giống nhau.',
      };
    }

    // Tình huống 2: Mua PDF mà đã có PDF -> Chặn bình thường
    if (formatCode === 'PDF' && ownsPdf) {
      return {
        canPurchase: false,
        isUpgrade: false,
        errorMessage: 'Bạn đã sở hữu tài liệu này ở định dạng PDF trong Tủ sách cá nhân.',
      };
    }

    // Tình huống 3: Mua Word mà đã có Word -> Chặn bình thường
    if (formatCode === 'Word' && ownsWord) {
      return {
        canPurchase: false,
        isUpgrade: false,
        errorMessage: 'Bạn đã sở hữu tài liệu này ở định dạng Word trong Tủ sách cá nhân.',
      };
    }

    // Tình huống 4: Mua Word mà đã có PDF (chưa có Word) -> NÂNG CẤP BÙ TIỀN!
    if (formatCode === 'Word' && ownsPdf && !ownsWord) {
      return {
        canPurchase: true,
        isUpgrade: true,
        warningMessage: 'Kích hoạt nâng cấp từ PDF lên Word chỉ bù tiền chênh lệch.',
      };
    }

    // Các trường hợp khác đã sở hữu
    if (ownsCurrent) {
      return {
        canPurchase: false,
        isUpgrade: false,
        errorMessage: `Bạn đã sở hữu tài liệu này ở định dạng ${formatCode} trong Tủ sách cá nhân.`,
      };
    }

    return { canPurchase: true, isUpgrade: false };
  };

  const addToCart = (product: Product, formatCode: UiFormatCode, quantity = 1) => {
    const status = checkOwnershipStatus(product.slug, formatCode);

    if (!status.canPurchase) {
      showToast(status.errorMessage || 'Bạn đã sở hữu tài liệu này trong Tủ sách cá nhân.');
      return;
    }

    setCartMutationNonce((n) => n + 1);

    let unitPrice = resolveFormatPrice(product, formatCode);
    const originalPrice = unitPrice;
    let upgradeOffset = 0;
    const isUpgrade = status.isUpgrade;

    if (isUpgrade) {
      const pdfPrice = resolveFormatPrice(product, 'PDF');
      upgradeOffset = Math.min(pdfPrice, unitPrice);
      unitPrice = Math.max(0, unitPrice - upgradeOffset);
    }

    const cartItemId = `${product.slug}__${formatCode}`;

    if (formatCode !== 'Flashcard') {
      const replacedExisting = cartItemsRef.current.some(
        (it) => it.formatCode !== 'Flashcard' && it.cartItemId !== cartItemId
      );

      setCartItems((prev) => {
        const flashcardItems = prev
          .filter((it) => it.formatCode === 'Flashcard')
          .map((it) => ({ ...it, selected: false }));
        const existingItem = prev.find((it) => it.cartItemId === cartItemId);
        const nextItem: CartItem = existingItem
          ? {
              ...existingItem,
              selected: true,
              quantity: 1,
              unitPrice,
              originalPrice,
              upgradeOffset,
              isUpgrade,
              upgradeFromFormat: isUpgrade ? 'PDF' : undefined,
              comboPackageId: undefined,
              comboPackageTitle: undefined,
            }
          : {
              cartItemId,
              productId: product.id,
              slug: product.slug,
              categorySlug: product.category_slug,
              code: product.code,
              title: product.title,
              googleFormProductName: product.google_form_product_name || product.title,
              formatCode,
              unitPrice,
              originalPrice,
              upgradeOffset,
              isUpgrade,
              upgradeFromFormat: isUpgrade ? 'PDF' : undefined,
              quantity: 1,
              selected: true,
              isComboEligible: product.is_combo_eligible,
            };
        return [...flashcardItems, nextItem];
      });

      if (isUpgrade) {
        showToast(`Đã thêm bản Nâng cấp lên Word (Chỉ bù ${formatVnd(unitPrice)}) vào giỏ hàng.`);
      } else if (replacedExisting) {
        showToast(
          `Đã thay thế tài liệu trước đó bằng "${product.title}" (${formatCode}) do mỗi đơn chỉ đặt 1 tài liệu lẻ.`
        );
      } else {
        showToast(`Đã thêm "${product.title}" (${formatCode}) vào giỏ hàng.`);
      }
      analytics.trackAddToCart([
        {
          product,
          formatCode,
          quantity: 1,
          price: unitPrice,
        },
      ]);
      return;
    }

    setCartItems((prev) => {
      const existingIdx = prev.findIndex((item) => item.cartItemId === cartItemId);
      if (existingIdx >= 0) {
        const next = [...prev];
        next[existingIdx] = {
          ...next[existingIdx],
          quantity: next[existingIdx].quantity + quantity,
          unitPrice,
          selected: true,
        };
        return next;
      }
      return [
        ...prev,
        {
          cartItemId,
          productId: product.id,
          slug: product.slug,
          categorySlug: product.category_slug,
          code: product.code,
          title: product.title,
          googleFormProductName: product.google_form_product_name || product.title,
          formatCode,
          unitPrice,
          quantity,
          selected: true,
          isComboEligible: product.is_combo_eligible,
        },
      ];
    });

    showToast(`Đã thêm gói Flashcard "${product.title}" vào giỏ hàng.`);
    analytics.trackAddToCart([
      {
        product,
        formatCode,
        quantity,
        price: unitPrice,
      },
    ]);
  };

  const buyNow = (product: Product, formatCode: UiFormatCode, quantity = 1) => {
    const status = checkOwnershipStatus(product.slug, formatCode);

    if (!status.canPurchase) {
      showToast(status.errorMessage || 'Bạn đã sở hữu tài liệu này trong Tủ sách cá nhân.');
      setIsCartOpen(true);
      return;
    }

    let unitPrice = resolveFormatPrice(product, formatCode);
    const originalPrice = unitPrice;
    let upgradeOffset = 0;
    const isUpgrade = status.isUpgrade;

    if (isUpgrade) {
      const pdfPrice = resolveFormatPrice(product, 'PDF');
      upgradeOffset = Math.min(pdfPrice, unitPrice);
      unitPrice = Math.max(0, unitPrice - upgradeOffset);
    }

    const cartItemId = `${product.slug}__${formatCode}`;

    const buyNowItem: CartItem = {
      cartItemId,
      productId: product.id,
      slug: product.slug,
      categorySlug: product.category_slug,
      code: product.code,
      title: product.title,
      googleFormProductName: product.google_form_product_name || product.title,
      formatCode,
      unitPrice,
      originalPrice,
      upgradeOffset,
      isUpgrade,
      upgradeFromFormat: isUpgrade ? 'PDF' : undefined,
      quantity: formatCode === 'Flashcard' ? quantity : 1,
      selected: true,
      isComboEligible: product.is_combo_eligible,
    };

    if (!user) {
      savePendingCheckout([buyNowItem], 'buy_now');
      openAuthPrompt([buyNowItem]);
      setIsCartOpen(false);
      return;
    }

    if (formatCode !== 'Flashcard') {
      const existingMatch = cartItems.find((it) => it.cartItemId === cartItemId);
      const checkoutBuyNowItem: CartItem = {
        ...buyNowItem,
        cartItemId: existingMatch ? existingMatch.cartItemId : cartItemId,
      };
      setCartItems((prev) => {
        const flashcardItems = prev
          .filter((it) => it.formatCode === 'Flashcard')
          .map((it) => ({ ...it, selected: false }));
        const existingItem = prev.find((it) => it.cartItemId === cartItemId);
        const nextItem: CartItem = existingItem
          ? {
              ...existingItem,
              selected: true,
              quantity: 1,
              unitPrice,
              originalPrice,
              upgradeOffset,
              isUpgrade,
              upgradeFromFormat: isUpgrade ? 'PDF' : undefined,
              comboPackageId: undefined,
              comboPackageTitle: undefined,
            }
          : {
              cartItemId,
              productId: product.id,
              slug: product.slug,
              categorySlug: product.category_slug,
              code: product.code,
              title: product.title,
              googleFormProductName: product.google_form_product_name || product.title,
              formatCode,
              unitPrice,
              originalPrice,
              upgradeOffset,
              isUpgrade,
              upgradeFromFormat: isUpgrade ? 'PDF' : undefined,
              quantity: 1,
              selected: true,
              isComboEligible: product.is_combo_eligible,
            };
        return [...flashcardItems, nextItem];
      });
      setCheckoutItems([checkoutBuyNowItem]);
      setIsCartOpen(false);
      setIsCheckoutOpen(true);
      return;
    } else {
      const existingMatch = cartItems.find((it) => it.cartItemId === cartItemId);
      const effectiveQty = existingMatch ? Math.max(existingMatch.quantity, quantity) : quantity;
      const checkoutBuyNowItem: CartItem = {
        ...buyNowItem,
        cartItemId: existingMatch ? existingMatch.cartItemId : cartItemId,
        quantity: effectiveQty,
      };
      setCartItems((prev) => {
        const deselectedOtherFormats = prev.map((it) => ({
          ...it,
          selected: it.formatCode === 'Flashcard' ? it.selected : false,
        }));
        const existingIdx = deselectedOtherFormats.findIndex((it) => it.cartItemId === cartItemId);
        if (existingIdx >= 0) {
          const next = [...deselectedOtherFormats];
          next[existingIdx] = {
            ...next[existingIdx],
            quantity: Math.max(next[existingIdx].quantity, quantity),
            unitPrice,
            selected: true,
          };
          return next;
        }
        return [
          ...deselectedOtherFormats,
          {
            cartItemId,
            productId: product.id,
            slug: product.slug,
            categorySlug: product.category_slug,
            code: product.code,
            title: product.title,
            googleFormProductName: product.google_form_product_name || product.title,
            formatCode,
            unitPrice,
            quantity,
            selected: true,
            isComboEligible: product.is_combo_eligible,
          },
        ];
      });
      setCheckoutItems([checkoutBuyNowItem]);
    }

    setIsCartOpen(false);
    setIsCheckoutOpen(true);
  };

  const addComboToCart = (
    pkg: ComboPackageItem,
    formatCode: UiFormatCode,
    actionType?: 'open_checkout' | 'add_to_cart',
    selection?: {
      selectedProductIds?: string[];
      keptOwnedOptionalIds?: string[];
    }
  ) => {
    const targetIds =
      Array.isArray(selection?.selectedProductIds) && selection!.selectedProductIds!.length > 0
        ? selection!.selectedProductIds!
        : pkg.product_ids || [];

    const pkgProducts = targetIds
      .map((id) => products.find((p) => p.id === id || p.slug === id))
      .filter(Boolean) as Product[];
    if (pkgProducts.length === 0) return;

    setKeptOwnedOptionalByCombo((prev) => {
      const next = { ...prev };
      const kept = Array.isArray(selection?.keptOwnedOptionalIds)
        ? selection!.keptOwnedOptionalIds!.filter(Boolean)
        : [];
      if (kept.length > 0) {
        next[pkg.id] = kept;
      } else {
        delete next[pkg.id];
      }
      return next;
    });

    // Lọc các sản phẩm chưa sở hữu ở định dạng này (canPurchase là true nếu chưa sở hữu hoặc là nâng cấp PDF -> Word)
    const unownedProducts = pkgProducts.filter((p) => {
      const status = checkOwnershipStatus(p.slug, formatCode);
      return status.canPurchase;
    });

    if (unownedProducts.length === 0) {
      showToast(
        `Bạn đã sở hữu toàn bộ tài liệu định dạng ${formatCode} của gói "${pkg.title}" trong Tủ sách cá nhân.`
      );
      return;
    }

    setCartItems((prev) => {
      const updated =
        formatCode !== 'Flashcard'
          ? prev
              .filter((it) => it.formatCode === 'Flashcard')
              .map((it) => ({ ...it, selected: false }))
          : prev.map((it) => ({
              ...it,
              selected: it.formatCode === formatCode ? it.selected : false,
            }));

      for (const product of unownedProducts) {
        const status = checkOwnershipStatus(product.slug, formatCode);
        let unitPrice = resolveFormatPrice(product, formatCode);
        const originalPrice = unitPrice;
        let upgradeOffset = 0;
        const isUpgrade = status.isUpgrade;

        if (isUpgrade) {
          const pdfPrice = resolveFormatPrice(product, 'PDF');
          upgradeOffset = Math.min(pdfPrice, unitPrice);
          unitPrice = Math.max(0, unitPrice - upgradeOffset);
        }

        const cartItemId = `${product.slug}__${formatCode}`;
        const existingIdx = updated.findIndex((it) => it.cartItemId === cartItemId);
        if (existingIdx >= 0) {
          updated[existingIdx] = {
            ...updated[existingIdx],
            selected: true,
            quantity: 1,
            unitPrice,
            originalPrice,
            upgradeOffset,
            isUpgrade,
            comboPackageId: pkg.id,
            comboPackageTitle: pkg.title,
          };
        } else {
          updated.push({
            cartItemId,
            productId: product.id,
            slug: product.slug,
            categorySlug: product.category_slug,
            code: product.code,
            title: product.title,
            googleFormProductName: product.google_form_product_name || product.title,
            formatCode,
            unitPrice,
            originalPrice,
            upgradeOffset,
            isUpgrade,
            upgradeFromFormat: isUpgrade ? 'PDF' : undefined,
            quantity: 1,
            selected: true,
            isComboEligible: product.is_combo_eligible,
            comboPackageId: pkg.id,
            comboPackageTitle: pkg.title,
          });
        }
      }
      return updated;
    });

    showToast(`Đã thêm gói "${pkg.title}" (${formatCode}) vào giỏ hàng.`);

    analytics.trackAddToCart(
      unownedProducts.map((p) => {
        let unitPrice = resolveFormatPrice(p, formatCode);
        const status = checkOwnershipStatus(p.slug, formatCode);
        if (status.isUpgrade) {
          const pdfPrice = resolveFormatPrice(p, 'PDF');
          const upgradeOffset = Math.min(pdfPrice, unitPrice);
          unitPrice = Math.max(0, unitPrice - upgradeOffset);
        }
        return {
          product: p,
          formatCode,
          quantity: 1,
          price: unitPrice,
        };
      })
    );

    if (actionType === 'open_checkout') {
      const comboItems: CartItem[] = unownedProducts.map((p) => {
        const defaultCartItemId = `${p.slug}__${formatCode}`;
        const existingMatch = cartItems.find((it) => it.cartItemId === defaultCartItemId);
        const cartItemId = existingMatch ? existingMatch.cartItemId : defaultCartItemId;
        let unitPrice = resolveFormatPrice(p, formatCode);
        const originalPrice = unitPrice;
        let upgradeOffset = 0;
        const status = checkOwnershipStatus(p.slug, formatCode);
        const isUpgrade = status.isUpgrade;
        if (isUpgrade) {
          const pdfPrice = resolveFormatPrice(p, 'PDF');
          upgradeOffset = Math.min(pdfPrice, unitPrice);
          unitPrice = Math.max(0, unitPrice - upgradeOffset);
        }
        return {
          cartItemId,
          productId: p.id,
          slug: p.slug,
          categorySlug: p.category_slug,
          code: p.code,
          title: p.title,
          googleFormProductName: p.google_form_product_name || p.title,
          formatCode,
          unitPrice,
          originalPrice,
          upgradeOffset,
          isUpgrade,
          upgradeFromFormat: isUpgrade ? 'PDF' : undefined,
          quantity: 1,
          selected: true,
          isComboEligible: p.is_combo_eligible,
          comboPackageId: pkg.id,
          comboPackageTitle: pkg.title,
        };
      });
      if (!user) {
        savePendingCheckout(comboItems, 'buy_now');
        openAuthPrompt(comboItems);
        setIsCartOpen(false);
        return;
      }
      setCheckoutItems(comboItems);
      setIsCartOpen(false);
      setIsCheckoutOpen(true);
    } else {
      setIsCartOpen(true);
    }
  };

  const toggleCartItemSelect = (cartItemId: string) => {
    setCartItems((prev) =>
      prev.map((item) =>
        item.cartItemId === cartItemId ? { ...item, selected: !item.selected } : item
      )
    );
  };

  const selectOnlyFormat = (formatCode: UiFormatCode) => {
    setCartItems((prev) =>
      prev.map((item) => ({
        ...item,
        selected: item.formatCode === formatCode,
      }))
    );
  };

  const prevMatchedComboRef = useRef<{ id: string | null; title: string | null; count: number }>({
    id: null,
    title: null,
    count: 0,
  });

  const deselectAllCartItems = (options?: { silent?: boolean }) => {
    if (options?.silent) {
      prevMatchedComboRef.current = { id: null, title: null, count: 0 };
    }
    setCartItems((prev) => prev.map((item) => ({ ...item, selected: false })));
  };

  const bulkChangeSelectedFormats = (targetFormat: 'Word' | 'PDF') => {
    const prev = cartItemsRef.current;
    let changedCount = 0;
    let skippedCount = 0;
    const nextMap = new Map<string, CartItem>();

    for (const item of prev) {
      if (!item.selected) {
        if (!nextMap.has(item.cartItemId)) {
          nextMap.set(item.cartItemId, item);
        }
        continue;
      }

      if (item.formatCode === targetFormat) {
        nextMap.set(item.cartItemId, { ...item, selected: true });
        continue;
      }

      const product = products.find((p) => p.id === item.productId || p.slug === item.slug);
      const hasTargetFormat = product
        ? (product.formats || []).some((f) => f.format_code === targetFormat && f.is_active)
        : true;
      const status = checkOwnershipStatus(item.slug, targetFormat);

      if (!hasTargetFormat || !status.canPurchase) {
        skippedCount++;
        if (!nextMap.has(item.cartItemId)) {
          nextMap.set(item.cartItemId, item);
        }
        continue;
      }

      let newUnitPrice = product ? resolveFormatPrice(product, targetFormat) : item.unitPrice;
      const originalPrice = newUnitPrice;
      let upgradeOffset = 0;
      const isUpgrade = status.isUpgrade;

      if (isUpgrade && product) {
        const pdfPrice = resolveFormatPrice(product, 'PDF');
        upgradeOffset = Math.min(pdfPrice, newUnitPrice);
        newUnitPrice = Math.max(0, newUnitPrice - upgradeOffset);
      }

      const newCartItemId = `${item.slug}__${targetFormat}`;
      const newQty = 1;

      const convertedItem: CartItem = {
        ...item,
        cartItemId: newCartItemId,
        formatCode: targetFormat,
        unitPrice: newUnitPrice,
        originalPrice,
        upgradeOffset,
        isUpgrade,
        upgradeFromFormat: isUpgrade ? 'PDF' : undefined,
        quantity: newQty,
        selected: true,
      };

      nextMap.set(newCartItemId, convertedItem);
      changedCount++;
    }

    setCartMutationNonce((n) => n + 1);
    setCartItems(Array.from(nextMap.values()));

    if (changedCount > 0) {
      showToast(`Đã chuyển ${changedCount} tài liệu sang định dạng ${targetFormat}.`);
    } else if (skippedCount > 0) {
      showToast(`Không thể chuyển một số tài liệu sang định dạng ${targetFormat} do đã sở hữu hoặc không hỗ trợ.`);
    } else {
      showToast(`Các tài liệu đã chọn đều đang ở định dạng ${targetFormat}.`);
    }
  };

  const updateCartItemFormat = (cartItemId: string, newFormatCode: UiFormatCode) => {
    const prev = cartItemsRef.current;
    const item = prev.find((it) => it.cartItemId === cartItemId);
    if (!item || item.formatCode === newFormatCode) return;

    const product = products.find((p) => p.id === item.productId || p.slug === item.slug);
    const status = checkOwnershipStatus(item.slug, newFormatCode);

    if (!status.canPurchase) {
      showToast(status.errorMessage || 'Bạn đã sở hữu tài liệu này trong Tủ sách cá nhân.');
      return;
    }

    let newUnitPrice = product ? resolveFormatPrice(product, newFormatCode) : item.unitPrice;
    const originalPrice = newUnitPrice;
    let upgradeOffset = 0;
    const isUpgrade = status.isUpgrade;

    if (isUpgrade && product) {
      const pdfPrice = resolveFormatPrice(product, 'PDF');
      upgradeOffset = Math.min(pdfPrice, newUnitPrice);
      newUnitPrice = Math.max(0, newUnitPrice - upgradeOffset);
    }

    const newCartItemId = `${item.slug}__${newFormatCode}`;
    const newQty = newFormatCode === 'Flashcard' ? item.quantity : 1;

    const existingOtherIndex = prev.findIndex(
      (it) => it.cartItemId === newCartItemId && it.cartItemId !== cartItemId
    );

    const nextItems: CartItem[] =
      existingOtherIndex >= 0
        ? prev
            .filter((it) => it.cartItemId !== cartItemId)
            .map((it) =>
              it.cartItemId === newCartItemId
                ? {
                    ...it,
                    quantity: newFormatCode === 'Flashcard' ? it.quantity + newQty : 1,
                    unitPrice: newUnitPrice,
                    originalPrice,
                    upgradeOffset,
                    isUpgrade,
                    upgradeFromFormat: isUpgrade ? 'PDF' : undefined,
                    selected: true,
                  }
                : it
            )
        : prev.map((it) =>
            it.cartItemId === cartItemId
              ? {
                  ...it,
                  cartItemId: newCartItemId,
                  formatCode: newFormatCode,
                  unitPrice: newUnitPrice,
                  originalPrice,
                  upgradeOffset,
                  isUpgrade,
                  upgradeFromFormat: isUpgrade ? 'PDF' : undefined,
                  quantity: newQty,
                  selected: true,
                }
              : it
          );

    setCartMutationNonce((n) => n + 1);
    setCartItems(nextItems);

    if (isUpgrade) {
      showToast(`Đã chuyển sang bản Nâng cấp Word (Chỉ bù ${formatVnd(newUnitPrice)}).`);
    } else {
      showToast(`Đã đổi định dạng sang ${newFormatCode} (${formatVnd(newUnitPrice)}).`);
    }
  };

  const updateCartItemQty = (cartItemId: string, delta: number) => {
    const prev = cartItemsRef.current;
    const target = prev.find((it) => it.cartItemId === cartItemId);
    if (target && target.formatCode !== 'Flashcard' && delta > 0) {
      showToast(`Định dạng ${target.formatCode} chỉ cho phép đặt số lượng 1 mỗi đơn.`);
      return;
    }
    if (target) {
      setCartMutationNonce((n) => n + 1);
    }
    setCartItems(
      prev.map((item) =>
        item.cartItemId === cartItemId
          ? { ...item, quantity: Math.max(1, item.quantity + delta) }
          : item
      )
    );
  };

  const removeCartItem = (cartItemId: string) => {
    setCartMutationNonce((n) => n + 1);
    setCartItems((prev) => prev.filter((item) => item.cartItemId !== cartItemId));
  };

  const clearSelectedCartItems = (explicitItems?: CartItem[]) => {
    const sourceItems = explicitItems && explicitItems.length > 0 ? explicitItems : checkoutItems;
    const checkoutIds = new Set(sourceItems.map((it) => it.cartItemId));
    setCartItems((prev) =>
      prev.filter((item) =>
        checkoutIds.size > 0 ? !checkoutIds.has(item.cartItemId) : !item.selected
      )
    );
    setCheckoutItems([]);
  };

  const clearCart = async () => {
    setCartMutationNonce((n) => n + 1);
    setCartItems([]);
    setKeptOwnedOptionalByCombo({});
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(CART_STORAGE_KEY);
        localStorage.removeItem(OLD_CART_STORAGE_KEY);
        sessionStorage.removeItem('ht_kept_owned_combo_optional');
      } catch {}
    }
    if (user) {
      try {
        await apiClient.clearUserCart();
        lastSyncedHashRef.current = computeCartHash([]);
      } catch (err) {
        console.error('[StoreContext] Error clearing cart on server:', err);
      }
    }
  };

  const selectedCartItems = useMemo(
    () => cartItems.filter((item) => item.selected),
    [cartItems]
  );

  const selectedFormats = useMemo(
    () => Array.from(new Set(selectedCartItems.map((item) => item.formatCode))),
    [selectedCartItems]
  );

  const hasFormatConflict = selectedFormats.length > 1;

  const activeFormat: UiFormatCode = selectedFormats[0] || 'Word';

  const comboEvaluation = useMemo(() => {
    if (hasFormatConflict || selectedCartItems.length === 0) {
      return comboPricingEngine.createFallbackCartEvaluation(selectedCartItems, products, userLibrary);
    }
    return comboPricingEngine.evaluateBestComboForCart({
      selectedCartItems,
      activeFormat,
      allComboPackages: comboPackages,
      comboRules,
      allProducts: products,
      userLibrary,
      keptOwnedOptionalByCombo,
    });
  }, [
    selectedCartItems,
    hasFormatConflict,
    activeFormat,
    comboPackages,
    comboRules,
    products,
    userLibrary,
    keptOwnedOptionalByCombo,
  ]);

  // Quy tắc: Trừ định dạng Flashcard và gói Combo THPT trọn gói,
  // đơn hàng tài liệu số chỉ được phép đặt duy nhất 1 sản phẩm với số lượng 1
  const hasMultipleProductsConflict = useMemo(() => {
    const selectedNonFlashcard = selectedCartItems.filter((it) => it.formatCode !== 'Flashcard');
    if (selectedNonFlashcard.some((it) => Number(it.quantity || 1) !== 1)) {
      return true;
    }
    if (selectedNonFlashcard.length > 1) {
      const isValidCompleteCombo = Boolean(
        comboEvaluation.matchedCombo && !comboEvaluation.hasExtraItems
      );
      if (!isValidCompleteCombo) {
        return true;
      }
    }
    return false;
  }, [selectedCartItems, comboEvaluation.matchedCombo, comboEvaluation.hasExtraItems]);

  useEffect(() => {
    const prev = prevMatchedComboRef.current;
    const newCombo = comboEvaluation.matchedCombo;
    const notice = comboPricingEngine.detectComboTransitionNotice({
      prevComboId: prev.id,
      prevComboTitle: prev.title,
      prevComboProductCount: prev.count,
      newEvaluation: comboEvaluation,
    });
    if (notice) {
      showToastRef.current(notice);
    }
    prevMatchedComboRef.current = {
      id: newCombo ? newCombo.packageId : null,
      title: newCombo ? newCombo.title : null,
      count: newCombo ? newCombo.matchedProductIds.length : 0,
    };
  }, [comboEvaluation.matchedCombo?.packageId]);

  const subtotalAmount = comboEvaluation.originalSubtotal;
  const discountPercent = comboEvaluation.discountPercent;
  const discountAmount = comboEvaluation.cartComboSavingsAmount;
  const totalAmount = comboEvaluation.finalPayableAmount;

  return {
    cartItems,
    selectedCartItems,
    selectedFormats,
    hasFormatConflict,
    hasMultipleProductsConflict,
    comboEvaluation,
    keptOwnedOptionalByCombo,
    subtotalAmount,
    discountPercent,
    discountAmount,
    totalAmount,
    checkOwnershipStatus,
    addToCart,
    addComboToCart,
    buyNow,
    toggleCartItemSelect,
    selectOnlyFormat,
    deselectAllCartItems,
    bulkChangeSelectedFormats,
    updateCartItemQty,
    updateCartItemFormat,
    removeCartItem,
    clearSelectedCartItems,
    clearCart,
    cartMutationNonce,
    checkoutItems,
    setCheckoutItems,
  };
}
