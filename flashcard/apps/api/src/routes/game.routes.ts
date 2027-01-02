import { Router } from 'express';
import type { Request, Response } from 'express';
import { requireAuth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { getAdminClient } from '../config/supabase.js';
import { accessService } from '../services/accessService.js';
import { extractTabs, getGameVocabQuerySchema, hasFullAccess } from '@huytutor/shared';
import type { FlashcardRow, VocabItem } from '@huytutor/shared';
import { shuffle, deduplicateVocab } from '../utils/gameUtils.js';

const router = Router();

// GET /game/vocab
router.get(
  '/game/vocab',
  requireAuth,
  validate({ query: getGameVocabQuerySchema }),
  async (req: Request, res: Response) => {
    const user = req.user!;
    const deckId = (req.query.deckId as string) ?? 'all';
    const limitParam = req.query.limit as string;
    const limit = limitParam ? parseInt(limitParam, 10) : undefined;

  const tabIdsParam = req.query.tabIds as string;
  const selectedTabIds = tabIdsParam ? tabIdsParam.split(',') : [];

  const admin = getAdminClient();

  // 1. Fetch user_decks, public/auth decks & system access
  const [{ data: userDecks, error: udErr }, { data: freeDecks }, systemAccess] = await Promise.all([
    admin
      .from('user_decks')
      .select('deck_id, expired_at, is_lifetime, deck:decks(id, title, access_level)')
      .eq('user_id', user.id),
    admin
      .from('decks')
      .select('id, title, access_level')
      .or('access_level->>public.eq.true,access_level->>auth.eq.true'),
    accessService.getUserSystemAccess(admin, user.id),
  ]);

  if (udErr) {
    return res.status(500).json({
      success: false,
      error: {
        code: 'DATABASE_ERROR',
        message: 'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.',
      },
    });
  }

  // 2. Filter accessible decks (including public/auth, A.I / A.II system access & ADMIN)
  const accessibleMap = new Map<string, { deck_id: string; title: string }>();
  for (const ud of userDecks ?? []) {
    const levels = (ud as any).deck?.access_level ?? {};
    const ok =
      user.role === 'ADMIN' ||
      levels.public ||
      levels.auth ||
      (levels.paid && (systemAccess.hasAccess || hasFullAccess(ud.expired_at, Boolean((ud as any).is_lifetime))));
    if (ok) {
      accessibleMap.set(ud.deck_id as string, {
        deck_id: ud.deck_id as string,
        title: (ud as any).deck?.title ?? ud.deck_id,
      });
    }
  }

  for (const d of freeDecks ?? []) {
    if (!accessibleMap.has(d.id)) {
      accessibleMap.set(d.id, { deck_id: d.id, title: d.title });
    }
  }

  if (systemAccess.hasAccess || user.role === 'ADMIN') {
    const { data: paidDecks } = await admin
      .from('decks')
      .select('id, title, access_level')
      .eq('access_level->>paid', 'true');
    for (const d of paidDecks ?? []) {
      if (!accessibleMap.has(d.id)) {
        accessibleMap.set(d.id, { deck_id: d.id, title: d.title });
      }
    }
  }

  const accessibleDecks = Array.from(accessibleMap.values());

  if (accessibleDecks.length === 0) {
    return res.status(200).json({ vocab: [], deckTitle: 'Tất cả', totalCount: 0 });
  }

  // 3. Determine target deck IDs
  let targetDeckIds: string[];
  let deckTitle = 'Tất cả deck';

  if (deckId === 'all') {
    targetDeckIds = accessibleDecks.map((ud) => ud.deck_id);
  } else {
    const found = accessibleDecks.find((ud) => ud.deck_id === deckId);
    if (!found) {
      return res.status(403).json({ error: 'Forbidden: deck not accessible' });
    }
    targetDeckIds = [deckId];
    deckTitle = found.title ?? deckId;
  }

  // 4. Fetch flashcards
  const { data: flashcards, error: fcErr } = await admin
    .from('flashcards')
    .select('deck_id, content')
    .in('deck_id', targetDeckIds);

  if (fcErr) {
    return res.status(500).json({
      success: false,
      error: {
        code: 'DATABASE_ERROR',
        message: 'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.',
      },
    });
  }

  // 5. Extract & filter vocab
  const allVocab: VocabItem[] = (flashcards ?? []).flatMap((row: any) => {
    let tabs = extractTabs((row as unknown as FlashcardRow).content);
    if (selectedTabIds.length > 0) {
      tabs = tabs.filter((t: any) => selectedTabIds.includes(t.id || 'default'));
    }
    return tabs.flatMap((t: any) => t.vocabulary ?? []);
  });

  // 6. Deduplicate & shuffle
  const deduped = deduplicateVocab(allVocab);
  const totalCount = deduped.length;
  const shuffled = shuffle(deduped);
  const vocab = limit ? shuffled.slice(0, limit) : shuffled;

  return res.status(200).json({ vocab, deckTitle, totalCount });
});

// GET /game/decks - List decks accessible for user's game
router.get('/game/decks', requireAuth, async (req: Request, res: Response) => {
  const user = req.user!;
  const admin = getAdminClient();

  const [{ data: userDecks, error: udErr }, { data: freeDecks }, systemAccess] = await Promise.all([
    admin
      .from('user_decks')
      .select('deck_id, expired_at, is_lifetime, deck:decks(id, title, access_level)')
      .eq('user_id', user.id),
    admin
      .from('decks')
      .select('id, title, access_level')
      .or('access_level->>public.eq.true,access_level->>auth.eq.true'),
    accessService.getUserSystemAccess(admin, user.id),
  ]);

  if (udErr) {
    return res.status(500).json({
      success: false,
      error: {
        code: 'DATABASE_ERROR',
        message: 'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.',
      },
    });
  }

  const accessibleMap = new Map<string, { deck_id: string; title: string }>();
  for (const ud of userDecks ?? []) {
    const levels = (ud as any).deck?.access_level ?? {};
    const ok =
      user.role === 'ADMIN' ||
      levels.public ||
      levels.auth ||
      (levels.paid && (systemAccess.hasAccess || hasFullAccess(ud.expired_at, Boolean((ud as any).is_lifetime))));
    if (ok) {
      accessibleMap.set(ud.deck_id as string, {
        deck_id: ud.deck_id as string,
        title: (ud as any).deck?.title ?? ud.deck_id,
      });
    }
  }

  for (const d of freeDecks ?? []) {
    if (!accessibleMap.has(d.id)) {
      accessibleMap.set(d.id, { deck_id: d.id, title: d.title });
    }
  }

  if (systemAccess.hasAccess || user.role === 'ADMIN') {
    const { data: paidDecks } = await admin
      .from('decks')
      .select('id, title, access_level')
      .eq('access_level->>paid', 'true');
    for (const d of paidDecks ?? []) {
      if (!accessibleMap.has(d.id)) {
        accessibleMap.set(d.id, { deck_id: d.id, title: d.title });
      }
    }
  }

  const accessible = Array.from(accessibleMap.values());

  if (accessible.length === 0) {
    return res.status(200).json({ decks: [] });
  }

  const deckIds = accessible.map((ud) => ud.deck_id);

  const { data: flashcards, error: fcErr } = await admin
    .from('flashcards')
    .select('deck_id, content')
    .in('deck_id', deckIds);

  if (fcErr) {
    return res.status(500).json({
      success: false,
      error: {
        code: 'DATABASE_ERROR',
        message: 'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.',
      },
    });
  }

  const wordCountMap: Record<string, number> = {};
  const tabsMap: Record<string, { id: string; label: string; wordCount: number }[]> = {};

  (flashcards ?? []).forEach((r: any) => {
    const tabs = extractTabs((r as unknown as FlashcardRow).content);
    const count = tabs.reduce((s: number, t: any) => s + (t.vocabulary?.length ?? 0), 0);
    wordCountMap[r.deck_id] = (wordCountMap[r.deck_id] ?? 0) + count;

    if (!tabsMap[r.deck_id]) tabsMap[r.deck_id] = [];
    tabs.forEach((t: any) => {
      const vCount = t.vocabulary?.length ?? 0;
      if (vCount > 0) {
        tabsMap[r.deck_id].push({
          id: t.id || 'default',
          label: t.label || t.id || 'Tab',
          wordCount: vCount,
        });
      }
    });
  });

  const deckOptions = accessible.map((ud) => ({
    deck_id: ud.deck_id,
    title: ud.title,
    wordCount: wordCountMap[ud.deck_id] ?? 0,
    tabs: tabsMap[ud.deck_id] ?? [],
  }));

  return res.status(200).json({ decks: deckOptions });
});

export default router;
