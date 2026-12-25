import { supabaseAdmin, isSupabaseConfigured } from '../config/supabase';
import { dbService, SeedOrder } from './dbService';
import {
  addMonthsSafe,
  DEFAULT_FLASHCARD_PRICING_CONFIG,
  FlashcardPricingEngineConfig,
  FlashcardTransactionType,
  FlashcardUserContextForQuote,
  isWithinGraceDays,
  normalizePricingConfig,
} from './flashcardPricingService';

const EPOCH_EXPIRED_ISO = '1970-01-01T00:00:00.000Z';

// ── Pure Business Rule Helpers (Testable 100% in-memory) ──────────────────────

/**
 * Phương án 1: Xác định số slot học viên của Deck Word mới khi gộp vào Group
 * - Nếu Group đã từng mua mở rộng quy mô Bảng B (word_tier_upgraded = true) -> lấy word_member_quota
 * - Ngược lại (kể cả khi đang có 50 slot từ Bảng A.II) -> lấy word_default_student_slots (20)
 */
export function computeNewWordDeckSlots(
  group: { word_tier_upgraded?: boolean; word_member_quota?: number } | null | undefined,
  defaultStudentSlots: number
): number {
  if (group?.word_tier_upgraded && Number(group.word_member_quota || 0) > 0) {
    return Number(group.word_member_quota);
  }
  return Math.max(1, defaultStudentSlots);
}

/**
 * Công thức 2 (ngưỡng % cấu hình động, mặc định 50%): Đồng bộ hạn Deck Word mới với hạn Nhóm Bảng B
 */
export function computeNewWordDeckExpiry(
  baseDate: Date,
  defaultDurationMonths: number,
  groupWordPlanExpiredAt: string | null | undefined,
  syncThresholdPercent: number
): Date {
  const deckDefaultExp = addMonthsSafe(baseDate, defaultDurationMonths);
  if (!groupWordPlanExpiredAt) {
    return deckDefaultExp;
  }
  const groupExp = new Date(groupWordPlanExpiredAt);
  if (isNaN(groupExp.getTime()) || groupExp.getTime() <= deckDefaultExp.getTime()) {
    return deckDefaultExp;
  }

  const rGroupMs = groupExp.getTime() - baseDate.getTime();
  const dDefaultMs = deckDefaultExp.getTime() - baseDate.getTime();
  const ratio = Math.max(0, Math.min(100, syncThresholdPercent)) / 100;

  if (dDefaultMs >= ratio * rGroupMs) {
    return groupExp;
  }
  return deckDefaultExp;
}

/**
 * Gộp sức chứa học viên tổng của Group giữa Bảng B (word_member_quota) và Bảng A.II (system_access_quota - 1 chủ nhóm)
 */
export function computeStudentCapacity(
  wordMemberQuota: number,
  systemAccessQuota: number
): number {
  const fromWord = Math.max(0, Math.floor(wordMemberQuota || 0));
  const fromSystem = Math.max(0, Math.floor(systemAccessQuota || 0) - 1);
  return Math.max(fromWord, fromSystem);
}

/**
 * Tính toán expired_at tổng hợp từ personal_expired_at, group_expired_at và is_lifetime
 * Bảo toàn dòng user_decks (không dùng NULL cho trạng thái thu hồi vì NULL trước đây là vô hạn)
 */
export function computeEffectiveDeckExpiredAt(
  personalExpiredAt: string | null | undefined,
  groupExpiredAt: string | null | undefined,
  isLifetime: boolean = false
): string | null {
  if (isLifetime) return null;
  const times: number[] = [];
  if (personalExpiredAt) {
    const t = new Date(personalExpiredAt).getTime();
    if (!isNaN(t)) times.push(t);
  }
  if (groupExpiredAt) {
    const t = new Date(groupExpiredAt).getTime();
    if (!isNaN(t)) times.push(t);
  }
  if (times.length === 0) {
    return EPOCH_EXPIRED_ISO;
  }
  return new Date(Math.max(...times)).toISOString();
}

export function maxIsoDate(a?: string | null, b?: string | null): string | null {
  const ta = a ? new Date(a).getTime() : NaN;
  const tb = b ? new Date(b).getTime() : NaN;
  if (isNaN(ta) && isNaN(tb)) return null;
  if (isNaN(ta)) return new Date(tb).toISOString();
  if (isNaN(tb)) return new Date(ta).toISOString();
  return new Date(Math.max(ta, tb)).toISOString();
}

// ── Database Service Methods ──────────────────────────────────────────────────

export interface FlashcardPackageOrderMeta {
  transactionType: FlashcardTransactionType;
  durationMonths: number;
  addedMonths: number;
  accountCount: number;
  deltaAccounts: number;
  targetGroupId?: string | null;
  targetGroupChoice?: 'new_group' | 'add_to_existing';
  packageLabel?: string;
  googleFormProductName?: string;
  offsetAmount?: number;
  exactFinalAmount?: number;
  isManualQuote?: boolean;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const flashcardEntitlementService = {
  async getPricingConfig(): Promise<FlashcardPricingEngineConfig> {
    try {
      const siteConfigs = await dbService.getSiteConfigs();
      const raw = siteConfigs?.flashcard_pricing_engine_config;
      return normalizePricingConfig(raw || DEFAULT_FLASHCARD_PRICING_CONFIG);
    } catch {
      return normalizePricingConfig(DEFAULT_FLASHCARD_PRICING_CONFIG);
    }
  },

  async getUserContextForQuote(userId: string): Promise<FlashcardUserContextForQuote> {
    const [userLibrary, allProducts] = await Promise.all([
      dbService.getUserLibrary(userId),
      dbService.getProducts({ includeInactive: true }),
    ]);

    const productMap = new Map<string, (typeof allProducts)[number]>();
    for (const p of allProducts) {
      if (p.slug) productMap.set(p.slug.toLowerCase().trim(), p);
      if (p.id) productMap.set(p.id.toLowerCase().trim(), p);
    }

    let hasWordProductWithDecks = false;
    const pdfDeckIds = new Set<string>();

    for (const lib of userLibrary) {
      if (!lib.is_active) continue;
      const slugKey = String(lib.product_slug || '').toLowerCase().trim();
      const prod = productMap.get(slugKey);
      const linkedDecks = Array.isArray(prod?.linked_deck_ids) ? prod!.linked_deck_ids : [];
      if (lib.format_code === 'Word' && linkedDecks.length > 0) {
        hasWordProductWithDecks = true;
      }
      if (lib.format_code === 'PDF') {
        for (const dId of linkedDecks) {
          if (dId) pdfDeckIds.add(String(dId));
        }
      }
    }

    let individualSystemSub: FlashcardUserContextForQuote['individualSystemSub'] = null;
    const allOwnedGroups: NonNullable<FlashcardUserContextForQuote['allOwnedGroups']> = [];
    let ownedPdfDeckCount = pdfDeckIds.size;

    if (isSupabaseConfigured && supabaseAdmin && UUID_REGEX.test(userId)) {
      const [{ data: subRow }, { data: ownerGroups }, { data: subGuRows }, { data: personalDecks }] =
        await Promise.all([
          supabaseAdmin
            .from('user_system_subscriptions')
            .select('last_duration_months, expired_at')
            .eq('user_id', userId)
            .maybeSingle(),
          supabaseAdmin
            .from('groups')
            .select(
              'id, name, student_capacity, word_member_quota, word_tier_upgraded, word_plan_expired_at, system_access_quota, system_access_expired_at, is_system'
            )
            .eq('owner_user_id', userId)
            .eq('is_system', false)
            .order('created_at', { ascending: true }),
          supabaseAdmin
            .from('group_users')
            .select(
              'group_id, is_subadmin, group:groups(id, name, student_capacity, word_member_quota, word_tier_upgraded, word_plan_expired_at, system_access_quota, system_access_expired_at, is_system)'
            )
            .eq('user_id', userId)
            .eq('is_subadmin', true),
          supabaseAdmin
            .from('user_decks')
            .select('deck_id, personal_expired_at')
            .eq('user_id', userId)
            .not('personal_expired_at', 'is', null),
        ]);

      if (subRow) {
        individualSystemSub = {
          last_duration_months: Number(subRow.last_duration_months || 12),
          expired_at: subRow.expired_at,
        };
      }

      const seenGroupIds = new Set<string>();
      const pushGroup = (g: any) => {
        if (!g || g.is_system || seenGroupIds.has(g.id)) return;
        seenGroupIds.add(g.id);
        allOwnedGroups.push({
          id: g.id,
          name: g.name,
          student_capacity: Number(g.student_capacity ?? 20),
          word_member_quota: Number(g.word_member_quota ?? 0),
          word_tier_upgraded: Boolean(g.word_tier_upgraded),
          word_plan_expired_at: g.word_plan_expired_at || null,
          system_access_quota: Number(g.system_access_quota ?? 0),
          system_access_expired_at: g.system_access_expired_at || null,
        });
      };

      (ownerGroups || []).forEach(pushGroup);
      (subGuRows || []).forEach((r: any) => pushGroup(r.group));

      if (Array.isArray(personalDecks) && personalDecks.length > 0 && !hasWordProductWithDecks) {
        ownedPdfDeckCount = Math.max(ownedPdfDeckCount, personalDecks.length);
      }
    }

    return {
      userId,
      individualSystemSub,
      ownedGroup: allOwnedGroups[0] || null,
      allOwnedGroups,
      hasWordProductWithDecks,
      ownedPdfDeckCount,
    };
  },

  async getUserEntitlementsSummary(userId: string) {
    const cfg = await this.getPricingConfig();
    const quoteCtx = await this.getUserContextForQuote(userId);
    const now = new Date();

    const subGrace = isWithinGraceDays(
      quoteCtx.individualSystemSub?.expired_at,
      cfg.renewal_grace_days,
      now
    );

    let studentMembership: {
      group_id: string;
      group_name: string;
      joined_at: string | null;
    } | null = null;
    let pendingActivations: any[] = [];
    const enrichedGroups: any[] = [];

    if (isSupabaseConfigured && supabaseAdmin && UUID_REGEX.test(userId)) {
      const [{ data: memberships }, { data: pendingRows }] = await Promise.all([
        supabaseAdmin
          .from('group_users')
          .select('group_id, is_subadmin, has_system_access, joined_at, group:groups(id, name, is_system)')
          .eq('user_id', userId),
        supabaseAdmin
          .from('flashcard_pending_activations')
          .select('*')
          .eq('user_id', userId)
          .eq('status', 'pending_confirm')
          .order('created_at', { ascending: false }),
      ]);

      const nonSystemStudent = (memberships || []).find(
        (m: any) => m.group && m.group.is_system === false && !m.is_subadmin
      );
      if (nonSystemStudent && (nonSystemStudent as any).group) {
        studentMembership = {
          group_id: nonSystemStudent.group_id,
          group_name: (nonSystemStudent as any).group.name || 'Nhóm học tập',
          joined_at: nonSystemStudent.joined_at || null,
        };
      }

      pendingActivations = pendingRows || [];

      for (const g of quoteCtx.allOwnedGroups || []) {
        const [{ count: activeStudents }, { count: pendingJoins }, { count: activeSysStudents }, { data: gDecks }] =
          await Promise.all([
            supabaseAdmin
              .from('group_users')
              .select('*', { count: 'exact', head: true })
              .eq('group_id', g.id)
              .eq('is_subadmin', false),
            supabaseAdmin
              .from('group_join_requests')
              .select('*', { count: 'exact', head: true })
              .eq('group_id', g.id)
              .eq('status', 'pending'),
            supabaseAdmin
              .from('group_users')
              .select('*', { count: 'exact', head: true })
              .eq('group_id', g.id)
              .eq('is_subadmin', false)
              .eq('has_system_access', true),
            supabaseAdmin
              .from('group_decks')
              .select('deck_id, max_users, expired_at, deck:decks(id, title)')
              .eq('group_id', g.id),
          ]);

        const sysGrace = isWithinGraceDays(g.system_access_expired_at, cfg.renewal_grace_days, now);
        enrichedGroups.push({
          ...g,
          active_students_count: activeStudents || 0,
          pending_join_requests_count: pendingJoins || 0,
          active_system_students_count: activeSysStudents || 0,
          system_student_slots_max: Math.max(0, g.system_access_quota - 1),
          system_is_active: sysGrace.isActive,
          system_is_in_grace: sysGrace.isInGrace,
          system_renewal_eligible: sysGrace.isEligibleForRenewalPrice,
          decks: (gDecks || []).map((gd: any) => ({
            deck_id: gd.deck_id,
            title: gd.deck?.title || 'Flashcard',
            max_users: gd.max_users,
            expired_at: gd.expired_at,
          })),
        });
      }
    }

    return {
      config: cfg,
      flashcardUrl: (process.env.FLASHCARD_URL || '').replace(/\/+$/, ''),
      individualSystemSub: quoteCtx.individualSystemSub
        ? {
            ...quoteCtx.individualSystemSub,
            is_active: subGrace.isActive,
            is_in_grace: subGrace.isInGrace,
            is_eligible_for_renewal_price: subGrace.isEligibleForRenewalPrice,
          }
        : null,
      ownedGroups: enrichedGroups,
      studentMembership,
      hasWordProductWithDecks: quoteCtx.hasWordProductWithDecks,
      ownedPdfDeckCount: quoteCtx.ownedPdfDeckCount,
      pendingActivations,
    };
  },

  async hasGrant(orderId: string, grantKey: string): Promise<boolean> {
    if (!isSupabaseConfigured || !supabaseAdmin || !UUID_REGEX.test(orderId)) {
      return false;
    }
    const { data } = await supabaseAdmin
      .from('flashcard_entitlement_grants')
      .select('id')
      .eq('order_id', orderId)
      .eq('grant_key', grantKey)
      .maybeSingle();
    return Boolean(data);
  },

  async recordGrant(params: {
    orderId: string;
    grantKey: string;
    userId: string;
    grantType: string;
    details?: Record<string, any>;
  }): Promise<boolean> {
    if (!isSupabaseConfigured || !supabaseAdmin || !UUID_REGEX.test(params.orderId) || !UUID_REGEX.test(params.userId)) {
      return true;
    }
    const { error } = await supabaseAdmin.from('flashcard_entitlement_grants').insert({
      order_id: params.orderId,
      grant_key: params.grantKey,
      user_id: params.userId,
      grant_type: params.grantType,
      grant_details: params.details || {},
    });
    if (error && error.code === '23505') {
      return false; // Already granted (idempotent)
    }
    if (error) {
      console.error('[flashcardEntitlementService] Error recording grant:', error);
      throw error;
    }
    return true;
  },

  /**
   * Điểm kích hoạt duy nhất khi đơn hàng chuyển sang PAID (từ SePay Webhook hoặc Admin duyệt tay).
   * Đảm bảo Idempotent 100% qua bảng flashcard_entitlement_grants.
   */
  async provisionOrderEntitlements(order: SeedOrder): Promise<void> {
    if (!order || order.payment_status !== 'paid') return;
    if (!isSupabaseConfigured || !supabaseAdmin) return;

    let userId = order.user_id || '';
    if (!userId && order.customer_email) {
      const u = await dbService.getUserByEmail(order.customer_email);
      if (u) userId = u.id;
    }
    if (!userId || !UUID_REGEX.test(userId) || !UUID_REGEX.test(order.id)) {
      return;
    }

    const grantKey = order.order_type === 'flashcard_package' ? 'fc_package_v1' : 'doc_flashcard_v1';
    if (await this.hasGrant(order.id, grantKey)) {
      return;
    }

    const cfg = await this.getPricingConfig();
    const now = order.paid_at ? new Date(order.paid_at) : new Date();
    const safeNow = isNaN(now.getTime()) ? new Date() : now;

    // ── Nhánh 1: Đơn mua Gói Flashcard trực tiếp từ /flashcard ──
    if (order.order_type === 'flashcard_package' && order.flashcard_order_meta) {
      const meta = order.flashcard_order_meta as FlashcardPackageOrderMeta;
      const needsLeavingStudentGroup =
        meta.transactionType === 'a1_individual_new_or_renew' ||
        meta.transactionType === 'a2_group_system_new';

      if (needsLeavingStudentGroup) {
        const studentGroup = await this.getStudentNonSystemGroup(userId);
        if (studentGroup) {
          // Học viên đang nằm trong nhóm của GV -> Cách B: treo chờ xác nhận rời nhóm cũ
          const recorded = await this.recordGrant({
            orderId: order.id,
            grantKey,
            userId,
            grantType: 'pending_way_b',
            details: { transactionType: meta.transactionType, currentGroupId: studentGroup.group_id },
          });
          if (!recorded) return;

          await supabaseAdmin.from('flashcard_pending_activations').upsert(
            {
              order_id: order.id,
              user_id: userId,
              current_group_id: studentGroup.group_id,
              activation_type: meta.transactionType,
              payload: {
                ...meta,
                totalPaidAmount: order.total_amount,
              },
              status: 'pending_confirm',
              paid_at: safeNow.toISOString(),
            },
            { onConflict: 'order_id' }
          );
          return;
        }
      }

      const recorded = await this.recordGrant({
        orderId: order.id,
        grantKey,
        userId,
        grantType: meta.transactionType,
        details: meta,
      });
      if (!recorded) return;

      await this.applyFlashcardPackageActivation(userId, order, meta, cfg, safeNow);
      return;
    }

    // ── Nhánh 2: Đơn mua Tài liệu (Word / PDF / Nâng cấp PDF -> Word / Combo) ──
    const allProducts = await dbService.getProducts({ includeInactive: true });
    const linkedDeckIds = new Set<string>();
    const productTitles: string[] = [];

    for (const item of order.items || []) {
      const cleanId = String(item.product_id || '').toLowerCase().trim();
      const prod = allProducts.find(
        (p) =>
          (p.id && p.id.toLowerCase().trim() === cleanId) ||
          (p.slug && p.slug.toLowerCase().trim() === cleanId) ||
          p.title === item.product_title
      );
      if (prod && Array.isArray(prod.linked_deck_ids)) {
        for (const dId of prod.linked_deck_ids) {
          if (dId && UUID_REGEX.test(String(dId))) {
            linkedDeckIds.add(String(dId));
          }
        }
        if (prod.linked_deck_ids.length > 0) {
          productTitles.push(prod.title);
        }
      }
    }

    const deckIdList = Array.from(linkedDeckIds);
    if (deckIdList.length === 0) {
      await this.recordGrant({
        orderId: order.id,
        grantKey,
        userId,
        grantType: 'doc_skip_no_decks',
      });
      return;
    }

    if (order.selected_format === 'PDF') {
      const recorded = await this.recordGrant({
        orderId: order.id,
        grantKey,
        userId,
        grantType: 'doc_pdf_personal',
        details: { deckIds: deckIdList },
      });
      if (!recorded) return;

      // Kịch bản 2 & 4: Mua PDF -> Chỉ cấp quyền cá nhân cho user_id, tuyệt đối không add vào group_decks
      const newExpIso = addMonthsSafe(safeNow, cfg.pdf_default_duration_months).toISOString();
      await this.grantPersonalDecksToUser(userId, deckIdList, newExpIso);
      return;
    }

    if (order.selected_format === 'Word') {
      const studentGroup = await this.getStudentNonSystemGroup(userId);
      if (studentGroup) {
        // Học viên đang nằm trong nhóm của GV mua Word -> Cách B
        const recorded = await this.recordGrant({
          orderId: order.id,
          grantKey,
          userId,
          grantType: 'pending_way_b_word',
          details: { deckIds: deckIdList, currentGroupId: studentGroup.group_id },
        });
        if (!recorded) return;

        await supabaseAdmin.from('flashcard_pending_activations').upsert(
          {
            order_id: order.id,
            user_id: userId,
            current_group_id: studentGroup.group_id,
            activation_type: 'word_document_decks',
            payload: {
              deckIds: deckIdList,
              productTitles,
            },
            status: 'pending_confirm',
            paid_at: safeNow.toISOString(),
          },
          { onConflict: 'order_id' }
        );
        return;
      }

      const recorded = await this.recordGrant({
        orderId: order.id,
        grantKey,
        userId,
        grantType: 'doc_word_group',
        details: { deckIds: deckIdList },
      });
      if (!recorded) return;

      await this.applyWordDecksToOwnerGroup(userId, deckIdList, cfg, safeNow);
    }
  },

  async getStudentNonSystemGroup(
    userId: string
  ): Promise<{ group_id: string; group_name: string } | null> {
    if (!isSupabaseConfigured || !supabaseAdmin) return null;
    const { data: memberships } = await supabaseAdmin
      .from('group_users')
      .select('group_id, is_subadmin, group:groups(id, name, is_system)')
      .eq('user_id', userId);

    const hasSubadmin = (memberships || []).some((m: any) => m.is_subadmin === true);
    if (hasSubadmin) return null;

    const studentMem = (memberships || []).find(
      (m: any) => m.group && m.group.is_system === false && !m.is_subadmin
    );
    if (!studentMem) return null;

    return {
      group_id: studentMem.group_id,
      group_name: (studentMem as any).group?.name || 'Nhóm học tập',
    };
  },

  async grantPersonalDecksToUser(
    userId: string,
    deckIds: string[],
    targetExpIso: string
  ): Promise<void> {
    if (!isSupabaseConfigured || !supabaseAdmin || deckIds.length === 0) return;
    const { data: existingRows } = await supabaseAdmin
      .from('user_decks')
      .select('deck_id, personal_expired_at, group_expired_at, is_lifetime')
      .eq('user_id', userId)
      .in('deck_id', deckIds);

    const existingMap = new Map<string, any>();
    (existingRows || []).forEach((r: any) => existingMap.set(r.deck_id, r));

    const upsertRows = deckIds.map((deckId) => {
      const ex = existingMap.get(deckId);
      const nextPersonal = maxIsoDate(ex?.personal_expired_at, targetExpIso);
      const effectiveExp = computeEffectiveDeckExpiredAt(
        nextPersonal,
        ex?.group_expired_at,
        Boolean(ex?.is_lifetime)
      );
      return {
        user_id: userId,
        deck_id: deckId,
        personal_expired_at: nextPersonal,
        expired_at: effectiveExp,
      };
    });

    await supabaseAdmin.from('user_decks').upsert(upsertRows, { onConflict: 'user_id,deck_id' });
  },

  async removeUserFromSystemGroups(userId: string): Promise<void> {
    if (!isSupabaseConfigured || !supabaseAdmin) return;
    const { data: rows } = await supabaseAdmin
      .from('group_users')
      .select('id, group_id, group:groups(is_system)')
      .eq('user_id', userId);
    const sysIds = (rows || [])
      .filter((r: any) => r.group && r.group.is_system === true)
      .map((r: any) => r.group_id);
    if (sysIds.length > 0) {
      await supabaseAdmin
        .from('group_users')
        .delete()
        .eq('user_id', userId)
        .in('group_id', sysIds);
    }
  },

  async ensureUserIsSubadmin(userId: string): Promise<void> {
    if (!isSupabaseConfigured || !supabaseAdmin) return;
    const { data: u } = await supabaseAdmin
      .from('users')
      .select('role')
      .eq('id', userId)
      .maybeSingle();
    if (u && String(u.role).toUpperCase() !== 'ADMIN' && String(u.role).toUpperCase() !== 'SUBADMIN') {
      await supabaseAdmin.from('users').update({ role: 'SUBADMIN' }).eq('id', userId);
    }
  },

  async findPrimaryOwnedGroup(userId: string): Promise<any | null> {
    if (!isSupabaseConfigured || !supabaseAdmin) return null;
    const { data: byOwner } = await supabaseAdmin
      .from('groups')
      .select('*')
      .eq('owner_user_id', userId)
      .eq('is_system', false)
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (byOwner) return byOwner;

    const { data: bySub } = await supabaseAdmin
      .from('group_users')
      .select('group:groups(*)')
      .eq('user_id', userId)
      .eq('is_subadmin', true)
      .limit(1)
      .maybeSingle();
    const grp = (bySub as any)?.group;
    if (grp && grp.is_system === false) {
      if (!grp.owner_user_id) {
        await supabaseAdmin.from('groups').update({ owner_user_id: userId }).eq('id', grp.id);
      }
      return grp;
    }
    return null;
  },

  async applyWordDecksToOwnerGroup(
    userId: string,
    deckIds: string[],
    cfg: FlashcardPricingEngineConfig,
    now: Date
  ): Promise<void> {
    if (!isSupabaseConfigured || !supabaseAdmin || deckIds.length === 0) return;

    await this.removeUserFromSystemGroups(userId);
    await this.ensureUserIsSubadmin(userId);

    const { data: userRow } = await supabaseAdmin
      .from('users')
      .select('email, full_name')
      .eq('id', userId)
      .maybeSingle();

    let group = await this.findPrimaryOwnedGroup(userId);
    const defaultWordExp = addMonthsSafe(now, cfg.word_default_duration_months);

    if (!group) {
      const defaultSlots = cfg.word_default_student_slots;
      const groupName = `Nhóm ${userRow?.full_name?.trim() || userRow?.email?.split('@')[0] || 'Giáo viên'}`;
      const { data: created, error: createErr } = await supabaseAdmin
        .from('groups')
        .insert({
          name: groupName,
          owner_user_id: userId,
          student_capacity: defaultSlots,
          max_users: defaultSlots + 1,
          word_member_quota: defaultSlots,
          word_tier_upgraded: false,
          word_plan_expired_at: defaultWordExp.toISOString(),
          system_access_quota: 0,
          system_access_expired_at: null,
          max_device_per_user: cfg.default_group_max_devices,
          is_system: false,
          branding: {
            allow_custom_branding: cfg.default_allow_custom_branding,
            show_header: true,
            show_footer: true,
            header_logo_text: null,
          },
        })
        .select('*')
        .single();

      if (createErr) throw createErr;
      group = created;

      await supabaseAdmin.from('group_users').upsert(
        {
          group_id: group.id,
          user_id: userId,
          is_subadmin: true,
          has_system_access: false,
        },
        { onConflict: 'group_id,user_id' }
      );
    } else if (!group.word_member_quota || group.word_member_quota <= 0) {
      // Group được tạo trước đây từ Bảng A.II, nay mới mua cuốn Word đầu tiên
      const defaultSlots = cfg.word_default_student_slots;
      const nextCapacity = computeStudentCapacity(defaultSlots, group.system_access_quota || 0);
      await supabaseAdmin
        .from('groups')
        .update({
          word_member_quota: defaultSlots,
          word_tier_upgraded: false,
          word_plan_expired_at: defaultWordExp.toISOString(),
          student_capacity: nextCapacity,
          max_users: nextCapacity + 1,
        })
        .eq('id', group.id);
      group.word_member_quota = defaultSlots;
      group.word_plan_expired_at = defaultWordExp.toISOString();
    }

    const slotCount = computeNewWordDeckSlots(group, cfg.word_default_student_slots);
    const deckExp = computeNewWordDeckExpiry(
      now,
      cfg.word_default_duration_months,
      group.word_plan_expired_at,
      cfg.word_new_deck_sync_threshold_percent
    );
    const deckExpIso = deckExp.toISOString();

    const groupDeckRows = deckIds.map((deckId) => ({
      group_id: group.id,
      deck_id: deckId,
      max_users: slotCount,
      expired_at: deckExpIso,
    }));
    await supabaseAdmin.from('group_decks').upsert(groupDeckRows, { onConflict: 'group_id,deck_id' });

    // Chủ nhóm cũng được tự động cấp quyền học cá nhân các bộ deck đó
    await this.grantPersonalDecksToUser(userId, deckIds, deckExpIso);
  },

  async applyFlashcardPackageActivation(
    userId: string,
    order: SeedOrder,
    meta: FlashcardPackageOrderMeta,
    cfg: FlashcardPricingEngineConfig,
    now: Date
  ): Promise<void> {
    if (!isSupabaseConfigured || !supabaseAdmin) return;

    const tx = meta.transactionType;

    // 1. A.I Cá nhân Toàn hệ thống (New / Renew)
    if (tx === 'a1_individual_new_or_renew') {
      const { data: existingSub } = await supabaseAdmin
        .from('user_system_subscriptions')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      const baseDate =
        existingSub && new Date(existingSub.expired_at) > now
          ? new Date(existingSub.expired_at)
          : now;
      const newExp = addMonthsSafe(baseDate, meta.durationMonths);

      await supabaseAdmin.from('user_system_subscriptions').upsert(
        {
          user_id: userId,
          last_duration_months: meta.durationMonths,
          last_paid_amount: Math.round(order.total_amount),
          started_at: existingSub?.started_at || now.toISOString(),
          expired_at: newExp.toISOString(),
          last_order_id: UUID_REGEX.test(order.id) ? order.id : null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id' }
      );
      return;
    }

    // 2. A.II Nhóm Toàn hệ thống (Mua mới hoặc gộp)
    if (tx === 'a2_group_system_new') {
      await this.removeUserFromSystemGroups(userId);
      await this.ensureUserIsSubadmin(userId);

      const newExp = addMonthsSafe(now, meta.durationMonths);
      const { data: userRow } = await supabaseAdmin
        .from('users')
        .select('email, full_name')
        .eq('id', userId)
        .maybeSingle();

      // Kiểm tra xem có phải nâng/gộp vào group hiện có hay tạo group mới
      let targetGroup: any = null;
      if (meta.targetGroupChoice === 'add_to_existing' && meta.targetGroupId) {
        const { data: g } = await supabaseAdmin
          .from('groups')
          .select('*')
          .eq('id', meta.targetGroupId)
          .eq('owner_user_id', userId)
          .maybeSingle();
        if (g) targetGroup = g;
      }

      if (!targetGroup) {
        // Check if user has a Word-only group without system_access yet -> merge into that primary group!
        const primaryGroup = await this.findPrimaryOwnedGroup(userId);
        if (primaryGroup && Number(primaryGroup.system_access_quota || 0) === 0) {
          targetGroup = primaryGroup;
        }
      }

      if (targetGroup) {
        const nextSystemQuota =
          meta.targetGroupChoice === 'add_to_existing'
            ? Number(targetGroup.system_access_quota || 0) + Number(meta.accountCount || 0)
            : Number(meta.accountCount || 0);
        const nextCapacity = computeStudentCapacity(
          Number(targetGroup.word_member_quota || 0),
          nextSystemQuota
        );
        const nextSysExp = maxIsoDate(targetGroup.system_access_expired_at, newExp.toISOString());

        await supabaseAdmin
          .from('groups')
          .update({
            system_access_quota: nextSystemQuota,
            system_access_expired_at: nextSysExp,
            student_capacity: nextCapacity,
            max_users: nextCapacity + 1,
          })
          .eq('id', targetGroup.id);

        await supabaseAdmin.from('group_users').upsert(
          {
            group_id: targetGroup.id,
            user_id: userId,
            is_subadmin: true,
            has_system_access: true,
          },
          { onConflict: 'group_id,user_id' }
        );
      } else {
        const systemQuota = Number(meta.accountCount || 2);
        const studentCap = Math.max(0, systemQuota - 1);
        const groupName = `Nhóm Toàn hệ thống - ${
          userRow?.full_name?.trim() || userRow?.email?.split('@')[0] || 'Giáo viên'
        }`;

        const { data: created, error: createErr } = await supabaseAdmin
          .from('groups')
          .insert({
            name: groupName,
            owner_user_id: userId,
            student_capacity: studentCap,
            max_users: studentCap + 1,
            word_member_quota: 0,
            word_tier_upgraded: false,
            word_plan_expired_at: null,
            system_access_quota: systemQuota,
            system_access_expired_at: newExp.toISOString(),
            max_device_per_user: cfg.default_group_max_devices,
            is_system: false,
            branding: {
              allow_custom_branding: cfg.default_allow_custom_branding,
              show_header: true,
              show_footer: true,
              header_logo_text: null,
            },
          })
          .select('*')
          .single();

        if (createErr) throw createErr;

        await supabaseAdmin.from('group_users').upsert(
          {
            group_id: created.id,
            user_id: userId,
            is_subadmin: true,
            has_system_access: true,
          },
          { onConflict: 'group_id,user_id' }
        );
      }
      return;
    }

    // 3. A.III Gia hạn Nhóm Toàn hệ thống
    if (tx === 'a3_group_system_renew') {
      const targetGroup = meta.targetGroupId
        ? (await supabaseAdmin.from('groups').select('*').eq('id', meta.targetGroupId).maybeSingle()).data
        : await this.findPrimaryOwnedGroup(userId);
      if (!targetGroup) return;

      const baseDate =
        targetGroup.system_access_expired_at && new Date(targetGroup.system_access_expired_at) > now
          ? new Date(targetGroup.system_access_expired_at)
          : now;
      const nextExp = addMonthsSafe(baseDate, meta.durationMonths);

      await supabaseAdmin
        .from('groups')
        .update({ system_access_expired_at: nextExp.toISOString() })
        .eq('id', targetGroup.id);
      return;
    }

    // 4. A.II Mua thêm slot Nhóm Toàn hệ thống
    if (tx === 'a2_group_system_add_slots') {
      const targetGroup = meta.targetGroupId
        ? (await supabaseAdmin.from('groups').select('*').eq('id', meta.targetGroupId).maybeSingle()).data
        : await this.findPrimaryOwnedGroup(userId);
      if (!targetGroup) return;

      const nextSystemQuota = Math.max(
        Number(targetGroup.system_access_quota || 0),
        Number(meta.accountCount || 0)
      );
      const nextCapacity = computeStudentCapacity(
        Number(targetGroup.word_member_quota || 0),
        nextSystemQuota
      );

      await supabaseAdmin
        .from('groups')
        .update({
          system_access_quota: nextSystemQuota,
          student_capacity: nextCapacity,
          max_users: nextCapacity + 1,
        })
        .eq('id', targetGroup.id);
      return;
    }

    // 5. B1 Mở rộng slot học viên cho Nhóm Tài liệu Word
    if (tx === 'b1_word_add_slots') {
      const targetGroup = meta.targetGroupId
        ? (await supabaseAdmin.from('groups').select('*').eq('id', meta.targetGroupId).maybeSingle()).data
        : await this.findPrimaryOwnedGroup(userId);
      if (!targetGroup) return;

      const nextWordQuota = Math.max(
        Number(targetGroup.word_member_quota || 0),
        Number(meta.accountCount || 0)
      );
      const nextCapacity = computeStudentCapacity(
        nextWordQuota,
        Number(targetGroup.system_access_quota || 0)
      );

      await supabaseAdmin
        .from('groups')
        .update({
          word_member_quota: nextWordQuota,
          word_tier_upgraded: true,
          student_capacity: nextCapacity,
          max_users: nextCapacity + 1,
        })
        .eq('id', targetGroup.id);

      // Đồng bộ nâng max_users cho các bộ deck Word hiện có trong group_decks (tuyệt đối không tăng system_access_quota)
      await supabaseAdmin
        .from('group_decks')
        .update({ max_users: nextWordQuota })
        .eq('group_id', targetGroup.id);
      return;
    }

    // 6 & 7. B1 Nâng hạn năm đầu / B2 Gia hạn chu kỳ tiếp theo cho Nhóm Word
    if (tx === 'b1_word_upgrade_duration' || tx === 'b2_word_renew') {
      const targetGroup = meta.targetGroupId
        ? (await supabaseAdmin.from('groups').select('*').eq('id', meta.targetGroupId).maybeSingle()).data
        : await this.findPrimaryOwnedGroup(userId);
      if (!targetGroup) return;

      const addedMonths = Number(meta.addedMonths || meta.durationMonths || 12);
      const baseDate =
        targetGroup.word_plan_expired_at && new Date(targetGroup.word_plan_expired_at) > now
          ? new Date(targetGroup.word_plan_expired_at)
          : now;
      const nextWordExp = addMonthsSafe(baseDate, addedMonths);
      const nextWordExpIso = nextWordExp.toISOString();

      await supabaseAdmin
        .from('groups')
        .update({ word_plan_expired_at: nextWordExpIso })
        .eq('id', targetGroup.id);

      // Gia hạn toàn bộ group_decks của nhóm
      const { data: gDecks } = await supabaseAdmin
        .from('group_decks')
        .select('deck_id, expired_at')
        .eq('group_id', targetGroup.id);

      const deckIds: string[] = [];
      for (const gd of gDecks || []) {
        deckIds.push(gd.deck_id);
        const gdBase = gd.expired_at && new Date(gd.expired_at) > now ? new Date(gd.expired_at) : now;
        const gdNext = maxIsoDate(addMonthsSafe(gdBase, addedMonths).toISOString(), nextWordExpIso);
        await supabaseAdmin
          .from('group_decks')
          .update({ expired_at: gdNext })
          .eq('group_id', targetGroup.id)
          .eq('deck_id', gd.deck_id);
      }

      // Cập nhật hạn group_expired_at cho các học viên đang được gán deck trong nhóm và personal_expired_at cho chủ nhóm
      if (deckIds.length > 0) {
        await this.grantPersonalDecksToUser(userId, deckIds, nextWordExpIso);

        const { data: gudRows } = await supabaseAdmin
          .from('group_user_decks')
          .select('user_id, deck_id')
          .eq('group_id', targetGroup.id);

        for (const gud of gudRows || []) {
          const { data: ud } = await supabaseAdmin
            .from('user_decks')
            .select('personal_expired_at, group_expired_at, is_lifetime')
            .eq('user_id', gud.user_id)
            .eq('deck_id', gud.deck_id)
            .maybeSingle();
          if (ud) {
            const gBase =
              ud.group_expired_at && new Date(ud.group_expired_at) > now
                ? new Date(ud.group_expired_at)
                : now;
            const nextGroupExp = maxIsoDate(
              addMonthsSafe(gBase, addedMonths).toISOString(),
              nextWordExpIso
            );
            const eff = computeEffectiveDeckExpiredAt(
              ud.personal_expired_at,
              nextGroupExp,
              Boolean(ud.is_lifetime)
            );
            await supabaseAdmin
              .from('user_decks')
              .update({
                group_expired_at: nextGroupExp,
                expired_at: eff,
              })
              .eq('user_id', gud.user_id)
              .eq('deck_id', gud.deck_id);
          }
        }
      }
      return;
    }

    // 8. B2 Gia hạn đồng loạt các bộ deck PDF cá nhân
    if (tx === 'b2_pdf_individual_renew') {
      const addedMonths = Number(meta.addedMonths || meta.durationMonths || 12);
      const userLibrary = await dbService.getUserLibrary(userId);
      const allProducts = await dbService.getProducts({ includeInactive: true });
      const pdfDeckIds = new Set<string>();

      for (const lib of userLibrary) {
        if (!lib.is_active || lib.format_code !== 'PDF') continue;
        const slugKey = String(lib.product_slug || '').toLowerCase().trim();
        const prod = allProducts.find(
          (p) => p.slug.toLowerCase() === slugKey || p.id.toLowerCase() === slugKey
        );
        if (prod && Array.isArray(prod.linked_deck_ids)) {
          prod.linked_deck_ids.forEach((d) => {
            if (d && UUID_REGEX.test(String(d))) pdfDeckIds.add(String(d));
          });
        }
      }

      const { data: existingPersonalDecks } = await supabaseAdmin
        .from('user_decks')
        .select('deck_id, personal_expired_at, group_expired_at, is_lifetime')
        .eq('user_id', userId)
        .not('personal_expired_at', 'is', null);

      (existingPersonalDecks || []).forEach((ud: any) => pdfDeckIds.add(ud.deck_id));

      const targetIds = Array.from(pdfDeckIds);
      for (const deckId of targetIds) {
        const existing = (existingPersonalDecks || []).find((r: any) => r.deck_id === deckId);
        const baseDate =
          existing?.personal_expired_at && new Date(existing.personal_expired_at) > now
            ? new Date(existing.personal_expired_at)
            : now;
        const nextPersonal = addMonthsSafe(baseDate, addedMonths).toISOString();
        const eff = computeEffectiveDeckExpiredAt(
          nextPersonal,
          existing?.group_expired_at,
          Boolean(existing?.is_lifetime)
        );
        await supabaseAdmin.from('user_decks').upsert(
          {
            user_id: userId,
            deck_id: deckId,
            personal_expired_at: nextPersonal,
            expired_at: eff,
          },
          { onConflict: 'user_id,deck_id' }
        );
      }
    }
  },

  /**
   * Cách B: Học viên đang ở nhóm cũ bấm "Xác nhận rời nhóm cũ & Kích hoạt gói mới"
   * - Gỡ khỏi nhóm cũ (trả slot cho giáo viên cũ)
   * - Ngắt group_expired_at nhưng BẢO TOÀN 100% learned_count, progress_percent, streak & personal_expired_at
   * - Bắt đầu tính thời hạn gói mới từ NOW()
   */
  async confirmPendingActivation(
    userId: string,
    activationId: string
  ): Promise<{ ok: boolean; error?: string; activation?: any }> {
    if (!isSupabaseConfigured || !supabaseAdmin) {
      return { ok: false, error: 'Database chưa được cấu hình.' };
    }

    const now = new Date();
    const { data: activation, error: claimErr } = await supabaseAdmin
      .from('flashcard_pending_activations')
      .update({
        status: 'activated',
        activated_at: now.toISOString(),
      })
      .eq('id', activationId)
      .eq('user_id', userId)
      .eq('status', 'pending_confirm')
      .select('*')
      .maybeSingle();

    if (claimErr) {
      console.error('[flashcardEntitlementService] Claim activation error:', claimErr);
      return { ok: false, error: 'Không thể kích hoạt gói lúc này. Vui lòng thử lại sau.' };
    }
    if (!activation) {
      return { ok: false, error: 'Gói chờ kích hoạt không tồn tại hoặc đã được kích hoạt trước đó.' };
    }

    try {
      const cfg = await this.getPricingConfig();

      // 1. Gỡ khỏi các nhóm thường hiện tại (is_subadmin = false) để trả slot cho GV cũ
      const { data: memberships } = await supabaseAdmin
        .from('group_users')
        .select('id, group_id, is_subadmin, group:groups(is_system)')
        .eq('user_id', userId);

      const oldGroupIds = (memberships || [])
        .filter((m: any) => !m.is_subadmin && m.group && m.group.is_system === false)
        .map((m: any) => m.group_id);

      if (oldGroupIds.length > 0) {
        await supabaseAdmin
          .from('group_user_decks')
          .delete()
          .eq('user_id', userId)
          .in('group_id', oldGroupIds);

        await supabaseAdmin
          .from('group_users')
          .delete()
          .eq('user_id', userId)
          .in('group_id', oldGroupIds);
      }

      // 2. Ngắt group_expired_at nhưng bảo toàn tiến độ & personal_expired_at
      const { data: userDecks } = await supabaseAdmin
        .from('user_decks')
        .select('id, deck_id, personal_expired_at, group_expired_at, is_lifetime')
        .eq('user_id', userId);

      for (const ud of userDecks || []) {
        if (ud.group_expired_at !== null) {
          const eff = computeEffectiveDeckExpiredAt(
            ud.personal_expired_at,
            null,
            Boolean(ud.is_lifetime)
          );
          await supabaseAdmin
            .from('user_decks')
            .update({ group_expired_at: null, expired_at: eff })
            .eq('id', ud.id);
        }
      }

      // Hủy mọi join request pending nếu có
      await supabaseAdmin
        .from('group_join_requests')
        .update({ status: 'cancelled' })
        .eq('target_user_id', userId)
        .eq('status', 'pending');

      // 3. Kích hoạt gói mới tính thời hạn từ NOW()
      const payload = activation.payload || {};
      if (activation.activation_type === 'word_document_decks') {
        const deckIds = Array.isArray(payload.deckIds) ? payload.deckIds : [];
        await this.applyWordDecksToOwnerGroup(userId, deckIds, cfg, now);
      } else {
        const orderStub: SeedOrder = {
          id: activation.order_id,
          user_id: userId,
          order_code: '',
          customer_name: '',
          customer_email: '',
          customer_phone: '',
          customer_group: 'Học sinh',
          selected_format: 'Flashcard',
          flashcard_quantity: Number(payload.accountCount || 1),
          need_invoice: false,
          invoice_tax_or_cccd: '',
          invoice_address: '',
          subtotal_amount: Number(payload.totalPaidAmount || 0),
          discount_percent: 0,
          discount_amount: 0,
          total_amount: Number(payload.totalPaidAmount || 0),
          payment_method: 'sepay',
          payment_status: 'paid',
          google_form_submitted: true,
          created_at: now.toISOString(),
          items: [],
        };
        await this.applyFlashcardPackageActivation(userId, orderStub, payload, cfg, now);
      }

      return { ok: true, activation };
    } catch (err) {
      await supabaseAdmin
        .from('flashcard_pending_activations')
        .update({ status: 'pending_confirm', activated_at: null })
        .eq('id', activationId)
        .eq('user_id', userId);
      throw err;
    }
  },
};
