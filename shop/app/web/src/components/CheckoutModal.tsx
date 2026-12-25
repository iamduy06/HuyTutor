import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiClient } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { NumericInput } from './NumericInput';
import { getClientErrorMessage, sanitizeClientRejectionReason } from '../utils/errorHandler';
import { trackBeginCheckout, trackPurchase } from '../utils/analytics';
import {
  createFallbackCartEvaluation,
  evaluateBestComboForCart,
} from '../utils/comboPricingEngine';
import { buildCheckoutSignature } from '../utils/checkoutSession';
import {
  CartItem,
  ComboPackageItem,
  ComboPackagesBlockConfig,
  CUSTOMER_GROUP_OPTIONS,
  CustomerGroupType,
  formatVnd,
  OrderRecord,
  PaymentInstruction,
  UiFormatCode,
} from '../types';

export const CheckoutModal: React.FC = () => {
  const { user, isItemInLibrary, userLibrary } = useAuth();
  const {
    isCheckoutOpen,
    setIsCheckoutOpen,
    selectedCartItems,
    selectedFormats,
    clearSelectedCartItems,
    deselectAllCartItems,
    checkoutItems,
    setCheckoutItems,
    flashcardPurchaseRequest,
    setFlashcardPurchaseRequest,
    siteConfigs,
    comboRules,
    products,
    keptOwnedOptionalByCombo,
    cartMutationNonce,
    showToast,
    openAuthPrompt,
    savePendingCheckout,
  } = useStore();

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerEmailConfirm, setCustomerEmailConfirm] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerGroup, setCustomerGroup] = useState<CustomerGroupType | ''>('');
  const [needInvoice, setNeedInvoice] = useState(false);
  const [invoiceTaxOrCccd, setInvoiceTaxOrCccd] = useState('');
  const [invoiceAddress, setInvoiceAddress] = useState('');
  const [flashcardQtyOverride, setFlashcardQtyOverride] = useState<{
    baseSignature: string;
    quantity: number;
  } | null>(null);
  const isVatInvoiceEnabled = Boolean(siteConfigs?.checkout_config?.enable_vat_invoice);
  const [consentOrderProcessing, setConsentOrderProcessing] = useState(false);
  const [consentMarketingEmails, setConsentMarketingEmails] = useState(false);

  // Fallback guard: if checkout opens and user is null, close and show prompt modal
  useEffect(() => {
    if (isCheckoutOpen && !user) {
      setIsCheckoutOpen(false);
      const itemsToPrompt = checkoutItems.length > 0 ? checkoutItems : selectedCartItems;
      if (itemsToPrompt.length > 0) {
        savePendingCheckout(itemsToPrompt, 'cart');
        openAuthPrompt(itemsToPrompt);
      }
    }
  }, [isCheckoutOpen, user, checkoutItems, selectedCartItems, setIsCheckoutOpen, savePendingCheckout, openAuthPrompt]);

  // Strict conditional autofill: CHỈ tự động điền các trường ĐÃ CÓ thông tin trong tài khoản
  useEffect(() => {
    if (user && isCheckoutOpen) {
      // 1. Họ và tên: Chỉ điền nếu fullName có dữ liệu thực tế
      if (user.fullName && user.fullName.trim()) {
        setCustomerName(user.fullName.trim());
      } else {
        setCustomerName('');
      }

      // 2. Email: Chỉ điền nếu email có dữ liệu thực tế
      if (user.email && user.email.trim()) {
        const cleanEmail = user.email.trim().toLowerCase();
        setCustomerEmail(cleanEmail);
        setCustomerEmailConfirm(cleanEmail);
      } else {
        setCustomerEmail('');
        setCustomerEmailConfirm('');
      }

      // 3. Số điện thoại: Chỉ điền nếu phone có dữ liệu thực tế
      if (user.phone && user.phone.trim()) {
        setCustomerPhone(user.phone.trim());
      } else {
        setCustomerPhone('');
      }

      // 4. Nhóm khách hàng: Chỉ điền nếu customerGroup có dữ liệu hợp lệ trong CUSTOMER_GROUP_OPTIONS
      if (
        user.customerGroup &&
        (CUSTOMER_GROUP_OPTIONS as readonly string[]).includes(user.customerGroup)
      ) {
        setCustomerGroup(user.customerGroup as CustomerGroupType);
      } else {
        setCustomerGroup('');
      }

      // 5. Thông tin xuất hóa đơn VAT: Chỉ điền nếu user đã từng lưu thông tin mặc định
      if (user.defaultTaxCccd && user.defaultTaxCccd.trim()) {
        setInvoiceTaxOrCccd(user.defaultTaxCccd.trim());
      } else {
        setInvoiceTaxOrCccd('');
      }
      if (user.defaultInvoiceAddress && user.defaultInvoiceAddress.trim()) {
        setInvoiceAddress(user.defaultInvoiceAddress.trim());
      } else {
        setInvoiceAddress('');
      }
    }
  }, [user, isCheckoutOpen]);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [createdOrder, setCreatedOrder] = useState<OrderRecord | null>(null);
  const [paymentInfo, setPaymentInfo] = useState<PaymentInstruction | null>(null);
  const [pendingOrderSignature, setPendingOrderSignature] = useState<string | null>(null);
  const [pendingOrderCartNonce, setPendingOrderCartNonce] = useState<number | null>(null);
  const [pendingOrderItems, setPendingOrderItems] = useState<CartItem[]>([]);
  const [verifyingPayment, setVerifyingPayment] = useState(false);

  const orderSessionVersionRef = useRef<number>(0);
  const activeOrderCodeRef = useRef<string | null>(null);

  const resetOrderState = () => {
    orderSessionVersionRef.current += 1;
    activeOrderCodeRef.current = null;
    setCreatedOrder(null);
    setPaymentInfo(null);
    setPendingOrderSignature(null);
    setPendingOrderCartNonce(null);
    setPendingOrderItems([]);
    setFormError(null);
    setVerifyingPayment(false);
  };

  const effectiveCheckoutItems = useMemo(() => {
    if (checkoutItems.length > 0) return checkoutItems;
    return selectedCartItems;
  }, [checkoutItems, selectedCartItems]);

  const isFlashcardPackageMode = Boolean(flashcardPurchaseRequest);
  const activeFormat: UiFormatCode = useMemo(() => {
    if (isFlashcardPackageMode) return 'Flashcard';
    if (effectiveCheckoutItems.length > 0) {
      return effectiveCheckoutItems[0].formatCode;
    }
    return selectedFormats[0] || 'Word';
  }, [isFlashcardPackageMode, effectiveCheckoutItems, selectedFormats]);

  const baseCheckoutSignature = useMemo(
    () => buildCheckoutSignature(effectiveCheckoutItems, user?.id),
    [effectiveCheckoutItems, user?.id]
  );

  const initialFlashcardQty = Math.max(1, Number(effectiveCheckoutItems[0]?.quantity) || 1);
  const flashcardQuantity =
    isCheckoutOpen &&
    flashcardQtyOverride &&
    flashcardQtyOverride.baseSignature === baseCheckoutSignature
      ? flashcardQtyOverride.quantity
      : initialFlashcardQty;

  const effectiveCheckoutItemsWithQty = useMemo(() => {
    if (activeFormat === 'Flashcard') {
      const qty = Math.max(1, flashcardQuantity);
      return effectiveCheckoutItems.map((it) => ({ ...it, quantity: qty }));
    }
    return effectiveCheckoutItems;
  }, [effectiveCheckoutItems, activeFormat, flashcardQuantity]);

  const currentCheckoutSignature = useMemo(
    () => buildCheckoutSignature(effectiveCheckoutItemsWithQty, user?.id),
    [effectiveCheckoutItemsWithQty, user?.id]
  );

  // Synchronous render guard so stale unpaid orders never flicker for even 1 frame
  const isOrderValidForCurrentSession = useMemo(() => {
    if (!createdOrder) return true;
    if (!user) return false;
    if (createdOrder.user_id && createdOrder.user_id !== user.id) return false;
    if (createdOrder.payment_status === 'paid' || createdOrder.payment_status === 'rejected' || createdOrder.payment_status === 'awaiting_quote') return true;
    if (!isCheckoutOpen) return true;
    return (
      Boolean(currentCheckoutSignature) &&
      pendingOrderSignature === currentCheckoutSignature &&
      pendingOrderCartNonce === cartMutationNonce
    );
  }, [
    createdOrder,
    user,
    isCheckoutOpen,
    currentCheckoutSignature,
    pendingOrderSignature,
    pendingOrderCartNonce,
    cartMutationNonce,
  ]);

  const activeOrder = isOrderValidForCurrentSession ? createdOrder : null;
  const activePaymentInfo = isOrderValidForCurrentSession ? paymentInfo : null;
  activeOrderCodeRef.current = activeOrder?.order_code || null;

  // Reset unpaid/paid order state on logout, user switch, closed paid order, or invalidated session
  useEffect(() => {
    if (!user) {
      if (createdOrder || paymentInfo || pendingOrderSignature) {
        resetOrderState();
      }
      return;
    }

    if (
      !isCheckoutOpen &&
      (createdOrder?.payment_status === 'paid' || createdOrder?.payment_status === 'rejected')
    ) {
      resetOrderState();
      return;
    }

    if (isCheckoutOpen && createdOrder && !isOrderValidForCurrentSession) {
      resetOrderState();
      setNeedInvoice(false);
      setConsentOrderProcessing(false);
      setFlashcardQtyOverride(null);
    }
  }, [
    user?.id,
    isCheckoutOpen,
    createdOrder,
    paymentInfo,
    pendingOrderSignature,
    isOrderValidForCurrentSession,
  ]);

  // Clear local Flashcard quantity override whenever modal closes so reopening syncs cleanly from incoming items
  useEffect(() => {
    if (!isCheckoutOpen) {
      setFlashcardQtyOverride(null);
    }
  }, [isCheckoutOpen]);

  const clearSelectedCartItemsRef = useRef(clearSelectedCartItems);
  clearSelectedCartItemsRef.current = clearSelectedCartItems;

  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  const pendingOrderItemsRef = useRef(pendingOrderItems);
  pendingOrderItemsRef.current = pendingOrderItems;

  const activeOrderCode = activeOrder?.order_code;
  const activeOrderViewToken = activeOrder?.view_token;
  const activeOrderPaymentStatus = activeOrder?.payment_status;

  // Tự động kiểm tra trạng thái đơn hàng định kỳ khi modal đang mở ở màn hình thanh toán
  useEffect(() => {
    if (
      !isCheckoutOpen ||
      !activeOrderCode ||
      activeOrderPaymentStatus === 'paid' ||
      activeOrderPaymentStatus === 'rejected' ||
      activeOrderPaymentStatus === 'awaiting_quote'
    ) {
      return;
    }

    let isCancelled = false;
    const capturedVersion = orderSessionVersionRef.current;

    const pollStatus = async () => {
      try {
        const res = await apiClient.getOrderStatus(activeOrderCode, activeOrderViewToken);
        if (
          isCancelled ||
          orderSessionVersionRef.current !== capturedVersion ||
          activeOrderCodeRef.current !== activeOrderCode
        ) {
          return;
        }
        if (res.order.order_code === activeOrderCode && res.order.payment_status === 'paid') {
          setCreatedOrder(res.order);
          clearSelectedCartItemsRef.current(pendingOrderItemsRef.current);
          showToastRef.current(`Thanh toán đơn hàng ${activeOrderCode} thành công!`);
        } else if (
          res.order.order_code === activeOrderCode &&
          res.order.payment_status === 'rejected'
        ) {
          setCreatedOrder(res.order);
          showToastRef.current(
            `Đơn hàng ${activeOrderCode} đã bị từ chối. Vui lòng kiểm tra lý do.`
          );
        }
      } catch {
        // silent polling
      }
    };

    pollStatus();
    const interval = setInterval(pollStatus, 4000);

    return () => {
      isCancelled = true;
      clearInterval(interval);
    };
  }, [isCheckoutOpen, activeOrderCode, activeOrderViewToken, activeOrderPaymentStatus]);

  const comboPackages = useMemo(() => {
    const blocks = siteConfigs?.combo_page_blocks || [];
    const pkgBlock = blocks.find((b: any) => b.type === 'combo_packages');
    const cfg = pkgBlock?.config as ComboPackagesBlockConfig | undefined;
    return (cfg?.packages || []) as ComboPackageItem[];
  }, [siteConfigs?.combo_page_blocks]);

  const hasCheckoutFormatConflict = useMemo(
    () => new Set(effectiveCheckoutItemsWithQty.map((it) => it.formatCode)).size > 1,
    [effectiveCheckoutItemsWithQty]
  );

  const checkoutEvaluation = useMemo(() => {
    if (hasCheckoutFormatConflict || effectiveCheckoutItemsWithQty.length === 0) {
      return createFallbackCartEvaluation(effectiveCheckoutItemsWithQty, products, userLibrary);
    }
    return evaluateBestComboForCart({
      selectedCartItems: effectiveCheckoutItemsWithQty,
      activeFormat,
      allComboPackages: comboPackages,
      comboRules,
      allProducts: products,
      userLibrary,
      keptOwnedOptionalByCombo,
    });
  }, [
    hasCheckoutFormatConflict,
    effectiveCheckoutItemsWithQty,
    activeFormat,
    comboPackages,
    comboRules,
    products,
    userLibrary,
    keptOwnedOptionalByCombo,
  ]);

  const displaySubtotal = isFlashcardPackageMode && flashcardPurchaseRequest
    ? flashcardPurchaseRequest.quote.grossAmount
    : checkoutEvaluation.originalSubtotal;
  const displayTotal = isFlashcardPackageMode && flashcardPurchaseRequest
    ? flashcardPurchaseRequest.quote.finalAmount
    : checkoutEvaluation.finalPayableAmount;
  const checkoutUpgradeOffset = useMemo(
    () =>
      Object.values(checkoutEvaluation.itemBreakdowns).reduce(
        (sum, b) => sum + b.upgradeOffsetAmount,
        0
      ),
    [checkoutEvaluation.itemBreakdowns]
  );

  const hasTrackedBeginCheckoutRef = useRef<boolean>(false);
  const hasTrackedPurchaseRef = useRef<string | null>(null);

  // Theo dõi sự kiện bắt đầu thanh toán (begin_checkout)
  useEffect(() => {
    if (isCheckoutOpen && !activeOrder && effectiveCheckoutItems.length > 0) {
      if (!hasTrackedBeginCheckoutRef.current) {
        hasTrackedBeginCheckoutRef.current = true;
        trackBeginCheckout(effectiveCheckoutItems, displayTotal);
      }
    } else if (!isCheckoutOpen) {
      hasTrackedBeginCheckoutRef.current = false;
    }
  }, [isCheckoutOpen, activeOrder, effectiveCheckoutItems, displayTotal]);

  // Theo dõi sự kiện đặt mua thành công (purchase)
  useEffect(() => {
    if (createdOrder && createdOrder.payment_status === 'paid') {
      if (hasTrackedPurchaseRef.current !== createdOrder.order_code) {
        hasTrackedPurchaseRef.current = createdOrder.order_code;
        trackPurchase(createdOrder);
      }
    }
  }, [createdOrder?.order_code, createdOrder?.payment_status]);

  const handleClose = () => {
    hasTrackedBeginCheckoutRef.current = false;
    setFlashcardQtyOverride(null);
    setCheckoutItems([]);
    setFlashcardPurchaseRequest(null);
    deselectAllCartItems({ silent: true });
    setIsCheckoutOpen(false);
    setFormError(null);
    setVerifyingPayment(false);
    if (
      createdOrder?.payment_status === 'paid' ||
      createdOrder?.payment_status === 'rejected' ||
      createdOrder?.payment_status === 'awaiting_quote'
    ) {
      resetOrderState();
    }
  };

  const handleCloseRef = useRef(handleClose);
  handleCloseRef.current = handleClose;

  useEffect(() => {
    if (!isCheckoutOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCheckoutOpen]);

  if (!isCheckoutOpen) return null;

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (effectiveCheckoutItems.length === 0) {
      setFormError('Không có sản phẩm nào được chọn để thanh toán.');
      return;
    }

    const checkoutFormats = Array.from(new Set(effectiveCheckoutItems.map((it) => it.formatCode)));
    if (checkoutFormats.length > 1) {
      setFormError(
        'Mỗi đơn hàng chỉ được phép thanh toán cho 1 định dạng duy nhất. Vui lòng quay lại giỏ hàng để chọn đồng nhất định dạng.'
      );
      return;
    }

    const hasMultipleNonFlashcard = effectiveCheckoutItems.some(
      (it) => it.formatCode !== 'Flashcard' && (it.quantity || 1) > 1
    );
    if (hasMultipleNonFlashcard) {
      setFormError(
        'Trừ định dạng Flashcard, mỗi tài liệu chỉ được phép đặt với số lượng 1. Vui lòng điều chỉnh lại giỏ hàng.'
      );
      return;
    }

    if (!isFlashcardPackageMode) {
      const hasOwnedItem = effectiveCheckoutItems.some((it) => {
        if (it.isUpgrade) return false;
        if (!isItemInLibrary) return false;
        if (it.formatCode === 'PDF' && isItemInLibrary(it.slug, 'Word')) return true;
        return isItemInLibrary(it.slug, it.formatCode);
      });
      if (hasOwnedItem) {
        const isWordOwnedPdfRequest = effectiveCheckoutItems.some(
          (it) => it.formatCode === 'PDF' && isItemInLibrary && isItemInLibrary(it.slug, 'Word')
        );
        if (isWordOwnedPdfRequest) {
          setFormError(
            'Bạn đã sở hữu định dạng Word, không cần mua thêm bản PDF vì nội dung chúng là giống nhau.'
          );
        } else {
          setFormError(
            'Đơn hàng có tài liệu bạn đã sở hữu trong Tủ sách cá nhân. Không thể thanh toán lại. Vui lòng quay lại giỏ hàng và bỏ chọn tài liệu đó.'
          );
        }
        return;
      }
    }

    const email1 = customerEmail.trim().toLowerCase();
    const email2 = customerEmailConfirm.trim().toLowerCase();
    const gmailRegex = /^[a-zA-Z0-9._%+-]+@gmail\.com$/i;

    if (!email1 || !gmailRegex.test(email1)) {
      setFormError(
        'Vui lòng nhập đúng định dạng địa chỉ Gmail (@gmail.com) để hệ thống cấp quyền truy cập tài liệu.'
      );
      return;
    }

    if (!email2 || !gmailRegex.test(email2)) {
      setFormError(
        'Vui lòng xác nhận lại Gmail lần 2 đúng định dạng @gmail.com.'
      );
      return;
    }

    if (email1 !== email2) {
      setFormError(
        'Gmail xác nhận lần 2 không khớp với Gmail lần 1. Vui lòng kiểm tra và nhập lại chính xác.'
      );
      return;
    }

    if (!customerGroup || !(CUSTOMER_GROUP_OPTIONS as readonly string[]).includes(customerGroup)) {
      setFormError('Vui lòng chọn mục "Bạn là..." trước khi tiến hành thanh toán.');
      return;
    }

    const effectiveNeedInvoice = isVatInvoiceEnabled && needInvoice;
    if (effectiveNeedInvoice && (!invoiceTaxOrCccd.trim() || !invoiceAddress.trim())) {
      setFormError('Vui lòng nhập đầy đủ MST/CCCD và Địa chỉ khi tích chọn Xuất hóa đơn VAT.');
      return;
    }

    if (!consentOrderProcessing) {
      setFormError('Vui lòng đồng ý để Hộ kinh doanh Huy Crecom xử lý thông tin cho mục đích giao đơn hàng này.');
      return;
    }

    setSubmitting(true);
    try {
      if (isFlashcardPackageMode && flashcardPurchaseRequest) {
        const fcRes = await apiClient.createFlashcardOrder({
          transactionType: flashcardPurchaseRequest.transactionType,
          durationMonths: flashcardPurchaseRequest.durationMonths,
          accountCount: flashcardPurchaseRequest.accountCount,
          groupId: flashcardPurchaseRequest.groupId,
          targetGroupChoice: flashcardPurchaseRequest.targetGroupChoice,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          customerGroup,
          needInvoice: effectiveNeedInvoice,
          invoiceTaxOrCccd: effectiveNeedInvoice ? invoiceTaxOrCccd.trim() : '',
          invoiceAddress: effectiveNeedInvoice ? invoiceAddress.trim() : '',
          consentOrderProcessing: true,
          consentMarketingEmails: Boolean(consentMarketingEmails),
        });

        orderSessionVersionRef.current += 1;
        activeOrderCodeRef.current = fcRes.order.order_code;
        setCreatedOrder(fcRes.order);
        setPaymentInfo(fcRes.paymentInstruction);
        setPendingOrderSignature(currentCheckoutSignature);
        setPendingOrderCartNonce(cartMutationNonce);
        setPendingOrderItems(effectiveCheckoutItemsWithQty);
        showToast(
          fcRes.isManualQuote
            ? `Đã gửi yêu cầu báo giá ${fcRes.order.order_code}.`
            : `Đã tạo đơn hàng ${fcRes.order.order_code}.`
        );
      } else {
        const response = await apiClient.createOrder({
          customerName: customerName.trim(),
          customerEmail: email1,
          customerEmailConfirm: email2,
          customerPhone: customerPhone.trim(),
          customerGroup,
          needInvoice: effectiveNeedInvoice,
          invoiceTaxOrCccd: effectiveNeedInvoice ? invoiceTaxOrCccd.trim() : '',
          invoiceAddress: effectiveNeedInvoice ? invoiceAddress.trim() : '',
          flashcardQuantity: activeFormat === 'Flashcard' ? flashcardQuantity : null,
          paymentMethod: 'sepay',
          consentOrderProcessing: true,
          consentMarketingEmails: Boolean(consentMarketingEmails),
          keptOwnedOptionalByCombo,
          items: effectiveCheckoutItemsWithQty.map((it) => ({
            productId: it.slug,
            productTitle: it.title,
            formatCode: it.formatCode,
            unitPrice: it.unitPrice,
            quantity: it.quantity,
          })),
        });

        orderSessionVersionRef.current += 1;
        activeOrderCodeRef.current = response.order.order_code;
        setCreatedOrder(response.order);
        setPaymentInfo(response.paymentInstruction);
        setPendingOrderSignature(currentCheckoutSignature);
        setPendingOrderCartNonce(cartMutationNonce);
        setPendingOrderItems(effectiveCheckoutItemsWithQty);
        showToast(`Đã tạo đơn hàng ${response.order.order_code}.`);
      }
    } catch (err: any) {
      setFormError(getClientErrorMessage(err, 'Không thể tạo đơn hàng. Vui lòng thử lại sau.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualCheckStatus = async () => {
    if (!activeOrder) return;
    const targetOrderCode = activeOrder.order_code;
    const targetViewToken = activeOrder.view_token;
    const capturedVersion = orderSessionVersionRef.current;
    setVerifyingPayment(true);
    setFormError(null);
    try {
      const res = await apiClient.getOrderStatus(targetOrderCode, targetViewToken);
      if (
        orderSessionVersionRef.current !== capturedVersion ||
        activeOrderCodeRef.current !== targetOrderCode
      ) {
        return;
      }
      if (res.order.order_code !== targetOrderCode) return;
      if (res.order.payment_status === 'paid') {
        setCreatedOrder(res.order);
        clearSelectedCartItemsRef.current(pendingOrderItemsRef.current);
        showToastRef.current(`Đơn hàng ${targetOrderCode} đã được thanh toán thành công!`);
      } else if (res.order.payment_status === 'rejected') {
        setCreatedOrder(res.order);
        showToastRef.current(
          `Đơn hàng ${targetOrderCode} đã bị từ chối. Vui lòng kiểm tra lý do.`
        );
      } else {
        showToastRef.current('Hệ thống đang kiểm tra giao dịch từ ngân hàng, vui lòng đợi trong giây lát...');
      }
    } catch {
      if (
        orderSessionVersionRef.current !== capturedVersion ||
        activeOrderCodeRef.current !== targetOrderCode
      ) {
        return;
      }
      setFormError('Chưa nhận được giao dịch hoặc đang xử lý. Vui lòng kiểm tra lại sau ít phút.');
    } finally {
      if (orderSessionVersionRef.current === capturedVersion) {
        setVerifyingPayment(false);
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 overflow-y-auto"
      onClick={handleClose}
    >
      <div
        className="bg-white rounded-md border border-gray-200 shadow-2xl w-full max-w-2xl overflow-hidden my-8"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#e60049] text-white px-6 py-4 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-extrabold uppercase">
              Thanh toán &amp; Cấp quyền tài liệu
            </h2>
            <p className="text-[11px] text-white/90 mt-0.5">
              Định dạng tài liệu: <strong>{activeFormat}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="flex items-center gap-1 px-2.5 py-1 bg-white text-[#e60049] font-bold text-xs rounded-sm hover:bg-gray-100 transition cursor-pointer"
            aria-label="Đóng popup thanh toán"
          >
            <span className="text-sm font-black leading-none">✕</span>
            <span>Đóng</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 max-h-[82vh] overflow-y-auto">
          {!activeOrder ? (
            <form onSubmit={handleCreateOrder} className="space-y-4">
              {/* Phương thức thanh toán (Chuyển khoản Ngân hàng VietQR - SePay) */}
              <div className="bg-[#fff5f7] border border-pink-200 rounded-md p-3.5 flex items-center justify-between">
                <div>
                  <div className="text-[11px] text-gray-500 font-semibold uppercase tracking-wider">
                    Phương thức thanh toán
                  </div>
                  <div className="text-xs font-bold text-[#e60049] flex items-center gap-1.5 mt-0.5">
                    <span>Chuyển khoản Ngân hàng (VietQR)</span>
                  </div>
                </div>
                <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2.5 py-1 rounded-sm">
                  Tự động kích hoạt
                </span>
              </div>

              {formError && (
                <div className="p-3 bg-red-50 border border-[#e60049] text-[#e60049] text-xs font-bold rounded-sm">
                  {formError}
                </div>
              )}

              {/* Thông tin khách hàng */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">
                    Họ và tên khách hàng *
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Ví dụ: Thầy/Cô Nguyễn Văn A"
                    className="w-full border border-gray-300 rounded-sm px-3 py-2 text-xs focus:outline-none focus:border-[#e60049]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">
                    Số điện thoại / Zalo
                  </label>
                  <input
                    type="text"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="Ví dụ: 0912345678 (Không bắt buộc)"
                    className="w-full border border-gray-300 rounded-sm px-3 py-2 text-xs focus:outline-none focus:border-[#e60049]"
                  />
                </div>
              </div>

              {/* Nhập Gmail nhận tài liệu 2 lớp (Khóa readonly nếu là đơn gói Flashcard) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 bg-gray-50 p-3.5 rounded-md border border-gray-200">
                <div>
                  <label className="block text-[11px] font-bold text-gray-800 mb-1">
                    {isFlashcardPackageMode
                      ? 'Gmail tài khoản (Cố định cấp quyền) *'
                      : 'Gmail nhận tài liệu & quyền truy cập *'}
                  </label>
                  <input
                    type="email"
                    required
                    readOnly={isFlashcardPackageMode}
                    value={customerEmail}
                    onChange={(e) => {
                      if (!isFlashcardPackageMode) setCustomerEmail(e.target.value);
                    }}
                    placeholder="example@gmail.com"
                    className={`w-full border border-gray-300 rounded-sm px-3 py-2 text-xs focus:outline-none focus:border-[#e60049] ${
                      isFlashcardPackageMode ? 'bg-gray-100 text-gray-600 cursor-not-allowed' : 'bg-white'
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#e60049] mb-1">
                    {isFlashcardPackageMode
                      ? 'Gmail xác nhận (Tự động theo tài khoản) *'
                      : 'Xác nhận lại Gmail lần 2 *'}
                  </label>
                  <input
                    type="email"
                    required
                    readOnly={isFlashcardPackageMode}
                    onPaste={(e) => {
                      if (isFlashcardPackageMode) return;
                      e.preventDefault();
                      showToast('Vui lòng tự gõ lại Gmail lần 2 để tránh nhầm lẫn địa chỉ nhận.');
                    }}
                    onDrop={(e) => {
                      if (isFlashcardPackageMode) return;
                      e.preventDefault();
                      showToast('Vui lòng tự gõ lại Gmail lần 2 để tránh nhầm lẫn địa chỉ nhận.');
                    }}
                    value={customerEmailConfirm}
                    onChange={(e) => {
                      if (!isFlashcardPackageMode) setCustomerEmailConfirm(e.target.value);
                    }}
                    placeholder="Gõ lại chính xác Gmail của bạn"
                    className={`w-full border border-gray-300 rounded-sm px-3 py-2 text-xs focus:outline-none focus:border-[#e60049] ${
                      isFlashcardPackageMode ? 'bg-gray-100 text-gray-600 cursor-not-allowed' : 'bg-white'
                    }`}
                  />
                </div>
              </div>

              {/* Nhóm khách hàng & Số lượng Flashcard */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">
                    Bạn là... *
                  </label>
                  <select
                    required
                    value={customerGroup}
                    onChange={(e) => setCustomerGroup(e.target.value as CustomerGroupType)}
                    className="w-full border border-gray-300 rounded-sm px-3 py-2 text-xs bg-white focus:outline-none focus:border-[#e60049]"
                  >
                    <option value="" disabled>
                      -- Chọn đối tượng --
                    </option>
                    {CUSTOMER_GROUP_OPTIONS.map((grp) => (
                      <option key={grp} value={grp}>
                        {grp}
                      </option>
                    ))}
                  </select>
                </div>

                {activeFormat === 'Flashcard' && !isFlashcardPackageMode && (
                  <div>
                    <label className="block text-[11px] font-bold text-[#e60049] mb-1">
                      Số lượng tài khoản Flashcard *
                    </label>
                    <NumericInput
                      min={1}
                      max={500}
                      value={flashcardQuantity}
                      fallbackValue={1}
                      onValueChange={(val) =>
                        setFlashcardQtyOverride({
                          baseSignature: baseCheckoutSignature,
                          quantity: val,
                        })
                      }
                      className="w-full border border-[#e60049] rounded-sm px-3 py-2 text-xs focus:outline-none"
                    />
                  </div>
                )}

                {isFlashcardPackageMode && flashcardPurchaseRequest && (
                  <div className="bg-pink-50 border border-pink-200 rounded-sm px-3 py-2 flex flex-col justify-center">
                    <span className="text-[10px] font-bold text-gray-500 uppercase">Quy mô gói đã chọn</span>
                    <span className="text-xs font-extrabold text-[#e60049]">
                      {flashcardPurchaseRequest.quote.accountCount} tài khoản
                    </span>
                  </div>
                )}
              </div>

              {/* Checkbox Xuất hóa đơn VAT (Chỉ hiển thị khi được bật cấu hình trong Admin) */}
              {isVatInvoiceEnabled && (
                <div className="border border-gray-200 rounded-md p-3.5">
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-gray-800">
                    <input
                      type="checkbox"
                      checked={needInvoice}
                      onChange={(e) => setNeedInvoice(e.target.checked)}
                      className="accent-[#e60049] w-4 h-4"
                    />
                    Yêu cầu xuất hóa đơn VAT điện tử
                  </label>

                  {needInvoice && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3 pt-3 border-t border-gray-100">
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">
                          Mã số thuế hoặc CCCD *
                        </label>
                        <input
                          type="text"
                          required={needInvoice}
                          value={invoiceTaxOrCccd}
                          onChange={(e) => setInvoiceTaxOrCccd(e.target.value)}
                          placeholder="Nhập MST cơ quan hoặc số CCCD"
                          className="w-full border border-gray-300 rounded-sm px-3 py-1.5 text-xs focus:outline-none focus:border-[#e60049]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">
                          Địa chỉ xuất hóa đơn *
                        </label>
                        <input
                          type="text"
                          required={needInvoice}
                          value={invoiceAddress}
                          onChange={(e) => setInvoiceAddress(e.target.value)}
                          placeholder="Nhập địa chỉ đơn vị / cá nhân"
                          className="w-full border border-gray-300 rounded-sm px-3 py-1.5 text-xs focus:outline-none focus:border-[#e60049]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Tóm tắt sản phẩm & tiền thanh toán */}
              <div className="bg-gray-50 border border-gray-200 rounded-sm p-3.5 space-y-2 text-xs">
                <div className="font-bold text-gray-800 border-b border-gray-200 pb-1.5">
                  Danh sách tài liệu ({effectiveCheckoutItemsWithQty.length} tài liệu - Định dạng {activeFormat}):
                </div>
                {effectiveCheckoutItemsWithQty.map((it) => {
                  const breakdown = checkoutEvaluation.itemBreakdowns[it.cartItemId];
                  const effectiveQty = it.quantity;
                  const fallbackOrig =
                    (it.originalPrice || it.unitPrice + (it.upgradeOffset || 0)) * effectiveQty;
                  const origPrice = breakdown ? breakdown.originalLinePrice : fallbackOrig;
                  const finalPrice = breakdown
                    ? breakdown.finalLinePrice
                    : it.unitPrice * effectiveQty;
                  const savedTotal = Math.max(0, origPrice - finalPrice);

                  return (
                    <div
                      key={it.cartItemId}
                      className="space-y-1 text-gray-700 pb-1.5 border-b border-gray-100 last:border-b-0 last:pb-0"
                    >
                      <div className="flex justify-between items-start gap-3">
                        <div className="min-w-0">
                          <span className="font-medium text-gray-900">
                            {it.title} ({it.formatCode} x{effectiveQty})
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1">
                            {breakdown?.isInMatchedCombo && checkoutEvaluation.matchedCombo ? (
                              <>
                                <span className="text-[10px] font-bold text-[#e60049] bg-pink-50 border border-pink-200 px-1.5 py-0.5 rounded-sm">
                                  Thuộc gói: {checkoutEvaluation.matchedCombo.title}
                                </span>
                                {breakdown.discountPercent > 0 && (
                                  <span className="text-[10px] font-extrabold text-white bg-[#e60049] px-1.5 py-0.5 rounded-sm">
                                    -{breakdown.discountPercent}%
                                  </span>
                                )}
                              </>
                            ) : breakdown?.discountSource === 'combo_rule' ? (
                              <>
                                <span className="text-[10px] font-bold text-[#e60049] bg-pink-50 border border-pink-200 px-1.5 py-0.5 rounded-sm">
                                  {breakdown.appliedComboTitle || 'Ưu đãi Combo'}
                                </span>
                                {breakdown.discountPercent > 0 && (
                                  <span className="text-[10px] font-extrabold text-white bg-[#e60049] px-1.5 py-0.5 rounded-sm">
                                    -{breakdown.discountPercent}%
                                  </span>
                                )}
                              </>
                            ) : checkoutEvaluation.matchedCombo ? (
                              <span className="text-[10px] font-bold text-gray-600 bg-gray-100 border border-gray-200 px-1.5 py-0.5 rounded-sm">
                                Tính giá lẻ
                              </span>
                            ) : null}
                            {it.isUpgrade && (
                              <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-sm">
                                Nâng cấp
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          {savedTotal > 0 ? (
                            <>
                              <div className="flex items-baseline justify-end gap-1.5">
                                <span className="text-[11px] text-gray-400 line-through font-medium">
                                  {formatVnd(origPrice)}
                                </span>
                                <span className="font-extrabold text-[#e60049]">
                                  {formatVnd(finalPrice)}
                                </span>
                              </div>
                              <div className="text-[10px] font-bold text-emerald-700">
                                Đã giảm: -{formatVnd(savedTotal)}
                              </div>
                            </>
                          ) : (
                            <span className="font-bold text-gray-900">{formatVnd(finalPrice)}</span>
                          )}
                        </div>
                      </div>
                      {it.isUpgrade && (
                        <div className="text-[10px] text-gray-500 pl-1">
                          Giá niêm yết: {formatVnd(breakdown ? breakdown.originalUnitPrice : it.originalPrice || it.unitPrice + (it.upgradeOffset || 0))} - Khấu trừ bản PDF: -{formatVnd(breakdown ? breakdown.upgradeOffsetAmount : it.upgradeOffset || 0)}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Dòng 1: Tổng giá gốc */}
                <div className="border-t border-gray-200 pt-2 flex justify-between text-gray-600">
                  <span>Tổng giá gốc:</span>
                  <span>{formatVnd(displaySubtotal)}</span>
                </div>

                {/* Dòng 2: Ưu đãi gói Combo / Combo tự động */}
                {checkoutEvaluation.cartComboSavingsAmount > 0 && (
                  <div className="flex justify-between text-[#e60049] font-bold">
                    <span>
                      {checkoutEvaluation.matchedCombo
                        ? `Ưu đãi gói combo (${checkoutEvaluation.matchedCombo.title}):`
                        : `Ưu đãi Combo (-${checkoutEvaluation.discountPercent}%):`}
                    </span>
                    <span>-{formatVnd(checkoutEvaluation.cartComboSavingsAmount)}</span>
                  </div>
                )}

                {/* Dòng 3: Khấu trừ nâng cấp / tài liệu đã sở hữu hoặc A.I -> A.II */}
                {checkoutUpgradeOffset > 0 && !isFlashcardPackageMode && (
                  <div className="flex justify-between text-emerald-700 font-bold">
                    <span>Khấu trừ nâng cấp từ PDF:</span>
                    <span>-{formatVnd(checkoutUpgradeOffset)}</span>
                  </div>
                )}

                {isFlashcardPackageMode &&
                  flashcardPurchaseRequest &&
                  flashcardPurchaseRequest.quote.offsetAmount > 0 && (
                    <div className="flex justify-between text-emerald-700 font-bold">
                      <span>
                        {flashcardPurchaseRequest.quote.offsetDetails ||
                          'Khấu trừ gói Cá nhân A.I đang còn hạn:'}
                      </span>
                      <span>-{formatVnd(flashcardPurchaseRequest.quote.offsetAmount)}</span>
                    </div>
                  )}

                {checkoutEvaluation.matchedCombo &&
                  checkoutEvaluation.matchedCombo.ownedProductTitles.length > 0 &&
                  checkoutEvaluation.matchedCombo.ownedOffsetAmount > checkoutUpgradeOffset && (
                    <div className="text-[10px] text-gray-500 pl-1 leading-snug border-t border-gray-100 pt-1">
                      Bạn đã sở hữu {checkoutEvaluation.matchedCombo.ownedProductTitles.join(', ')}. Hệ thống tự động áp dụng mức giá ưu đãi sau khấu trừ cho phần tài liệu còn thiếu của gói combo.
                    </div>
                  )}

                {/* Dòng 4: Tổng thanh toán */}
                <div className="flex justify-between text-sm font-extrabold text-gray-900 pt-1.5 border-t border-gray-200">
                  <span>Tổng thanh toán:</span>
                  <span className="text-[#e60049]">
                    {isFlashcardPackageMode && flashcardPurchaseRequest?.quote.isManualQuote
                      ? 'Chờ Admin báo giá thủ công'
                      : formatVnd(displayTotal)}
                  </span>
                </div>
              </div>

              {/* Điều khoản & Đồng ý Xử lý Dữ liệu Cá nhân (Nghị định 13/2023/NĐ-CP) */}
              <div className="bg-gray-50 border border-gray-200 rounded-md p-3.5 space-y-2.5">
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    required
                    checked={consentOrderProcessing}
                    onChange={(e) => setConsentOrderProcessing(e.target.checked)}
                    className="accent-[#e60049] mt-0.5 rounded-xs w-4 h-4 cursor-pointer shrink-0"
                  />
                  <span className="text-xs text-gray-700 leading-snug">
                    Tôi đồng ý để Hộ kinh doanh Huy Crecom xử lý họ tên, số điện thoại/email, địa chỉ của tôi cho mục đích xử lý và giao đơn hàng này. <span className="text-[#e60049] font-bold">*</span>
                  </span>
                </label>

                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={consentMarketingEmails}
                    onChange={(e) => setConsentMarketingEmails(e.target.checked)}
                    className="accent-[#e60049] mt-0.5 rounded-xs w-4 h-4 cursor-pointer shrink-0"
                  />
                  <span className="text-xs text-gray-700 leading-snug">
                    Tôi đồng ý nhận email giới thiệu sản phẩm, ưu đãi từ Hộ kinh doanh Huy Crecom. Tôi có thể hủy bất cứ lúc nào.
                  </span>
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs py-2.5 rounded-sm transition"
              >
                {submitting
                  ? 'Đang xử lý đơn hàng...'
                  : isFlashcardPackageMode && flashcardPurchaseRequest?.quote.isManualQuote
                  ? 'Gửi yêu cầu báo giá thủ công'
                  : 'Tiến hành thanh toán'}
              </button>
            </form>
          ) : (
            /* Màn hình Hướng dẫn Chuyển khoản VietQR */
            <div className="space-y-5">
              <div className="bg-[#fff5f7] border border-pink-200 rounded-sm p-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-extrabold text-gray-900">
                    Mã đơn hàng: <span className="text-[#e60049]">{activeOrder.order_code}</span>
                  </div>
                  <div className="text-[11px] text-gray-600 mt-0.5">
                    Gmail nhận tài liệu: <strong>{activeOrder.customer_email}</strong> • Định dạng:{' '}
                    <strong>{activeOrder.selected_format}</strong>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-sm ${
                    activeOrder.payment_status === 'paid'
                      ? 'bg-emerald-600 text-white'
                      : activeOrder.payment_status === 'rejected'
                      ? 'bg-rose-600 text-white'
                      : activeOrder.payment_status === 'awaiting_quote'
                      ? 'bg-purple-700 text-white'
                      : 'bg-amber-500 text-white'
                  }`}
                >
                  {activeOrder.payment_status === 'paid'
                    ? 'ĐÃ THANH TOÁN THÀNH CÔNG'
                    : activeOrder.payment_status === 'rejected'
                    ? 'ĐƠN HÀNG ĐÃ BỊ TỪ CHỐI'
                    : activeOrder.payment_status === 'awaiting_quote'
                    ? 'CHỜ ADMIN BÁO GIÁ THỦ CÔNG'
                    : 'ĐANG CHỜ THANH TOÁN'}
                </span>
              </div>

              {activeOrder.payment_status === 'awaiting_quote' && (
                <div className="bg-purple-50 border border-purple-200 rounded-sm p-5 text-center space-y-2.5">
                  <div className="text-sm font-extrabold text-purple-900 uppercase">
                    Đã gửi yêu cầu báo giá thành công!
                  </div>
                  <p className="text-xs text-purple-800 leading-relaxed">
                    Đơn hàng <strong>{activeOrder.order_code}</strong> thuộc nhóm quy mô lớn đang chờ Quản trị viên áp giá thủ công.
                    Ngay sau khi Admin chốt giá, mã thanh toán VietQR sẽ xuất hiện tại mục{' '}
                    <strong>Tài khoản &rarr; Lịch sử đơn hàng</strong>.
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={handleClose}
                      className="bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs px-5 py-2 rounded-sm transition cursor-pointer"
                    >
                      Đóng cửa sổ
                    </button>
                  </div>
                </div>
              )}

              {activeOrder.payment_status !== 'paid' &&
                activeOrder.payment_status !== 'rejected' &&
                activeOrder.payment_status !== 'awaiting_quote' &&
                activePaymentInfo?.sepay && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center border border-gray-200 rounded-sm p-4">
                  <div className="md:col-span-5 flex flex-col items-center">
                    <img
                      src={activePaymentInfo.sepay.qrImageUrl}
                      alt="Mã VietQR Chuyển khoản"
                      className="w-48 h-48 object-contain border border-gray-200 rounded-sm p-1 bg-white"
                    />
                    <span className="text-[10px] text-gray-500 mt-1.5 text-center">
                      Quét mã VietQR bằng ứng dụng Ngân hàng bất kỳ
                    </span>
                  </div>
                  <div className="md:col-span-7 space-y-2 text-xs text-gray-700">
                    <div className="font-extrabold text-[#e60049] uppercase">
                      Thông tin chuyển khoản Ngân hàng
                    </div>
                    <p>
                      Ngân hàng: <strong>{activePaymentInfo.sepay.bankName}</strong>
                    </p>
                    <p>
                      Số tài khoản: <strong>{activePaymentInfo.sepay.accountNumber}</strong>
                    </p>
                    <p>
                      Chủ tài khoản: <strong>{activePaymentInfo.sepay.accountHolder}</strong>
                    </p>
                    <p>
                      Số tiền: <strong className="text-[#e60049]">{formatVnd(activePaymentInfo.amountVnd)}</strong>
                    </p>
                    <p>
                      Nội dung chuyển khoản bắt buộc:{' '}
                      <strong className="bg-yellow-100 text-[#e60049] px-2 py-0.5 rounded-sm">
                        {activePaymentInfo.sepay.transferContent}
                      </strong>
                    </p>
                    <p className="text-[11px] text-gray-500 pt-1">
                      Hệ thống sẽ tự động xác nhận và cấp quyền tài liệu qua Gmail của bạn ngay khi nhận được thanh toán.
                    </p>
                  </div>
                </div>
              )}

              {/* Nút kiểm tra trạng thái & Tạo đơn mới dành cho khách hàng */}
              {activeOrder.payment_status !== 'paid' &&
                activeOrder.payment_status !== 'rejected' &&
                activeOrder.payment_status !== 'awaiting_quote' && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3 bg-gray-50 border border-gray-200 rounded-sm">
                  <div className="text-[11px] text-gray-600">
                    Sau khi hoàn tất chuyển khoản, hệ thống sẽ tự động xác nhận trong vòng 1-2 phút.
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={resetOrderState}
                      className="bg-white hover:bg-gray-100 text-gray-700 border border-gray-300 font-bold text-xs px-3.5 py-2 rounded-sm transition cursor-pointer"
                    >
                      ← Đổi thông tin / Tạo đơn mới
                    </button>
                    <button
                      type="button"
                      disabled={verifyingPayment}
                      onClick={handleManualCheckStatus}
                      className="bg-[#e60049] hover:bg-[#cc0041] text-white font-bold text-xs px-4 py-2 rounded-sm transition cursor-pointer"
                    >
                      {verifyingPayment ? 'Đang kiểm tra...' : 'Tôi đã chuyển khoản'}
                    </button>
                  </div>
                </div>
              )}

              {/* Màn hình thông báo đơn hàng bị từ chối */}
              {activeOrder.payment_status === 'rejected' &&
                (() => {
                  const safeReason = sanitizeClientRejectionReason(activeOrder.rejected_reason);
                  return (
                    <div className="bg-rose-50 border border-rose-200 rounded-sm p-5 text-center space-y-3">
                      <div className="text-sm font-extrabold text-rose-800 uppercase">
                        Đơn hàng đã bị từ chối / hủy
                      </div>
                      <p className="text-xs text-rose-700">
                        {safeReason ? (
                          <>
                            Lý do: <strong>{safeReason}</strong>
                          </>
                        ) : (
                          'Đơn hàng không đủ điều kiện xác nhận thanh toán. Vui lòng kiểm tra lại thông tin hoặc liên hệ hỗ trợ.'
                        )}
                      </p>
                      {activeOrder.rejected_at && (
                        <p className="text-[11px] text-gray-500">
                          Thời gian xử lý:{' '}
                          {new Date(activeOrder.rejected_at).toLocaleString('vi-VN', {
                            timeZone: 'Asia/Ho_Chi_Minh',
                          })}
                        </p>
                      )}
                      <p className="text-[11px] text-gray-600">
                        Nếu bạn cần hỗ trợ đối soát lại giao dịch, vui lòng tạo đơn mới hoặc liên hệ bộ phận hỗ trợ của Huy Tutor.
                      </p>
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={resetOrderState}
                          className="bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs px-5 py-2 rounded-sm transition cursor-pointer"
                        >
                          ← Tạo đơn mới
                        </button>
                      </div>
                    </div>
                  );
                })()}

              {/* Màn hình thông báo thanh toán thành công */}
              {activeOrder.payment_status === 'paid' && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-sm p-5 text-center space-y-3">
                  <div className="text-sm font-extrabold text-emerald-800 uppercase">
                    Thanh toán thành công!
                  </div>
                  <p className="text-xs text-emerald-700">
                    Cảm ơn bạn đã tin tưởng và ủng hộ Huy Tutor. Tài liệu đã được cấp quyền truy cập tới hòm thư:{' '}
                    <strong>{activeOrder.customer_email}</strong>.
                  </p>
                  <p className="text-[11px] text-gray-500">
                    Quý khách vui lòng kiểm tra hộp thư đến (hoặc thư mục Spam/Quảng cáo) để truy cập tài liệu.
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={handleClose}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-5 py-2 rounded-sm transition cursor-pointer"
                    >
                      Hoàn tất &amp; Tiếp tục xem tài liệu
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
