import { CartItem } from '../../types';

export function buildCheckoutSignature(items: CartItem[], userId?: string | null): string {
  if (!items || items.length === 0) return '';

  const canonical = items
    .map((it) => ({
      productId: String(it.productId || '').trim().toLowerCase(),
      slug: String(it.slug || '').trim().toLowerCase(),
      formatCode: String(it.formatCode || '').trim(),
      quantity: it.formatCode === 'Flashcard' ? Math.max(1, Number(it.quantity) || 1) : 1,
      unitPrice: Number(it.unitPrice) || 0,
      title: String(it.title || '').trim(),
      isUpgrade: Boolean(it.isUpgrade),
      comboPackageId: String(it.comboPackageId || '').trim(),
    }))
    .sort((a, b) => {
      const keyA = `${a.slug}|${a.productId}|${a.formatCode}|${a.title}|${a.unitPrice}|${a.quantity}|${a.isUpgrade}|${a.comboPackageId}`;
      const keyB = `${b.slug}|${b.productId}|${b.formatCode}|${b.title}|${b.unitPrice}|${b.quantity}|${b.isUpgrade}|${b.comboPackageId}`;
      return keyA.localeCompare(keyB);
    });

  return JSON.stringify({
    userId: String(userId || '').trim(),
    items: canonical,
  });
}
