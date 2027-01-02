import { supabaseAdmin, isSupabaseConfigured } from '../../config/supabase';
import { localStore } from './localStore';
import { userRepo } from './userRepo';
import type { SeedOrder } from '../../types/dbTypes';

export const orderRepo = {
  async createOrder(order: SeedOrder): Promise<SeedOrder> {
    if (isSupabaseConfigured && supabaseAdmin) {
      const insertPayload: Record<string, any> = {
        order_code: order.order_code,
        customer_name: order.customer_name,
        customer_email: order.customer_email,
        customer_phone: order.customer_phone || '',
        customer_group: order.customer_group || 'Giáo viên',
        customer_note: order.customer_note || '',
        selected_format: order.selected_format || '',
        flashcard_quantity: order.flashcard_quantity || null,
        need_invoice: Boolean(order.need_invoice),
        invoice_company: '',
        invoice_address: order.invoice_address || '',
        subtotal_amount: Math.round(order.subtotal_amount || order.total_amount),
        discount_percent: Math.round(order.discount_percent || 0),
        discount_amount: Math.round(order.discount_amount || 0),
        total_amount: Math.round(order.total_amount),
        final_amount: Math.round(order.total_amount),
        consent_order_processing: Boolean(order.consent_order_processing ?? true),
        consent_marketing_emails: Boolean(order.consent_marketing_emails),
        status:
          order.payment_status === 'paid'
            ? 'completed'
            : order.payment_status === 'rejected'
            ? 'cancelled'
            : order.payment_status === 'awaiting_quote'
            ? 'awaiting_quote'
            : 'pending',
        payment_status: order.payment_status || 'pending',
        order_type: order.order_type || 'document',
        flashcard_order_meta: order.flashcard_order_meta || null,
        payment_method: order.payment_method || 'vietqr',
        payment_ref_id: order.payment_ref_id || '',
        view_token: order.view_token || '',
        google_form_submitted: Boolean(order.google_form_submitted),
      };
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (order.user_id && uuidRegex.test(order.user_id)) {
        insertPayload.user_id = order.user_id;
      }

      const { data: insertedOrder, error } = await supabaseAdmin
        .from('orders')
        .insert(insertPayload)
        .select('*')
        .single();

      if (error) {
        console.error('[dbService] Error inserting order into Supabase:', error);
        throw error;
      }

      if (insertedOrder) {
        order.id = insertedOrder.id;
        try {
          for (const item of order.items) {
            const { error: itemErr } = await supabaseAdmin.from('order_items').insert({
              order_id: insertedOrder.id,
              ...(item.product_id && uuidRegex.test(item.product_id) ? { product_id: item.product_id } : {}),
              product_title: item.product_title,
              google_form_product_name: item.google_form_product_name || '',
              format_code: item.format_code,
              unit_price: Math.round(Number(item.unit_price) || 0),
              quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
              subtotal: Math.round(Number(item.subtotal) || 0),
            });
            if (itemErr) {
              console.error('[dbService] Error inserting order_item to Supabase:', itemErr);
              throw itemErr;
            }
          }
        } catch (itemsErr) {
          await supabaseAdmin.from('orders').delete().eq('id', insertedOrder.id);
          throw itemsErr;
        }
      }
    }

    const db = localStore.loadLocalDb();
    db.orders.unshift(order);
    localStore.saveLocalDb(db);
    return order;
  },

  async getOrderByCode(orderCode: string): Promise<SeedOrder | null> {
    const normalized = orderCode.trim().toUpperCase();
    if (isSupabaseConfigured && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('orders')
        .select('*, order_items(*)')
        .eq('order_code', normalized)
        .single();
      if (!error && data) {
        return localStore.mapSupabaseOrderRow(data);
      }
    }

    const db = localStore.loadLocalDb();
    const found = db.orders.find((o) => o.order_code.toUpperCase() === normalized);
    return found ? localStore.normalizeLocalOrder(found) : null;
  },

  async getAllOrders(): Promise<SeedOrder[]> {
    if (isSupabaseConfigured && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('orders')
        .select('*, order_items(*)')
        .order('created_at', { ascending: false });
      if (!error && data) {
        return data.map((row: any) => localStore.mapSupabaseOrderRow(row));
      }
    }
    const db = localStore.loadLocalDb();
    return db.orders.map((o) => localStore.normalizeLocalOrder(o));
  },

  async updateOrderStatus(
    orderCode: string,
    updates: {
      payment_status?: 'pending' | 'paid' | 'failed' | 'rejected' | 'awaiting_quote';
      payment_ref_id?: string;
      paid_at?: string | null;
      google_form_submitted?: boolean;
      rejected_reason?: string | null;
      rejected_at?: string | null;
      rejected_by?: string | null;
      customer_note?: string;
      subtotal_amount?: number;
      discount_amount?: number;
      total_amount?: number;
      final_amount?: number;
      quoted_by?: string | null;
      quoted_at?: string | null;
      quote_note?: string;
    },
    options?: {
      expectedCurrentStatus?: 'pending' | 'paid' | 'failed' | 'rejected' | 'awaiting_quote';
    }
  ): Promise<SeedOrder | null> {
    const normalized = orderCode.trim().toUpperCase();
    if (isSupabaseConfigured && supabaseAdmin) {
      const supabaseUpdates: Record<string, any> = {};
      if (updates.payment_status !== undefined) {
        supabaseUpdates.payment_status = updates.payment_status;
        if (updates.payment_status === 'paid') {
          supabaseUpdates.status = 'completed';
        } else if (updates.payment_status === 'rejected') {
          supabaseUpdates.status = 'cancelled';
        } else if (updates.payment_status === 'awaiting_quote') {
          supabaseUpdates.status = 'awaiting_quote';
        } else if (updates.payment_status === 'pending') {
          supabaseUpdates.status = 'pending';
        }
      }
      if (updates.subtotal_amount !== undefined) {
        supabaseUpdates.subtotal_amount = Math.round(updates.subtotal_amount);
      }
      if (updates.discount_amount !== undefined) {
        supabaseUpdates.discount_amount = Math.round(updates.discount_amount);
      }
      if (updates.total_amount !== undefined) {
        supabaseUpdates.total_amount = Math.round(updates.total_amount);
      }
      if (updates.final_amount !== undefined) {
        supabaseUpdates.final_amount = Math.round(updates.final_amount);
      }
      if (updates.quoted_by !== undefined) {
        supabaseUpdates.quoted_by = updates.quoted_by;
      }
      if (updates.quoted_at !== undefined) {
        supabaseUpdates.quoted_at = updates.quoted_at;
      }
      if (updates.quote_note !== undefined) {
        supabaseUpdates.quote_note = updates.quote_note;
      }
      if (updates.paid_at !== undefined) {
        supabaseUpdates.paid_at = updates.paid_at;
      }
      if (updates.payment_ref_id !== undefined) {
        supabaseUpdates.payment_ref_id = updates.payment_ref_id;
      }
      if (updates.google_form_submitted !== undefined) {
        supabaseUpdates.google_form_submitted = updates.google_form_submitted;
      }
      if (updates.rejected_reason !== undefined) {
        supabaseUpdates.rejected_reason = updates.rejected_reason ?? '';
      }
      if (updates.rejected_at !== undefined) {
        supabaseUpdates.rejected_at = updates.rejected_at;
      }
      if (updates.rejected_by !== undefined) {
        supabaseUpdates.rejected_by = updates.rejected_by ?? '';
      }
      if (updates.customer_note !== undefined) {
        supabaseUpdates.customer_note = updates.customer_note;
      }
      supabaseUpdates.updated_at = new Date().toISOString();

      let primaryQuery = supabaseAdmin
        .from('orders')
        .update(supabaseUpdates)
        .eq('order_code', normalized);
      if (options?.expectedCurrentStatus) {
        primaryQuery = primaryQuery.eq('payment_status', options.expectedCurrentStatus);
      }
      const { data: primaryRows, error: primaryError } = await primaryQuery.select('order_code');

      if (primaryError) {
        if (!localStore.isMissingOrderColumnError(primaryError)) {
          console.error('[dbService] Error updating order status in Supabase:', primaryError);
          throw primaryError;
        }

        let currentNote = updates.customer_note ?? '';
        if (updates.customer_note === undefined) {
          const { data: existingRow } = await supabaseAdmin
            .from('orders')
            .select('customer_note')
            .eq('order_code', normalized)
            .maybeSingle();
          currentNote =
            typeof existingRow?.customer_note === 'string' ? existingRow.customer_note : '';
        }

        const fallbackUpdates: Record<string, any> = { ...supabaseUpdates };
        delete fallbackUpdates.rejected_reason;
        delete fallbackUpdates.rejected_at;
        delete fallbackUpdates.rejected_by;

        if (updates.payment_status === 'rejected' && updates.rejected_reason) {
          fallbackUpdates.customer_note = localStore.appendRejectedTagToNote(
            currentNote,
            updates.rejected_reason
          );
        } else if (
          updates.payment_status === 'pending' ||
          updates.rejected_reason === '' ||
          updates.rejected_reason === null
        ) {
          fallbackUpdates.customer_note = localStore.stripRejectedTagFromNote(
            updates.customer_note ?? currentNote
          );
        }

        let retryQuery = supabaseAdmin
          .from('orders')
          .update(fallbackUpdates)
          .eq('order_code', normalized);
        if (options?.expectedCurrentStatus) {
          retryQuery = retryQuery.eq('payment_status', options.expectedCurrentStatus);
        }
        const { data: retryRows, error: retryError } = await retryQuery.select('order_code');

        if (retryError) {
          console.error(
            '[dbService] Error updating order status in Supabase (fallback):',
            retryError
          );
          throw retryError;
        }
        if (!Array.isArray(retryRows) || retryRows.length === 0) {
          return null;
        }
      } else if (!Array.isArray(primaryRows) || primaryRows.length === 0) {
        return null;
      }
    }

    const supabaseActive = Boolean(isSupabaseConfigured && supabaseAdmin);
    const db = localStore.loadLocalDb();
    const idx = db.orders.findIndex((o) => o.order_code.toUpperCase() === normalized);
    if (!supabaseActive) {
      if (idx < 0) {
        return null;
      }
      if (
        options?.expectedCurrentStatus &&
        db.orders[idx].payment_status !== options.expectedCurrentStatus
      ) {
        return null;
      }
    }

    let updatedOrder: SeedOrder | null = null;
    if (idx >= 0) {
      const existing = db.orders[idx];
      const isReopening = updates.payment_status === 'pending';
      const nextStatus =
        updates.payment_status === 'paid'
          ? 'completed'
          : updates.payment_status === 'rejected'
          ? 'cancelled'
          : isReopening
          ? 'pending'
          : existing.status;

      const nextOrder: SeedOrder = {
        ...existing,
        ...(updates.payment_status !== undefined
          ? { payment_status: updates.payment_status }
          : {}),
        ...(updates.total_amount !== undefined
          ? { total_amount: updates.total_amount, final_amount: updates.final_amount ?? updates.total_amount }
          : {}),
        ...(updates.subtotal_amount !== undefined
          ? { subtotal_amount: updates.subtotal_amount }
          : {}),
        ...(updates.discount_amount !== undefined
          ? { discount_amount: updates.discount_amount }
          : {}),
        ...(updates.quoted_by !== undefined ? { quoted_by: updates.quoted_by } : {}),
        ...(updates.quoted_at !== undefined ? { quoted_at: updates.quoted_at } : {}),
        ...(updates.quote_note !== undefined ? { quote_note: updates.quote_note } : {}),
        ...(updates.payment_ref_id !== undefined
          ? { payment_ref_id: updates.payment_ref_id }
          : {}),
        ...(updates.google_form_submitted !== undefined
          ? { google_form_submitted: updates.google_form_submitted }
          : {}),
        status: nextStatus,
        paid_at:
          updates.paid_at === null
            ? undefined
            : updates.paid_at !== undefined
            ? updates.paid_at
            : existing.paid_at,
        rejected_at: isReopening
          ? undefined
          : updates.rejected_at === null
          ? undefined
          : updates.rejected_at !== undefined
          ? updates.rejected_at
          : existing.rejected_at,
        rejected_reason: isReopening
          ? ''
          : updates.rejected_reason === null
          ? ''
          : updates.rejected_reason !== undefined
          ? updates.rejected_reason
          : existing.rejected_reason,
        rejected_by: isReopening
          ? ''
          : updates.rejected_by === null
          ? ''
          : updates.rejected_by !== undefined
          ? updates.rejected_by
          : existing.rejected_by,
        customer_note: isReopening
          ? localStore.stripRejectedTagFromNote(updates.customer_note ?? existing.customer_note)
          : updates.customer_note !== undefined
          ? updates.customer_note
          : existing.customer_note,
      };

      db.orders[idx] = nextOrder;
      localStore.saveLocalDb(db);
      updatedOrder = localStore.normalizeLocalOrder(nextOrder);
    } else {
      updatedOrder = await orderRepo.getOrderByCode(normalized);
    }

    if (updates.payment_status === 'paid' && updatedOrder) {
      if (updatedOrder.order_type !== 'flashcard_package') {
        await userRepo.grantOrderToUserLibrary(updatedOrder);
      }
      try {
        const { flashcardEntitlementService } = await import('../flashcardEntitlementService');
        await flashcardEntitlementService.provisionOrderEntitlements(updatedOrder);
      } catch (entErr: any) {
        console.error('[dbService] Flashcard entitlement provisioning error:', entErr?.message || entErr);
      }
    }

    return updatedOrder;
  },

  async logGoogleFormSubmission(log: {
    order_id?: string;
    order_code: string;
    product_name: string;
    payload: Record<string, string>;
    http_status: number;
    is_success: boolean;
    error_message?: string;
  }): Promise<void> {
    if (log.order_code && log.is_success) {
      await orderRepo.updateOrderStatus(log.order_code, { google_form_submitted: true });
    }
    if (isSupabaseConfigured && supabaseAdmin && log.order_id) {
      try {
        const { error } = await supabaseAdmin.from('google_form_logs').insert({
          order_id: log.order_id,
          product_name: log.product_name,
          payload: log.payload,
          http_status: log.http_status,
          is_success: log.is_success,
          error_message: log.error_message || null,
        });
        if (error && error.code !== 'PGRST205') {
          console.error('[dbService] Error logging google form submission to Supabase:', error);
        }
      } catch (err) {
        // Safe catch if table is not in schema
      }
    }
  },
};
