import { supabaseAdmin, isSupabaseConfigured } from '../../config/supabase';
import { computeCartHash } from '../../utils/hash';
import { localStore } from './localStore';
import { catalogRepo } from './catalogRepo';
import type {
  SeedCustomerGroup,
  SeedOrder,
  SeedProduct,
  SeedUser,
  SeedUserSession,
  SeedUserLibraryItem,
  CompactCartItem,
  SeedUserCart,
} from '../../types/dbTypes';

export const userRepo = {
  async getUserByEmail(email: string): Promise<SeedUser | null> {
    const cleanEmail = email.trim().toLowerCase();
    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('users')
        .select('*')
        .ilike('email', cleanEmail)
        .maybeSingle();
      if (error) localStore.handleSupabaseAuthError(error);
      if (!error && data) {
        return data as SeedUser;
      }
    }
    const db = localStore.loadLocalDb();
    const found = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
    return found ? localStore.normalizeLocalUser(found) : null;
  },

  async getUserById(id: string): Promise<SeedUser | null> {
    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('users')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (error) localStore.handleSupabaseAuthError(error);
      if (!error && data) {
        return localStore.normalizeLocalUser(data as SeedUser);
      }
    }
    const db = localStore.loadLocalDb();
    const found = db.users.find((u) => u.id === id);
    return found ? localStore.normalizeLocalUser(found) : null;
  },

  async getUserByResetToken(token: string): Promise<SeedUser | null> {
    const cleanToken = token.trim();
    if (!cleanToken) return null;
    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('users')
        .select('*')
        .eq('reset_password_token', cleanToken)
        .maybeSingle();
      if (error) localStore.handleSupabaseAuthError(error);
      if (!error && data) {
        return localStore.normalizeLocalUser(data as SeedUser);
      }
    }
    const db = localStore.loadLocalDb();
    const found = db.users.find((u) => u.reset_password_token === cleanToken);
    return found ? localStore.normalizeLocalUser(found) : null;
  },

  async createUser(payload: {
    email: string;
    password_hash: string;
    full_name: string;
    phone?: string;
    role?: 'user' | 'admin';
    customer_group?: SeedCustomerGroup;
    school_or_org?: string;
  }): Promise<SeedUser> {
    const nowIso = new Date().toISOString();
    const validGroups: readonly SeedCustomerGroup[] = [
      'Giáo viên công lập',
      'Giáo viên ngoài công lập',
      'Gia sư',
      'Học sinh',
      'Phụ huynh',
      'Chủ trung tâm',
      'Giáo viên',
      'Khác',
    ] as const;
    const group =
      payload.customer_group && validGroups.includes(payload.customer_group)
        ? payload.customer_group
        : 'Giáo viên công lập';

    let newUser: SeedUser = {
      id: `usr-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      email: payload.email.trim().toLowerCase(),
      password_hash: payload.password_hash,
      full_name: payload.full_name.trim(),
      phone: (payload.phone || '').trim(),
      role: (payload.role && String(payload.role).toUpperCase() === 'ADMIN') ? 'ADMIN' : 'USER',
      customer_group: group,
      school_or_org: (payload.school_or_org || '').trim(),
      default_invoice_address: '',
      reset_password_token: null,
      reset_password_expires_at: null,
      email_verified: false,
      is_active: true,
      last_login_at: nowIso,
      created_at: nowIso,
      updated_at: nowIso,
    };

    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('users')
        .insert({
          email: newUser.email,
          password_hash: newUser.password_hash,
          full_name: newUser.full_name,
          phone: newUser.phone,
          role: newUser.role,
          customer_group: newUser.customer_group,
          school_or_org: newUser.school_or_org,
          default_invoice_address: newUser.default_invoice_address,
          is_active: newUser.is_active,
          last_login_at: newUser.last_login_at,
        })
        .select('*')
        .single();
      if (error) localStore.handleSupabaseAuthError(error);
      if (!error && data) {
        newUser = data as SeedUser;
      }
    }

    const db = localStore.loadLocalDb();
    const existingIdx = db.users.findIndex(
      (u) => u.email.toLowerCase() === newUser.email.toLowerCase()
    );
    if (existingIdx >= 0) {
      db.users[existingIdx] = newUser;
    } else {
      db.users.push(newUser);
    }
    localStore.saveLocalDb(db);

    await userRepo.syncPaidOrdersToUserLibrary(newUser);
    return newUser;
  },

  async updateUser(id: string, updates: Partial<SeedUser>): Promise<SeedUser | null> {
    const nowIso = new Date().toISOString();
    const cleanUpdates = { ...updates, updated_at: nowIso };

    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('users')
        .update(cleanUpdates)
        .eq('id', id)
        .select('*')
        .maybeSingle();
      if (error) localStore.handleSupabaseAuthError(error);
      if (!error && data) {
        const db = localStore.loadLocalDb();
        const idx = db.users.findIndex((u) => u.id === id || u.email === data.email);
        if (idx >= 0) {
          db.users[idx] = { ...db.users[idx], ...(data as SeedUser) };
          localStore.saveLocalDb(db);
        }
        return data as SeedUser;
      }
    }

    const db = localStore.loadLocalDb();
    const idx = db.users.findIndex((u) => u.id === id);
    if (idx < 0) return null;
    db.users[idx] = {
      ...db.users[idx],
      ...cleanUpdates,
    };
    localStore.saveLocalDb(db);
    return db.users[idx];
  },

  async getAllUsers(): Promise<SeedUser[]> {
    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('users')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) localStore.handleSupabaseAuthError(error);
      if (!error && data) {
        return (data as SeedUser[]).map((u) => localStore.normalizeLocalUser(u));
      }
    }
    const db = localStore.loadLocalDb();
    return db.users.map((u) => localStore.normalizeLocalUser(u));
  },

  async createSession(params: {
    user_id: string;
    session_token: string;
    user_agent?: string;
    ip_address?: string;
    expires_at: string;
  }): Promise<SeedUserSession> {
    const nowIso = new Date().toISOString();
    let sessionRecord: SeedUserSession = {
      id: `sess-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      user_id: params.user_id,
      session_token: params.session_token,
      user_agent: (params.user_agent || 'Trình duyệt Web').slice(0, 500),
      ip_address: (params.ip_address || '127.0.0.1').slice(0, 64),
      is_revoked: false,
      expires_at: params.expires_at,
      last_active_at: nowIso,
      created_at: nowIso,
    };

    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('user_sessions')
        .insert({
          user_id: sessionRecord.user_id,
          session_token: sessionRecord.session_token,
          user_agent: sessionRecord.user_agent,
          ip_address: sessionRecord.ip_address,
          is_revoked: false,
          expires_at: sessionRecord.expires_at,
          last_active_at: nowIso,
        })
        .select('*')
        .single();
      if (error) localStore.handleSupabaseAuthError(error);
      if (!error && data) {
        sessionRecord = data as SeedUserSession;
      }
    }

    const db = localStore.loadLocalDb();
    db.user_sessions.unshift(sessionRecord);
    localStore.saveLocalDb(db);
    return sessionRecord;
  },

  async getSessionByToken(token: string): Promise<SeedUserSession | null> {
    const cleanToken = token.trim();
    if (!cleanToken) return null;

    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('user_sessions')
        .select('*')
        .eq('session_token', cleanToken)
        .maybeSingle();
      if (error) localStore.handleSupabaseAuthError(error);
      if (!error && data) {
        return data as SeedUserSession;
      }
    }

    const db = localStore.loadLocalDb();
    return db.user_sessions.find((s) => s.session_token === cleanToken) || null;
  },

  async touchSession(sessionId: string, token: string): Promise<void> {
    const nowIso = new Date().toISOString();
    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      const { error } = await supabaseAdmin
        .from('user_sessions')
        .update({ last_active_at: nowIso })
        .eq('id', sessionId);
      if (error) localStore.handleSupabaseAuthError(error);
    }
    const db = localStore.loadLocalDb();
    const idx = db.user_sessions.findIndex(
      (s) => s.id === sessionId || s.session_token === token
    );
    if (idx >= 0) {
      db.user_sessions[idx].last_active_at = nowIso;
      localStore.saveLocalDb(db);
    }
  },

  async revokeSessionByToken(token: string): Promise<boolean> {
    const cleanToken = token.trim();
    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      const { error } = await supabaseAdmin
        .from('user_sessions')
        .update({ is_revoked: true })
        .eq('session_token', cleanToken);
      if (error) localStore.handleSupabaseAuthError(error);
    }
    const db = localStore.loadLocalDb();
    let changed = false;
    for (const s of db.user_sessions) {
      if (s.session_token === cleanToken && !s.is_revoked) {
        s.is_revoked = true;
        changed = true;
      }
    }
    if (changed) localStore.saveLocalDb(db);
    return changed;
  },

  async revokeSessionById(userId: string, sessionId: string): Promise<boolean> {
    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      const { error } = await supabaseAdmin
        .from('user_sessions')
        .update({ is_revoked: true })
        .eq('id', sessionId)
        .eq('user_id', userId);
      if (error) localStore.handleSupabaseAuthError(error);
    }
    const db = localStore.loadLocalDb();
    let changed = false;
    for (const s of db.user_sessions) {
      if (s.id === sessionId && s.user_id === userId && !s.is_revoked) {
        s.is_revoked = true;
        changed = true;
      }
    }
    if (changed) localStore.saveLocalDb(db);
    return changed;
  },

  async revokeAllUserSessions(userId: string): Promise<number> {
    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      const { error } = await supabaseAdmin
        .from('user_sessions')
        .update({ is_revoked: true })
        .eq('user_id', userId);
      if (error) localStore.handleSupabaseAuthError(error);
    }
    const db = localStore.loadLocalDb();
    let count = 0;
    for (const s of db.user_sessions) {
      if (s.user_id === userId && !s.is_revoked) {
        s.is_revoked = true;
        count++;
      }
    }
    if (count > 0) localStore.saveLocalDb(db);
    return count;
  },

  async getActiveSessionCountMap(): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    const nowIso = new Date().toISOString();
    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('user_sessions')
        .select('user_id')
        .eq('is_revoked', false)
        .gt('expires_at', nowIso);
      if (!error && data) {
        for (const s of data) {
          if (s.user_id) {
            counts.set(s.user_id, (counts.get(s.user_id) || 0) + 1);
          }
        }
        return counts;
      }
    }
    const db = localStore.loadLocalDb();
    const now = new Date();
    for (const s of db.user_sessions) {
      if (!s.is_revoked && new Date(s.expires_at) > now) {
        counts.set(s.user_id, (counts.get(s.user_id) || 0) + 1);
      }
    }
    return counts;
  },

  async getUserLibraryCountMap(): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('user_library')
        .select('user_id')
        .eq('is_active', true);
      if (error) localStore.handleSupabaseAuthError(error);
      if (!error && Array.isArray(data)) {
        for (const item of data) {
          if (item.user_id) {
            counts.set(item.user_id, (counts.get(item.user_id) || 0) + 1);
          }
        }
        return counts;
      }
    }
    const db = localStore.loadLocalDb();
    for (const item of db.user_library || []) {
      if (item.user_id && item.is_active !== false) {
        counts.set(item.user_id, (counts.get(item.user_id) || 0) + 1);
      }
    }
    return counts;
  },

  async getUserLibraryOwnershipMap(): Promise<
    Map<string, Array<{ product_slug: string; product_title: string; format_code: string }>>
  > {
    const ownershipMap = new Map<
      string,
      Array<{ product_slug: string; product_title: string; format_code: string }>
    >();

    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      const PAGE_SIZE = 1000;
      let from = 0;
      let hasError = false;

      while (true) {
        const { data, error } = await supabaseAdmin
          .from('user_library')
          .select('user_id, product_slug, product_title, format_code')
          .eq('is_active', true)
          .order('id', { ascending: true })
          .range(from, from + PAGE_SIZE - 1);

        if (error) {
          localStore.handleSupabaseAuthError(error);
          hasError = true;
          break;
        }

        if (!Array.isArray(data) || data.length === 0) {
          break;
        }

        for (const item of data) {
          if (!item.user_id) continue;
          const list = ownershipMap.get(item.user_id) || [];
          list.push({
            product_slug: item.product_slug || '',
            product_title: item.product_title || '',
            format_code: item.format_code || '',
          });
          ownershipMap.set(item.user_id, list);
        }

        if (data.length < PAGE_SIZE) {
          break;
        }
        from += PAGE_SIZE;
      }

      if (!hasError) {
        return ownershipMap;
      }
      ownershipMap.clear();
    }

    const db = localStore.loadLocalDb();
    for (const item of db.user_library || []) {
      if (item.user_id && item.is_active !== false) {
        const list = ownershipMap.get(item.user_id) || [];
        list.push({
          product_slug: item.product_slug || '',
          product_title: item.product_title || '',
          format_code: item.format_code || '',
        });
        ownershipMap.set(item.user_id, list);
      }
    }
    return ownershipMap;
  },

  async getUserSessions(userId: string): Promise<SeedUserSession[]> {
    const now = new Date();
    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('user_sessions')
        .select('*')
        .eq('user_id', userId)
        .eq('is_revoked', false)
        .order('last_active_at', { ascending: false });
      if (error) localStore.handleSupabaseAuthError(error);
      if (!error && data) {
        return (data as SeedUserSession[]).filter((s) => new Date(s.expires_at) > now);
      }
    }
    const db = localStore.loadLocalDb();
    return db.user_sessions
      .filter((s) => s.user_id === userId && !s.is_revoked && new Date(s.expires_at) > now)
      .sort(
        (a, b) =>
          new Date(b.last_active_at).getTime() - new Date(a.last_active_at).getTime()
      );
  },

  async grantOrderToUserLibrary(
    order: SeedOrder,
    preloadedProducts?: SeedProduct[]
  ): Promise<void> {
    if (order.order_type === 'flashcard_package') return;
    let targetUser: SeedUser | null = null;
    if (order.user_id) {
      targetUser = await userRepo.getUserById(order.user_id);
    }
    if (!targetUser && order.customer_email) {
      targetUser = await userRepo.getUserByEmail(order.customer_email);
    }
    if (!targetUser) return;

    const allProducts =
      preloadedProducts || (await catalogRepo.getProducts({ includeInactive: true }));
    const db = localStore.loadLocalDb();
    let localChanged = false;
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    let supabaseLibRows: Array<{
      id?: string;
      order_code?: string;
      product_slug?: string;
      product_title?: string;
      format_code?: string;
    }> | null = null;
    let supabaseCheckOk = false;

    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data: existingRows, error } = await supabaseAdmin
        .from('user_library')
        .select('id, order_code, product_slug, product_title, format_code')
        .eq('user_id', targetUser.id);
      if (error) {
        localStore.handleSupabaseAuthError(error);
      } else {
        supabaseLibRows = Array.isArray(existingRows) ? existingRows : [];
        supabaseCheckOk = true;
      }
    }

    for (const item of order.items) {
      const matchedProduct = allProducts.find(
        (p) =>
          p.id === item.product_id ||
          p.slug === item.product_id ||
          p.title === item.product_title
      );

      // Nếu sản phẩm đã bị xóa và order_code hoặc tiêu đề+định dạng đã có trong tủ sách -> không tạo dòng UUID trùng lặp
      const rawProductId = String(item.product_id || '').trim();
      if (!matchedProduct && (!rawProductId || uuidRegex.test(rawProductId))) {
        const alreadyInSupabase =
          supabaseCheckOk &&
          supabaseLibRows !== null &&
          supabaseLibRows.some(
            (r) =>
              (order.order_code &&
                r.order_code === order.order_code &&
                r.format_code === item.format_code) ||
              (r.product_title === item.product_title && r.format_code === item.format_code)
          );
        const alreadyInLocal = db.user_library.some(
          (lib) =>
            lib.user_id === targetUser!.id &&
            ((order.order_code &&
              lib.order_code === order.order_code &&
              lib.format_code === item.format_code) ||
              (lib.product_title === item.product_title && lib.format_code === item.format_code))
        );
        if (alreadyInSupabase || alreadyInLocal) {
          continue;
        }
      }

      const productSlug = matchedProduct?.slug || rawProductId || 'tai-lieu';
      const watermarkedUrl = matchedProduct?.sample_pdf_url || '';
      const matchedFormat = matchedProduct?.formats?.find(
        (f) => f.format_code === item.format_code
      );
      const driveUrl = matchedFormat?.drive_url || '';

      if (supabaseCheckOk && supabaseAdmin && supabaseLibRows !== null) {
        const existsInSupabase = supabaseLibRows.some(
          (r) =>
            (r.product_slug === productSlug && r.format_code === item.format_code) ||
            (order.order_code &&
              r.order_code === order.order_code &&
              r.format_code === item.format_code &&
              r.product_title === item.product_title)
        );

        if (!existsInSupabase) {
          const insertPayload: Record<string, any> = {
            user_id: targetUser.id,
            order_code: order.order_code,
            product_slug: productSlug,
            product_title: item.product_title,
            format_code: item.format_code,
            access_drive_url: driveUrl,
            watermarked_pdf_url: watermarkedUrl,
            is_active: true,
          };
          if (order.id && uuidRegex.test(order.id)) {
            insertPayload.order_id = order.id;
          }
          const { error: libErr } = await supabaseAdmin
            .from('user_library')
            .upsert(insertPayload, { onConflict: 'user_id,product_slug,format_code' });
          if (libErr) {
            console.error('[dbService] Error granting order to user_library in Supabase:', libErr);
          } else {
            supabaseLibRows.push({
              order_code: order.order_code,
              product_slug: productSlug,
              product_title: item.product_title,
              format_code: item.format_code,
            });
          }
        }
      }

      const existsInLocal = db.user_library.some(
        (lib) =>
          lib.user_id === targetUser!.id &&
          ((lib.product_slug === productSlug && lib.format_code === item.format_code) ||
            (order.order_code &&
              lib.order_code === order.order_code &&
              lib.format_code === item.format_code &&
              lib.product_title === item.product_title))
      );
      if (!existsInLocal) {
        db.user_library.unshift({
          id: `lib-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
          user_id: targetUser.id,
          order_id: order.id,
          order_code: order.order_code,
          product_slug: productSlug,
          product_title: item.product_title,
          format_code: item.format_code,
          access_drive_url: driveUrl,
          watermarked_pdf_url: watermarkedUrl,
          download_count: 0,
          is_active: true,
          granted_at: new Date().toISOString(),
        });
        localChanged = true;
      }
    }

    if (localChanged) {
      localStore.saveLocalDb(db);
    }
  },

  async syncPaidOrdersToUserLibrary(user: SeedUser): Promise<void> {
    if (isSupabaseConfigured && supabaseAdmin) {
      const cleanEmail = user.email.trim().toLowerCase();
      const { data, error } = await supabaseAdmin
        .from('orders')
        .select('*, order_items(*)')
        .eq('payment_status', 'paid')
        .or(`user_id.eq.${user.id},customer_email.ilike.${cleanEmail}`);
      if (!error && Array.isArray(data)) {
        const docOrderRows = data.filter((row: any) => row.order_type !== 'flashcard_package');
        if (docOrderRows.length === 0) return;

        let existingOrderCodes = new Set<string>();
        if (localStore.shouldTrySupabaseAuth()) {
          const { data: libRows, error: libErr } = await supabaseAdmin
            .from('user_library')
            .select('order_code')
            .eq('user_id', user.id);
          if (!libErr && Array.isArray(libRows)) {
            existingOrderCodes = new Set(
              libRows.map((r: any) => String(r.order_code || '').trim()).filter(Boolean)
            );
          }
        }

        const unsyncedRows = docOrderRows.filter(
          (row: any) => !row.order_code || !existingOrderCodes.has(String(row.order_code).trim())
        );
        if (unsyncedRows.length === 0) return;

        const allProducts = await catalogRepo.getProducts({ includeInactive: true });
        for (const row of unsyncedRows) {
          const ord: SeedOrder = {
            id: row.id,
            user_id: user.id,
            order_code: row.order_code,
            customer_name: row.customer_name,
            customer_email: row.customer_email,
            customer_phone: row.customer_phone,
            customer_group: row.customer_group,
            selected_format: row.selected_format,
            flashcard_quantity: row.flashcard_quantity,
            need_invoice: Boolean(row.need_invoice),
            invoice_address: row.invoice_address || '',
            subtotal_amount: Number(row.subtotal_amount || 0),
            discount_percent: Number(row.discount_percent || 0),
            discount_amount: Number(row.discount_amount || 0),
            total_amount: Number(
              row.final_amount !== undefined && row.final_amount !== null
                ? row.final_amount
                : row.total_amount
            ),
            payment_method: row.payment_method,
            payment_status: row.payment_status,
            payment_ref_id: row.payment_ref_id,
            paid_at: row.paid_at,
            view_token: row.view_token || '',
            google_form_submitted: Boolean(row.google_form_submitted),
            created_at: row.created_at,
            items: Array.isArray(row.order_items)
              ? row.order_items.map((it: any) => ({
                  product_id: it.product_id || '',
                  product_title: it.product_title,
                  google_form_product_name: it.google_form_product_name,
                  format_code: it.format_code,
                  unit_price: Number(it.unit_price),
                  quantity: Number(it.quantity),
                  subtotal: Number(it.subtotal),
                }))
              : [],
          };
          await userRepo.grantOrderToUserLibrary(ord, allProducts);
        }
        return;
      }
    }
    const db = localStore.loadLocalDb();
    const existingLocalOrderCodes = new Set(
      (db.user_library || [])
        .filter((lib) => lib.user_id === user.id && lib.order_code)
        .map((lib) => String(lib.order_code).trim())
    );
    const userPaidOrders = db.orders.filter(
      (o) =>
        o.payment_status === 'paid' &&
        o.order_type !== 'flashcard_package' &&
        (o.user_id === user.id ||
          o.customer_email.toLowerCase() === user.email.toLowerCase()) &&
        (!o.order_code || !existingLocalOrderCodes.has(String(o.order_code).trim()))
    );
    if (userPaidOrders.length === 0) return;
    const allProducts = await catalogRepo.getProducts({ includeInactive: true });
    for (const ord of userPaidOrders) {
      await userRepo.grantOrderToUserLibrary({ ...ord, user_id: user.id }, allProducts);
    }
  },

  async getUserLibrary(userId: string): Promise<SeedUserLibraryItem[]> {
    const user = await userRepo.getUserById(userId);
    if (user) {
      await userRepo.syncPaidOrdersToUserLibrary(user);
    }

    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('user_library')
        .select('*')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('granted_at', { ascending: false });
      if (error) localStore.handleSupabaseAuthError(error);
      if (!error && data) {
        return data as SeedUserLibraryItem[];
      }
    }

    const db = localStore.loadLocalDb();
    return db.user_library.filter((item) => item.user_id === userId && item.is_active);
  },

  async getUserOrders(userId: string, email: string): Promise<SeedOrder[]> {
    const cleanEmail = email.trim().toLowerCase();
    if (isSupabaseConfigured && supabaseAdmin) {
      const { data, error } = await supabaseAdmin
        .from('orders')
        .select('*, order_items(*)')
        .or(`user_id.eq.${userId},customer_email.ilike.${cleanEmail}`)
        .order('created_at', { ascending: false });
      if (!error && Array.isArray(data)) {
        return data.map((row: any) => localStore.mapSupabaseOrderRow(row));
      }
    }
    const db = localStore.loadLocalDb();
    return db.orders
      .filter(
        (o) =>
          o.user_id === userId || o.customer_email.trim().toLowerCase() === cleanEmail
      )
      .map((o) => localStore.normalizeLocalOrder(o));
  },

  /**
   * Lấy giỏ hàng đồng bộ trên máy chủ của người dùng.
   * Hỗ trợ dual-mode: Supabase `public.user_carts` với tự động fallback sang `local_db.json`.
   */
  async getUserCart(userId: string): Promise<SeedUserCart | null> {
    const cleanId = String(userId || '').trim();
    if (!cleanId) return null;

    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      try {
        const { data, error } = await supabaseAdmin
          .from('user_carts')
          .select('user_id, items, cart_hash, updated_at')
          .eq('user_id', cleanId)
          .maybeSingle();

        if (error) {
          localStore.handleSupabaseAuthError(error);
        } else if (data) {
          return {
            user_id: data.user_id,
            items: Array.isArray(data.items) ? data.items : [],
            cart_hash: data.cart_hash || '',
            updated_at: data.updated_at || new Date().toISOString(),
          };
        }
      } catch (err) {
        localStore.handleSupabaseAuthError(err);
      }
    }

    const db = localStore.loadLocalDb();
    const found = (db.user_carts || []).find((c) => c.user_id === cleanId);
    return found || null;
  },

  /**
   * Lưu / Cập nhật giỏ hàng người dùng lên máy chủ.
   * Tự động tính hash nếu client không cung cấp, hỗ trợ dual-mode.
   */
  async saveUserCart(
    userId: string,
    items: CompactCartItem[],
    cartHash?: string
  ): Promise<SeedUserCart> {
    const cleanId = String(userId || '').trim();
    const nowIso = new Date().toISOString();
    const hash =
      cartHash && typeof cartHash === 'string' && cartHash.trim()
        ? cartHash.trim()
        : computeCartHash(items);

    const cartRecord: SeedUserCart = {
      user_id: cleanId,
      items: Array.isArray(items) ? items : [],
      cart_hash: hash,
      updated_at: nowIso,
    };

    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      try {
        const { data, error } = await supabaseAdmin
          .from('user_carts')
          .upsert(
            {
              user_id: cleanId,
              items: cartRecord.items,
              cart_hash: hash,
              updated_at: nowIso,
            },
            { onConflict: 'user_id' }
          )
          .select('user_id, items, cart_hash, updated_at')
          .maybeSingle();

        if (error) {
          localStore.handleSupabaseAuthError(error);
        } else if (data) {
          return {
            user_id: data.user_id,
            items: Array.isArray(data.items) ? data.items : [],
            cart_hash: data.cart_hash || '',
            updated_at: data.updated_at || nowIso,
          };
        }
      } catch (err) {
        localStore.handleSupabaseAuthError(err);
      }
    }

    const db = localStore.loadLocalDb();
    if (!Array.isArray(db.user_carts)) {
      db.user_carts = [];
    }
    const idx = db.user_carts.findIndex((c) => c.user_id === cleanId);
    if (idx >= 0) {
      db.user_carts[idx] = cartRecord;
    } else {
      db.user_carts.push(cartRecord);
    }
    localStore.saveLocalDb(db);

    return cartRecord;
  },

  /**
   * Xóa sạch giỏ hàng người dùng trên máy chủ (ví dụ khi hoàn tất đơn hoặc xóa giỏ).
   */
  async clearUserCart(userId: string): Promise<void> {
    const cleanId = String(userId || '').trim();
    if (!cleanId) return;

    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      try {
        const { error } = await supabaseAdmin
          .from('user_carts')
          .delete()
          .eq('user_id', cleanId);

        if (error) {
          localStore.handleSupabaseAuthError(error);
        }
      } catch (err) {
        localStore.handleSupabaseAuthError(err);
      }
    }

    const db = localStore.loadLocalDb();
    if (Array.isArray(db.user_carts)) {
      db.user_carts = db.user_carts.filter((c) => c.user_id !== cleanId);
      localStore.saveLocalDb(db);
    }
  },

  /**
   * Dọn dẹp các bản ghi giỏ hàng hết hạn lưu trữ (mặc định 30 ngày theo quyết định người dùng).
   * Hỗ trợ dual-mode: Supabase delete lt + local_db filter.
   */
  async cleanupExpiredCarts(days: number = 30): Promise<number> {
    const retentionDays = Math.max(1, Math.floor(days || 30));
    const cutoffDate = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);
    const cutoffIso = cutoffDate.toISOString();
    let totalDeleted = 0;

    if (localStore.shouldTrySupabaseAuth() && supabaseAdmin) {
      try {
        const { data, error } = await supabaseAdmin
          .from('user_carts')
          .delete()
          .lt('updated_at', cutoffIso)
          .select('user_id');

        if (error) {
          localStore.handleSupabaseAuthError(error);
        } else if (Array.isArray(data)) {
          totalDeleted += data.length;
        }
      } catch (err) {
        localStore.handleSupabaseAuthError(err);
      }
    }

    const db = localStore.loadLocalDb();
    if (Array.isArray(db.user_carts)) {
      const beforeCount = db.user_carts.length;
      db.user_carts = db.user_carts.filter((c) => {
        const updatedTime = new Date(c.updated_at).getTime();
        return !isNaN(updatedTime) && updatedTime >= cutoffDate.getTime();
      });
      const localDeleted = beforeCount - db.user_carts.length;
      if (localDeleted > 0) {
        localStore.saveLocalDb(db);
      }
      if (totalDeleted === 0) {
        totalDeleted = localDeleted;
      }
    }

    return totalDeleted;
  },
};
