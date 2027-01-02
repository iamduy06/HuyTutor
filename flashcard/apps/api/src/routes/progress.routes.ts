import { Router } from 'express';
import type { Request, Response } from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { z } from 'zod';
import { updateProgressSchema, hasFullAccess, EPOCH_EXPIRED_ISO } from '@huytutor/shared';
import { getAdminClient } from '../config/supabase.js';
import { accessService } from '../services/accessService.js';

const router = Router();

// GET /progress?deck_id=<uuid>
router.get(
  '/progress',
  requireAuth,
  validate({ query: z.object({ deck_id: z.string().min(1, 'deck_id required') }) }),
  async (req: Request, res: Response) => {
    const user = req.user!;
    const deckId = req.query.deck_id as string;

  const admin = getAdminClient();
  const { data } = await admin
    .from('user_decks')
    .select('streak, learned_count, progress_percent, last_studied_at')
    .eq('user_id', user.id)
    .eq('deck_id', deckId)
    .maybeSingle();

  return res.status(200).json({ progress: data ?? null });
});

// POST /progress
router.post(
  '/progress',
  requireAuth,
  validate({ body: updateProgressSchema }),
  async (req: Request, res: Response) => {
    const user = req.user!;
    const { deck_id, learned_count, progress_percent } = req.body;
    const admin = getAdminClient();

    // Check deck permissions
    const [{ data: deck }, { data: existing }, systemAccess] = await Promise.all([
      admin.from('decks').select('access_level').eq('id', deck_id).single(),
      admin
        .from('user_decks')
        .select('streak, last_studied_at, learned_count, progress_percent, expired_at, is_lifetime')
        .eq('user_id', user.id)
        .eq('deck_id', deck_id)
        .maybeSingle(),
      accessService.getUserSystemAccess(admin, user.id),
    ]);

    if (!deck) {
      return res.status(404).json({ error: 'Deck not found' });
    }

    const levels = (deck.access_level ?? {}) as {
      public?: boolean;
      auth?: boolean;
      paid?: boolean;
    };
    const isFreeAccess = levels.public === true || levels.auth === true;
    const isPaidOnly = levels.paid === true && !isFreeAccess;

    if (!isFreeAccess && user.role !== 'ADMIN') {
      if (!levels.paid) {
        return res.status(403).json({ error: 'Forbidden: Gói học chưa được kích hoạt hoặc chỉ ở chế độ xem thử' });
      }
      if (!systemAccess.hasAccess && (!existing || !hasFullAccess(existing.expired_at, Boolean(existing.is_lifetime)))) {
        return res.status(403).json({ error: 'Forbidden: Gói học chưa được kích hoạt hoặc đã hết hạn' });
      }
    }

    const now = new Date();
    const lastStudied = existing?.last_studied_at ? new Date(existing.last_studied_at) : null;
    let streak = existing?.streak ?? 0;

    const clientTz = (req.headers['x-timezone'] as string) || 'Asia/Ho_Chi_Minh';
    function getLocalDateString(d: Date, timeZone: string): string {
      try {
        return new Intl.DateTimeFormat('en-CA', {
          timeZone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(d);
      } catch {
        return d.toISOString().slice(0, 10);
      }
    }

    const todayStr = getLocalDateString(now, clientTz);
    const lastStr = lastStudied ? getLocalDateString(lastStudied, clientTz) : null;

    if (lastStr) {
      const diffDays = Math.round((new Date(todayStr).getTime() - new Date(lastStr).getTime()) / (86400 * 1000));

      if (diffDays === 0) {
        // Same day: keep and ensure minimum 1 streak when studying
        streak = Math.max(1, streak);
      } else if (diffDays === 1) {
        // Yesterday: increment streak
        streak = Math.max(1, streak) + 1;
      } else if (diffDays > 1) {
        // Missed day: reset streak to 1
        streak = 1;
      } else {
        // diffDays < 0 (out-of-order request): keep streak
        streak = Math.max(1, streak);
      }
    } else {
      streak = 1;
    }

    const upsertPayload: Record<string, any> = {
      user_id: user.id,
      deck_id,
      learned_count: Math.max(learned_count ?? 0, existing?.learned_count ?? 0),
      progress_percent: Math.max(progress_percent ?? 0, existing?.progress_percent ?? 0),
      streak,
      last_studied_at: now.toISOString(),
    };
    if (!existing && isPaidOnly) {
      // Bảo toàn trạng thái chưa sở hữu deck riêng khi lưu tiến độ cho người dùng Toàn hệ thống / ADMIN
      upsertPayload.expired_at = EPOCH_EXPIRED_ISO;
      upsertPayload.is_lifetime = false;
    }

    const { error } = await admin
      .from('user_decks')
      .upsert(upsertPayload, { onConflict: 'user_id,deck_id' });

    if (error) {
      return res.status(500).json({
        success: false,
        error: {
          code: 'DATABASE_ERROR',
          message: 'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.',
        },
      });
    }

    return res.status(200).json({ success: true, streak });
  }
);

export default router;
