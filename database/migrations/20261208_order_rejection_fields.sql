-- ====================================================================
-- MIGRATION: 20261208_order_rejection_fields.sql
-- MỤC TIÊU: BỔ SUNG METADATA TỪ CHỐI ĐƠN HÀNG (REJECT MODE) CHO PUBLIC.ORDERS
-- ĐẶC ĐIỂM: IDEMPOTENT (CHẠY AN TOÀN NHIỀU LẦN TRÊN LIVE PRODUCTION)
-- ====================================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS rejected_reason TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rejected_by TEXT DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_orders_payment_status
  ON public.orders(payment_status);
