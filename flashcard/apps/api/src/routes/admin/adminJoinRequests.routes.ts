import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/roleGuard.js';
import { getAdminClient } from '../../config/supabase.js';
import { validate } from '../../middlewares/validate.js';
import { idParamSchema } from '@huytutor/shared';
import { computeEffectiveDeckExpiredAt } from '../../services/accessService.js';

const router = Router();
router.use('/admin', requireAuth, requireRole('ADMIN'));

const reviewJoinRequestSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  reject_reason: z.string().max(500).optional(),
});

// GET /admin/join-requests - Danh sách hàng đợi thêm học viên đã có tài khoản vào nhóm
router.get('/admin/join-requests', async (req: Request, res: Response) => {
  const admin = getAdminClient();
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'ALL';

  let query = admin
    .from('group_join_requests')
    .select(`
      id, group_id, target_user_id, requested_by, assign_all_decks, custom_expired_at,
      status, reviewed_by, reviewed_at, reject_reason, created_at,
      target_user:users!group_join_requests_target_user_id_fkey(id, email, full_name, role),
      requester:users!group_join_requests_requested_by_fkey(id, email, full_name),
      group:groups(id, name, student_capacity, max_users)
    `)
    .order('created_at', { ascending: false });

  if (statusFilter && statusFilter !== 'ALL') {
    query = query.eq('status', statusFilter);
  }

  const [{ data: requests, error }, { count: pendingCount }] = await Promise.all([
    query,
    admin
      .from('group_join_requests')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'pending'),
  ]);

  if (error) {
    return res.status(500).json({ error: error.message });
  }

  return res.status(200).json({
    requests: requests ?? [],
    pendingCount: pendingCount ?? 0,
  });
});

// POST /admin/join-requests/:id/review - Super Admin phê duyệt hoặc từ chối yêu cầu
router.post(
  '/admin/join-requests/:id/review',
  validate({ params: idParamSchema, body: reviewJoinRequestSchema }),
  async (req: Request, res: Response) => {
    const me = req.user!;
    const id = req.params.id as string;
    const { decision, reject_reason } = req.body as z.infer<typeof reviewJoinRequestSchema>;
    const admin = getAdminClient();

    const { data: jr, error: jrErr } = await admin
      .from('group_join_requests')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (jrErr || !jr) {
      return res.status(404).json({ error: 'Không tìm thấy yêu cầu.' });
    }
    if (jr.status !== 'pending') {
      return res.status(400).json({ error: `Yêu cầu này đã được xử lý (${jr.status}).` });
    }

    const nowIso = new Date().toISOString();

    if (decision === 'reject') {
      const { error: updErr } = await admin
        .from('group_join_requests')
        .update({
          status: 'rejected',
          reviewed_by: me.id,
          reviewed_at: nowIso,
          reject_reason: reject_reason?.trim() || '',
        })
        .eq('id', id)
        .eq('status', 'pending');

      if (updErr) return res.status(500).json({ error: updErr.message });
      return res.status(200).json({
        success: true,
        status: 'rejected',
        message: 'Đã từ chối yêu cầu và giải phóng slot cho nhóm.',
      });
    }

    // decision === 'approve'
    // 1. Kiểm tra target user có đang là ADMIN/SUBADMIN hoặc đã ở nhóm thường khác chưa
    const [{ data: targetUser }, { data: targetGroups }, { data: groupRow }, { count: activeStudents }] =
      await Promise.all([
        admin.from('users').select('id, role').eq('id', jr.target_user_id).maybeSingle(),
        admin
          .from('group_users')
          .select('group_id, group:groups(is_system)')
          .eq('user_id', jr.target_user_id),
        admin
          .from('groups')
          .select('id, student_capacity, max_users')
          .eq('id', jr.group_id)
          .maybeSingle(),
        admin
          .from('group_users')
          .select('*', { count: 'exact', head: true })
          .eq('group_id', jr.group_id)
          .eq('is_subadmin', false),
      ]);

    if (!targetUser || !groupRow) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản hoặc nhóm đích.' });
    }

    const targetRole = String(targetUser.role || '').toUpperCase();
    if (targetRole === 'ADMIN' || targetRole === 'SUBADMIN') {
      return res.status(400).json({ error: 'Không thể chuyển tài khoản ADMIN/SUBADMIN làm học viên nhóm.' });
    }

    const inRegularGroup = (targetGroups ?? []).some(
      (g: any) => g.group && g.group.is_system === false
    );
    if (inRegularGroup) {
      return res.status(400).json({ error: 'Học viên này đã thuộc một nhóm thường khác.' });
    }

    const cap =
      groupRow.student_capacity !== undefined && groupRow.student_capacity !== null
        ? Number(groupRow.student_capacity)
        : Math.max(0, Number(groupRow.max_users ?? 21) - 1);

    if ((activeStudents ?? 0) >= cap) {
      return res.status(400).json({ error: 'Nhóm đích đã đầy sức chứa học viên.' });
    }

    // 2. Xóa khỏi các nhóm hệ thống (is_system = true)
    const sysGroupIds = (targetGroups ?? [])
      .filter((g: any) => g.group && g.group.is_system === true)
      .map((g: any) => g.group_id);
    if (sysGroupIds.length > 0) {
      await admin
        .from('group_users')
        .delete()
        .eq('user_id', jr.target_user_id)
        .in('group_id', sysGroupIds);
    }

    // 3. Thêm vào nhóm mới
    const { error: guErr } = await admin.from('group_users').upsert(
      {
        group_id: jr.group_id,
        user_id: jr.target_user_id,
        is_subadmin: false,
        has_system_access: false,
        joined_at: nowIso,
      },
      { onConflict: 'group_id,user_id' }
    );
    if (guErr) return res.status(500).json({ error: guErr.message });

    // 4. Tự động gán các deck của nhóm nếu assign_all_decks = true
    if (jr.assign_all_decks) {
      const { data: groupDecks } = await admin
        .from('group_decks')
        .select('deck_id, max_users, expired_at')
        .eq('group_id', jr.group_id);

      for (const gd of groupDecks ?? []) {
        const max = gd.max_users != null ? Number(gd.max_users) : 20;
        const { count: used } = await admin
          .from('group_user_decks')
          .select('*', { count: 'exact', head: true })
          .eq('group_id', jr.group_id)
          .eq('deck_id', gd.deck_id);

        if ((used ?? 0) < max) {
          let finalExpiry = gd.expired_at;
          if (jr.custom_expired_at) {
            const customMs = new Date(jr.custom_expired_at).getTime();
            const gdMs = gd.expired_at ? new Date(gd.expired_at).getTime() : Infinity;
            if (!isNaN(customMs)) {
              finalExpiry = customMs < gdMs ? new Date(customMs).toISOString() : gd.expired_at;
            }
          }

          await admin.from('group_user_decks').upsert(
            {
              group_id: jr.group_id,
              user_id: jr.target_user_id,
              deck_id: gd.deck_id,
              assigned_by: jr.requested_by,
              assigned_at: nowIso,
            },
            { onConflict: 'group_id,user_id,deck_id' }
          );

          const { data: existingUD } = await admin
            .from('user_decks')
            .select('personal_expired_at, is_lifetime, progress_percent, learned_count, streak')
            .eq('user_id', jr.target_user_id)
            .eq('deck_id', gd.deck_id)
            .maybeSingle();

          const eff = computeEffectiveDeckExpiredAt(
            existingUD?.personal_expired_at,
            finalExpiry,
            Boolean(existingUD?.is_lifetime)
          );

          await admin.from('user_decks').upsert(
            {
              user_id: jr.target_user_id,
              deck_id: gd.deck_id,
              group_expired_at: finalExpiry,
              expired_at: eff,
              progress_percent: existingUD?.progress_percent ?? 0,
              learned_count: existingUD?.learned_count ?? 0,
              streak: existingUD?.streak ?? 0,
            },
            { onConflict: 'user_id,deck_id' }
          );
        }
      }
    }

    // 5. Cập nhật trạng thái yêu cầu thành approved
    const { error: doneErr } = await admin
      .from('group_join_requests')
      .update({
        status: 'approved',
        reviewed_by: me.id,
        reviewed_at: nowIso,
      })
      .eq('id', id)
      .eq('status', 'pending');

    if (doneErr) return res.status(500).json({ error: doneErr.message });

    return res.status(200).json({
      success: true,
      status: 'approved',
      message: 'Đã phê duyệt và chuyển học viên vào nhóm thành công.',
    });
  }
);

export default router;
