import type { SupabaseClient } from '@supabase/supabase-js';
import { EPOCH_EXPIRED_ISO } from '@huytutor/shared';
import { memoryCache } from './cacheService.js';

interface SystemAccessStatus {
  hasAccess: boolean;
  source: 'individual' | 'group' | null;
  expiredAt: string | null;
  groupId?: string | null;
  groupName?: string | null;
}

function addMonthsSafe(baseDate: Date, months: number): Date {
  const d = new Date(baseDate.getTime());
  const wholeMonths = Math.floor(months);
  const targetDay = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + wholeMonths);
  if (d.getUTCDate() !== targetDay) {
    d.setUTCDate(0);
  }
  return d;
}

function maxIsoDate(a?: string | null, b?: string | null): string | null {
  const ta = a ? new Date(a).getTime() : NaN;
  const tb = b ? new Date(b).getTime() : NaN;
  if (isNaN(ta) && isNaN(tb)) return null;
  if (isNaN(ta)) return new Date(tb).toISOString();
  if (isNaN(tb)) return new Date(ta).toISOString();
  return new Date(Math.max(ta, tb)).toISOString();
}

function computeEffectiveDeckExpiredAt(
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

async function getUserSystemAccess(
  admin: SupabaseClient,
  userId: string
): Promise<SystemAccessStatus> {
  const now = new Date();

  // 1. Check Gói Cá nhân Toàn hệ thống (A.I)
  const { data: indSub } = await admin
    .from('user_system_subscriptions')
    .select('expired_at')
    .eq('user_id', userId)
    .maybeSingle();

  let bestExpMs = 0;
  let bestSource: 'individual' | 'group' | null = null;
  let bestGroupId: string | null = null;
  let bestGroupName: string | null = null;

  if (indSub?.expired_at) {
    const expMs = new Date(indSub.expired_at).getTime();
    if (!isNaN(expMs) && expMs > now.getTime()) {
      bestExpMs = expMs;
      bestSource = 'individual';
    }
  }

  // 2. Check Gói Nhóm Toàn hệ thống (A.II)
  const { data: groupRows } = await admin
    .from('group_users')
    .select(
      'group_id, is_subadmin, has_system_access, group:groups(id, name, is_system, system_access_quota, system_access_expired_at)'
    )
    .eq('user_id', userId);

  for (const row of groupRows || []) {
    const grp = (row as any).group;
    if (!grp || grp.is_system) continue;
    const isEligible = Boolean(row.has_system_access || row.is_subadmin);
    if (!isEligible || Number(grp.system_access_quota || 0) <= 0 || !grp.system_access_expired_at) {
      continue;
    }
    const expMs = new Date(grp.system_access_expired_at).getTime();
    if (!isNaN(expMs) && expMs > now.getTime() && expMs > bestExpMs) {
      bestExpMs = expMs;
      bestSource = 'group';
      bestGroupId = grp.id;
      bestGroupName = grp.name;
    }
  }

  return {
    hasAccess: bestExpMs > now.getTime(),
    source: bestSource,
    expiredAt: bestExpMs > 0 ? new Date(bestExpMs).toISOString() : null,
    groupId: bestGroupId,
    groupName: bestGroupName,
  };
}

/**
 * Đưa học viên về nhóm hệ thống SYSTEM_REGISTERED sau khi bị gỡ khỏi nhóm thường
 */
async function moveUserToRegisteredSystemGroup(
  admin: SupabaseClient,
  userId: string
): Promise<void> {
  const { data: sysGroup } = await admin
    .from('groups')
    .select('id')
    .eq('is_system', true)
    .eq('system_type', 'SYSTEM_REGISTERED')
    .limit(1)
    .maybeSingle();

  if (sysGroup?.id) {
    await admin.from('group_users').upsert(
      {
        group_id: sysGroup.id,
        user_id: userId,
        is_subadmin: false,
        has_system_access: false,
      },
      { onConflict: 'group_id,user_id' }
    );
  }
}

/**
 * Cách B: Học viên xác nhận rời nhóm cũ để kích hoạt gói đã thanh toán ngay từ bên Flashcard
 */
async function confirmPendingActivationInFlashcard(
  admin: SupabaseClient,
  userId: string,
  activationId: string
): Promise<{ ok: boolean; error?: string; activation?: any }> {
  const now = new Date();
  const { data: activation, error: claimErr } = await admin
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
    console.error('[accessService] Claim pending activation failed:', claimErr);
    return { ok: false, error: 'Không thể kích hoạt gói lúc này. Vui lòng thử lại sau.' };
  }
  if (!activation) {
    return { ok: false, error: 'Gói chờ kích hoạt không tồn tại hoặc đã được kích hoạt trước đó.' };
  }

  try {
    // Đọc thông số cấu hình mặc định từ site_configs (nếu có)
    const { data: cfgRow } = await admin
      .from('site_configs')
      .select('value')
      .eq('key', 'flashcard_pricing_engine_config')
      .maybeSingle();
    const cfg = (cfgRow?.value || {}) as Record<string, any>;
    const defaultStudentSlots = Number(cfg.word_default_student_slots || 20);
    const defaultWordDurationMonths = Number(cfg.word_default_duration_months || 12);
    const defaultMaxDevices = Number(cfg.default_group_max_devices || 3);
    const defaultAllowBranding = cfg.default_allow_custom_branding !== false;

    // 1. Gỡ khỏi các nhóm thường hiện tại (is_subadmin = false)
    const { data: memberships } = await admin
      .from('group_users')
      .select('id, group_id, is_subadmin, group:groups(is_system)')
      .eq('user_id', userId);

    const oldGroupIds = (memberships || [])
      .filter((m: any) => !m.is_subadmin && m.group && m.group.is_system === false)
      .map((m: any) => m.group_id);

    if (oldGroupIds.length > 0) {
      await admin
        .from('group_user_decks')
        .delete()
        .eq('user_id', userId)
        .in('group_id', oldGroupIds);

      await admin
        .from('group_users')
        .delete()
        .eq('user_id', userId)
        .in('group_id', oldGroupIds);
    }

    // 2. Ngắt group_expired_at nhưng bảo toàn tiến độ & personal_expired_at
    const { data: userDecks } = await admin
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
        await admin
          .from('user_decks')
          .update({ group_expired_at: null, expired_at: eff })
          .eq('id', ud.id);
      }
    }

    await admin
      .from('group_join_requests')
      .update({ status: 'cancelled' })
      .eq('target_user_id', userId)
      .eq('status', 'pending');

    // 3. Kích hoạt gói mới tính thời hạn từ NOW()
    const payload = (activation.payload || {}) as Record<string, any>;
    const actType = activation.activation_type;

    const { data: userRow } = await admin
      .from('users')
      .select('email, full_name, role')
      .eq('id', userId)
      .maybeSingle();

    if (actType === 'a1_individual_new_or_renew') {
      const dur = Number(payload.durationMonths || 12);
      const { data: existingSub } = await admin
        .from('user_system_subscriptions')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      const baseDate =
        existingSub && new Date(existingSub.expired_at) > now
          ? new Date(existingSub.expired_at)
          : now;
      const newExp = addMonthsSafe(baseDate, dur);

      await admin.from('user_system_subscriptions').upsert(
        {
          user_id: userId,
          last_duration_months: dur,
          last_paid_amount: Math.round(Number(payload.totalPaidAmount || 0)),
          started_at: existingSub?.started_at || now.toISOString(),
          expired_at: newExp.toISOString(),
          last_order_id: activation.order_id,
          updated_at: now.toISOString(),
        },
        { onConflict: 'user_id' }
      );
    } else if (actType === 'a2_group_system_new' || actType === 'word_document_decks') {
      // Gỡ khỏi nhóm hệ thống & nâng role SUBADMIN (trừ ADMIN)
      const { data: sysRows } = await admin
        .from('group_users')
        .select('group_id, group:groups(is_system)')
        .eq('user_id', userId);
      const sysIds = (sysRows || [])
        .filter((r: any) => r.group && r.group.is_system === true)
        .map((r: any) => r.group_id);
      if (sysIds.length > 0) {
        await admin.from('group_users').delete().eq('user_id', userId).in('group_id', sysIds);
      }

      if (userRow && String(userRow.role).toUpperCase() !== 'ADMIN') {
        await admin.from('users').update({ role: 'SUBADMIN' }).eq('id', userId);
        memoryCache.invalidateUserTokens(userId);
      }

      if (actType === 'a2_group_system_new') {
        const dur = Number(payload.durationMonths || 12);
        const systemQuota = Number(payload.accountCount || 2);
        const studentCap = Math.max(0, systemQuota - 1);
        const newExp = addMonthsSafe(now, dur);
        const groupName = `Nhóm Toàn hệ thống - ${
          userRow?.full_name?.trim() || userRow?.email?.split('@')[0] || 'Giáo viên'
        }`;

        const { data: created, error: createErr } = await admin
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
            max_device_per_user: defaultMaxDevices,
            is_system: false,
            branding: {
              allow_custom_branding: defaultAllowBranding,
              show_header: true,
              show_footer: true,
              header_logo_text: null,
            },
          })
          .select('*')
          .single();
        if (createErr) throw createErr;

        await admin.from('group_users').upsert(
          {
            group_id: created.id,
            user_id: userId,
            is_subadmin: true,
            has_system_access: true,
          },
          { onConflict: 'group_id,user_id' }
        );
      } else {
        const deckIds: string[] = Array.isArray(payload.deckIds) ? payload.deckIds : [];
        const defaultWordExp = addMonthsSafe(now, defaultWordDurationMonths).toISOString();
        const groupName = `Nhóm ${
          userRow?.full_name?.trim() || userRow?.email?.split('@')[0] || 'Giáo viên'
        }`;

        const { data: created, error: createErr } = await admin
          .from('groups')
          .insert({
            name: groupName,
            owner_user_id: userId,
            student_capacity: defaultStudentSlots,
            max_users: defaultStudentSlots + 1,
            word_member_quota: defaultStudentSlots,
            word_tier_upgraded: false,
            word_plan_expired_at: defaultWordExp,
            system_access_quota: 0,
            system_access_expired_at: null,
            max_device_per_user: defaultMaxDevices,
            is_system: false,
            branding: {
              allow_custom_branding: defaultAllowBranding,
              show_header: true,
              show_footer: true,
              header_logo_text: null,
            },
          })
          .select('*')
          .single();
        if (createErr) throw createErr;

        await admin.from('group_users').upsert(
          {
            group_id: created.id,
            user_id: userId,
            is_subadmin: true,
            has_system_access: false,
          },
          { onConflict: 'group_id,user_id' }
        );

        if (deckIds.length > 0) {
          const gdRows = deckIds.map((deckId) => ({
            group_id: created.id,
            deck_id: deckId,
            max_users: defaultStudentSlots,
            expired_at: defaultWordExp,
          }));
          await admin.from('group_decks').upsert(gdRows, { onConflict: 'group_id,deck_id' });

          for (const deckId of deckIds) {
            const { data: ex } = await admin
              .from('user_decks')
              .select('personal_expired_at, group_expired_at, is_lifetime')
              .eq('user_id', userId)
              .eq('deck_id', deckId)
              .maybeSingle();
            const nextPersonal = maxIsoDate(ex?.personal_expired_at, defaultWordExp);
            const eff = computeEffectiveDeckExpiredAt(
              nextPersonal,
              ex?.group_expired_at,
              Boolean(ex?.is_lifetime)
            );
            await admin.from('user_decks').upsert(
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
      }
    }

    memoryCache.invalidateUserTokens(userId);
    return { ok: true, activation };
  } catch (err) {
    await admin
      .from('flashcard_pending_activations')
      .update({ status: 'pending_confirm', activated_at: null })
      .eq('id', activationId)
      .eq('user_id', userId);
    throw err;
  }
}

export const GROUP_UNLIMITED_EXPIRED_ISO = '9999-12-31T23:59:59.000Z';

function normalizeNullableIso(value?: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export async function assignPersonalDeck(
  admin: SupabaseClient,
  userId: string,
  deckId: string,
  expiredAt: string | null
): Promise<{ error: any }> {
  const { data: existing } = await admin
    .from('user_decks')
    .select('personal_expired_at, group_expired_at, is_lifetime, progress_percent, learned_count, streak')
    .eq('user_id', userId)
    .eq('deck_id', deckId)
    .maybeSingle();

  const personalExp = normalizeNullableIso(expiredAt);
  const isLifetime = personalExp === null;
  const effectiveExp = computeEffectiveDeckExpiredAt(
    personalExp,
    existing?.group_expired_at,
    isLifetime
  );

  const { error } = await admin.from('user_decks').upsert(
    {
      user_id: userId,
      deck_id: deckId,
      personal_expired_at: personalExp,
      is_lifetime: isLifetime,
      expired_at: effectiveExp,
      progress_percent: existing?.progress_percent ?? 0,
      learned_count: existing?.learned_count ?? 0,
      streak: existing?.streak ?? 0,
    },
    { onConflict: 'user_id,deck_id' }
  );

  return { error };
}

export async function updatePersonalDeckProgress(
  admin: SupabaseClient,
  userId: string,
  deckId: string,
  fields: {
    progress_percent?: number;
    learned_count?: number;
    expired_at?: string | null;
  }
): Promise<{ error: any }> {
  const updateFields: Record<string, any> = {};
  if (fields.progress_percent !== undefined) {
    updateFields.progress_percent = fields.progress_percent;
  }
  if (fields.learned_count !== undefined) {
    updateFields.learned_count = fields.learned_count;
  }
  if (fields.expired_at !== undefined) {
    const { data: existing } = await admin
      .from('user_decks')
      .select('group_expired_at, is_lifetime')
      .eq('user_id', userId)
      .eq('deck_id', deckId)
      .maybeSingle();

    const personalExp = normalizeNullableIso(fields.expired_at);
    const isLifetime = personalExp === null;
    updateFields.personal_expired_at = personalExp;
    updateFields.is_lifetime = isLifetime;
    updateFields.expired_at = computeEffectiveDeckExpiredAt(
      personalExp,
      existing?.group_expired_at,
      isLifetime
    );
  }

  const { error } = await admin
    .from('user_decks')
    .update(updateFields)
    .eq('user_id', userId)
    .eq('deck_id', deckId);

  return { error };
}

export async function bulkUpdatePersonalExpiry(
  admin: SupabaseClient,
  userId: string,
  expiredAt: string | null
): Promise<{ error: any }> {
  const { data: rows, error: fetchErr } = await admin
    .from('user_decks')
    .select('id, group_expired_at, is_lifetime')
    .eq('user_id', userId);

  if (fetchErr) return { error: fetchErr };

  const personalExp = normalizeNullableIso(expiredAt);
  const isLifetime = personalExp === null;
  for (const ud of rows ?? []) {
    const effectiveExp = computeEffectiveDeckExpiredAt(
      personalExp,
      ud.group_expired_at,
      isLifetime
    );
    const { error: updErr } = await admin
      .from('user_decks')
      .update({
        personal_expired_at: personalExp,
        is_lifetime: isLifetime,
        expired_at: effectiveExp,
      })
      .eq('id', ud.id);
    if (updErr) return { error: updErr };
  }

  return { error: null };
}

export async function assignGroupDecksToUser(
  admin: SupabaseClient,
  params: {
    groupId: string;
    userId: string;
    assignedBy?: string | null;
    items: Array<{ deck_id: string; expired_at: string | null }>;
  }
): Promise<void> {
  const { groupId, userId, assignedBy, items } = params;
  if (!items || items.length === 0) return;

  const nowIso = new Date().toISOString();
  const gudRows = items.map((item) => ({
    group_id: groupId,
    user_id: userId,
    deck_id: item.deck_id,
    assigned_by: assignedBy || null,
    assigned_at: nowIso,
  }));

  await admin
    .from('group_user_decks')
    .upsert(gudRows, { onConflict: 'group_id,user_id,deck_id' });

  const deckIds = items.map((i) => i.deck_id);
  const { data: existingRows } = await admin
    .from('user_decks')
    .select('deck_id, personal_expired_at, is_lifetime, progress_percent, learned_count, streak')
    .eq('user_id', userId)
    .in('deck_id', deckIds);

  const existingMap = new Map<string, any>();
  for (const row of existingRows ?? []) {
    existingMap.set(row.deck_id, row);
  }

  const userDeckRows = items.map((item) => {
    const ex = existingMap.get(item.deck_id);
    // When group_decks.expired_at is null (unlimited group access), use GROUP_UNLIMITED_EXPIRED_ISO
    // rather than is_lifetime=true so access is active while in the group and cleanly revoked on leave.
    const groupExp = normalizeNullableIso(item.expired_at) ?? GROUP_UNLIMITED_EXPIRED_ISO;
    const effectiveExp = computeEffectiveDeckExpiredAt(
      ex?.personal_expired_at,
      groupExp,
      Boolean(ex?.is_lifetime)
    );
    return {
      user_id: userId,
      deck_id: item.deck_id,
      group_expired_at: groupExp,
      expired_at: effectiveExp,
      progress_percent: ex?.progress_percent ?? 0,
      learned_count: ex?.learned_count ?? 0,
      streak: ex?.streak ?? 0,
    };
  });

  await admin.from('user_decks').upsert(userDeckRows, { onConflict: 'user_id,deck_id' });
}

export async function clearGroupDeckExpirationForUser(
  admin: SupabaseClient,
  userId: string,
  deckIds?: string[]
): Promise<void> {
  let query = admin
    .from('user_decks')
    .select('id, deck_id, personal_expired_at, group_expired_at, is_lifetime')
    .eq('user_id', userId);

  if (deckIds && deckIds.length > 0) {
    query = query.in('deck_id', deckIds);
  }

  const { data: userDecks } = await query;
  for (const ud of userDecks ?? []) {
    if (ud.group_expired_at !== null) {
      const eff = computeEffectiveDeckExpiredAt(
        ud.personal_expired_at,
        null,
        Boolean(ud.is_lifetime)
      );
      await admin
        .from('user_decks')
        .update({ group_expired_at: null, expired_at: eff })
        .eq('id', ud.id);
    }
  }
}

export async function revokeGroupDeckFromGroup(
  admin: SupabaseClient,
  groupId: string,
  deckId: string
): Promise<{ error: any }> {
  const { data: members } = await admin
    .from('group_users')
    .select('user_id')
    .eq('group_id', groupId);
  const memberIds = Array.from(new Set((members ?? []).map((m: any) => m.user_id).filter(Boolean)));

  const { error: gdDeleteError } = await admin
    .from('group_decks')
    .delete()
    .eq('group_id', groupId)
    .eq('deck_id', deckId);

  if (gdDeleteError) return { error: gdDeleteError };

  const { error: gudError } = await admin
    .from('group_user_decks')
    .delete()
    .eq('group_id', groupId)
    .eq('deck_id', deckId);

  if (gudError) {
    console.warn(`[revokeGroupDeckFromGroup] Failed to clear group_user_decks:`, gudError.message);
  }

  for (const uid of memberIds) {
    await clearGroupDeckExpirationForUser(admin, uid, [deckId]);
    memoryCache.invalidateUserTokens(uid);
  }

  return { error: null };
}

export async function removeUserFromGroupCleanly(
  admin: SupabaseClient,
  userId: string,
  options?: { groupId?: string; moveToRegistered?: boolean }
): Promise<void> {
  if (options?.groupId) {
    await admin
      .from('group_user_decks')
      .delete()
      .eq('user_id', userId)
      .eq('group_id', options.groupId);
    await admin
      .from('group_users')
      .delete()
      .eq('user_id', userId)
      .eq('group_id', options.groupId);
  } else {
    await admin.from('group_user_decks').delete().eq('user_id', userId);
    await admin.from('group_users').delete().eq('user_id', userId);
  }

  await clearGroupDeckExpirationForUser(admin, userId);

  if (options?.moveToRegistered) {
    await moveUserToRegisteredSystemGroup(admin, userId);
  }

  memoryCache.invalidateUserTokens(userId);
}

export const accessService = {
  GROUP_UNLIMITED_EXPIRED_ISO,
  computeEffectiveDeckExpiredAt,
  getUserSystemAccess,
  moveUserToRegisteredSystemGroup,
  confirmPendingActivationInFlashcard,
  assignPersonalDeck,
  updatePersonalDeckProgress,
  bulkUpdatePersonalExpiry,
  assignGroupDecksToUser,
  clearGroupDeckExpirationForUser,
  revokeGroupDeckFromGroup,
  removeUserFromGroupCleanly,
};
