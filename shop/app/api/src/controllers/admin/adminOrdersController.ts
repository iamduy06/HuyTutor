import { Request, Response } from 'express';
import { dbService, stripRejectedTagFromNote } from '../../services/dbService';
import { submitOrderToGoogleForm } from '../../services/googleFormService';
import { telegramService } from '../../services/telegramService';
import { buildPaymentInstruction } from '../../services/paymentService';

export const adminOrdersController = {
  /**
   * POST /api/admin/orders/:orderCode/resync-form
   * Cho phép Admin bắn lại 14 entry của đơn hàng vào Google Form nội bộ
   */
  async resyncOrderToGoogleForm(req: Request, res: Response): Promise<void> {
    try {
      const orderCode = String(req.params.orderCode || '');
      const order = await dbService.getOrderByCode(orderCode);
      if (!order) {
        res.status(404).json({
          ok: false,
          error: `Không tìm thấy đơn hàng mã "${orderCode}".`,
        });
        return;
      }

      if (order.payment_status !== 'paid') {
        res.status(400).json({
          ok: false,
          error: `Chỉ có thể gửi lại tài liệu cho đơn hàng đã thanh toán (paid). Trạng thái hiện tại: "${order.payment_status}".`,
        });
        return;
      }

      const isResend =
        typeof req.body?.isResend === 'boolean'
          ? req.body.isResend
          : Boolean(order.google_form_submitted);
      const syncResult = await submitOrderToGoogleForm(order, { isResend });
      const submissions = Array.isArray(syncResult?.submissions) ? syncResult.submissions : [];
      const failedCount = submissions.filter((s) => !s.isSuccess).length;
      const adminActor = req.user?.email || 'admin';

      telegramService
        .notifyOrderResynced(order, {
          isResend,
          allSuccess: Boolean(syncResult?.allSuccess),
          submissionCount: submissions.length,
          failedCount,
          adminEmail: adminActor,
        })
        .catch((teleErr: any) => {
          console.warn(
            '[adminController.resyncOrderToGoogleForm] Telegram notification error:',
            teleErr?.message || teleErr
          );
        });

      res.json({
        ok: true,
        syncResult,
      });
    } catch (err: any) {
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi đồng bộ lại Google Form.',
      });
    }
  },

  /**
   * POST /api/admin/orders/:orderCode/manual-payment
   * Cho phép Admin duyệt thanh toán thủ công cho đơn hàng chuyển khoản kiểm tra bằng tay.
   * Thực hiện chính xác quy trình như SePay Webhook:
   * 1. Cập nhật order payment_status = 'paid', paid_at = paidAt (hoặc now), payment_ref_id
   * 2. Tự động cấp quyền sở hữu tài liệu vào Tủ sách cá nhân (my_library) qua grantOrderToUserLibrary()
   * 3. Bắn 14 Entry vào Google Form qua submitOrderToGoogleForm() để gửi email tài liệu qua Gmail
   */
  async manualConfirmPayment(req: Request, res: Response): Promise<void> {
    try {
      const orderCode = String(req.params.orderCode || '').trim().toUpperCase();
      if (!orderCode) {
        res.status(400).json({
          ok: false,
          error: 'Vui lòng cung cấp mã đơn hàng hợp lệ.',
        });
        return;
      }

      const order = await dbService.getOrderByCode(orderCode);
      if (!order) {
        res.status(404).json({
          ok: false,
          error: `Không tìm thấy đơn hàng mã "${orderCode}".`,
        });
        return;
      }

      if (order.payment_status === 'paid') {
        res.status(400).json({
          ok: false,
          error: `Đơn hàng "${orderCode}" đã ở trạng thái đã thanh toán trước đó.`,
        });
        return;
      }

      if (order.payment_status === 'rejected') {
        res.status(400).json({
          ok: false,
          error: `Đơn hàng "${orderCode}" đã bị từ chối. Vui lòng khôi phục về Pending trước khi duyệt thanh toán.`,
        });
        return;
      }

      if (order.payment_status === 'awaiting_quote') {
        res.status(400).json({
          ok: false,
          error: `Đơn hàng "${orderCode}" đang ở trạng thái chờ báo giá thủ công (awaiting_quote). Vui lòng áp giá thủ công trước khi duyệt thanh toán.`,
        });
        return;
      }

      // Xử lý thời gian thanh toán thực tế do admin nhập (datetime-local hoặc ISO; mặc định UTC+7 nếu thiếu offset)
      let paidAtIso = new Date().toISOString();
      if (req.body?.paidAt) {
        const rawPaidAt = String(req.body.paidAt).trim();
        const normalizedPaidAt = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(rawPaidAt)
          ? `${rawPaidAt}+07:00`
          : rawPaidAt;
        const parsedDate = new Date(normalizedPaidAt);
        if (!isNaN(parsedDate.getTime())) {
          paidAtIso = parsedDate.toISOString();
        }
      }

      const paymentRefId =
        (typeof req.body?.paymentRefId === 'string' && req.body.paymentRefId.trim())
          ? req.body.paymentRefId.trim()
          : `MANUAL_ADMIN_${Date.now()}`;

      // 1. Cập nhật trạng thái 'paid' kèm thời gian thanh toán (bảo vệ chuyển trạng thái nguyên tử)
      const updatedOrder = await dbService.updateOrderStatus(
        order.order_code,
        {
          payment_status: 'paid',
          payment_ref_id: paymentRefId,
          paid_at: paidAtIso,
        },
        { expectedCurrentStatus: 'pending' }
      );

      if (!updatedOrder) {
        res.status(409).json({
          ok: false,
          error: `Trạng thái đơn hàng ${order.order_code} đã thay đổi bởi một thao tác khác. Vui lòng tải lại danh sách đơn hàng.`,
        });
        return;
      }

      // 2. Bảo đảm cấp quyền vào Tủ sách cá nhân (idempotent)
      try {
        await dbService.grantOrderToUserLibrary(updatedOrder);
      } catch (grantErr: any) {
        console.warn('[adminController.manualConfirmPayment] Cấp quyền thư viện cảnh báo:', grantErr);
      }

      // 3. Tự động bắn 14 Entry vào Google Form nội bộ để kích hoạt gửi Gmail link tài liệu
      let formSyncResult: any = null;
      try {
        formSyncResult = await submitOrderToGoogleForm(updatedOrder);
      } catch (syncErr: any) {
        console.warn('[adminController.manualConfirmPayment] Google Form sync failed:', syncErr?.message);
        formSyncResult = {
          allSuccess: false,
          error: syncErr?.message || 'Lỗi đồng bộ Google Form',
        };
      }

      // 4. Bắn thông báo Telegram đơn hàng đã thanh toán thành công (non-blocking async)
      telegramService.notifyOrderPaid(updatedOrder, {
        gateway: 'manual',
        referenceCode: paymentRefId,
      }).catch((teleErr: any) => {
        console.warn('[adminController.manualConfirmPayment] Telegram notification error:', teleErr?.message || teleErr);
      });

      res.json({
        ok: true,
        message: `Đã duyệt thanh toán thủ công cho đơn hàng ${order.order_code} thành công.`,
        order: updatedOrder,
        googleFormSync: formSyncResult,
      });
    } catch (err: any) {
      console.error('[adminController.manualConfirmPayment] Error:', err);
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi xử lý duyệt thanh toán thủ công.',
        details: err?.stack || String(err),
      });
    }
  },

  /**
   * POST /api/admin/orders/:orderCode/reject
   * Từ chối đơn hàng đang ở trạng thái pending kèm lý do rõ ràng (3-500 ký tự).
   */
  async rejectOrder(req: Request, res: Response): Promise<void> {
    try {
      const orderCode = String(req.params.orderCode || '').trim().toUpperCase();
      if (!orderCode) {
        res.status(400).json({
          ok: false,
          error: 'Vui lòng cung cấp mã đơn hàng hợp lệ.',
        });
        return;
      }

      const order = await dbService.getOrderByCode(orderCode);
      if (!order) {
        res.status(404).json({
          ok: false,
          error: `Không tìm thấy đơn hàng mã "${orderCode}".`,
        });
        return;
      }

      if (order.payment_status === 'paid') {
        res.status(400).json({
          ok: false,
          error: `Đơn hàng "${orderCode}" đã thanh toán thành công, không thể từ chối.`,
        });
        return;
      }

      if (order.payment_status === 'rejected') {
        res.status(400).json({
          ok: false,
          error: `Đơn hàng "${orderCode}" đã ở trạng thái từ chối trước đó.`,
        });
        return;
      }

      if (order.payment_status !== 'pending') {
        res.status(400).json({
          ok: false,
          error: `Chỉ có thể từ chối đơn hàng đang ở trạng thái chờ thanh toán (pending). Trạng thái hiện tại: "${order.payment_status}".`,
        });
        return;
      }

      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
      if (reason.length < 3 || reason.length > 500) {
        res.status(400).json({
          ok: false,
          error: 'Lý do từ chối đơn hàng bắt buộc phải có độ dài từ 3 đến 500 ký tự.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const adminActor = req.user?.email || 'admin';
      const updatedOrder = await dbService.updateOrderStatus(
        order.order_code,
        {
          payment_status: 'rejected',
          rejected_reason: reason,
          rejected_at: nowIso,
          rejected_by: adminActor,
        },
        { expectedCurrentStatus: 'pending' }
      );

      if (!updatedOrder) {
        res.status(409).json({
          ok: false,
          error: `Trạng thái đơn hàng ${order.order_code} đã thay đổi trước đó. Vui lòng tải lại danh sách đơn hàng.`,
        });
        return;
      }

      telegramService
        .notifyOrderRejected(updatedOrder, reason, adminActor)
        .catch((teleErr: any) => {
          console.warn(
            '[adminController.rejectOrder] Telegram notification error:',
            teleErr?.message || teleErr
          );
        });

      res.json({
        ok: true,
        message: `Đã từ chối đơn hàng ${order.order_code}.`,
        order: updatedOrder,
      });
    } catch (err: any) {
      console.error('[adminController.rejectOrder] Error:', err);
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi xử lý từ chối đơn hàng.',
        details: err?.stack || String(err),
      });
    }
  },

  /**
   * POST /api/admin/orders/:orderCode/reopen
   * Khôi phục đơn hàng từ trạng thái rejected về pending để có thể duyệt lại khi cần.
   */
  async reopenRejectedOrder(req: Request, res: Response): Promise<void> {
    try {
      const orderCode = String(req.params.orderCode || '').trim().toUpperCase();
      if (!orderCode) {
        res.status(400).json({
          ok: false,
          error: 'Vui lòng cung cấp mã đơn hàng hợp lệ.',
        });
        return;
      }

      const order = await dbService.getOrderByCode(orderCode);
      if (!order) {
        res.status(404).json({
          ok: false,
          error: `Không tìm thấy đơn hàng mã "${orderCode}".`,
        });
        return;
      }

      if (order.payment_status !== 'rejected') {
        res.status(400).json({
          ok: false,
          error: 'Chỉ có thể khôi phục đơn hàng đang ở trạng thái từ chối (rejected).',
        });
        return;
      }

      const updatedOrder = await dbService.updateOrderStatus(
        order.order_code,
        {
          payment_status: 'pending',
          rejected_reason: '',
          rejected_at: null,
          rejected_by: '',
          customer_note: stripRejectedTagFromNote(order.customer_note),
        },
        { expectedCurrentStatus: 'rejected' }
      );

      if (!updatedOrder) {
        res.status(409).json({
          ok: false,
          error: `Trạng thái đơn hàng ${order.order_code} đã thay đổi trước đó. Vui lòng tải lại danh sách đơn hàng.`,
        });
        return;
      }

      const previousReason = order.rejected_reason || '';
      const adminActor = req.user?.email || 'admin';

      telegramService
        .notifyOrderReopened(updatedOrder, {
          adminEmail: adminActor,
          previousReason,
        })
        .catch((teleErr: any) => {
          console.warn(
            '[adminController.reopenRejectedOrder] Telegram notification error:',
            teleErr?.message || teleErr
          );
        });

      res.json({
        ok: true,
        message: `Đã khôi phục đơn hàng ${order.order_code} về trạng thái chờ duyệt (pending).`,
        order: updatedOrder,
      });
    } catch (err: any) {
      console.error('[adminController.reopenRejectedOrder] Error:', err);
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi xử lý khôi phục đơn hàng về pending.',
        details: err?.stack || String(err),
      });
    }
  },

  /**
   * POST /api/admin/orders/:orderCode/apply-quote
   * Hướng 2: Admin nhập giá áp thủ công cho đơn hàng đang awaiting_quote -> chuyển sang pending kèm VietQR
   */
  async applyManualQuoteToOrder(req: Request, res: Response): Promise<void> {
    try {
      const orderCode = String(req.params.orderCode || '').trim().toUpperCase();
      if (!orderCode) {
        res.status(400).json({ ok: false, error: 'Vui lòng cung cấp mã đơn hàng hợp lệ.' });
        return;
      }

      const order = await dbService.getOrderByCode(orderCode);
      if (!order) {
        res.status(404).json({ ok: false, error: `Không tìm thấy đơn hàng mã "${orderCode}".` });
        return;
      }

      if (order.payment_status !== 'awaiting_quote') {
        res.status(400).json({
          ok: false,
          error: `Chỉ áp giá thủ công cho đơn hàng đang chờ báo giá (awaiting_quote). Trạng thái hiện tại: ${order.payment_status}.`,
        });
        return;
      }

      const rawAmount = Number(req.body?.quotedAmount);
      if (!Number.isFinite(rawAmount) || rawAmount < 0) {
        res.status(400).json({
          ok: false,
          error: 'Số tiền báo giá áp dụng phải là số hợp lệ >= 0.',
        });
        return;
      }

      const quotedAmount = rawAmount;
      const quoteNote = typeof req.body?.quoteNote === 'string' ? req.body.quoteNote.trim().slice(0, 500) : '';
      const adminActor = req.user?.email || 'admin';
      const nowIso = new Date().toISOString();

      const updatedOrder = await dbService.updateOrderStatus(
        order.order_code,
        {
          payment_status: 'pending',
          subtotal_amount: quotedAmount,
          discount_amount: 0,
          total_amount: quotedAmount,
          final_amount: quotedAmount,
          quoted_by: adminActor,
          quoted_at: nowIso,
          quote_note: quoteNote,
        },
        { expectedCurrentStatus: 'awaiting_quote' }
      );

      if (!updatedOrder) {
        res.status(409).json({
          ok: false,
          error: `Trạng thái đơn hàng ${order.order_code} đã thay đổi trước đó.`,
        });
        return;
      }

      const paymentInstruction = buildPaymentInstruction(updatedOrder);

      telegramService
        .notifyOrderQuoteApplied(updatedOrder, {
          quotedAmount,
          quoteNote,
          adminEmail: adminActor,
        })
        .catch((teleErr: any) => {
          console.warn(
            '[adminController.applyManualQuoteToOrder] Telegram notification error:',
            teleErr?.message || teleErr
          );
        });

      res.json({
        ok: true,
        message: `Đã áp báo giá ${quotedAmount.toLocaleString('vi-VN')}đ cho đơn ${order.order_code} và chuyển sang trạng thái chờ thanh toán VietQR.`,
        order: updatedOrder,
        paymentInstruction,
      });
    } catch (err: any) {
      console.error('[adminController.applyManualQuoteToOrder] Error:', err);
      res.status(500).json({
        ok: false,
        error: err?.message || 'Lỗi áp giá thủ công cho đơn hàng.',
        details: err?.stack || String(err),
      });
    }
  },
};
