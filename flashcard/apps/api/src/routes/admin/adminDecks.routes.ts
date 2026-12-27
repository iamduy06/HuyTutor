import { Router } from 'express';
import type { Request, Response, NextFunction } from 'express';
import { requireAuth } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/roleGuard.js';
import { getAdminClient } from '../../config/supabase.js';
import { deckService } from '../../services/deckService.js';
import { validate } from '../../middlewares/validate.js';
import { 
  extractTabs, 
  idParamSchema,
  createDeckSchema, 
  updateDeckSchema, 
  saveFlashcardContentSchema,
  bulkTabsInputSchema,
  patchTabSchema,
  vocabItemSchema,
  bulkWordsInputSchema
} from '@huytutor/shared';
import type { FlashcardRow, Tab, VocabItem } from '@huytutor/shared';

const router = Router();
router.use('/admin', requireAuth, requireRole('ADMIN'));

// Helper to load tabs from single or multiple flashcard rows
async function loadCurrentTabs(deckId: string) {
  const rows = await deckService.fetchAllFlashcardRowsForDeck(deckId);
  const tabs: Tab[] = rows.flatMap(r => extractTabs(r.content));
  const rowId = (rows[0]?.id as string) ?? null;
  const extraIds = rows.slice(1).map(r => r.id as string);
  return { rowId, tabs, extraIds };
}

// Helper to persist updated tabs into single flashcard row
async function persistTabs(
  supabase: ReturnType<typeof getAdminClient>,
  deckId: string,
  rowId: string | null,
  tabs: Tab[],
  extraIds: string[]
): Promise<number> {
  const content = { tabs };
  if (rowId) {
    const { error } = await supabase.from('flashcards').update({ content }).eq('id', rowId);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from('flashcards').insert({ deck_id: deckId, content });
    if (error) throw new Error(error.message);
  }
  if (extraIds.length) {
    const { error } = await supabase.from('flashcards').delete().in('id', extraIds);
    if (error) throw new Error(error.message);
  }

  // SEC-011: Synchronize word_count to deck directly
  const totalWords = tabs.reduce(
    (sum, tab) => sum + (Array.isArray(tab.vocabulary) ? tab.vocabulary.length : 0),
    0
  );
  const { error: deckErr } = await supabase
    .from('decks')
    .update({ word_count: totalWords })
    .eq('id', deckId);
  if (deckErr) throw new Error(deckErr.message);

  deckService.invalidateWordCountCache();
  return totalWords;
}

function mergeBulkTabs(current: Tab[], incoming: Tab[]): { merged: Tab[]; addedCount: number; lastTabIndex: number } {
  const merged: Tab[] = [...current];
  let addedCount = 0;
  let lastTabIndex = merged.length - 1;

  incoming.forEach((rawTab, index) => {
    const cleanId = rawTab.id?.trim() || '';
    const cleanLabel = rawTab.label?.trim() || '';
    if (!cleanId && !cleanLabel) return;

    const tabId = cleanId || `tab-${Date.now()}-${index}`;
    const tabLabel = cleanLabel || cleanId;
    const vocab = Array.isArray(rawTab.vocabulary) ? rawTab.vocabulary : [];
    const existingIndex = cleanId ? merged.findIndex(t => t.id === cleanId) : -1;

    if (existingIndex >= 0) {
      const existing = merged[existingIndex];
      existing.label = tabLabel;
      existing.desc = rawTab.desc ?? existing.desc ?? '';
      existing.vocabulary = vocab;
      lastTabIndex = existingIndex;
    } else {
      merged.push({
        id: tabId,
        label: tabLabel,
        desc: rawTab.desc || '',
        vocabulary: vocab,
      });
      lastTabIndex = merged.length - 1;
    }
    addedCount++;
  });

  return { merged, addedCount, lastTabIndex };
}

// GET /admin/decks
router.get('/admin/decks', async (req: Request, res: Response) => {
  const supabase = getAdminClient();
  const { page, limit, search } = req.query;

  if (page !== undefined || limit !== undefined) {
    const pageNum = Math.max(1, parseInt((page as string) || '1', 10));
    const rawLimit = Number(limit);
    const limitNum = [10, 20, 30, 50, 100].includes(rawLimit) ? rawLimit : 20;
    const from = (pageNum - 1) * limitNum;
    const to = from + limitNum - 1;

    let query = supabase
      .from('decks')
      .select('id, title, description, level, level_min, level_max, access_level, group_id, created_at', { count: 'exact' });

    if (search && typeof search === 'string' && search.trim()) {
      query = query.ilike('title', `%${search.trim()}%`);
    }

    const { data, count, error } = await query
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) return res.status(500).json({ error: error.message });

    const wordCountMap = await deckService.getWordCountMap();
    const decks = (data ?? []).map((d: any) => ({
      ...d,
      word_count: wordCountMap[d.id] ?? 0,
      level: deckService.computeLevelStr(d.level_min, d.level_max) ?? d.level,
    }));

    const totalItems = count ?? 0;
    const totalPages = Math.ceil(totalItems / limitNum) || 1;

    return res.status(200).json({
      decks,
      pagination: {
        page: pageNum,
        limit: limitNum,
        totalItems,
        totalPages,
        hasNextPage: pageNum < totalPages,
        hasPrevPage: pageNum > 1,
      },
    });
  }

  const { data, error } = await supabase
    .from('decks')
    .select('id, title, description, level, level_min, level_max, access_level, group_id, created_at')
    .order('created_at', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });

  const wordCountMap = await deckService.getWordCountMap();

  const decks = (data ?? []).map((d: any) => ({
    ...d,
    word_count: wordCountMap[d.id] ?? 0,
    level: deckService.computeLevelStr(d.level_min, d.level_max) ?? d.level,
  }));

  return res.status(200).json({ decks });
});

// POST /admin/decks
router.post('/admin/decks', validate({ body: createDeckSchema }), async (req: Request, res: Response) => {
  const body = req.body;
  const { title, description, level, level_min, level_max, access_level, group_id } = body;
  if (!title) return res.status(400).json({ error: 'Title required' });

  const supabase = getAdminClient();
  const computedLevel = deckService.computeLevelStr(level_min ?? null, level_max ?? null) ?? level ?? null;
  const { data, error } = await supabase
    .from('decks')
    .insert({
      title,
      description: description ?? null,
      level: computedLevel,
      level_min: level_min ?? null,
      level_max: level_max ?? null,
      access_level: access_level ?? { public: false, auth: false, paid: false, preview: false },
      group_id: group_id ?? null,
    })
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });
  deckService.invalidateWordCountCache();
  return res.status(200).json({ deck: data });
});

// GET /admin/decks/:id
router.get('/admin/decks/:id', validate({ params: idParamSchema }), async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const supabase = getAdminClient();

  const { data: deck, error } = await supabase
    .from('decks')
    .select('*')
    .eq('id', id)
    .single();

  if (error || !deck) return res.status(404).json({ error: 'Deck not found' });

  const rows = await deckService.fetchAllFlashcardRowsForDeck(id);
  const tabs: Tab[] = rows.flatMap(r => extractTabs(r.content));
  const cards = tabs.flatMap((tab, tabIdx) =>
    (tab.vocabulary ?? []).map(v => ({
      _rowId: rows[0]?.id ?? '',
      _tabIndex: tabIdx,
      _tabLabel: tab.label ?? `Unit ${tabIdx + 1}`,
      content: v,
    }))
  );

  const normalizedDeck = {
    ...deck,
    level: deckService.computeLevelStr(deck.level_min, deck.level_max) ?? deck.level,
    word_count: cards.length,
  };

  return res.status(200).json({ deck: normalizedDeck, tabs, cards });
});

// PATCH & PUT /admin/decks/:id
const updateDeckHandler = async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const body = { ...req.body };
  if ('level_min' in body && 'level_max' in body && body.level === undefined) {
    body.level = deckService.computeLevelStr(body.level_min ?? null, body.level_max ?? null);
  }
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from('decks')
    .update(body)
    .eq('id', id)
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });
  deckService.invalidateWordCountCache();
  return res.status(200).json({ deck: data });
};
router.patch('/admin/decks/:id', validate({ params: idParamSchema, body: updateDeckSchema }), updateDeckHandler);
router.put('/admin/decks/:id', validate({ params: idParamSchema, body: updateDeckSchema }), updateDeckHandler);

// DELETE /admin/decks/:id
router.delete('/admin/decks/:id', validate({ params: idParamSchema }), async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const supabase = getAdminClient();

  const { error } = await supabase.from('decks').delete().eq('id', id);
  if (error) return res.status(500).json({ error: error.message });
  deckService.invalidateWordCountCache();
  return res.status(200).json({ success: true });
});

// GET /admin/decks/:id/cards
router.get('/admin/decks/:id/cards', validate({ params: idParamSchema }), async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const cards = await deckService.fetchAllFlashcardRowsForDeck(id);
  return res.status(200).json({ cards });
});

// POST /admin/decks/:id/cards
router.post('/admin/decks/:id/cards', validate({ body: saveFlashcardContentSchema }), async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const { content } = req.body;
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from('flashcards')
    .insert({ deck_id: id, content })
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });
  await deckService.syncDeckWordCount(id);
  return res.status(200).json({ card: data });
});

// PATCH /admin/decks/:id/cards/:cardId
router.patch('/admin/decks/:id/cards/:cardId', validate({ body: saveFlashcardContentSchema }), async (req: Request, res: Response) => {
  const deckId = req.params.id as string;
  const cardId = req.params.cardId as string;
  const { content } = req.body;
  const supabase = getAdminClient();

  const { data, error } = await supabase
    .from('flashcards')
    .update({ content })
    .eq('id', cardId)
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });
  if (deckId) await deckService.syncDeckWordCount(deckId);
  return res.status(200).json({ card: data });
});

// DELETE /admin/decks/:id/cards/:cardId
router.delete('/admin/decks/:id/cards/:cardId', async (req: Request, res: Response) => {
  const cardId = req.params.cardId as string;
  const supabase = getAdminClient();

  const { error } = await supabase.from('flashcards').delete().eq('id', cardId);
  if (error) return res.status(500).json({ error: error.message });
  const deckId = req.params.id as string;
  if (deckId) await deckService.syncDeckWordCount(deckId);
  return res.status(200).json({ success: true });
});

// POST /admin/decks/:id/tabs - Add single tab or bulk import tabs (SEC-010 validated)
router.post('/admin/decks/:id/tabs', validate({ params: idParamSchema, body: bulkTabsInputSchema }), async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const body = req.body;
  const supabase = getAdminClient();

  const { rowId, tabs: current, extraIds } = await loadCurrentTabs(id);

  // Bulk import: array or { tabs: [...] }
  if (Array.isArray(body) || Array.isArray(body.tabs)) {
    const incoming: Tab[] = Array.isArray(body) ? body : body.tabs;
    if (incoming.length === 0) {
      return res.status(400).json({ error: 'Không có tab nào trong JSON' });
    }

    const { merged, addedCount, lastTabIndex } = mergeBulkTabs(current, incoming);
    if (addedCount === 0) {
      return res.status(400).json({ error: 'Mỗi tab cần có label hoặc id' });
    }

    const totalWords = await persistTabs(supabase, id, rowId, merged, extraIds);
    return res.status(200).json({
      success: true,
      count: merged.length,
      tabsAdded: addedCount,
      tabIndex: lastTabIndex,
      totalTabs: merged.length,
      totalWords,
    });
  }

  // Single tab JSON import with vocabulary field present
  if (Array.isArray(body.vocabulary)) {
    const { merged, addedCount, lastTabIndex } = mergeBulkTabs(current, [body as Tab]);
    if (addedCount === 0) {
      return res.status(400).json({ error: 'Tab cần có label hoặc id' });
    }

    const totalWords = await persistTabs(supabase, id, rowId, merged, extraIds);
    return res.status(200).json({
      success: true,
      tab: merged[lastTabIndex],
      tabIndex: lastTabIndex,
      tabsAdded: addedCount,
      totalTabs: merged.length,
      totalWords,
    });
  }

  // Single empty tab creation
  const tabLabel = body.label?.trim() || '';
  const tabId = body.id?.trim() || `tab-${Date.now()}`;
  if (!tabLabel) {
    return res.status(400).json({ error: 'label là bắt buộc' });
  }
  if (current.some(t => t.id === tabId)) {
    return res.status(400).json({ error: 'Tab ID đã tồn tại' });
  }

  const newTab: Tab = {
    id: tabId,
    label: tabLabel,
    desc: body.desc?.trim() || '',
    vocabulary: [],
  };

  const updatedTabs = [...current, newTab];
  const totalWords = await persistTabs(supabase, id, rowId, updatedTabs, extraIds);
  return res.status(200).json({
    success: true,
    tab: newTab,
    tabIndex: updatedTabs.length - 1,
    tabsAdded: 1,
    totalTabs: updatedTabs.length,
    totalWords,
  });
});

// PATCH /admin/decks/:id/tabs/:tabIndex (SEC-010 validated)
const patchTabHandler = async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const tabIndex = parseInt(req.params.tabIndex as string, 10);
  const body = req.body;
  const supabase = getAdminClient();

  const { rowId, tabs, extraIds } = await loadCurrentTabs(id);

  if (isNaN(tabIndex) || tabIndex < 0 || tabIndex >= tabs.length) {
    return res.status(400).json({ error: 'Invalid tabIndex' });
  }

  if (body.action === 'rename') {
    if (body.id !== undefined && body.id.trim()) tabs[tabIndex].id = body.id.trim();
    tabs[tabIndex].label = body.label ?? tabs[tabIndex].label;
    tabs[tabIndex].desc = body.desc ?? tabs[tabIndex].desc;
  } else if (body.action === 'reorder') {
    const { newOrder } = body;
    if (Array.isArray(newOrder)) {
      tabs.sort((a, b) => newOrder.indexOf(a.id) - newOrder.indexOf(b.id));
    }
  } else {
    if (body.id !== undefined && body.id.trim()) tabs[tabIndex].id = body.id.trim();
    if (body.label !== undefined) tabs[tabIndex].label = body.label;
    if (body.desc !== undefined) tabs[tabIndex].desc = body.desc;
  }

  await persistTabs(supabase, id, rowId, tabs, extraIds);
  return res.status(200).json({ success: true, tab: tabs[tabIndex] });
};
router.patch('/admin/decks/:id/tabs/:tabIndex', validate({ params: idParamSchema, body: patchTabSchema }), patchTabHandler);
router.put('/admin/decks/:id/tabs/:tabIndex', validate({ params: idParamSchema, body: patchTabSchema }), patchTabHandler);

// DELETE /admin/decks/:id/tabs/:tabIndex
router.delete('/admin/decks/:id/tabs/:tabIndex', validate({ params: idParamSchema }), async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const tabIndex = parseInt(req.params.tabIndex as string, 10);
  const supabase = getAdminClient();

  const { rowId, tabs, extraIds } = await loadCurrentTabs(id);

  if (isNaN(tabIndex) || tabIndex < 0 || tabIndex >= tabs.length) {
    return res.status(400).json({ error: 'Invalid tabIndex' });
  }

  tabs.splice(tabIndex, 1);
  await persistTabs(supabase, id, rowId, tabs, extraIds);
  return res.status(200).json({ success: true });
});

// POST /admin/decks/:id/tabs/:tabIndex/words - Add word (SEC-010 validated)
router.post('/admin/decks/:id/tabs/:tabIndex/words', validate({ params: idParamSchema, body: vocabItemSchema }), async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const tabIndex = parseInt(req.params.tabIndex as string, 10);
  const word: VocabItem = req.body;
  const supabase = getAdminClient();

  const { rowId, tabs, extraIds } = await loadCurrentTabs(id);

  if (isNaN(tabIndex) || tabIndex < 0 || tabIndex >= tabs.length) {
    return res.status(400).json({ error: 'Invalid tabIndex' });
  }

  tabs[tabIndex].vocabulary = tabs[tabIndex].vocabulary || [];
  tabs[tabIndex].vocabulary.push(word);

  await persistTabs(supabase, id, rowId, tabs, extraIds);
  return res.status(200).json({ success: true, word });
});

// PATCH /admin/decks/:id/tabs/:tabIndex/words/:wordIndex - Update word (SEC-010 validated)
const patchWordHandler = async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const tabIndex = parseInt(req.params.tabIndex as string, 10);
  const wordIndex = parseInt(req.params.wordIndex as string, 10);
  const updatedWord: VocabItem = req.body;
  const supabase = getAdminClient();

  const { rowId, tabs, extraIds } = await loadCurrentTabs(id);

  if (isNaN(tabIndex) || tabIndex < 0 || tabIndex >= tabs.length) {
    return res.status(400).json({ error: 'Invalid tabIndex' });
  }

  const vocab = tabs[tabIndex].vocabulary || [];
  if (isNaN(wordIndex) || wordIndex < 0 || wordIndex >= vocab.length) {
    return res.status(400).json({ error: 'Invalid wordIndex' });
  }

  vocab[wordIndex] = { ...vocab[wordIndex], ...updatedWord };
  tabs[tabIndex].vocabulary = vocab;

  await persistTabs(supabase, id, rowId, tabs, extraIds);
  return res.status(200).json({ success: true, word: vocab[wordIndex] });
};
router.patch('/admin/decks/:id/tabs/:tabIndex/words/:wordIndex', validate({ params: idParamSchema, body: vocabItemSchema.partial() }), patchWordHandler);
router.put('/admin/decks/:id/tabs/:tabIndex/words/:wordIndex', validate({ params: idParamSchema, body: vocabItemSchema.partial() }), patchWordHandler);

// DELETE /admin/decks/:id/tabs/:tabIndex/words/:wordIndex - Delete word
router.delete('/admin/decks/:id/tabs/:tabIndex/words/:wordIndex', validate({ params: idParamSchema }), async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const tabIndex = parseInt(req.params.tabIndex as string, 10);
  const wordIndex = parseInt(req.params.wordIndex as string, 10);
  const supabase = getAdminClient();

  const { rowId, tabs, extraIds } = await loadCurrentTabs(id);

  if (isNaN(tabIndex) || tabIndex < 0 || tabIndex >= tabs.length) {
    return res.status(400).json({ error: 'Invalid tabIndex' });
  }

  const vocab = tabs[tabIndex].vocabulary || [];
  if (isNaN(wordIndex) || wordIndex < 0 || wordIndex >= vocab.length) {
    return res.status(400).json({ error: 'Invalid wordIndex' });
  }

  vocab.splice(wordIndex, 1);
  tabs[tabIndex].vocabulary = vocab;

  await persistTabs(supabase, id, rowId, tabs, extraIds);
  return res.status(200).json({ success: true });
});

// POST /admin/decks/:id/tabs/:tabIndex/words/bulk - Bulk add words (SEC-010 validated)
router.post('/admin/decks/:id/tabs/:tabIndex/words/bulk', validate({ params: idParamSchema, body: bulkWordsInputSchema }), async (req: Request, res: Response) => {
  const id = req.params.id as string;
  const tabIndex = parseInt(req.params.tabIndex as string, 10);
  const { words } = req.body;
  const supabase = getAdminClient();

  const { rowId, tabs, extraIds } = await loadCurrentTabs(id);

  if (isNaN(tabIndex) || tabIndex < 0 || tabIndex >= tabs.length) {
    return res.status(400).json({ error: 'Invalid tabIndex' });
  }

  if (!Array.isArray(words)) {
    return res.status(400).json({ error: 'words array required' });
  }

  tabs[tabIndex].vocabulary = [...(tabs[tabIndex].vocabulary || []), ...words];

  await persistTabs(supabase, id, rowId, tabs, extraIds);
  return res.status(200).json({ success: true, count: tabs[tabIndex].vocabulary.length });
});

router.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  const status = typeof err?.status === 'number' ? err.status : 500;
  return res.status(status).json({ error: err?.message || 'Internal server error' });
});

export default router;
