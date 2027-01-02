import crypto from 'crypto';
import { Request, Response } from 'express';
import { dbService, SeedOrder } from '../services/dbService';
import { buildPaymentInstruction } from '../services/paymentService';
import { GOOGLE_FORM_CUSTOMER_GROUPS } from '../services/googleFormService';
import { telegramService } from '../services/telegramService';
import { mapFormatToGoogleFormNote } from '../constants/formatMapping';
import {
  calculateFlashcardQuote,
  FlashcardTransactionType,
} from '../services/flashcardPricingService';
import {
  flashcardEntitlementService,
  FlashcardPackageOrderMeta,
} from '../services/flashcardEntitlementService';

const VALID_TRANSACTIONS: FlashcardTransactionType[] = [
  'a1_individual_new_or_renew',
  'a2_group_system_new',
  'a3_group_system_renew',
  'a2_group_system_add_slots',
  'b1_word_add_slots',
  'b1_word_upgrade_duration',
  'b2_word_renew',
  'b2_pdf_individual_renew',
];

function extractClientIp(req: Request): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim();
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();
  return req.socket?.remoteAddress || '';
}

export const flashcardController = {
  /**
   * GET /api/flashcard/pricing-config
   * Public: Trả về cấu hình bảng giá động hiện hành để render bảng giá & bộ tính giá trên /flashcard
   */
  async getPricingConfig(_req: Request, res: Response): Promise<void> {
    try {
      const config = await flashcardEntitlementService.getPricingConfig();
      res.json({
        ok: true,
        config,
        flashcardUrl: (process.env.FLASHCARD_URL || '').replace(/\/+$/, ''),
      });
    } catch (err: any) {
      console.error('[flashcardController.getPricingConfig] Error:', err);
      res.status(500).json({
        ok: false,
        error: 'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.',
      });
    }
  },

  /**
   * GET /api/flashcard/my-entitlements
   * Protected: Trả về bức tranh toàn cảnh quyền Flashcard của req.user.id
   */
  async getMyEntitlements(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user?.id) {
        res.status(401).json({ ok: false, error: 'Vui lòng đăng nhập.' });
        return;
      }
      const summary = await flashcardEntitlementService.getUserEntitlementsSummary(req.user.id);
      res.json({
        ok: true,
        ...summary,
      });
    } catch (err: any) {
      console.error('[flashcardController.getMyEntitlements] Error:', err);
      res.status(500).json({
        ok: false,
        error: 'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.',
      });
    }
  },

  /**
   * POST /api/flashcard/calculate-quote
   * Protected: Tính toán giá chính xác ở Backend trước khi mở CheckoutModal
   */
  async calculateQuote(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user?.id) {
        res.status(401).json({ ok: false, error: 'Vui lòng đăng nhập để tính giá gói.' });
        return;
      }
      const { transactionType, durationMonths, accountCount, groupId, targetGroupChoice } = req.body || {};

      if (!VALID_TRANSACTIONS.includes(transactionType)) {
        res.status(400).json({ ok: false, error: 'Loại giao dịch Flashcard không hợp lệ.' });
        return;
      }

      if (
        accountCount !== undefined &&
        (!Number.isFinite(Number(accountCount)) || !Number.isInteger(Number(accountCount)))
      ) {
        res.status(400).json({ ok: false, error: 'Số lượng tài khoản phải là số nguyên hợp lệ.' });
        return;
      }

      const [config, ctx] = await Promise.all([
        flashcardEntitlementService.getPricingConfig(),
        flashcardEntitlementService.getUserContextForQuote(req.user.id),
      ]);

      const quote = calculateFlashcardQuote(
        config,
        {
          transactionType,
          durationMonths: durationMonths !== undefined ? Number(durationMonths) : undefined,
          accountCount: accountCount !== undefined ? Number(accountCount) : undefined,
          groupId: groupId ? String(groupId) : undefined,
          targetGroupChoice:
            targetGroupChoice === 'add_to_existing' ? 'add_to_existing' : 'new_group',
        },
        ctx
      );

      if (!quote.ok) {
        res.status(400).json({ ok: false, error: quote.error || 'Không thể tính giá gói.' });
        return;
      }

      res.json({ ok: true, quote });
    } catch (err: any) {
      console.error('[flashcardController.calculateQuote] Error:', err);
      res.status(500).json({
        ok: false,
        error: 'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.',
      });
    }
  },

  /**
   * POST /api/flashcard/orders
   * Protected: Tạo đơn đặt gói Flashcard (Hướng 1 VietQR pending hoặc Hướng 2 awaiting_quote)
   * Khóa cứng customer_email = req.user.email để cấp quyền cố định cho user_id đang đăng nhập.
   */
  async createFlashcardOrder(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user?.id || !req.user?.email) {
        res.status(401).json({
          ok: false,
          error: 'Vui lòng đăng nhập để đặt mua gói Flashcard.',
        });
        return;
      }

      const {
        transactionType,
        durationMonths,
        accountCount,
        groupId,
        targetGroupChoice,
        customerName,
        customerPhone,
        customerGroup,
        needInvoice,
        invoiceAddress,
        consentOrderProcessing,
        consentMarketingEmails,
      } = req.body || {};

      if (consentOrderProcessing !== true) {
        res.status(400).json({
          ok: false,
          error:
            'Bạn cần đồng ý để Hộ kinh doanh Huy Crecom xử lý thông tin cá nhân cho mục đích xử lý và giao đơn hàng này.',
        });
        return;
      }

      if (!customerName || String(customerName).trim().length < 2) {
        res.status(400).json({ ok: false, error: 'Vui lòng nhập đầy đủ Họ và tên.' });
        return;
      }

      const rawCustomerGroup = String(customerGroup || '').trim();
      if (!(GOOGLE_FORM_CUSTOMER_GROUPS as readonly string[]).includes(rawCustomerGroup)) {
        res.status(400).json({
          ok: false,
          error: 'Vui lòng chọn mục "Bạn là..." hợp lệ trước khi thanh toán.',
        });
        return;
      }

      if (!VALID_TRANSACTIONS.includes(transactionType)) {
        res.status(400).json({ ok: false, error: 'Loại giao dịch Flashcard không hợp lệ.' });
        return;
      }

      if (
        accountCount !== undefined &&
        (!Number.isFinite(Number(accountCount)) || !Number.isInteger(Number(accountCount)))
      ) {
        res.status(400).json({ ok: false, error: 'Số lượng tài khoản phải là số nguyên hợp lệ.' });
        return;
      }

      const siteConfigs = await dbService.getSiteConfigs();
      const isVatInvoiceEnabled = Boolean((siteConfigs as any)?.checkout_config?.enable_vat_invoice);
      const isInvoiceRequested = isVatInvoiceEnabled && Boolean(needInvoice);
      if (isInvoiceRequested && (!invoiceAddress || !String(invoiceAddress).trim())) {
        res.status(400).json({
          ok: false,
          error: 'Vui lòng nhập đầy đủ Địa chỉ xuất hóa đơn.',
        });
        return;
      }

      const [config, ctx] = await Promise.all([
        flashcardEntitlementService.getPricingConfig(),
        flashcardEntitlementService.getUserContextForQuote(req.user.id),
      ]);

      const quote = calculateFlashcardQuote(
        config,
        {
          transactionType,
          durationMonths: durationMonths !== undefined ? Number(durationMonths) : undefined,
          accountCount: accountCount !== undefined ? Number(accountCount) : undefined,
          groupId: groupId ? String(groupId) : undefined,
          targetGroupChoice:
            targetGroupChoice === 'add_to_existing' ? 'add_to_existing' : 'new_group',
        },
        ctx
      );

      if (!quote.ok) {
        res.status(400).json({ ok: false, error: quote.error || 'Thông số gói không hợp lệ.' });
        return;
      }

      const now = new Date();
      const prefix = process.env.ORDER_CODE_PREFIX || 'DH';
      const generateOrderCode = (): string => {
        const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
        const YY = String(vnNow.getUTCFullYear()).slice(-2);
        const MM = String(vnNow.getUTCMonth() + 1).padStart(2, '0');
        const DD = String(vnNow.getUTCDate()).padStart(2, '0');
        const HH = String(vnNow.getUTCHours()).padStart(2, '0');
        const mm = String(vnNow.getUTCMinutes()).padStart(2, '0');
        const ss = String(vnNow.getUTCSeconds()).padStart(2, '0');
        const rand = String(crypto.randomInt(100, 1000));
        return `${prefix}${YY}${MM}${DD}${HH}${mm}${ss}${rand}`;
      };
      const viewToken = crypto.randomBytes(16).toString('hex');

      const lockedEmail = req.user.email.trim().toLowerCase();
      const isManualQuote = Boolean(quote.isManualQuote);

      const roundedSubtotalAmount = isManualQuote ? 0 : Math.round(quote.grossAmount);
      const roundedDiscountAmount = isManualQuote ? 0 : Math.round(quote.offsetAmount);
      const roundedTotalAmount = isManualQuote ? 0 : Math.round(quote.finalAmount);

      const meta: FlashcardPackageOrderMeta = {
        transactionType: quote.transactionType,
        durationMonths: quote.durationMonths,
        addedMonths: quote.addedMonths,
        accountCount: quote.accountCount,
        deltaAccounts: quote.deltaAccounts,
        targetGroupId: quote.targetGroupId,
        targetGroupChoice: quote.targetGroupChoice,
        packageLabel: quote.packageLabel,
        googleFormProductName: quote.googleFormProductName,
        offsetAmount: roundedDiscountAmount,
        exactFinalAmount: roundedTotalAmount,
        isManualQuote,
      };

      const newOrder: SeedOrder = {
        id: `ord-${Date.now()}`,
        user_id: req.user.id,
        order_code: generateOrderCode(),
        customer_name: String(customerName).trim(),
        customer_email: lockedEmail,
        customer_phone: String(customerPhone || '').trim(),
        customer_group: rawCustomerGroup as (typeof GOOGLE_FORM_CUSTOMER_GROUPS)[number],
        selected_format: 'Flashcard',
        flashcard_quantity: Math.max(1, quote.accountCount),
        need_invoice: isInvoiceRequested,
        invoice_address: isInvoiceRequested ? String(invoiceAddress).trim() : '',
        subtotal_amount: roundedSubtotalAmount,
        discount_percent:
          roundedSubtotalAmount > 0
            ? Math.round((roundedDiscountAmount / roundedSubtotalAmount) * 100)
            : 0,
        discount_amount: roundedDiscountAmount,
        total_amount: roundedTotalAmount,
        final_amount: roundedTotalAmount,
        payment_method: 'sepay',
        payment_status: isManualQuote ? 'awaiting_quote' : 'pending',
        status: isManualQuote ? 'awaiting_quote' : 'pending',
        order_type: 'flashcard_package',
        flashcard_order_meta: meta,
        view_token: viewToken,
        google_form_submitted: false,
        consent_order_processing: true,
        consent_marketing_emails: Boolean(consentMarketingEmails),
        consent_timestamp: now.toISOString(),
        consent_policy_version: 'v1.0',
        client_ip: extractClientIp(req),
        client_user_agent: String(req.headers['user-agent'] || ''),
        created_at: now.toISOString(),
        items: [
          {
            product_id: `fc-${quote.transactionType}`,
            product_title: quote.packageLabel,
            google_form_product_name: quote.googleFormProductName,
            format_code: 'Flashcard',
            unit_price: roundedTotalAmount,
            quantity: 1,
            subtotal: roundedTotalAmount,
          },
        ],
      };

      let savedOrder!: SeedOrder;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          savedOrder = await dbService.createOrder({
            ...newOrder,
            order_code: attempt === 0 ? newOrder.order_code : generateOrderCode(),
          });
          break;
        } catch (createErr: any) {
          if (createErr?.code === '23505' && attempt < 2) {
            continue;
          }
          throw createErr;
        }
      }

      if (isManualQuote) {
        telegramService.notifyAwaitingQuoteOrderCreated(savedOrder).catch((err) => {
          console.warn('[flashcardController] Telegram awaiting_quote error:', err);
        });
      } else {
        telegramService.notifyNewOrderCreated(savedOrder).catch((err) => {
          console.warn('[flashcardController] Telegram notify error:', err);
        });
      }

      res.status(201).json({
        ok: true,
        order: savedOrder,
        quote: {
          ...quote,
          grossAmount: roundedSubtotalAmount,
          offsetAmount: roundedDiscountAmount,
          finalAmount: roundedTotalAmount,
        },
        isManualQuote,
        mappedGoogleFormNote: mapFormatToGoogleFormNote('Flashcard'),
        paymentInstruction: isManualQuote ? null : buildPaymentInstruction(savedOrder),
      });
    } catch (err: any) {
      console.error('[flashcardController.createFlashcardOrder] Error:', err);
      res.status(500).json({
        ok: false,
        error: 'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.',
      });
    }
  },

  /**
   * POST /api/flashcard/pending-activations/:id/confirm
   * Protected: Học viên đang ở nhóm thường xác nhận rời nhóm cũ để kích hoạt gói mới (Cách B)
   */
  async confirmPendingActivation(req: Request, res: Response): Promise<void> {
    try {
      if (!req.user?.id) {
        res.status(401).json({ ok: false, error: 'Vui lòng đăng nhập.' });
        return;
      }
      const id = String(req.params.id || '').trim();
      if (!id) {
        res.status(400).json({ ok: false, error: 'Thiếu mã gói chờ kích hoạt.' });
        return;
      }

      const result = await flashcardEntitlementService.confirmPendingActivation(req.user.id, id);
      if (!result.ok) {
        res.status(400).json({ ok: false, error: result.error || 'Không thể kích hoạt gói.' });
        return;
      }

      res.json({
        ok: true,
        message: 'Đã xác nhận rời nhóm cũ và kích hoạt gói mới thành công!',
        activation: result.activation,
      });
    } catch (err: any) {
      console.error('[flashcardController.confirmPendingActivation] Error:', err);
      res.status(500).json({
        ok: false,
        error: 'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.',
      });
    }
  },
};
