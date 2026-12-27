"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus, Pencil, Trash2, ChevronDown, ChevronRight,
  Loader2, Upload, Download, FolderPlus, BookOpen, ListPlus, FileJson
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter
} from "@/components/ui/overlays/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { getClientErrorMessage, parseApiErrorMessage } from "@/lib/errorHandler";
import {
  downloadDeckTabsSampleJson,
  uploadBulkTabsInBatches,
  uploadWordsInBatches,
  normalizeWordType,
  type BulkImportProgress,
} from "@/lib/import-utils";
import { Progress } from "@/components/ui/progress";
import { DECK_LEVELS } from "@/lib/constants";
import { PaginationControls } from "@/components/common/PaginationControls";
import type { PaginationMeta } from "@huytutor/shared";
import { CEFR_LEVELS, WORD_TYPES } from "@/types";
import type { Deck, DeckGroup, Tab, VocabItem } from "@/types";

// ─── Types ────────────────────────────────────────────────────────────────────
interface FlatCard {
  _rowId:    string;
  _tabIndex: number;
  _tabLabel: string;
  content:   VocabItem;
}
interface DeckDetail {
  deck:  Deck;
  tabs:  Tab[];
  cards: FlatCard[];
}

// ─── API ──────────────────────────────────────────────────────────────────────
async function fetchAdminDecks(page: number, limit: number): Promise<{ decks: Deck[]; pagination?: PaginationMeta }> {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  const res = await fetch(`/api/admin/decks?${params.toString()}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(parseApiErrorMessage(data, `Không thể tải danh sách Flashcard (HTTP ${res.status})`));
  }
  return {
    decks: data.decks ?? [],
    pagination: data.pagination,
  };
}

async function fetchDeckGroups(): Promise<DeckGroup[]> {
  const res = await fetch("/api/admin/deck-groups");
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(parseApiErrorMessage(data, `Không thể tải nhóm bộ đề (HTTP ${res.status})`));
  }
  return data.groups ?? [];
}

async function fetchDeckDetail(deckId: string): Promise<DeckDetail> {
  const res  = await fetch(`/api/admin/decks/${deckId}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(parseApiErrorMessage(data, `Không thể tải chi tiết Flashcard (HTTP ${res.status})`));
  }
  return { deck: data.deck, tabs: data.tabs ?? [], cards: data.cards ?? [] };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const EMPTY_WORD = {
  word: "", phonetic: "", meaning: "", type: "Noun",
  example: "", translation: "", synonyms: "", antonyms: "", cefr: "B1",
};

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function AdminDecksPage() {
  const qc = useQueryClient();
  const { toast } = useToast();

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const { data: deckData, isLoading, isFetching, isError, error: deckListError, refetch } = useQuery({
    queryKey: ["admin-decks", page, pageSize],
    queryFn: () => fetchAdminDecks(page, pageSize),
    placeholderData: (prev) => prev,
  });
  const decks = deckData?.decks ?? [];
  const pagination = deckData?.pagination;

  const { data: groups = [] } = useQuery({
    queryKey: ["admin-deck-groups"], queryFn: fetchDeckGroups,
  });

  const [expandedDeck,  setExpandedDeck]  = useState<string | null>(null);
  const [deckDetail,    setDeckDetail]    = useState<Record<string, DeckDetail>>({});
  const [detailLoading, setDetailLoading] = useState<Record<string, boolean>>({});
  const [detailError,   setDetailError]   = useState<Record<string, string | null>>({});

  // ── Dialogs ──
  const [showDeckDlg,     setShowDeckDlg]     = useState(false);
  const [showTabDlg,      setShowTabDlg]       = useState<string | null>(null);   // deckId
  const [showWordDlg,     setShowWordDlg]      = useState<{ deckId: string; tabIndex: number } | null>(null);
  const [showBulkTabsDlg, setShowBulkTabsDlg] = useState<string | null>(null);   // deckId
  const [showEditTabDlg,  setShowEditTabDlg]  = useState<{ deckId: string; tabIndex: number } | null>(null);
  const [editTabForm,     setEditTabForm]     = useState({ id: "", label: "", desc: "" });

  // ── Editing targets ──
  const [editingDeck,  setEditingDeck]  = useState<Deck | null>(null);
  const [editingWord,  setEditingWord]  = useState<FlatCard | null>(null);

  // ── Forms ──
  const [deckForm, setDeckForm] = useState({ 
    title: "", 
    description: "", 
    level_min: "", 
    level_max: "", 
    access_level: {
      public: false,
      auth: false,
      paid: true,
      preview: false,
      preview_word_limit: 10
    },
    group_id: "" as string
  });
  const [tabForm,  setTabForm]  = useState({ id: "", label: "", desc: "" });
  const [wordForm, setWordForm] = useState(EMPTY_WORD);

  // ── File uploads ──
  // Per-tab JSON: import words vào 1 tab cụ thể
  const [wordJsonFile,   setWordJsonFile]   = useState<File | null>(null);
  const [wordJsonTarget, setWordJsonTarget] = useState<{ deckId: string; tabIndex: number } | null>(null);
  const [wordImporting,  setWordImporting]  = useState(false);

  // Bulk tabs JSON: import nhiều tabs + vocabulary cùng lúc vào 1 deck
  const [bulkTabsText,       setBulkTabsText]       = useState("");
  const [bulkTabsFile,       setBulkTabsFile]       = useState<File | null>(null);
  const [bulkTabsMode,       setBulkTabsMode]       = useState<"file" | "paste">("file");
  const [bulkImporting,      setBulkImporting]      = useState(false);
  const [bulkImportProgress, setBulkImportProgress] = useState<BulkImportProgress | null>(null);

  // ── Load deck detail ──────────────────────────────────────────────────────
  async function loadDetail(deckId: string) {
    setDetailLoading((prev) => ({ ...prev, [deckId]: true }));
    setDetailError((prev) => ({ ...prev, [deckId]: null }));
    try {
      const detail = await fetchDeckDetail(deckId);
      setDeckDetail((prev: Record<string, DeckDetail>) => ({ ...prev, [deckId]: detail }));
    } catch (e: any) {
      const message = getClientErrorMessage(e, "Không thể tải chi tiết Flashcard");
      setDetailError((prev) => ({ ...prev, [deckId]: message }));
      toast({ title: message, variant: "destructive" });
    } finally {
      setDetailLoading((prev) => ({ ...prev, [deckId]: false }));
    }
  }

  function toggleExpand(deckId: string) {
    if (expandedDeck === deckId) { setExpandedDeck(null); return; }
    setExpandedDeck(deckId);
    if (!deckDetail[deckId] || detailError[deckId]) loadDetail(deckId);
  }

  // ── Deck CRUD ─────────────────────────────────────────────────────────────
  const saveDeck = useMutation({
    mutationFn: async () => {
      const url    = editingDeck ? `/api/admin/decks/${editingDeck.id}` : "/api/admin/decks";
      const method = editingDeck ? "PATCH" : "POST";
      const payload = {
        title: deckForm.title,
        description: deckForm.description,
        level_min: deckForm.level_min || null,
        level_max: deckForm.level_max || null,
        access_level: deckForm.access_level,
        group_id: deckForm.group_id || null,
      };
      const res    = await fetch(url, {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(parseApiErrorMessage(data, editingDeck ? "Cập nhật Flashcard thất bại" : "Tạo Flashcard thất bại"));
      }
    },
    onSuccess: () => {
      const updatedId = editingDeck?.id;
      qc.invalidateQueries({ queryKey: ["admin-decks"] });
      if (updatedId && deckDetail[updatedId]) {
        loadDetail(updatedId);
      }
      setShowDeckDlg(false); setEditingDeck(null);
      toast({ title: editingDeck ? "Cập nhật Flashcard thành công" : "Tạo Flashcard thành công" });
    },
    onError: (e: any) => toast({ title: getClientErrorMessage(e, "Lưu Flashcard thất bại"), variant: "destructive" }),
  });

  const deleteDeck = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/admin/decks/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(parseApiErrorMessage(data, "Xóa Flashcard thất bại"));
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-decks"] }); toast({ title: "Đã xóa Flashcard" }); },
    onError: (e: any) => toast({ title: getClientErrorMessage(e, "Xóa Flashcard thất bại"), variant: "destructive" }),
  });

  // ── Tab CRUD ──────────────────────────────────────────────────────────────
  const saveTab = useMutation({
    mutationFn: async (deckId: string) => {
      const res = await fetch(`/api/admin/decks/${deckId}/tabs`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(tabForm),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(parseApiErrorMessage(data, "Thêm tab mới thất bại"));
      }
    },
    onSuccess: (_: unknown, deckId: string) => {
      loadDetail(deckId);
      qc.invalidateQueries({ queryKey: ["admin-decks"] });
      setShowTabDlg(null);
      toast({ title: "Đã thêm tab mới" });
    },
    onError: (e: any) => toast({ title: getClientErrorMessage(e, "Thêm tab mới thất bại"), variant: "destructive" }),
  });

  const saveTabEdit = useMutation({
    mutationFn: async ({ deckId, tabIndex }: { deckId: string; tabIndex: number }) => {
      const res = await fetch(`/api/admin/decks/${deckId}/tabs/${tabIndex}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editTabForm),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(parseApiErrorMessage(data, "Cập nhật tab thất bại"));
      }
    },
    onSuccess: (_: unknown, { deckId }) => {
      loadDetail(deckId);
      qc.invalidateQueries({ queryKey: ["admin-decks"] });
      setShowEditTabDlg(null);
      toast({ title: "Đã cập nhật tab" });
    },
    onError: (e: any) => toast({ title: getClientErrorMessage(e, "Cập nhật tab thất bại"), variant: "destructive" }),
  });

  const deleteTab = useMutation({
    mutationFn: async ({ deckId, tabIndex }: { deckId: string; tabIndex: number }) => {
      const res = await fetch(`/api/admin/decks/${deckId}/tabs/${tabIndex}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(parseApiErrorMessage(data, "Xóa tab thất bại"));
      }
    },
    onSuccess: (_: unknown, { deckId }) => {
      loadDetail(deckId);
      qc.invalidateQueries({ queryKey: ["admin-decks"] });
      toast({ title: "Đã xóa tab" });
    },
    onError: (e: any) => toast({ title: getClientErrorMessage(e, "Xóa tab thất bại"), variant: "destructive" }),
  });

  // ── Word CRUD ─────────────────────────────────────────────────────────────
  const saveWord = useMutation({
    mutationFn: async ({ deckId, tabIndex, wordIndex }: { deckId: string; tabIndex: number; wordIndex?: number }) => {
      const vocabItem = {
        ...wordForm,
        synonyms: wordForm.synonyms.split(",").map((s: string) => s.trim()).filter(Boolean),
        antonyms: wordForm.antonyms.split(",").map((s: string) => s.trim()).filter(Boolean),
      };
      const url    = wordIndex !== undefined
        ? `/api/admin/decks/${deckId}/tabs/${tabIndex}/words/${wordIndex}`
        : `/api/admin/decks/${deckId}/tabs/${tabIndex}/words`;
      const method = wordIndex !== undefined ? "PATCH" : "POST";
      const res    = await fetch(url, {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(vocabItem),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(parseApiErrorMessage(data, "Lưu từ vựng thất bại"));
      }
    },
    onSuccess: (_: unknown, { deckId }) => {
      loadDetail(deckId);
      qc.invalidateQueries({ queryKey: ["admin-decks"] });
      setShowWordDlg(null); setEditingWord(null);
      toast({ title: "Đã lưu từ vựng" });
    },
    onError: (e: any) => toast({ title: getClientErrorMessage(e, "Lưu từ vựng thất bại"), variant: "destructive" }),
  });

  const deleteWord = useMutation({
    mutationFn: async ({ deckId, tabIndex, wordIndex }: { deckId: string; tabIndex: number; wordIndex: number }) => {
      const res = await fetch(`/api/admin/decks/${deckId}/tabs/${tabIndex}/words/${wordIndex}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(parseApiErrorMessage(data, "Xóa từ vựng thất bại"));
      }
    },
    onSuccess: (_: unknown, { deckId }) => {
      loadDetail(deckId);
      qc.invalidateQueries({ queryKey: ["admin-decks"] });
      toast({ title: "Đã xóa từ vựng" });
    },
    onError: (e: any) => toast({ title: getClientErrorMessage(e, "Xóa từ vựng thất bại"), variant: "destructive" }),
  });

  // ── Import words vào 1 tab (JSON array) ──────────────────────────────────
  async function handleImportWords(deckId: string, tabIndex: number) {
    if (!wordJsonFile || wordImporting) return;
    let parsed: unknown;
    try { parsed = JSON.parse(await wordJsonFile.text()); }
    catch { toast({ title: "JSON không hợp lệ", variant: "destructive" }); return; }

    setWordImporting(true);
    try {
      const words = Array.isArray(parsed) ? parsed : [parsed];
      const result = await uploadWordsInBatches({ deckId, tabIndex, words });
      toast({ title: `✅ Import ${result.added} từ thành công!` });
      setWordJsonFile(null);
      setWordJsonTarget(null);
    } catch (e: any) {
      toast({ title: getClientErrorMessage(e, "Import thất bại"), variant: "destructive" });
    } finally {
      setWordImporting(false);
      loadDetail(deckId);
      qc.invalidateQueries({ queryKey: ["admin-decks"] });
    }
  }

  // ── Import nhiều tabs (bulk) ──────────────────────────────────────────────
  async function handleBulkTabsImport(deckId: string) {
    if (bulkImporting) return;
    let jsonStr = bulkTabsText.trim();

    // Nếu dùng file thì đọc file
    if (bulkTabsMode === "file" && bulkTabsFile) {
      jsonStr = await bulkTabsFile.text();
    }

    if (!jsonStr) {
      toast({ title: "Chưa có dữ liệu JSON", variant: "destructive" }); return;
    }

    let parsed: unknown;
    try { parsed = JSON.parse(jsonStr); }
    catch { toast({ title: "JSON không hợp lệ — kiểm tra cú pháp", variant: "destructive" }); return; }

    setBulkImporting(true);
    setBulkImportProgress(null);
    try {
      const result = await uploadBulkTabsInBatches({
        deckId,
        parsed,
        onProgress: (p) => setBulkImportProgress(p),
      });
      toast({ title: `✅ Import ${result.tabsAdded} tab(s), tổng ${result.totalWords} từ!` });
      setShowBulkTabsDlg(null);
      setBulkTabsText("");
      setBulkTabsFile(null);
    } catch (e: any) {
      toast({ title: getClientErrorMessage(e, "Import thất bại"), variant: "destructive" });
    } finally {
      setBulkImporting(false);
      setBulkImportProgress(null);
      loadDetail(deckId);
      qc.invalidateQueries({ queryKey: ["admin-decks"] });
    }
  }

  // ── Open helpers ──────────────────────────────────────────────────────────
  function openCreateDeck() {
    setEditingDeck(null); 
    setDeckForm({ 
      title: "", 
      description: "", 
      level_min: "", 
      level_max: "", 
      access_level: {
        public: false,
        auth: false,
        paid: true,
        preview: false,
        preview_word_limit: 10,
      },
      group_id: ""
    }); 
    setShowDeckDlg(true);
  }
  function openEditDeck(deck: Deck) {
    setEditingDeck(deck);
    
    let al = deck.access_level as any;
    // Migration helper: if it's still a string in old data
    if (typeof al === "string") {
      al = {
        public: al === "public",
        auth: al === "authenticated" || al === "auth",
        paid: al === "authorized" || al === "paid" || al === "preview",
        preview: al === "preview",
        preview_word_limit: 10,
      };
    } else {
      al = {
        public: Boolean(al?.public),
        auth: Boolean(al?.auth),
        paid: Boolean(al?.paid),
        preview: Boolean(al?.preview),
        preview_word_limit: Number(al?.preview_word_limit) || 10,
      };
    }

    setDeckForm({ 
      title: deck.title, 
      description: deck.description ?? "", 
      level_min: deck.level_min ?? "", 
      level_max: deck.level_max ?? "", 
      access_level: al,
      group_id: deck.group_id ?? ""
    });
    setShowDeckDlg(true);
  }
  function openCreateTab(deckId: string) {
    setTabForm({ id: `tab-${Date.now()}`, label: "", desc: "" });
    setShowTabDlg(deckId);
  }
  function openBulkImport(deckId: string) {
    setBulkTabsText(""); setBulkTabsFile(null); setBulkTabsMode("file");
    setBulkImportProgress(null);
    setShowBulkTabsDlg(deckId);
  }
  function openCreateWord(deckId: string, tabIndex: number) {
    setEditingWord(null); setWordForm(EMPTY_WORD);
    setShowWordDlg({ deckId, tabIndex });
  }
  function openEditWord(deckId: string, card: FlatCard) {
    setEditingWord(card);
    const v = card.content;
    setWordForm({
      word: v.word, phonetic: v.phonetic ?? "", meaning: v.meaning, type: normalizeWordType(v.type),
      example: v.example ?? "", translation: v.translation ?? "",
      synonyms: Array.isArray(v.synonyms) ? v.synonyms.join(", ") : (v.synonyms ?? ""),
      antonyms: Array.isArray(v.antonyms) ? v.antonyms.join(", ") : (v.antonyms ?? ""),
      cefr: v.cefr ?? "B1",
    });
    setShowWordDlg({ deckId, tabIndex: card._tabIndex });
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="p-6 max-w-5xl">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-extrabold text-[#1a1a2e]">📚 Quản lý Flashcard</h1>
        <Button variant="brand" onClick={openCreateDeck}><Plus className="w-4 h-4" /> Tạo Flashcard</Button>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-brand" /></div>
      ) : isError ? (
        <div className="bg-white rounded-2xl border-2 border-red-200 p-6 text-center space-y-3">
          <p className="text-sm font-medium text-red-600">
            {getClientErrorMessage(deckListError, "Không thể tải danh sách Flashcard")}
          </p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Thử tải lại
          </Button>
        </div>
      ) : (
        <div className={`flex flex-col gap-4 transition-opacity duration-150 ${isFetching && !isLoading ? 'opacity-60' : ''}`}>
          {(decks as Deck[]).map((deck) => {
            const detail   = deckDetail[deck.id];
            const expanded = expandedDeck === deck.id;
            return (
              <div key={deck.id} className="bg-white rounded-2xl border-2 border-[#f0e0e7] overflow-hidden">
                {/* ── Deck header ── */}
                <div className="flex items-center gap-3 p-4 flex-wrap">
                  <button onClick={() => toggleExpand(deck.id)} className="text-muted-foreground hover:text-brand transition-colors flex-shrink-0">
                    {expanded ? <ChevronDown className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-[#1a1a2e]">{deck.title}</span>
                      {deck.level && <span className="text-xs bg-brand-light text-brand px-2 py-0.5 rounded-full font-semibold">{deck.level}</span>}
                      <div className="flex gap-1">
                        {(deck.access_level as any)?.public && <span className="text-[9px] bg-green-100 text-green-700 px-1.5 py-0.5 rounded-full font-bold">🌐 PUBLIC</span>}
                        {(deck.access_level as any)?.auth && <span className="text-[9px] bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded-full font-bold">🔑 AUTH</span>}
                        {(deck.access_level as any)?.paid && <span className="text-[9px] bg-red-100 text-red-700 px-1.5 py-0.5 rounded-full font-bold">💰 PAID</span>}
                        {(deck.access_level as any)?.preview && <span className="text-[9px] bg-orange-100 text-orange-700 px-1.5 py-0.5 rounded-full font-bold">👁️ PREVIEW</span>}
                      </div>
                      <span className="text-xs text-muted-foreground">({(deck as any).word_count ?? 0} từ)</span>
                    </div>
                    {deck.description && <p className="text-sm text-muted-foreground mt-0.5 truncate">{deck.description}</p>}
                  </div>
                  <div className="flex gap-1.5 flex-wrap items-center">
                    <Button size="sm" variant="outline" className="h-8 w-8 p-0"
                      title="Import JSON nhiều tabs"
                      onClick={() => openBulkImport(deck.id)}>
                      <FileJson className="w-4 h-4" />
                    </Button>
                    <Button size="sm" variant="outline" className="h-8 px-2" onClick={() => openEditDeck(deck)}>
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    <Button size="sm" variant="outline" className="h-8 px-2 text-red-500"
                      onClick={() => { if (confirm("Xóa bộ Flashcard này và tất cả Flashcard bên trong?")) deleteDeck.mutate(deck.id); }}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>

                {/* ── Expanded: tabs + words ── */}
                {expanded && (
                  <div className="border-t-2 border-[#f0e0e7] p-4">
                    {detailLoading[deck.id] && !detail ? (
                      <div className="flex justify-center py-4"><Loader2 className="w-6 h-6 animate-spin text-brand" /></div>
                    ) : detailError[deck.id] && !detail ? (
                      <div className="text-center py-6 text-sm text-red-600 border-2 border-dashed border-red-200 rounded-xl space-y-2">
                        <p>{detailError[deck.id]}</p>
                        <Button size="sm" variant="outline" onClick={() => loadDetail(deck.id)}>
                          Thử tải lại
                        </Button>
                      </div>
                    ) : !detail ? (
                      <div className="flex justify-center py-4"><Loader2 className="w-6 h-6 animate-spin text-brand" /></div>
                    ) : (
                      <>
                        <div className="flex items-center justify-between mb-3">
                          <span className="font-semibold text-sm text-[#1a1a2e]">
                            📂 Tabs / Units ({detail.tabs.length})
                          </span>
                          <Button size="sm" variant="brand" className="h-8 text-xs gap-1" onClick={() => openCreateTab(deck.id)}>
                            <FolderPlus className="w-3.5 h-3.5" /> Thêm Tab
                          </Button>
                        </div>

                        {detail.tabs.length === 0 ? (
                          <div className="text-center py-8 text-sm text-muted-foreground border-2 border-dashed border-[#f0e0e7] rounded-xl mb-2">
                            Chưa có tab nào.<br />Tạo tab để thêm từ vựng hoặc dùng nút "Import JSON (nhiều tabs)" ở trên.
                          </div>
                        ) : (
                          <div className="flex flex-col gap-3">
                            {detail.tabs.map((tab, tabIdx) => {
                              const tabWords = detail.cards.filter(c => c._tabIndex === tabIdx);
                              return (
                                <div key={tab.id ?? tabIdx} className="border-2 border-[#f0e0e7] rounded-xl overflow-hidden">
                                  {/* Tab header */}
                                  <div className="flex items-center gap-2 p-3 bg-[#f8f9fa] flex-wrap">
                                    <BookOpen className="w-4 h-4 text-brand flex-shrink-0" />
                                    <div className="flex-1 min-w-0">
                                      <div className="flex items-center gap-2">
                                        <span className="font-semibold text-sm text-[#1a1a2e]">{tab.label ?? `Unit ${tabIdx + 1}`}</span>
                                        {tab.id && <span className="text-[10px] text-muted-foreground bg-white border rounded px-1">{tab.id}</span>}
                                      </div>
                                      {tab.desc && <p className="text-xs text-muted-foreground truncate">{tab.desc}</p>}
                                    </div>
                                    <span className="text-xs text-muted-foreground">{tabWords.length} từ</span>
                                    <div className="flex gap-1 flex-shrink-0 flex-wrap">
                                      {/* Import words vào tab này */}
                                      <label className="cursor-pointer">
                                        <input type="file" accept=".json" className="hidden"
                                          disabled={wordImporting}
                                          onChange={e => {
                                            setWordJsonFile(e.target.files?.[0] ?? null);
                                            setWordJsonTarget({ deckId: deck.id, tabIndex: tabIdx });
                                            e.target.value = "";
                                          }} />
                                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#f0e0e7] text-xs font-semibold hover:border-brand hover:text-brand cursor-pointer transition-all">
                                          <Upload className="w-3 h-3" /> Import từ
                                        </span>
                                      </label>
                                      {wordJsonFile && wordJsonTarget?.deckId === deck.id && wordJsonTarget?.tabIndex === tabIdx && (
                                        <Button size="sm" variant="brand" className="h-7 text-xs px-2 gap-1"
                                          disabled={wordImporting}
                                          onClick={() => handleImportWords(deck.id, tabIdx)}>
                                          {wordImporting && <Loader2 className="w-3 h-3 animate-spin" />} Upload
                                        </Button>
                                      )}
                                      <Button size="sm" variant="brand" className="h-7 text-xs gap-1"
                                        onClick={() => openCreateWord(deck.id, tabIdx)}>
                                        <ListPlus className="w-3.5 h-3.5" /> Thêm từ
                                      </Button>
                                      <Button size="sm" variant="outline" className="h-7 w-7 p-0"
                                        title="Sửa tab"
                                        onClick={() => {
                                          setEditTabForm({ id: tab.id ?? "", label: tab.label ?? "", desc: tab.desc ?? "" });
                                          setShowEditTabDlg({ deckId: deck.id, tabIndex: tabIdx });
                                        }}>
                                        <Pencil className="w-3 h-3" />
                                      </Button>
                                      <Button size="sm" variant="outline" className="h-7 w-7 p-0 text-red-500"
                                        onClick={() => {
                                          if (confirm(`Xóa tab "${tab.label ?? `Unit ${tabIdx + 1}`}"?`))
                                            deleteTab.mutate({ deckId: deck.id, tabIndex: tabIdx });
                                        }}>
                                        <Trash2 className="w-3 h-3" />
                                      </Button>
                                    </div>
                                  </div>

                                  {/* Word list */}
                                  <div className="max-h-60 overflow-y-auto divide-y divide-[#f0e0e7]">
                                    {tabWords.length === 0 ? (
                                      <p className="text-xs text-muted-foreground text-center py-4">Chưa có từ vựng trong tab này.</p>
                                    ) : tabWords.map((card, wi) => (
                                      <div key={wi} className="flex items-center gap-2 px-3 py-2 hover:bg-[#f8f9fa]">
                                        <div className="flex-1 min-w-0 flex items-center gap-2 flex-wrap">
                                          <span className="font-bold text-sm text-[#1a1a2e]">{card.content.word}</span>
                                          <span className="text-xs text-muted-foreground truncate">{card.content.meaning}</span>
                                          {card.content.cefr && (
                                            <span className="text-[10px] bg-brand-light text-brand px-1.5 py-0.5 rounded font-semibold">{card.content.cefr}</span>
                                          )}
                                        </div>
                                        <div className="flex gap-1 flex-shrink-0">
                                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0"
                                            onClick={() => openEditWord(deck.id, card)}>
                                            <Pencil className="w-3.5 h-3.5" />
                                          </Button>
                                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-red-500"
                                            onClick={() => {
                                              if (confirm("Xóa từ này?"))
                                                deleteWord.mutate({ deckId: deck.id, tabIndex: card._tabIndex, wordIndex: wi });
                                            }}>
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </Button>
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          {decks.length === 0 && !isLoading && (
            <div className="text-center py-16 text-muted-foreground">
              <BookOpen className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <p>Chưa có Flashcard nào. Nhấn "Tạo Flashcard" để bắt đầu.</p>
            </div>
          )}

          {decks.length > 0 && (
            <div className="bg-white rounded-2xl border-2 border-[#f0e0e7] px-4 py-2 mt-2">
              <PaginationControls
                currentPage={page}
                totalPages={pagination?.totalPages ?? 1}
                pageSize={pageSize}
                totalItems={pagination?.totalItems ?? decks.length}
                onPageChange={(p) => setPage(p)}
                onPageSizeChange={(s) => {
                  setPageSize(s);
                  setPage(1);
                }}
                isLoading={isFetching}
                itemName="bộ Flashcard"
              />
            </div>
          )}
        </div>
      )}

      {/* ════ Dialog: Tạo/Sửa Deck ════ */}
      <Dialog open={showDeckDlg} onOpenChange={setShowDeckDlg}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editingDeck ? "Sửa Flashcard" : "Tạo Flashcard mới"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Tên Flashcard *</Label>
              <Input value={deckForm.title} onChange={e => setDeckForm({ ...deckForm, title: e.target.value })} className="mt-1" />
            </div>
            <div><Label>Mô tả</Label>
              <Textarea value={deckForm.description} onChange={e => setDeckForm({ ...deckForm, description: e.target.value })} className="mt-1" />
            </div>
            <div>
              <Label>Nhóm bộ đề</Label>
              <Select value={deckForm.group_id || "__none__"} onValueChange={v => setDeckForm({ ...deckForm, group_id: v === "__none__" ? "" : v })}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Không phân loại" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Không phân loại</SelectItem>
                  {groups.map((g: any) => (
                    <SelectItem key={g.id} value={g.id}>{g.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-4 p-4 bg-[#f8f9fa] rounded-xl border border-[#f0e0e7]">
              <div>
                <Label className="text-[#1a1a2e] font-bold block mb-3">Quyền truy cập</Label>
                <div className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox" 
                      className="w-4 h-4 accent-brand"
                      checked={(deckForm.access_level as any).public}
                      onChange={e => {
                        const val = e.target.checked;
                        setDeckForm({ 
                          ...deckForm, 
                          access_level: { 
                            ...(deckForm.access_level as any), 
                            public: val,
                            // Nếu bật public thì tắt hết 3 cái còn lại
                            auth: val ? false : (deckForm.access_level as any).auth,
                            paid: val ? false : (deckForm.access_level as any).paid,
                            preview: val ? false : (deckForm.access_level as any).preview
                          } 
                        });
                      }}
                    />
                    <span className="text-sm font-medium">🌐 public</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox" 
                      className="w-4 h-4 accent-brand"
                      checked={(deckForm.access_level as any).auth}
                      onChange={e => {
                        const val = e.target.checked;
                        setDeckForm({ 
                          ...deckForm, 
                          access_level: { 
                            ...(deckForm.access_level as any), 
                            auth: val,
                            // Nếu bật auth thì tắt public và paid
                            public: val ? false : (deckForm.access_level as any).public,
                            paid: val ? false : (deckForm.access_level as any).paid
                          } 
                        });
                      }}
                    />
                    <span className="text-sm font-medium">🔑 auth</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox" 
                      className="w-4 h-4 accent-brand"
                      checked={(deckForm.access_level as any).paid}
                      onChange={e => {
                        const val = e.target.checked;
                        setDeckForm({ 
                          ...deckForm, 
                          access_level: { 
                            ...(deckForm.access_level as any), 
                            paid: val,
                            // Nếu bật paid thì tắt public và auth
                            public: val ? false : (deckForm.access_level as any).public,
                            auth: val ? false : (deckForm.access_level as any).auth
                          } 
                        });
                      }}
                    />
                    <span className="text-sm font-medium">💰 paid</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input 
                      type="checkbox" 
                      className="w-4 h-4 accent-brand"
                      checked={(deckForm.access_level as any).preview}
                      onChange={e => {
                        const val = e.target.checked;
                        setDeckForm({ 
                          ...deckForm, 
                          access_level: { 
                            ...(deckForm.access_level as any), 
                            preview: val,
                            // Nếu bật preview thì buộc public phải tắt
                            public: val ? false : (deckForm.access_level as any).public
                          } 
                        });
                      }}
                    />
                    <span className="text-sm font-medium">👁️ preview</span>
                  </label>
                </div>
              </div>

              {(deckForm.access_level as any).preview && (
                <div className="animate-in fade-in slide-in-from-top-2 duration-200 pt-3 border-t border-[#f0e0e7]">
                  <Label className="text-orange-700 font-bold">preview_word_limit</Label>
                  <NumericInput
                    min={1}
                    value={(deckForm.access_level as any).preview_word_limit}
                    fallbackValue={1}
                    onValueChange={(val) =>
                      setDeckForm({
                        ...deckForm,
                        access_level: {
                          ...(deckForm.access_level as any),
                          preview_word_limit: val,
                        },
                      })
                    }
                    className="mt-1 bg-white"
                  />
                </div>
              )}
            </div>
            <div>
              <Label>Cấp độ CEFR (0–2 mức)</Label>
              <div className="grid grid-cols-2 gap-2 mt-1">
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Từ</p>
                  <Select value={deckForm.level_min || "__none__"} onValueChange={v => setDeckForm({ ...deckForm, level_min: v === "__none__" ? "" : v })}>
                    <SelectTrigger><SelectValue placeholder="Không chọn" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Không</SelectItem>
                      {CEFR_LEVELS.map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Đến</p>
                  <Select value={deckForm.level_max || "__none__"} onValueChange={v => setDeckForm({ ...deckForm, level_max: v === "__none__" ? "" : v })}>
                    <SelectTrigger><SelectValue placeholder="Không chọn" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">Không</SelectItem>
                      {CEFR_LEVELS.map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {(deckForm.level_min || deckForm.level_max) && (
                <p className="text-xs text-brand font-semibold mt-1">
                  Hiển thị: {deckForm.level_min && deckForm.level_max && deckForm.level_min !== deckForm.level_max
                    ? `${deckForm.level_min} - ${deckForm.level_max}`
                    : (deckForm.level_min || deckForm.level_max)}
                </p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDeckDlg(false)}>Hủy</Button>
            <Button variant="brand" disabled={saveDeck.isPending || !deckForm.title} onClick={() => saveDeck.mutate()}>
              {saveDeck.isPending && <Loader2 className="w-4 h-4 animate-spin" />} Lưu
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ════ Dialog: Thêm Tab ════ */}
      <Dialog open={!!showTabDlg} onOpenChange={() => setShowTabDlg(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Thêm Tab / Unit mới</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>ID (ví dụ: de1, unit-1)</Label>
              <Input value={tabForm.id} placeholder="de1" onChange={e => setTabForm({ ...tabForm, id: e.target.value })} className="mt-1" />
            </div>
            <div><Label>Tên Tab *</Label>
              <Input value={tabForm.label} placeholder="Đề 1 — Academic Vocabulary" onChange={e => setTabForm({ ...tabForm, label: e.target.value })} className="mt-1" />
            </div>
            <div><Label>Mô tả</Label>
              <Input value={tabForm.desc} placeholder="Mô tả ngắn" onChange={e => setTabForm({ ...tabForm, desc: e.target.value })} className="mt-1" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowTabDlg(null)}>Hủy</Button>
            <Button variant="brand" disabled={saveTab.isPending || !tabForm.label} onClick={() => showTabDlg && saveTab.mutate(showTabDlg)}>
              {saveTab.isPending && <Loader2 className="w-4 h-4 animate-spin" />} Thêm Tab
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ════ Dialog: Import nhiều tabs (Bulk) ════ */}
      <Dialog
        open={!!showBulkTabsDlg}
        onOpenChange={(open) => {
          if (bulkImporting && !open) return;
          if (!open) {
            setShowBulkTabsDlg(null);
            setBulkTabsText("");
            setBulkTabsFile(null);
            setBulkImportProgress(null);
          }
        }}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>📥 Import JSON — Nhiều Tabs / Units</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            {/* Format hướng dẫn */}
            <div className="bg-[#f8f9fa] rounded-xl p-4 text-xs text-muted-foreground space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-[#1a1a2e]">📋 Format JSON hỗ trợ:</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1.5 bg-white"
                  disabled={bulkImporting}
                  onClick={downloadDeckTabsSampleJson}
                >
                  <Download className="w-3.5 h-3.5" /> Tải JSON mẫu
                </Button>
              </div>
              <p>✅ <strong>Array nhiều tabs:</strong> <code>{"[ {id, label, desc, vocabulary:[...]}, ... ]"}</code></p>
              <p>✅ <strong>Object wrapper:</strong> <code>{'{ "tabs": [ {...}, {...} ] }'}</code></p>
              <p>✅ <strong>1 tab duy nhất:</strong> <code>{'{ "id":"de1", "label":"Đề 1", "vocabulary":[...] }'}</code></p>
              <p className="text-[#ed0046]">⚠️ Mỗi vocabulary item cần có <code>word</code> và <code>meaning</code>.</p>
            </div>

            {/* Chọn cách import */}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={bulkImporting}
                onClick={() => setBulkTabsMode("file")}
                className={`flex-1 py-2 rounded-lg text-sm font-semibold border-2 transition-all ${bulkTabsMode === "file" ? "border-brand bg-brand-light text-brand" : "border-[#f0e0e7] text-muted-foreground"}`}>
                📁 Upload file .json
              </button>
              <button
                type="button"
                disabled={bulkImporting}
                onClick={() => setBulkTabsMode("paste")}
                className={`flex-1 py-2 rounded-lg text-sm font-semibold border-2 transition-all ${bulkTabsMode === "paste" ? "border-brand bg-brand-light text-brand" : "border-[#f0e0e7] text-muted-foreground"}`}>
                📋 Dán JSON trực tiếp
              </button>
            </div>

            {bulkTabsMode === "file" ? (
              <div>
                <Label>Chọn file JSON</Label>
                <div className="mt-1 border-2 border-dashed border-[#f0e0e7] rounded-xl p-6 text-center hover:border-brand transition-colors">
                  <input type="file" accept=".json" id="bulk-json-file"
                    disabled={bulkImporting}
                    className="hidden"
                    onChange={e => {
                      setBulkTabsFile(e.target.files?.[0] ?? null);
                      e.target.value = "";
                    }} />
                  <label htmlFor="bulk-json-file" className="cursor-pointer">
                    <FileJson className="w-10 h-10 mx-auto mb-2 text-brand opacity-60" />
                    {bulkTabsFile ? (
                      <p className="font-semibold text-brand">{bulkTabsFile.name}</p>
                    ) : (
                      <p className="text-sm text-muted-foreground">Nhấn để chọn file .json</p>
                    )}
                  </label>
                </div>
              </div>
            ) : (
              <div>
                <Label>Dán JSON vào đây</Label>
                <Textarea
                  disabled={bulkImporting}
                  value={bulkTabsText}
                  onChange={e => setBulkTabsText(e.target.value)}
                  placeholder={'[\n  {\n    "id": "de1",\n    "label": "Đề 1",\n    "desc": "Mô tả",\n    "vocabulary": [\n      { "word": "...", "meaning": "..." }\n    ]\n  }\n]'}
                  className="mt-1 font-mono text-xs min-h-[200px]"
                />
              </div>
            )}

            {bulkImporting && bulkImportProgress && (
              <div className="bg-[#f8f9fa] rounded-xl p-3 border border-[#f0e0e7] space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-[#1a1a2e]">
                  <span>
                    Đang import gói {bulkImportProgress.currentBatch}/{bulkImportProgress.totalBatches} ({bulkImportProgress.processedTabs}/{bulkImportProgress.totalTabs} tab)
                  </span>
                  <span className="text-brand">{bulkImportProgress.percent}%</span>
                </div>
                <Progress value={bulkImportProgress.percent} className="h-2" />
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              disabled={bulkImporting}
              onClick={() => { setShowBulkTabsDlg(null); setBulkTabsText(""); setBulkTabsFile(null); setBulkImportProgress(null); }}>
              Hủy
            </Button>
            <Button variant="brand"
              disabled={bulkImporting || (bulkTabsMode === "file" ? !bulkTabsFile : !bulkTabsText.trim())}
              onClick={() => showBulkTabsDlg && handleBulkTabsImport(showBulkTabsDlg)}>
              {bulkImporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              {bulkImporting ? " Đang import..." : " Import"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ════ Dialog: Sửa Tab ════ */}
      <Dialog open={!!showEditTabDlg} onOpenChange={() => setShowEditTabDlg(null)}>
        <DialogContent className="max-w-sm max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>✏️ Sửa Tab / Unit</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>ID</Label>
              <Input value={editTabForm.id} onChange={e => setEditTabForm({ ...editTabForm, id: e.target.value })} className="mt-1" placeholder="de1" />
            </div>
            <div><Label>Tên Tab *</Label>
              <Input value={editTabForm.label} onChange={e => setEditTabForm({ ...editTabForm, label: e.target.value })} className="mt-1" placeholder="Đề 1" />
            </div>
            <div><Label>Mô tả</Label>
              <Textarea value={editTabForm.desc} onChange={e => setEditTabForm({ ...editTabForm, desc: e.target.value })} className="mt-1" rows={3} placeholder="Mô tả nội dung tab này..." />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowEditTabDlg(null)}>Hủy</Button>
            <Button variant="brand"
              disabled={saveTabEdit.isPending || !editTabForm.label}
              onClick={() => showEditTabDlg && saveTabEdit.mutate(showEditTabDlg)}>
              {saveTabEdit.isPending && <Loader2 className="w-4 h-4 animate-spin" />} Lưu
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ════ Dialog: Thêm/Sửa từ vựng ════ */}
      <Dialog open={!!showWordDlg} onOpenChange={() => { setShowWordDlg(null); setEditingWord(null); }}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingWord ? "Sửa từ vựng" : "Thêm từ vựng"}
              {showWordDlg && deckDetail[showWordDlg.deckId] && (
                <span className="text-sm font-normal text-muted-foreground ml-2">
                  → {deckDetail[showWordDlg.deckId].tabs[showWordDlg.tabIndex]?.label ?? `Tab ${showWordDlg.tabIndex + 1}`}
                </span>
              )}
            </DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <Label>Từ *</Label>
              <Input value={wordForm.word} onChange={e => setWordForm({ ...wordForm, word: e.target.value })} className="mt-1" placeholder="phenomenon" />
            </div>
            <div>
              <Label>Phiên âm</Label>
              <Input value={wordForm.phonetic} onChange={e => setWordForm({ ...wordForm, phonetic: e.target.value })} className="mt-1" placeholder="/fəˈnɒmɪnən/" />
            </div>
            <div>
              <Label>Loại từ</Label>
              <Select value={wordForm.type} onValueChange={v => setWordForm({ ...wordForm, type: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {wordForm.type && !WORD_TYPES.includes(wordForm.type as any) && (
                    <SelectItem value={wordForm.type}>{wordForm.type}</SelectItem>
                  )}
                  {WORD_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2">
              <Label>Nghĩa *</Label>
              <Input value={wordForm.meaning} onChange={e => setWordForm({ ...wordForm, meaning: e.target.value })} className="mt-1" placeholder="hiện tượng" />
            </div>
            <div className="col-span-2">
              <Label>Ví dụ</Label>
              <Textarea value={wordForm.example} onChange={e => setWordForm({ ...wordForm, example: e.target.value })} className="mt-1" rows={2} />
            </div>
            <div className="col-span-2">
              <Label>Dịch ví dụ</Label>
              <Textarea value={wordForm.translation} onChange={e => setWordForm({ ...wordForm, translation: e.target.value })} className="mt-1" rows={2} />
            </div>
            <div>
              <Label>Đồng nghĩa (phẩy)</Label>
              <Input value={wordForm.synonyms} onChange={e => setWordForm({ ...wordForm, synonyms: e.target.value })} className="mt-1" placeholder="occurrence, event" />
            </div>
            <div>
              <Label>Trái nghĩa (phẩy)</Label>
              <Input value={wordForm.antonyms} onChange={e => setWordForm({ ...wordForm, antonyms: e.target.value })} className="mt-1" />
            </div>
            <div className="col-span-2">
              <Label>CEFR</Label>
              <Select value={wordForm.cefr} onValueChange={v => setWordForm({ ...wordForm, cefr: v })}>
                <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                <SelectContent>{["A1","A2","B1","B2","C1","C2"].map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowWordDlg(null); setEditingWord(null); }}>Hủy</Button>
            <Button variant="brand"
              disabled={saveWord.isPending || !wordForm.word || !wordForm.meaning}
              onClick={() => {
                if (!showWordDlg) return;
                const wordIndex = editingWord
                  ? deckDetail[showWordDlg.deckId]?.cards
                      .filter(c => c._tabIndex === showWordDlg.tabIndex)
                      .indexOf(editingWord)
                  : undefined;
                saveWord.mutate({
                  deckId: showWordDlg.deckId,
                  tabIndex: showWordDlg.tabIndex,
                  wordIndex: wordIndex !== undefined && wordIndex >= 0 ? wordIndex : undefined,
                });
              }}>
              {saveWord.isPending && <Loader2 className="w-4 h-4 animate-spin" />} Lưu từ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
