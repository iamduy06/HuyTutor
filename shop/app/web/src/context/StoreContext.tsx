import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { cartSerialization } from './cartSerialization';
import {
  CartItem,
  CategoryItem,
  ComboPackageItem,
  ComboRule,
  CustomPageItem,
  FlashcardPurchaseRequest,
  MenuItem,
  Product,
  SiteConfigs,
  UiFormatCode,
} from '../types';
import { ComboCartEvaluation } from '../domain/pricing/comboPricingEngine';
import { getClientErrorMessage } from '../utils/errorHandler';
import { useCatalogState } from './useCatalogState';
import { useCartOperations } from './useCartOperations';

export interface StoreContextValue {
  isLoading: boolean;
  apiError: string | null;
  menus: MenuItem[];
  categories: CategoryItem[];
  comboRules: ComboRule[];
  products: Product[];
  utilityPages: CustomPageItem[];
  adminUtilityPages: CustomPageItem[];
  siteConfigs: SiteConfigs;
  updateSiteConfig: (key: string, value: any) => Promise<void>;
  refreshUtilityPages: () => Promise<CustomPageItem[]>;
  refreshAdminUtilityPages: () => Promise<CustomPageItem[]>;
  createUtilityPage: (payload: Partial<CustomPageItem>) => Promise<CustomPageItem>;
  updateUtilityPage: (id: string, payload: Partial<CustomPageItem>) => Promise<CustomPageItem>;
  deleteUtilityPage: (id: string) => Promise<void>;
  refreshCatalog: () => Promise<void>;

  // Cart & Single-Format Rule
  cartItems: CartItem[];
  selectedCartItems: CartItem[];
  selectedFormats: UiFormatCode[];
  hasFormatConflict: boolean;
  hasMultipleProductsConflict: boolean;
  comboEvaluation: ComboCartEvaluation;
  keptOwnedOptionalByCombo: Record<string, string[]>;
  subtotalAmount: number;
  discountPercent: number;
  discountAmount: number;
  totalAmount: number;
  checkOwnershipStatus: (
    slug: string,
    formatCode: UiFormatCode
  ) => {
    canPurchase: boolean;
    isUpgrade: boolean;
    errorMessage?: string;
    warningMessage?: string;
  };
  addToCart: (product: Product, formatCode: UiFormatCode, quantity?: number) => void;
  addComboToCart: (
    pkg: ComboPackageItem,
    formatCode: UiFormatCode,
    actionType?: 'open_checkout' | 'add_to_cart',
    selection?: {
      selectedProductIds?: string[];
      keptOwnedOptionalIds?: string[];
    }
  ) => void;
  buyNow: (product: Product, formatCode: UiFormatCode, quantity?: number) => void;
  toggleCartItemSelect: (cartItemId: string) => void;
  selectOnlyFormat: (formatCode: UiFormatCode) => void;
  deselectAllCartItems: (options?: { silent?: boolean }) => void;
  bulkChangeSelectedFormats: (targetFormat: 'Word' | 'PDF') => void;
  updateCartItemQty: (cartItemId: string, delta: number) => void;
  updateCartItemFormat: (cartItemId: string, newFormatCode: UiFormatCode) => void;
  removeCartItem: (cartItemId: string) => void;
  clearSelectedCartItems: (explicitItems?: CartItem[]) => void;
  clearCart: () => Promise<void>;
  cartMutationNonce: number;
  checkoutItems: CartItem[];
  setCheckoutItems: (items: CartItem[]) => void;
  flashcardPurchaseRequest: FlashcardPurchaseRequest | null;
  setFlashcardPurchaseRequest: (req: FlashcardPurchaseRequest | null) => void;
  openFlashcardCheckout: (req: FlashcardPurchaseRequest) => void;

  // Modals & Drawers
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  isSearchOpen: boolean;
  setIsSearchOpen: (open: boolean) => void;
  isCheckoutOpen: boolean;
  setIsCheckoutOpen: (open: boolean) => void;
  sampleModalProduct: Product | null;
  setSampleModalProduct: (product: Product | null) => void;
  formatModalProduct: Product | null;
  formatModalInitialFormat?: UiFormatCode;
  formatModalDefaultAction: 'add_to_cart' | 'buy_now';
  openFormatModal: (
    product: Product,
    defaultAction?: 'add_to_cart' | 'buy_now',
    initialFormat?: UiFormatCode
  ) => void;
  closeFormatModal: () => void;

  // Combo Format Modal
  comboModalPackage: ComboPackageItem | null;
  comboModalAction: 'add_to_cart' | 'buy_now';
  comboModalInitialFormat?: UiFormatCode;
  openComboFormatModal: (
    pkg: ComboPackageItem,
    action?: 'add_to_cart' | 'buy_now',
    initialFormat?: UiFormatCode
  ) => void;
  closeComboFormatModal: () => void;
  toastMessage: string | null;
  showToast: (msg: string) => void;

  // Checkout Auth Guard
  isAuthPromptOpen: boolean;
  setIsAuthPromptOpen: (open: boolean) => void;
  pendingCheckoutItems: CartItem[];
  openAuthPrompt: (items: CartItem[]) => void;
  closeAuthPrompt: () => void;
  savePendingCheckout: (items: CartItem[], source?: 'cart' | 'buy_now') => void;
  restorePendingCheckout: () => CartItem[] | null;
}

const StoreContext = createContext<StoreContextValue | undefined>(undefined);
const PENDING_CHECKOUT_KEY = 'ht_pending_checkout';

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isItemInLibrary, userLibrary, user, isLibraryLoaded } = useAuth();
  const catalog = useCatalogState();

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [sampleModalProduct, setSampleModalProduct] = useState<Product | null>(null);
  const [formatModalProduct, setFormatModalProduct] = useState<Product | null>(null);
  const [formatModalInitialFormat, setFormatModalInitialFormat] = useState<UiFormatCode | undefined>(
    undefined
  );
  const [formatModalDefaultAction, setFormatModalDefaultAction] = useState<'add_to_cart' | 'buy_now'>(
    'add_to_cart'
  );

  const openFormatModal = (
    product: Product,
    defaultAction: 'add_to_cart' | 'buy_now' = 'add_to_cart',
    initialFormat?: UiFormatCode
  ) => {
    setFormatModalProduct(product);
    setFormatModalDefaultAction(defaultAction);
    setFormatModalInitialFormat(initialFormat);
  };

  const closeFormatModal = () => {
    setFormatModalProduct(null);
    setFormatModalInitialFormat(undefined);
  };

  // Combo Format Modal State
  const [comboModalPackage, setComboModalPackage] = useState<ComboPackageItem | null>(null);
  const [comboModalAction, setComboModalAction] = useState<'add_to_cart' | 'buy_now'>('buy_now');
  const [comboModalInitialFormat, setComboModalInitialFormat] = useState<UiFormatCode | undefined>(
    undefined
  );

  const openComboFormatModal = (
    pkg: ComboPackageItem,
    action: 'add_to_cart' | 'buy_now' = 'buy_now',
    initialFormat?: UiFormatCode
  ) => {
    setComboModalPackage(pkg);
    setComboModalAction(action);
    setComboModalInitialFormat(initialFormat);
  };

  const closeComboFormatModal = () => {
    setComboModalPackage(null);
    setComboModalInitialFormat(undefined);
  };

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    const isTechnical =
      /supabase|pgrst|postgres|database|syntax|column|relation|table|uuid|stack|jwt|token|bearer|crypto|sha3|sha256|500|502|503|504|econnrefused|failed to fetch|networkerror|internal server/i.test(
        msg
      );
    const isAdmin =
      typeof window !== 'undefined' && window.location.pathname.startsWith('/admin');

    const displayMsg =
      !isAdmin && isTechnical
        ? getClientErrorMessage(
            msg,
            'Đã có lỗi xảy ra. Vui lòng thử lại sau hoặc liên hệ bộ phận hỗ trợ.',
            false
          )
        : msg;

    setToastMessage(displayMsg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === displayMsg ? null : prev));
    }, 3200);
  };

  // Checkout Auth Guard State & Helpers
  const [isAuthPromptOpen, setIsAuthPromptOpen] = useState(false);
  const [pendingCheckoutItems, setPendingCheckoutItems] = useState<CartItem[]>([]);
  const [flashcardPurchaseRequest, setFlashcardPurchaseRequest] =
    useState<FlashcardPurchaseRequest | null>(null);
  const hasResumedPendingRef = useRef(false);

  const savePendingCheckout = (
    items: CartItem[],
    source: 'cart' | 'buy_now' | 'flashcard' = 'cart',
    fcReq?: FlashcardPurchaseRequest | null
  ) => {
    if (typeof window === 'undefined') return;
    try {
      const payload = {
        items,
        source,
        flashcardPurchaseRequest: fcReq || null,
        savedAt: Date.now(),
      };
      sessionStorage.setItem(PENDING_CHECKOUT_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
  };

  const restorePendingCheckout = (): CartItem[] | null => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = sessionStorage.getItem(PENDING_CHECKOUT_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
      if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
        return parsed.items as CartItem[];
      }
      return null;
    } catch {
      sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
      return null;
    }
  };

  const openAuthPrompt = (items: CartItem[]) => {
    setPendingCheckoutItems(items);
    setIsAuthPromptOpen(true);
  };

  const closeAuthPrompt = () => {
    setIsAuthPromptOpen(false);
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
    }
  };

  const cartOps = useCartOperations({
    products: catalog.products,
    comboRules: catalog.comboRules,
    comboPackages: catalog.comboPackages,
    user,
    userLibrary,
    isLibraryLoaded,
    isItemInLibrary,
    showToast,
    setIsCartOpen,
    setIsCheckoutOpen,
    openAuthPrompt,
    savePendingCheckout,
  });

  const openFlashcardCheckout = (req: FlashcardPurchaseRequest) => {
    const syntheticItem: CartItem = {
      cartItemId: `fc__${req.transactionType}__${req.durationMonths || 0}__${req.accountCount || 1}`,
      productId: `fc-${req.transactionType}`,
      slug: 'flashcard',
      categorySlug: 'flashcard',
      code: 'FC',
      title: req.quote.packageLabel,
      googleFormProductName: req.quote.googleFormProductName,
      formatCode: 'Flashcard',
      unitPrice: req.quote.finalAmount,
      quantity: Math.max(1, req.quote.accountCount || 1),
      selected: true,
      isComboEligible: false,
      originalPrice: req.quote.grossAmount,
      upgradeOffset: req.quote.offsetAmount,
    };

    if (!user) {
      setPendingCheckoutItems([syntheticItem]);
      savePendingCheckout([syntheticItem], 'flashcard', req);
      setIsAuthPromptOpen(true);
      return;
    }

    setFlashcardPurchaseRequest(req);
    cartOps.setCheckoutItems([syntheticItem]);
    setIsCheckoutOpen(true);
  };

  // Auto-resume checkout when authenticated and library + catalog are ready
  useEffect(() => {
    if (!user) {
      hasResumedPendingRef.current = false;
      return;
    }
    setIsAuthPromptOpen(false);
    setPendingCheckoutItems([]);
    if (!isLibraryLoaded || !catalog.hasInitialHydrated) {
      return;
    }
    if (!hasResumedPendingRef.current) {
      if (typeof window === 'undefined') return;
      try {
        const raw = sessionStorage.getItem(PENDING_CHECKOUT_KEY);
        if (raw) {
          hasResumedPendingRef.current = true;
          const parsed = JSON.parse(raw);
          sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
          const items: CartItem[] = Array.isArray(parsed?.items) ? parsed.items : [];
          if (parsed?.flashcardPurchaseRequest) {
            setFlashcardPurchaseRequest(parsed.flashcardPurchaseRequest);
          }
          if (items.length > 0) {
            const resumedItems =
              !parsed?.flashcardPurchaseRequest && catalog.products.length > 0
                ? cartSerialization.hydrateCompactCart(
                    cartSerialization.compactCart(items),
                    catalog.products,
                    isItemInLibrary,
                    catalog.comboPackages
                  )
                : items;
            cartOps.setCheckoutItems(resumedItems);
            setIsCheckoutOpen(true);
            showToast('Đã khôi phục đơn hàng, bạn có thể tiếp tục thanh toán.');
          }
        }
      } catch {
        sessionStorage.removeItem(PENDING_CHECKOUT_KEY);
      }
    }
  }, [user, isLibraryLoaded, catalog.hasInitialHydrated, catalog.products, catalog.comboPackages]);

  // Phím tắt Ctrl+K mở tìm kiếm
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <StoreContext.Provider
      value={{
        isLoading: catalog.isLoading,
        apiError: catalog.apiError,
        menus: catalog.menus,
        categories: catalog.categories,
        comboRules: catalog.comboRules,
        products: catalog.products,
        utilityPages: catalog.utilityPages,
        adminUtilityPages: catalog.adminUtilityPages,
        siteConfigs: catalog.siteConfigs,
        updateSiteConfig: catalog.updateSiteConfig,
        refreshUtilityPages: catalog.refreshUtilityPages,
        refreshAdminUtilityPages: catalog.refreshAdminUtilityPages,
        createUtilityPage: catalog.createUtilityPage,
        updateUtilityPage: catalog.updateUtilityPage,
        deleteUtilityPage: catalog.deleteUtilityPage,
        refreshCatalog: catalog.refreshCatalog,
        cartItems: cartOps.cartItems,
        selectedCartItems: cartOps.selectedCartItems,
        selectedFormats: cartOps.selectedFormats,
        hasFormatConflict: cartOps.hasFormatConflict,
        hasMultipleProductsConflict: cartOps.hasMultipleProductsConflict,
        comboEvaluation: cartOps.comboEvaluation,
        keptOwnedOptionalByCombo: cartOps.keptOwnedOptionalByCombo,
        subtotalAmount: cartOps.subtotalAmount,
        discountPercent: cartOps.discountPercent,
        discountAmount: cartOps.discountAmount,
        totalAmount: cartOps.totalAmount,
        checkOwnershipStatus: cartOps.checkOwnershipStatus,
        addToCart: cartOps.addToCart,
        addComboToCart: cartOps.addComboToCart,
        buyNow: cartOps.buyNow,
        toggleCartItemSelect: cartOps.toggleCartItemSelect,
        selectOnlyFormat: cartOps.selectOnlyFormat,
        deselectAllCartItems: cartOps.deselectAllCartItems,
        bulkChangeSelectedFormats: cartOps.bulkChangeSelectedFormats,
        updateCartItemQty: cartOps.updateCartItemQty,
        updateCartItemFormat: cartOps.updateCartItemFormat,
        removeCartItem: cartOps.removeCartItem,
        clearSelectedCartItems: cartOps.clearSelectedCartItems,
        clearCart: cartOps.clearCart,
        cartMutationNonce: cartOps.cartMutationNonce,
        checkoutItems: cartOps.checkoutItems,
        setCheckoutItems: cartOps.setCheckoutItems,
        flashcardPurchaseRequest,
        setFlashcardPurchaseRequest,
        openFlashcardCheckout,
        isCartOpen,
        setIsCartOpen,
        isSearchOpen,
        setIsSearchOpen,
        isCheckoutOpen,
        setIsCheckoutOpen,
        sampleModalProduct,
        setSampleModalProduct,
        formatModalProduct,
        formatModalInitialFormat,
        formatModalDefaultAction,
        openFormatModal,
        closeFormatModal,
        comboModalPackage,
        comboModalAction,
        comboModalInitialFormat,
        openComboFormatModal,
        closeComboFormatModal,
        toastMessage,
        showToast,
        isAuthPromptOpen,
        setIsAuthPromptOpen,
        pendingCheckoutItems,
        openAuthPrompt,
        closeAuthPrompt,
        savePendingCheckout,
        restorePendingCheckout,
      }}
    >
      <React.Fragment key={catalog.hasInitialHydrated ? 'hydrated' : 'loading'}>
        {children}
      </React.Fragment>
    </StoreContext.Provider>
  );
};

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return ctx;
}
