import { SeedOrder } from './dbService';

export interface PaymentInitInfo {
  method: 'sepay';
  orderCode: string;
  amountVnd: number;
  sepay: {
    bankName: string;
    accountNumber: string;
    accountHolder: string;
    transferContent: string;
    qrImageUrl: string;
  };
}

export function buildPaymentInstruction(order: SeedOrder): PaymentInitInfo {
  const bankName = process.env.SEPAY_BANK_NAME || '';
  const bankAccount = process.env.SEPAY_BANK_ACCOUNT || '';
  const accountHolder = process.env.SEPAY_ACCOUNT_HOLDER || '';

  const amountVnd = Math.round(order.total_amount);
  const transferContent = order.order_code;

  const rawQrBase = (process.env.SEPAY_QR_BASE_URL || '').trim();
  if (!rawQrBase || rawQrBase === 'your-value') {
    throw new Error('Missing required environment variable: SEPAY_QR_BASE_URL');
  }
  const cleanQrBase = rawQrBase.replace(/\/+$/, '');
  const sep = cleanQrBase.includes('?') ? '&' : '?';

  const qrImageUrl = `${cleanQrBase}${sep}bank=${encodeURIComponent(
    bankName
  )}&acc=${encodeURIComponent(bankAccount)}&template=compact2&amount=${amountVnd}&des=${encodeURIComponent(
    transferContent
  )}`;

  return {
    method: 'sepay',
    orderCode: order.order_code,
    amountVnd,
    sepay: {
      bankName,
      accountNumber: bankAccount,
      accountHolder,
      transferContent,
      qrImageUrl,
    },
  };
}

/**
 * Tách mã đơn hàng `DHxxxxx` hoặc `HTxxxxx` từ nội dung chuyển khoản SePay
 * Hỗ trợ các biến thể có khoảng trắng hoặc dấu gạch nối (ví dụ: DH 112606390978, DH-112606390978)
 * Hỗ trợ đầy đủ định dạng timestamp 12 chữ số (MMYYDDssmmms) và từ 4 đến 24 chữ số
 */
export function extractOrderCodeFromContent(content: string): string | null {
  if (!content) return null;
  const upper = content.toUpperCase();
  const prefix = (process.env.ORDER_CODE_PREFIX || 'DH').toUpperCase();
  // Regex khớp prefix (DH / HT / prefix tùy biến), khoảng trắng / gạch nối, và từ 4 đến 24 chữ số
  const regex = new RegExp(`(?:${prefix}|DH|HT)\\s*[-_]?\\s*\\d{4,24}`, 'i');
  const match = upper.match(regex);
  if (match) {
    return match[0].replace(/[\s-_]/g, '');
  }
  return null;
}
