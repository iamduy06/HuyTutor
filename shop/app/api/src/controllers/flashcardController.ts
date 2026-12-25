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
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi tải cấu hình bảng giá Flashcard.',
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
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi tải thông tin quyền Flashcard của tài khoản.',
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
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi tính giá gói Flashcard.',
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
        invoiceTaxOrCccd,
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

      const siteConfigs = await dbService.getSiteConfigs();
      const isVatInvoiceEnabled = Boolean((siteConfigs as any)?.checkout_config?.enable_vat_invoice);
      const isInvoiceRequested = isVatInvoiceEnabled && Boolean(needInvoice);
      if (isInvoiceRequested && (!invoiceTaxOrCccd || !invoiceAddress)) {
        res.status(400).json({
          ok: false,
          error: 'Vui lòng nhập đầy đủ MST/CCCD và Địa chỉ xuất hóa đơn.',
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
      const MM = String(now.getMonth() + 1).padStart(2, '0');
      const YY = String(now.getFullYear()).slice(-2);
      const DD = String(now.getDate()).padStart(2, '0');
      const ss = String(now.getSeconds()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const ms = String(Math.floor(now.getMilliseconds() / 10)).padStart(2, '0');
      const prefix = process.env.ORDER_CODE_PREFIX || 'DH';
      const orderCode = `${prefix}${MM}${YY}${DD}${ss}${mm}${ms}`;
      const viewToken = crypto.randomBytes(16).toString('hex');

      const lockedEmail = req.user.email.trim().toLowerCase();
      const isManualQuote = Boolean(quote.isManualQuote);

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
        offsetAmount: quote.offsetAmount,
        exactFinalAmount: isManualQuote ? 0 : quote.finalAmount,
        isManualQuote,
      };

      const subtotalAmount = isManualQuote ? 0 : quote.grossAmount;
      const discountAmount = isManualQuote ? 0 : quote.offsetAmount;
      const totalAmount = isManualQuote ? 0 : quote.finalAmount;
      const roundedTotalAmount = Math.round(totalAmount);

      const newOrder: SeedOrder = {
        id: `ord-${Date.now()}`,
        user_id: req.user.id,
        order_code: orderCode,
        customer_name: String(customerName).trim(),
        customer_email: lockedEmail,
        customer_phone: String(customerPhone || '').trim(),
        customer_group: rawCustomerGroup as (typeof GOOGLE_FORM_CUSTOMER_GROUPS)[number],
        selected_format: 'Flashcard',
        flashcard_quantity: Math.max(1, quote.accountCount),
        need_invoice: isInvoiceRequested,
        invoice_tax_or_cccd: isInvoiceRequested ? String(invoiceTaxOrCccd).trim() : '',
        invoice_address: isInvoiceRequested ? String(invoiceAddress).trim() : '',
        subtotal_amount: subtotalAmount,
        discount_percent:
          subtotalAmount > 0 ? Math.round((discountAmount / subtotalAmount) * 100) : 0,
        discount_amount: discountAmount,
        total_amount: totalAmount,
        final_amount: totalAmount,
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

      const savedOrder = await dbService.createOrder(newOrder);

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
        quote,
        isManualQuote,
        mappedGoogleFormNote: mapFormatToGoogleFormNote('Flashcard'),
        paymentInstruction: isManualQuote ? null : buildPaymentInstruction(savedOrder),
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi tạo đơn hàng gói Flashcard.',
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
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi kích hoạt gói Flashcard.',
      });
    }
  },
};
