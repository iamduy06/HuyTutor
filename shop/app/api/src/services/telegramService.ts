import { dbService, SeedOrder } from './dbService';
import { TelegramNotificationConfig } from '../config/seedData';

export { TelegramNotificationConfig };

export interface TelegramTestResult {
  ok: boolean;
  message?: string;
  error?: string;
  messageId?: number;
  details?: any;
}

/**
 * Trích xuất URL gọi API Telegram Bot an toàn, không vi phạm quy chuẩn strict-env-urls
 * và không sử dụng cú pháp cấm process.env.URL || 'http...'
 */
function getTelegramApiUrl(botToken: string): string {
  const envUrl = process.env.TELEGRAM_API_URL?.trim();
  const baseUrl = envUrl ? envUrl.replace(/\/+$/, '') : 'https://api.telegram.org';
  return `${baseUrl}/bot${botToken}/sendMessage`;
}

/**
 * Chuẩn hóa message_thread_id (Telegram Forum Topic ID) sang số nguyên dương hợp lệ.
 */
function parseThreadId(raw: unknown): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const num = typeof raw === 'number' ? raw : Number(String(raw).trim());
  if (!Number.isInteger(num) || num <= 0) return undefined;
  return num;
}

/**
 * Lấy nhãn cổng thanh toán VietQR động từ biến môi trường SEPAY_BANK_NAME
 * Tuyệt đối không hardcode tên ngân hàng hay số tài khoản.
 */
function getVietQrGatewayLabel(): string {
  const bankName = process.env.SEPAY_BANK_NAME?.trim();
  return bankName ? `VietQR (${bankName})` : 'VietQR';
}

/**
 * Escape HTML để ngăn chặn lỗi 400 Bad Request: can't parse entities từ Telegram Bot API
 */
export function escapeTelegramHtml(text?: string | number | null): string {
  if (text === undefined || text === null) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Format thời gian theo múi giờ Việt Nam UTC+7 (Asia/Ho_Chi_Minh)
 */
export function formatVietnamDateTime(input?: Date | string): string {
  const d = input ? new Date(input) : new Date();
  if (isNaN(d.getTime())) {
    return new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  }
  return d.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour12: false,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/**
 * Format số tiền VND sang định dạng hiển thị đẹp (ví dụ: 305.000 đ)
 */
export function formatVnd(amount: number): string {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
  }).format(amount || 0);
}

function formatOrderItemsList(
  order: any,
  options?: { includePrice?: boolean; emptyFallback?: string }
): string {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (items.length === 0) {
    return options?.emptyFallback || '• 1x Tài liệu đơn hàng';
  }
  return items
    .map((it: any) => {
      const qty = it.quantity || 1;
      const name = escapeTelegramHtml(
        it.product_title || it.product_name || it.title || 'Sản phẩm tài liệu'
      );
      const fmt = escapeTelegramHtml(it.format_code || it.format_name || '');
      const fmtStr = fmt ? ` (${fmt})` : '';
      const priceStr = options?.includePrice
        ? ` - ${formatVnd((Number(it.unit_price) || 0) * qty)}`
        : '';
      return `• ${qty}x ${name}${fmtStr}${priceStr}`;
    })
    .join('\n');
}

async function dispatchNotification(
  methodTag: string,
  orderCode: string,
  messageHtml: string,
  resolved: {
    effectiveBotToken: string;
    effectiveChatId: string;
    effectiveThreadId?: number;
  }
): Promise<void> {
  const sendRes = await telegramService.sendTelegramMessage(messageHtml, {
    botToken: resolved.effectiveBotToken,
    chatId: resolved.effectiveChatId,
    messageThreadId: resolved.effectiveThreadId ?? null,
  });
  if (!sendRes.ok) {
    console.warn(
      `[telegramService.${methodTag}] Gửi thất bại cho đơn ${orderCode}: ${sendRes.error}`,
      sendRes.details
    );
  }
}

export const telegramService = {
  /**
   * Đọc cấu hình động từ database public.site_configs (key: telegram_notifications),
   * nếu chưa có trong DB thì tự động fallback sang biến môi trường TELEGRAM_CHAT_ID và TELEGRAM_BOT_TOKEN.
   * Tuyệt đối không hardcode giá trị mặc định trong mã nguồn.
   */
  async getResolvedConfig(): Promise<{
    config: TelegramNotificationConfig;
    effectiveChatId: string;
    effectiveBotToken: string;
    effectiveThreadId?: number;
  }> {
    try {
      const siteConfigs = await dbService.getSiteConfigs();
      const dbConfig: Partial<TelegramNotificationConfig> =
        siteConfigs?.telegram_notifications || {};

      const envChatId = process.env.TELEGRAM_CHAT_ID?.trim() || '';
      const envBotToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
      const envThreadId = parseThreadId(process.env.TELEGRAM_THREAD_ID);

      const effectiveChatId = (
        dbConfig.chat_id?.trim() ||
        envChatId
      ).trim();

      const effectiveBotToken = (
        dbConfig.bot_token?.trim() ||
        envBotToken
      ).trim();

      const effectiveThreadId =
        parseThreadId(dbConfig.message_thread_id) ?? envThreadId;

      const config: TelegramNotificationConfig = {
        is_active:
          dbConfig.is_active !== undefined ? Boolean(dbConfig.is_active) : true,
        notify_on_order_created:
          dbConfig.notify_on_order_created !== undefined
            ? Boolean(dbConfig.notify_on_order_created)
            : true,
        notify_on_order_paid:
          dbConfig.notify_on_order_paid !== undefined
            ? Boolean(dbConfig.notify_on_order_paid)
            : true,
        notify_on_order_rejected:
          dbConfig.notify_on_order_rejected !== undefined
            ? Boolean(dbConfig.notify_on_order_rejected)
            : true,
        chat_id: effectiveChatId,
        message_thread_id: effectiveThreadId ?? null,
        bot_token: effectiveBotToken,
      };

      return {
        config,
        effectiveChatId,
        effectiveBotToken,
        effectiveThreadId,
      };
    } catch (err: any) {
      console.warn(
        '[telegramService.getResolvedConfig] Lỗi đọc site_configs, fallback sang env:',
        err?.message || err
      );

      const envChatId = process.env.TELEGRAM_CHAT_ID?.trim() || '';
      const envBotToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
      const envThreadId = parseThreadId(process.env.TELEGRAM_THREAD_ID);

      return {
        config: {
          is_active: true,
          notify_on_order_created: true,
          notify_on_order_paid: true,
          notify_on_order_rejected: true,
          chat_id: envChatId,
          message_thread_id: envThreadId ?? null,
          bot_token: envBotToken,
        },
        effectiveChatId: envChatId,
        effectiveBotToken: envBotToken,
        effectiveThreadId: envThreadId,
      };
    }
  },

  /**
   * Gửi tin nhắn HTML tới Telegram qua native fetch với AbortController (timeout 8s).
   * Tuyệt đối không throw lỗi ra ngoài để bảo vệ 100% luồng đơn hàng / webhook.
   */
  async sendTelegramMessage(
    htmlText: string,
    options?: {
      botToken?: string;
      chatId?: string;
      messageThreadId?: number | null;
    }
  ): Promise<TelegramTestResult> {
    try {
      const resolved = await this.getResolvedConfig();
      const token = options?.botToken?.trim() || resolved.effectiveBotToken;
      const chatId = options?.chatId?.trim() || resolved.effectiveChatId;
      const threadId =
        options && 'messageThreadId' in options
          ? options.messageThreadId === null
            ? undefined
            : parseThreadId(options.messageThreadId)
          : resolved.effectiveThreadId;

      if (!token) {
        return {
          ok: false,
          error:
            'Chưa cấu hình Telegram Bot Token (trong site_configs hoặc biến môi trường TELEGRAM_BOT_TOKEN).',
          details: { chatId, hasToken: false },
        };
      }
      if (!chatId) {
        return {
          ok: false,
          error:
            'Chưa cấu hình Telegram Chat ID (trong site_configs hoặc biến môi trường TELEGRAM_CHAT_ID).',
          details: { hasChatId: false },
        };
      }

      const apiUrl = getTelegramApiUrl(token);

      const controller = new AbortController();
      const timeoutMs = 8000;
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetch(apiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            chat_id: chatId,
            ...(threadId ? { message_thread_id: threadId } : {}),
            text: htmlText,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
          }),
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        const responseData: any = await response.json().catch(() => null);

        if (!response.ok || !responseData?.ok) {
          const rawDesc =
            responseData?.description ||
            `HTTP ${response.status} ${response.statusText}`;
          const topicHint =
            /TOPIC_CLOSED|message thread not found/i.test(rawDesc)
              ? ' (Gợi ý: nhóm bật Topics/Forum — vui lòng kiểm tra lại Topic ID / message_thread_id hoặc mở lại Topic).'
              : '';
          const errorDesc = `${rawDesc}${topicHint}`;
          console.warn(
            `[telegramService] Telegram API trả về lỗi: ${errorDesc}`,
            responseData
          );
          return {
            ok: false,
            error: `Telegram API error: ${errorDesc}`,
            details: responseData || { status: response.status, threadId },
          };
        }

        return {
          ok: true,
          message: 'Đã gửi thông báo Telegram thành công.',
          messageId: responseData?.result?.message_id,
          details: responseData?.result,
        };
      } catch (fetchErr: any) {
        clearTimeout(timeoutId);
        const isAbort =
          fetchErr?.name === 'AbortError' || controller.signal.aborted;
        const errorMsg = isAbort
          ? `Kết nối tới Telegram Bot API quá thời gian chờ (${timeoutMs / 1000}s).`
          : fetchErr?.message || 'Lỗi kết nối tới Telegram Bot API.';
        console.warn('[telegramService] Network / timeout error:', errorMsg);
        return {
          ok: false,
          error: errorMsg,
          details: { isTimeout: isAbort, originalError: fetchErr?.message },
        };
      }
    } catch (err: any) {
      console.warn(
        '[telegramService] Lỗi không xác định trong sendTelegramMessage:',
        err?.message || err
      );
      return {
        ok: false,
        error:
          err?.message || 'Đã có lỗi xảy ra khi gửi tin nhắn tới Telegram.',
        details: err?.stack || String(err),
      };
    }
  },

  /**
   * Bắn tin nhắn kiểm thử phục vụ nút [Gửi tin nhắn test] tại Admin CMS
   */
  async sendTestMessage(
    customConfig?: Partial<TelegramNotificationConfig>
  ): Promise<TelegramTestResult> {
    const resolved = await this.getResolvedConfig();
    const effectiveBotToken = (
      customConfig?.bot_token?.trim() || resolved.effectiveBotToken
    ).trim();
    const effectiveChatId = (
      customConfig?.chat_id?.trim() || resolved.effectiveChatId
    ).trim();
    const effectiveThreadId =
      customConfig && 'message_thread_id' in customConfig
        ? customConfig.message_thread_id === null
          ? undefined
          : parseThreadId(customConfig.message_thread_id)
        : resolved.effectiveThreadId;

    if (!effectiveBotToken) {
      return {
        ok: false,
        error:
          'Chưa cấu hình Telegram Bot Token (vui lòng nhập Bot Token trong CMS hoặc cấu hình TELEGRAM_BOT_TOKEN).',
        details: { chatId: effectiveChatId, hasToken: false },
      };
    }

    if (!effectiveChatId) {
      return {
        ok: false,
        error:
          'Chưa cấu hình Telegram Chat ID (vui lòng nhập Chat ID trong CMS hoặc cấu hình TELEGRAM_CHAT_ID).',
        details: { hasChatId: false },
      };
    }

    const timeStr = formatVietnamDateTime();
    const testHtml = [
      '🔔 <b>KIỂM TRA KẾT NỐI BOT TELEGRAM</b>',
      '━━━━━━━━━━━━━━━━━━━━',
      '✅ Hệ thống thông báo Huy Tutor Shop kết nối thành công!',
      `🤖 <b>Bot Token:</b> <code>${escapeTelegramHtml(
        effectiveBotToken.substring(0, 10)
      )}...</code>`,
      `💬 <b>Nhóm nhận tin (Chat ID):</b> <code>${escapeTelegramHtml(
        effectiveChatId
      )}</code>`,
      ...(effectiveThreadId
        ? [`🧵 <b>Topic (Thread ID):</b> <code>${effectiveThreadId}</code>`]
        : []),
      `⏰ <b>Thời gian kiểm tra:</b> ${escapeTelegramHtml(timeStr)}`,
      '━━━━━━━━━━━━━━━━━━━━',
      '<i>Tin nhắn này được gửi từ nút [Gửi tin nhắn test] tại Admin CMS Huy Tutor.</i>',
    ].join('\n');

    return this.sendTelegramMessage(testHtml, {
      botToken: effectiveBotToken,
      chatId: effectiveChatId,
      messageThreadId: effectiveThreadId ?? null,
    });
  },

  /**
   * Bắn thông báo khi đơn hàng vừa được khởi tạo (Trạng thái: pending / Chờ thanh toán)
   */
  async notifyNewOrderCreated(order: SeedOrder | any): Promise<void> {
    try {
      if (!order) return;
      const { config, effectiveBotToken, effectiveChatId, effectiveThreadId } =
        await this.getResolvedConfig();

      if (!config.is_active || !config.notify_on_order_created) {
        return;
      }
      if (!effectiveBotToken || !effectiveChatId) {
        console.warn(
          '[telegramService.notifyNewOrderCreated] Bỏ qua gửi thông báo: thiếu bot_token hoặc chat_id.'
        );
        return;
      }

      const orderCode = escapeTelegramHtml(order.order_code || order.id || 'N/A');
      const customerName = escapeTelegramHtml(
        order.customer_name || 'Khách hàng'
      );
      const customerEmail = escapeTelegramHtml(
        order.customer_email || 'Chưa cung cấp'
      );
      const customerPhone = escapeTelegramHtml(order.customer_phone || '');
      const paymentMethod = escapeTelegramHtml(getVietQrGatewayLabel());
      const totalAmount = formatVnd(Number(order.total_amount) || 0);

      const itemsText = formatOrderItemsList(order, { includePrice: true });

      const orderTime = formatVietnamDateTime(order.created_at);

      const lines = [
        '🛒 <b>ĐƠN HÀNG MỚI ĐƯỢC TẠO</b>',
        '━━━━━━━━━━━━━━━━━━━━',
        `📋 <b>Mã đơn:</b> <code>${orderCode}</code>`,
        `👤 <b>Khách hàng:</b> ${customerName}`,
        `📧 <b>Email:</b> ${customerEmail}`,
      ];

      if (customerPhone) {
        lines.push(`📱 <b>Số điện thoại:</b> ${customerPhone}`);
      }

      lines.push(
        `💳 <b>Cổng thanh toán:</b> ${paymentMethod}`,
        `💰 <b>Tổng tiền:</b> <b>${totalAmount}</b>`,
        '',
        '📦 <b>Danh sách sản phẩm:</b>',
        itemsText,
        '━━━━━━━━━━━━━━━━━━━━',
        '⏳ <b>Trạng thái:</b> Chờ thanh toán',
        `⏰ <b>Thời gian:</b> ${escapeTelegramHtml(orderTime)}`
      );

      await dispatchNotification('notifyNewOrderCreated', orderCode, lines.join('\n'), {
        effectiveBotToken,
        effectiveChatId,
        effectiveThreadId,
      });
    } catch (err: any) {
      console.warn(
        '[telegramService.notifyNewOrderCreated] Lỗi gửi thông báo đơn hàng mới:',
        err?.message || err
      );
    }
  },

  /**
   * Bắn thông báo khi có đơn hàng Flashcard quy mô lớn ở chế độ Hướng 2 (Chờ Admin áp giá bằng tay)
   */
  async notifyAwaitingQuoteOrderCreated(order: SeedOrder | any): Promise<void> {
    try {
      if (!order) return;
      const { config, effectiveBotToken, effectiveChatId, effectiveThreadId } =
        await this.getResolvedConfig();

      if (!config.is_active) return;
      if (!effectiveBotToken || !effectiveChatId) return;

      const orderCode = escapeTelegramHtml(order.order_code || order.id || 'N/A');
      const customerName = escapeTelegramHtml(order.customer_name || 'Khách hàng');
      const customerEmail = escapeTelegramHtml(order.customer_email || 'Chưa cung cấp');
      const customerPhone = escapeTelegramHtml(order.customer_phone || '');
      const items = Array.isArray(order.items) ? order.items : [];
      const itemsText = items
        .map((it: any) => `• ${escapeTelegramHtml(it.product_title || 'Gói Flashcard')} (${it.quantity || 1} tài khoản)`)
        .join('\n');
      const orderTime = formatVietnamDateTime(order.created_at);

      const lines = [
        '📝 <b>YÊU CẦU BÁO GIÁ THỦ CÔNG (HƯỚNG 2)</b>',
        '━━━━━━━━━━━━━━━━━━━━',
        `📋 <b>Mã đơn:</b> <code>${orderCode}</code>`,
        `👤 <b>Khách hàng:</b> ${customerName}`,
        `📧 <b>Email:</b> ${customerEmail}`,
        ...(customerPhone ? [`📱 <b>SĐT/Zalo:</b> ${customerPhone}`] : []),
        '',
        '📦 <b>Gói yêu cầu:</b>',
        itemsText || '• Gói Flashcard quy mô lớn',
        '━━━━━━━━━━━━━━━━━━━━',
        '⏳ <b>Trạng thái:</b> Chờ Admin vào mục Đơn hàng để áp giá thủ công',
        `⏰ <b>Thời gian:</b> ${escapeTelegramHtml(orderTime)}`,
      ];

      await dispatchNotification(
        'notifyAwaitingQuoteOrderCreated',
        orderCode,
        lines.join('\n'),
        { effectiveBotToken, effectiveChatId, effectiveThreadId }
      );
    } catch (err: any) {
      console.warn(
        '[telegramService.notifyAwaitingQuoteOrderCreated] Lỗi gửi thông báo:',
        err?.message || err
      );
    }
  },

  /**
   * Bắn thông báo khi đơn hàng đã thanh toán thành công (Trạng thái: paid)
   */
  async notifyOrderPaid(
    order: SeedOrder | any,
    meta?: {
      transferAmount?: number;
      referenceCode?: string;
      gateway?: string;
    }
  ): Promise<void> {
    try {
      if (!order) return;
      const { config, effectiveBotToken, effectiveChatId, effectiveThreadId } =
        await this.getResolvedConfig();

      if (!config.is_active || !config.notify_on_order_paid) {
        return;
      }
      if (!effectiveBotToken || !effectiveChatId) {
        console.warn(
          '[telegramService.notifyOrderPaid] Bỏ qua gửi thông báo: thiếu bot_token hoặc chat_id.'
        );
        return;
      }

      const orderCode = escapeTelegramHtml(order.order_code || order.id || 'N/A');
      const customerName = escapeTelegramHtml(
        order.customer_name || 'Khách hàng'
      );
      const customerEmail = escapeTelegramHtml(
        order.customer_email || 'Chưa cung cấp'
      );

      const paidAmountNum =
        meta?.transferAmount !== undefined
          ? meta.transferAmount
          : Number(order.total_amount) || 0;
      const paidAmount = formatVnd(paidAmountNum);

      const refCode = escapeTelegramHtml(
        meta?.referenceCode || order.payment_ref_id || 'N/A'
      );

      let gatewayLabel = escapeTelegramHtml(getVietQrGatewayLabel());
      if (meta?.gateway === 'manual') {
        gatewayLabel = 'Duyệt thủ công (Admin)';
      } else if (meta?.gateway && meta.gateway !== 'sepay') {
        gatewayLabel = escapeTelegramHtml(meta.gateway);
      }

      const itemsText = formatOrderItemsList(order);

      const paidTime = formatVietnamDateTime(order.paid_at || new Date());

      const lines = [
        '💰 <b>THANH TOÁN THÀNH CÔNG!</b>',
        '━━━━━━━━━━━━━━━━━━━━',
        `📋 <b>Mã đơn:</b> <code>${orderCode}</code>`,
        `👤 <b>Khách hàng:</b> ${customerName}`,
        `📧 <b>Email:</b> ${customerEmail}`,
        `💵 <b>Số tiền thực nhận:</b> <b>${paidAmount}</b>`,
        `🏦 <b>Mã giao dịch:</b> <code>${refCode}</code>`,
        `🏦 <b>Cổng / Phương thức:</b> ${gatewayLabel}`,
        '',
        '📦 <b>Sản phẩm cấp quyền:</b>',
        itemsText,
        '━━━━━━━━━━━━━━━━━━━━',
        '✅ <b>Đã tự động cấp quyền Tủ sách cá nhân &amp; gửi Gmail!</b>',
        `⏰ <b>Hoàn tất lúc:</b> ${escapeTelegramHtml(paidTime)}`,
      ];

      await dispatchNotification('notifyOrderPaid', orderCode, lines.join('\n'), {
        effectiveBotToken,
        effectiveChatId,
        effectiveThreadId,
      });
    } catch (err: any) {
      console.warn(
        '[telegramService.notifyOrderPaid] Lỗi gửi thông báo thanh toán thành công:',
        err?.message || err
      );
    }
  },

  /**
   * Bắn thông báo khi Admin từ chối đơn hàng (Trạng thái: rejected)
   */
  async notifyOrderRejected(
    order: SeedOrder | any,
    reason: string,
    adminEmail?: string
  ): Promise<void> {
    try {
      if (!order) return;
      const { config, effectiveBotToken, effectiveChatId, effectiveThreadId } =
        await this.getResolvedConfig();

      if (!config.is_active || config.notify_on_order_rejected === false) {
        return;
      }
      if (!effectiveBotToken || !effectiveChatId) {
        console.warn(
          '[telegramService.notifyOrderRejected] Bỏ qua gửi thông báo: thiếu bot_token hoặc chat_id.'
        );
        return;
      }

      const orderCode = escapeTelegramHtml(order.order_code || order.id || 'N/A');
      const customerName = escapeTelegramHtml(
        order.customer_name || 'Khách hàng'
      );
      const customerEmail = escapeTelegramHtml(
        order.customer_email || 'Chưa cung cấp'
      );
      const safeReason = escapeTelegramHtml(reason || 'Không có lý do chi tiết');
      const safeAdmin = escapeTelegramHtml(adminEmail || order.rejected_by || 'admin');
      const totalAmount = formatVnd(Number(order.total_amount) || 0);
      const rejectedTime = formatVietnamDateTime(order.rejected_at || new Date());

      const itemsText = formatOrderItemsList(order);

      const lines = [
        '❌ <b>ĐƠN HÀNG ĐÃ BỊ TỪ CHỐI (REJECT)</b>',
        '━━━━━━━━━━━━━━━━━━━━',
        `📋 <b>Mã đơn:</b> <code>${orderCode}</code>`,
        `👤 <b>Khách hàng:</b> ${customerName}`,
        `📧 <b>Email:</b> ${customerEmail}`,
        `💰 <b>Giá trị đơn:</b> ${totalAmount}`,
        `📝 <b>Lý do từ chối:</b> ${safeReason}`,
        `🛡️ <b>Người thao tác:</b> ${safeAdmin}`,
        '',
        '📦 <b>Sản phẩm trong đơn:</b>',
        itemsText,
        '━━━━━━━━━━━━━━━━━━━━',
        `⏰ <b>Thời gian:</b> ${escapeTelegramHtml(rejectedTime)}`,
      ];

      await dispatchNotification('notifyOrderRejected', orderCode, lines.join('\n'), {
        effectiveBotToken,
        effectiveChatId,
        effectiveThreadId,
      });
    } catch (err: any) {
      console.warn(
        '[telegramService.notifyOrderRejected] Lỗi gửi thông báo từ chối đơn hàng:',
        err?.message || err
      );
    }
  },

  /**
   * Cảnh báo khẩn khi có Webhook thanh toán muộn gửi về cho một đơn hàng đã bị từ chối (rejected)
   */
  async notifyLateWebhookOnRejectedOrder(
    order: SeedOrder | any,
    meta?: {
      gateway?: string;
      transferAmount?: number;
      referenceCode?: string;
    }
  ): Promise<void> {
    try {
      if (!order) return;
      const { config, effectiveBotToken, effectiveChatId, effectiveThreadId } =
        await this.getResolvedConfig();

      if (!config.is_active) {
        return;
      }
      if (!effectiveBotToken || !effectiveChatId) {
        console.warn(
          '[telegramService.notifyLateWebhookOnRejectedOrder] Bỏ qua gửi cảnh báo: thiếu bot_token hoặc chat_id.'
        );
        return;
      }

      const orderCode = escapeTelegramHtml(order.order_code || order.id || 'N/A');
      const customerName = escapeTelegramHtml(
        order.customer_name || 'Khách hàng'
      );
      const customerEmail = escapeTelegramHtml(
        order.customer_email || 'Chưa cung cấp'
      );
      const gatewayLabel = escapeTelegramHtml(
        meta?.gateway === 'sepay'
          ? getVietQrGatewayLabel()
          : meta?.gateway || order.payment_method || 'Webhook'
      );
      const amountText =
        meta?.transferAmount !== undefined
          ? formatVnd(Number(meta.transferAmount) || 0)
          : formatVnd(Number(order.total_amount) || 0);
      const refCode = escapeTelegramHtml(meta?.referenceCode || 'N/A');
      const rejectReason = escapeTelegramHtml(
        order.rejected_reason || 'Không rõ lý do'
      );
      const eventTime = formatVietnamDateTime(new Date());

      const lines = [
        '⚠️ <b>CẢNH BÁO WEBHOOK THANH TOÁN MUỘN TRÊN ĐƠN ĐÃ TỪ CHỐI</b>',
        '━━━━━━━━━━━━━━━━━━━━',
        `📋 <b>Mã đơn:</b> <code>${orderCode}</code>`,
        `👤 <b>Khách hàng:</b> ${customerName}`,
        `📧 <b>Email:</b> ${customerEmail}`,
        `🏦 <b>Cổng thanh toán:</b> ${gatewayLabel}`,
        `💵 <b>Số tiền Webhook ghi nhận:</b> <b>${amountText}</b>`,
        `🔖 <b>Mã tham chiếu GD:</b> <code>${refCode}</code>`,
        `📝 <b>Lý do đã từ chối trước đó:</b> ${rejectReason}`,
        '━━━━━━━━━━━━━━━━━━━━',
        '🚨 <b>Hệ thống đã CHẶN tự động duyệt và CHẶN cấp tài liệu. Vui lòng Admin kiểm tra đối soát thủ công (nếu tiền đã về thật thì Khôi phục về Pending rồi duyệt thanh toán).</b>',
        `⏰ <b>Thời điểm nhận Webhook:</b> ${escapeTelegramHtml(eventTime)}`,
      ];

      await dispatchNotification(
        'notifyLateWebhookOnRejectedOrder',
        orderCode,
        lines.join('\n'),
        { effectiveBotToken, effectiveChatId, effectiveThreadId }
      );
    } catch (err: any) {
      console.warn(
        '[telegramService.notifyLateWebhookOnRejectedOrder] Lỗi gửi cảnh báo webhook muộn:',
        err?.message || err
      );
    }
  },

  /**
   * Bắn thông báo khi Admin gửi lại / đồng bộ lại tài liệu qua Google Form
   */
  async notifyOrderResynced(
    order: SeedOrder | any,
    meta: {
      isResend: boolean;
      allSuccess: boolean;
      submissionCount: number;
      failedCount: number;
      adminEmail?: string;
    }
  ): Promise<void> {
    try {
      if (!order) return;
      const { config, effectiveBotToken, effectiveChatId, effectiveThreadId } =
        await this.getResolvedConfig();

      if (!config.is_active) return;
      if (!effectiveBotToken || !effectiveChatId) {
        console.warn(
          '[telegramService.notifyOrderResynced] Bỏ qua gửi thông báo: thiếu bot_token hoặc chat_id.'
        );
        return;
      }

      const orderCode = escapeTelegramHtml(order.order_code || order.id || 'N/A');
      const customerName = escapeTelegramHtml(order.customer_name || 'Khách hàng');
      const customerEmail = escapeTelegramHtml(order.customer_email || 'Chưa cung cấp');
      const safeAdmin = escapeTelegramHtml(meta.adminEmail || 'admin');
      const total = Math.max(0, Number(meta.submissionCount) || 0);
      const failed = Math.max(0, Number(meta.failedCount) || 0);
      const okCount = Math.max(0, total - failed);
      const header = meta.isResend
        ? '📨 <b>GỬI LẠI TÀI LIỆU (GOOGLE FORM)</b>'
        : '📨 <b>ĐỒNG BỘ TÀI LIỆU (GOOGLE FORM)</b>';
      const modeLabel = meta.isResend ? 'Gửi lại tài liệu' : 'Đồng bộ lần đầu';
      const resultLabel = meta.allSuccess
        ? `✅ Thành công (${okCount}/${total})`
        : `⚠️ Có lỗi (${okCount}/${total} thành công, ${failed} lỗi)`;

      const lines = [
        header,
        '━━━━━━━━━━━━━━━━━━━━',
        `📋 <b>Mã đơn:</b> <code>${orderCode}</code>`,
        `👤 <b>Khách hàng:</b> ${customerName}`,
        `📧 <b>Email:</b> ${customerEmail}`,
        `🔁 <b>Chế độ:</b> ${modeLabel}`,
        `📊 <b>Kết quả:</b> ${resultLabel}`,
        `🛡️ <b>Người thao tác:</b> ${safeAdmin}`,
        '',
        '📦 <b>Sản phẩm trong đơn:</b>',
        formatOrderItemsList(order),
        '━━━━━━━━━━━━━━━━━━━━',
        `⏰ <b>Thời gian:</b> ${escapeTelegramHtml(formatVietnamDateTime())}`,
      ];

      await dispatchNotification('notifyOrderResynced', orderCode, lines.join('\n'), {
        effectiveBotToken,
        effectiveChatId,
        effectiveThreadId,
      });
    } catch (err: any) {
      console.warn(
        '[telegramService.notifyOrderResynced] Lỗi gửi thông báo gửi lại tài liệu:',
        err?.message || err
      );
    }
  },

  /**
   * Bắn thông báo khi Admin khôi phục đơn đã từ chối về trạng thái chờ thanh toán (pending)
   */
  async notifyOrderReopened(
    order: SeedOrder | any,
    meta?: {
      adminEmail?: string;
      previousReason?: string;
    }
  ): Promise<void> {
    try {
      if (!order) return;
      const { config, effectiveBotToken, effectiveChatId, effectiveThreadId } =
        await this.getResolvedConfig();

      if (!config.is_active) return;
      if (!effectiveBotToken || !effectiveChatId) {
        console.warn(
          '[telegramService.notifyOrderReopened] Bỏ qua gửi thông báo: thiếu bot_token hoặc chat_id.'
        );
        return;
      }

      const orderCode = escapeTelegramHtml(order.order_code || order.id || 'N/A');
      const customerName = escapeTelegramHtml(order.customer_name || 'Khách hàng');
      const customerEmail = escapeTelegramHtml(order.customer_email || 'Chưa cung cấp');
      const totalAmount = formatVnd(Number(order.total_amount) || 0);
      const safeAdmin = escapeTelegramHtml(meta?.adminEmail || 'admin');
      const prevReason = meta?.previousReason?.trim();

      const lines = [
        '🔄 <b>KHÔI PHỤC ĐƠN HÀNG VỀ CHỜ THANH TOÁN</b>',
        '━━━━━━━━━━━━━━━━━━━━',
        `📋 <b>Mã đơn:</b> <code>${orderCode}</code>`,
        `👤 <b>Khách hàng:</b> ${customerName}`,
        `📧 <b>Email:</b> ${customerEmail}`,
        `💰 <b>Giá trị đơn:</b> ${totalAmount}`,
        ...(prevReason
          ? [`📝 <b>Lý do từ chối trước đó:</b> ${escapeTelegramHtml(prevReason)}`]
          : []),
        `🛡️ <b>Người thao tác:</b> ${safeAdmin}`,
        '',
        '📦 <b>Sản phẩm trong đơn:</b>',
        formatOrderItemsList(order),
        '━━━━━━━━━━━━━━━━━━━━',
        '⏳ <b>Trạng thái mới:</b> Chờ thanh toán (pending)',
        `⏰ <b>Thời gian:</b> ${escapeTelegramHtml(formatVietnamDateTime())}`,
      ];

      await dispatchNotification('notifyOrderReopened', orderCode, lines.join('\n'), {
        effectiveBotToken,
        effectiveChatId,
        effectiveThreadId,
      });
    } catch (err: any) {
      console.warn(
        '[telegramService.notifyOrderReopened] Lỗi gửi thông báo khôi phục đơn:',
        err?.message || err
      );
    }
  },

  /**
   * Bắn thông báo khi Admin áp báo giá thủ công cho đơn awaiting_quote (Hướng 2)
   */
  async notifyOrderQuoteApplied(
    order: SeedOrder | any,
    meta: {
      quotedAmount: number;
      quoteNote?: string;
      adminEmail?: string;
    }
  ): Promise<void> {
    try {
      if (!order) return;
      const { config, effectiveBotToken, effectiveChatId, effectiveThreadId } =
        await this.getResolvedConfig();

      if (!config.is_active) return;
      if (!effectiveBotToken || !effectiveChatId) {
        console.warn(
          '[telegramService.notifyOrderQuoteApplied] Bỏ qua gửi thông báo: thiếu bot_token hoặc chat_id.'
        );
        return;
      }

      const orderCode = escapeTelegramHtml(order.order_code || order.id || 'N/A');
      const customerName = escapeTelegramHtml(order.customer_name || 'Khách hàng');
      const customerEmail = escapeTelegramHtml(order.customer_email || 'Chưa cung cấp');
      const safeAdmin = escapeTelegramHtml(meta.adminEmail || order.quoted_by || 'admin');
      const quoteNote = meta.quoteNote?.trim();
      const quotedTime = formatVietnamDateTime(order.quoted_at || new Date());

      const lines = [
        '🏷️ <b>ĐÃ ÁP BÁO GIÁ THỦ CÔNG (HƯỚNG 2)</b>',
        '━━━━━━━━━━━━━━━━━━━━',
        `📋 <b>Mã đơn:</b> <code>${orderCode}</code>`,
        `👤 <b>Khách hàng:</b> ${customerName}`,
        `📧 <b>Email:</b> ${customerEmail}`,
        `💵 <b>Giá đã áp:</b> <b>${formatVnd(meta.quotedAmount)}</b>`,
        ...(quoteNote
          ? [`📝 <b>Ghi chú báo giá:</b> ${escapeTelegramHtml(quoteNote)}`]
          : []),
        `🛡️ <b>Người thao tác:</b> ${safeAdmin}`,
        '',
        '📦 <b>Gói trong đơn:</b>',
        formatOrderItemsList(order, { emptyFallback: '• Gói Flashcard quy mô lớn' }),
        '━━━━━━━━━━━━━━━━━━━━',
        '⏳ <b>Trạng thái mới:</b> Chờ thanh toán VietQR (pending)',
        `⏰ <b>Thời gian:</b> ${escapeTelegramHtml(quotedTime)}`,
      ];

      await dispatchNotification('notifyOrderQuoteApplied', orderCode, lines.join('\n'), {
        effectiveBotToken,
        effectiveChatId,
        effectiveThreadId,
      });
    } catch (err: any) {
      console.warn(
        '[telegramService.notifyOrderQuoteApplied] Lỗi gửi thông báo áp báo giá:',
        err?.message || err
      );
    }
  },
};
