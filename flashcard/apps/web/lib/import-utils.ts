import { parseHttpErrorResponse } from "./errorHandler";

/**
 * Normalizes date strings (dd/mm/yyyy or dd-mm-yyyy or yyyy-mm-dd or ISO) to ISO 8601 at UTC 23:59:59.
 * Returns null if invalid format.
 */
export function parseDateToISO(dateStr: any): string | null {
  if (!dateStr) return null;
  if (dateStr instanceof Date) {
    return isNaN(dateStr.getTime()) ? null : dateStr.toISOString();
  }
  if (typeof dateStr === 'number') {
    // Excel serial dates: days since Dec 30 1899
    const jsDate = new Date((dateStr - 25569) * 86400 * 1000);
    return isNaN(jsDate.getTime()) ? null : jsDate.toISOString();
  }
  if (typeof dateStr !== 'string') return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    const [, day, month, year] = dmyMatch;
    const date = new Date(Date.UTC(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10), 23, 59, 59));
    return isNaN(date.getTime()) ? null : date.toISOString();
  }

  // YYYY-MM-DD or YYYY/MM/DD
  const ymdMatch = trimmed.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (ymdMatch) {
    const [, year, month, day] = ymdMatch;
    const date = new Date(Date.UTC(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10), 23, 59, 59));
    return isNaN(date.getTime()) ? null : date.toISOString();
  }

  // Fallback for valid ISO or RFC strings
  const date = new Date(trimmed);
  return isNaN(date.getTime()) ? null : date.toISOString();
}

/**
 * Normalizes strings like '"id1", "id2"' or 'id1, id2' or raw arrays into clean string arrays.
 */
export function parseStringArray(val: any): string[] {
  if (!val) return [];
  if (Array.isArray(val)) return val.map(v => String(v).trim().replace(/^["']|["']$/g, ""));

  if (typeof val === "string") {
    return val
      .split(",")
      .map(v => v.trim().replace(/^["']|["']$/g, ""))
      .filter(v => v !== "");
  }

  return [];
}

/**
 * Robust CSV to Object array parser handling commas inside quotes, escaped quotes, and empty fields.
 */
export function csvToObjects(csv: string): any[] {
  const lines = csv.split(/\r?\n/).filter(line => line.trim() !== "");
  if (lines.length < 2) return [];

  function parseLine(line: string): string[] {
    const fields: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === "," && !inQuotes) {
        fields.push(current.trim().replace(/^["']|["']$/g, ""));
        current = "";
      } else {
        current += char;
      }
    }
    fields.push(current.trim().replace(/^["']|["']$/g, ""));
    return fields;
  }

  const headers = parseLine(lines[0]);
  const results: any[] = [];

  for (let i = 1; i < lines.length; i++) {
    const values = parseLine(lines[i]);
    const obj: any = {};
    headers.forEach((header, index) => {
      obj[header] = (values[index] ?? "").trim().replace(/^["']|["']$/g, "");
    });
    results.push(obj);
  }

  return results;
}

export const DECK_TABS_SAMPLE_JSON = [
  {
    id: "unit-1-environment",
    label: "Unit 1 - Environment & Climate",
    desc: "Từ vựng chủ đề môi trường và biến đổi khí hậu",
    vocabulary: [
      {
        word: "sustainable",
        phonetic: "/səˈsteɪnəbl/",
        type: "Adjective",
        meaning: "bền vững, có thể duy trì lâu dài",
        example: "Governments should invest more in sustainable energy sources.",
        translation: "Chính phủ nên đầu tư nhiều hơn vào các nguồn năng lượng bền vững.",
        synonyms: ["eco-friendly", "viable", "renewable"],
        antonyms: ["unsustainable", "destructive"],
        cefr: "B2",
      },
      {
        word: "mitigate",
        phonetic: "/ˈmɪtɪɡeɪt/",
        type: "Verb",
        meaning: "giảm nhẹ, làm dịu bớt (tác động xấu)",
        example: "Planting urban trees helps mitigate the effects of air pollution.",
        translation: "Trồng cây xanh đô thị giúp giảm nhẹ tác động của ô nhiễm không khí.",
        synonyms: ["alleviate", "reduce", "lessen"],
        antonyms: ["aggravate", "intensify"],
        cefr: "C1",
      },
      {
        word: "emission",
        phonetic: "/ɪˈmɪʃn/",
        type: "Noun",
        meaning: "khí thải, sự phát thải",
        example: "Strict regulations were introduced to cut carbon emissions.",
        translation: "Các quy định nghiêm ngặt đã được ban hành để cắt giảm lượng khí thải carbon.",
        synonyms: ["discharge", "release"],
        antonyms: ["absorption"],
        cefr: "B2",
      },
    ],
  },
  {
    id: "unit-2-technology",
    label: "Unit 2 - Technology & Innovation",
    desc: "Từ vựng chủ đề công nghệ và đổi mới sáng tạo",
    vocabulary: [
      {
        word: "breakthrough",
        phonetic: "/ˈbreɪkθruː/",
        type: "Noun",
        meaning: "bước đột phá",
        example: "Scientists announced a major breakthrough in battery storage.",
        translation: "Các nhà khoa học đã công bố một bước đột phá lớn trong lưu trữ pin.",
        synonyms: ["advancement", "innovation", "milestone"],
        antonyms: ["setback", "stagnation"],
        cefr: "B2",
      },
      {
        word: "automate",
        phonetic: "/ˈɔːtəmeɪt/",
        type: "Verb",
        meaning: "tự động hóa",
        example: "Many factories automate repetitive assembly tasks.",
        translation: "Nhiều nhà máy tự động hóa các công đoạn lắp ráp lặp đi lặp lại.",
        synonyms: ["mechanize", "computerize"],
        antonyms: ["do manually"],
        cefr: "B2",
      },
      {
        word: "obsolete",
        phonetic: "/ˌɒbsəˈliːt/",
        type: "Adjective",
        meaning: "lỗi thời, không còn được dùng nữa",
        example: "Floppy disks quickly became obsolete in the 2000s.",
        translation: "Đĩa mềm nhanh chóng trở nên lỗi thời vào những năm 2000.",
        synonyms: ["outdated", "antiquated"],
        antonyms: ["modern", "cutting-edge"],
        cefr: "C1",
      },
    ],
  },
  {
    id: "unit-3-education",
    label: "Unit 3 - Education & Work",
    desc: "Từ vựng và cụm động từ về học tập, nghề nghiệp",
    vocabulary: [
      {
        word: "catch up on",
        phonetic: "/kætʃ ʌp ɒn/",
        type: "Phrasal verb",
        meaning: "học bù, làm bù phần còn thiếu",
        example: "I need to catch up on my reading after being away for a week.",
        translation: "Tôi cần đọc bù tài liệu sau một tuần vắng mặt.",
        synonyms: ["make up for"],
        antonyms: ["fall behind on"],
        cefr: "B1",
      },
      {
        word: "proficiency",
        phonetic: "/prəˈfɪʃnsi/",
        type: "Noun",
        meaning: "sự thành thạo, trình độ thông thạo",
        example: "The job requires a high level of proficiency in English.",
        translation: "Công việc đòi hỏi trình độ thông thạo tiếng Anh cao.",
        synonyms: ["competence", "mastery", "fluency"],
        antonyms: ["incompetence"],
        cefr: "C1",
      },
    ],
  },
];

/**
 * Triggers a browser download of a valid multi-tab deck sample JSON file.
 */
export function downloadDeckTabsSampleJson(): void {
  const content = JSON.stringify(DECK_TABS_SAMPLE_JSON, null, 2);
  const blob = new Blob([content], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "flashcard_tabs_sample.json";
  anchor.click();
  URL.revokeObjectURL(url);
}

const WORD_TYPE_ABBR_MAP: Record<string, string> = {
  n: "Noun",
  noun: "Noun",
  v: "Verb",
  verb: "Verb",
  adj: "Adjective",
  adjective: "Adjective",
  adv: "Adverb",
  adverb: "Adverb",
  phr: "Phrase",
  phrase: "Phrase",
  pv: "Phrasal verb",
  "phrasal verb": "Phrasal verb",
  idiom: "Idiom",
  pron: "Pronoun",
  pronoun: "Pronoun",
  prep: "Preposition",
  preposition: "Preposition",
  conj: "Conjunction",
  conjunction: "Conjunction",
  interj: "Interjection",
  interjection: "Interjection",
  det: "Determiners",
  determiner: "Determiners",
  determiners: "Determiners",
};

/**
 * Normalizes abbreviated POS tags (e.g. "n", "adj", "phr") into UI WORD_TYPES labels.
 */
export function normalizeWordType(rawType?: string | null): string {
  const trimmed = typeof rawType === "string" ? rawType.trim() : "";
  if (!trimmed) return "Noun";
  return WORD_TYPE_ABBR_MAP[trimmed.toLowerCase()] ?? trimmed;
}

export interface BulkImportProgress {
  currentBatch: number;
  totalBatches: number;
  percent: number;
  processedTabs: number;
  totalTabs: number;
}

export type TabUploadStep =
  | { kind: "tabs"; tabs: any[] }
  | { kind: "single_tab_init"; tab: any }
  | { kind: "tab_words_append"; words: any[] };

const DEFAULT_MAX_TABS_PER_BATCH = 5;
const DEFAULT_MAX_WORDS_PER_BATCH = 200;
const DEFAULT_MAX_BATCH_BYTES = 350 * 1024; // 350 KB stays safely below 1 MB proxy limits

export function getUtf8ByteLength(value: unknown): number {
  const serialized = JSON.stringify(value);
  return new TextEncoder().encode(serialized).length;
}

function validateVocabList(vocab: any[], tabIndex?: number): void {
  const prefix = tabIndex !== undefined ? `Tab #${tabIndex + 1} -> ` : "";
  for (let wi = 0; wi < vocab.length; wi++) {
    const item = vocab[wi];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(`${prefix}Từ #${wi + 1} phải là object hợp lệ`);
    }
    const wordVal = typeof item.word === "string" ? item.word.trim() : "";
    const meaningVal = typeof item.meaning === "string" ? item.meaning.trim() : "";
    if (!wordVal) {
      throw new Error(`${prefix}Từ #${wi + 1} thiếu trường "word" (bắt buộc)`);
    }
    if (!meaningVal) {
      throw new Error(`${prefix}Từ "${wordVal}" (#${wi + 1}) thiếu trường "meaning" (bắt buộc)`);
    }
  }
}

/**
 * Normalizes supported bulk tabs JSON formats (Tab[], { tabs: Tab[] }, or single Tab)
 * and runs pre-flight validation before sending any network batches.
 */
export function normalizeBulkTabsInput(parsed: unknown): any[] {
  let rawTabs: any[];

  if (Array.isArray(parsed)) {
    if (parsed.length === 0) {
      throw new Error("Không có tab nào trong dữ liệu JSON");
    }
    const first = parsed[0];
    if (
      first &&
      typeof first === "object" &&
      !Array.isArray(first) &&
      "word" in first &&
      !("vocabulary" in first) &&
      !("label" in first)
    ) {
      throw new Error(
        'File JSON có dạng danh sách từ đơn lẻ ({ word, meaning }). Vui lòng dùng nút "Import từ" trong từng tab hoặc bọc trong [{ id, label, vocabulary: [...] }].'
      );
    }
    rawTabs = parsed;
  } else if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    if ("tabs" in obj) {
      if (!Array.isArray(obj.tabs)) {
        throw new Error('Trường "tabs" phải là một mảng');
      }
      if (obj.tabs.length === 0) {
        throw new Error('Không có tab nào trong mảng "tabs"');
      }
      rawTabs = obj.tabs;
    } else if ("vocabulary" in obj || "label" in obj || "id" in obj) {
      rawTabs = [obj];
    } else {
      throw new Error(
        'Định dạng JSON không hợp lệ. Cần là mảng tabs, { "tabs": [...] }, hoặc 1 tab { "id", "label", "vocabulary" }.'
      );
    }
  } else {
    throw new Error("Dữ liệu JSON phải là array hoặc object");
  }

  return rawTabs.map((tab, ti) => {
    if (!tab || typeof tab !== "object" || Array.isArray(tab)) {
      throw new Error(`Tab #${ti + 1} phải là object hợp lệ`);
    }
    const cleanId = typeof tab.id === "string" ? tab.id.trim() : "";
    const cleanLabel = typeof tab.label === "string" ? tab.label.trim() : "";
    if (!cleanId && !cleanLabel) {
      throw new Error(`Tab #${ti + 1} cần có ít nhất "label" hoặc "id"`);
    }
    if (tab.vocabulary !== undefined && !Array.isArray(tab.vocabulary)) {
      throw new Error(`Tab #${ti + 1}: trường "vocabulary" phải là một mảng`);
    }
    const vocabulary = Array.isArray(tab.vocabulary) ? tab.vocabulary : [];
    validateVocabList(vocabulary, ti);
    return {
      ...tab,
      id: cleanId || `tab-${Date.now()}-${ti}`,
      label: cleanLabel || cleanId,
      desc: typeof tab.desc === "string" ? tab.desc : "",
      vocabulary,
    };
  });
}

export function chunkWordsBySize(
  words: any[],
  maxWords = DEFAULT_MAX_WORDS_PER_BATCH,
  maxBytes = DEFAULT_MAX_BATCH_BYTES
): any[][] {
  if (words.length === 0) return [];
  const chunks: any[][] = [];
  let current: any[] = [];

  for (const word of words) {
    const candidate = [...current, word];
    if (
      current.length > 0 &&
      (candidate.length > maxWords || getUtf8ByteLength({ words: candidate }) > maxBytes)
    ) {
      chunks.push(current);
      current = [word];
    } else {
      current = candidate;
    }
  }

  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

/**
 * Splits normalized tabs into safe request steps under maxTabsPerBatch and maxBytes.
 * If an individual tab alone exceeds maxBytes, splits its vocabulary across
 * single_tab_init + tab_words_append steps.
 */
export function buildTabUploadPlan(
  tabs: any[],
  maxTabsPerBatch = DEFAULT_MAX_TABS_PER_BATCH,
  maxBytes = DEFAULT_MAX_BATCH_BYTES
): TabUploadStep[] {
  const steps: TabUploadStep[] = [];
  let currentBatch: any[] = [];

  const flushCurrent = () => {
    if (currentBatch.length > 0) {
      steps.push({ kind: "tabs", tabs: currentBatch });
      currentBatch = [];
    }
  };

  for (const tab of tabs) {
    const singleTabSize = getUtf8ByteLength([tab]);

    if (singleTabSize > maxBytes && Array.isArray(tab.vocabulary) && tab.vocabulary.length > 1) {
      flushCurrent();
      const wordChunks = chunkWordsBySize(tab.vocabulary, DEFAULT_MAX_WORDS_PER_BATCH, maxBytes);
      const [firstWords, ...restWordChunks] = wordChunks;
      steps.push({
        kind: "single_tab_init",
        tab: {
          ...tab,
          vocabulary: firstWords ?? [],
        },
      });
      for (const wordsSlice of restWordChunks) {
        steps.push({
          kind: "tab_words_append",
          words: wordsSlice,
        });
      }
      continue;
    }

    const candidate = [...currentBatch, tab];
    if (
      currentBatch.length > 0 &&
      (candidate.length > maxTabsPerBatch || getUtf8ByteLength(candidate) > maxBytes)
    ) {
      flushCurrent();
      currentBatch = [tab];
    } else {
      currentBatch = candidate;
    }
  }

  flushCurrent();
  return steps;
}

export async function uploadBulkTabsInBatches(params: {
  deckId: string;
  parsed: unknown;
  onProgress?: (progress: BulkImportProgress) => void;
}): Promise<{ tabsAdded: number; totalTabs: number; totalWords: number }> {
  const { deckId, parsed, onProgress } = params;
  const tabs = normalizeBulkTabsInput(parsed);
  const steps = buildTabUploadPlan(tabs);

  let processedTabs = 0;
  let activeTabIndex: number | null = null;
  let finalTotalTabs = tabs.length;
  let finalTotalWords = tabs.reduce((sum, t) => sum + (t.vocabulary?.length ?? 0), 0);

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    onProgress?.({
      currentBatch: i + 1,
      totalBatches: steps.length,
      percent: Math.round((i / steps.length) * 100),
      processedTabs,
      totalTabs: tabs.length,
    });

    if (step.kind === "tabs") {
      const res = await fetch(`/api/admin/decks/${deckId}/tabs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(step.tabs),
      });
      if (!res.ok) {
        const errMsg = await parseHttpErrorResponse(res, `Import thất bại ở gói ${i + 1}/${steps.length}`);
        throw new Error(errMsg);
      }
      const data = await res.json().catch(() => ({}));
      if (typeof data.totalTabs === "number") finalTotalTabs = data.totalTabs;
      if (typeof data.totalWords === "number") finalTotalWords = data.totalWords;
      processedTabs += step.tabs.length;
    } else if (step.kind === "single_tab_init") {
      const res = await fetch(`/api/admin/decks/${deckId}/tabs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(step.tab),
      });
      if (!res.ok) {
        const errMsg = await parseHttpErrorResponse(res, `Import tab thất bại ở gói ${i + 1}/${steps.length}`);
        throw new Error(errMsg);
      }
      const data = await res.json().catch(() => ({}));
      if (typeof data.tabIndex !== "number") {
        throw new Error("Máy chủ không trả về tabIndex khi tạo tab lớn");
      }
      activeTabIndex = data.tabIndex;
      if (typeof data.totalTabs === "number") finalTotalTabs = data.totalTabs;
      if (typeof data.totalWords === "number") finalTotalWords = data.totalWords;
      processedTabs += 1;
    } else {
      if (activeTabIndex === null) {
        throw new Error("Thiếu tabIndex khi nối từ vựng cho tab lớn");
      }
      const res = await fetch(`/api/admin/decks/${deckId}/tabs/${activeTabIndex}/words/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ words: step.words }),
      });
      if (!res.ok) {
        const errMsg = await parseHttpErrorResponse(res, `Import từ thất bại ở gói ${i + 1}/${steps.length}`);
        throw new Error(errMsg);
      }
      const data = await res.json().catch(() => ({}));
      if (typeof data.count === "number") {
        finalTotalWords = Math.max(finalTotalWords, data.count);
      }
    }
  }

  onProgress?.({
    currentBatch: steps.length,
    totalBatches: steps.length,
    percent: 100,
    processedTabs: tabs.length,
    totalTabs: tabs.length,
  });

  return {
    tabsAdded: tabs.length,
    totalTabs: finalTotalTabs,
    totalWords: finalTotalWords,
  };
}

export async function uploadWordsInBatches(params: {
  deckId: string;
  tabIndex: number;
  words: unknown[];
  onProgress?: (progress: { currentBatch: number; totalBatches: number; percent: number }) => void;
}): Promise<{ added: number; totalTabWords?: number }> {
  const { deckId, tabIndex, words, onProgress } = params;
  if (!Array.isArray(words) || words.length === 0) {
    throw new Error("Danh sách từ vựng không được để trống");
  }
  validateVocabList(words);
  const chunks = chunkWordsBySize(words, DEFAULT_MAX_WORDS_PER_BATCH, DEFAULT_MAX_BATCH_BYTES);
  let lastCount: number | undefined;

  for (let i = 0; i < chunks.length; i++) {
    onProgress?.({
      currentBatch: i + 1,
      totalBatches: chunks.length,
      percent: Math.round((i / chunks.length) * 100),
    });

    const res = await fetch(`/api/admin/decks/${deckId}/tabs/${tabIndex}/words/bulk`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ words: chunks[i] }),
    });
    if (!res.ok) {
      const errMsg = await parseHttpErrorResponse(res, `Import từ thất bại ở gói ${i + 1}/${chunks.length}`);
      throw new Error(errMsg);
    }
    const data = await res.json().catch(() => ({}));
    if (typeof data.count === "number") {
      lastCount = data.count;
    }
  }

  onProgress?.({
    currentBatch: chunks.length,
    totalBatches: chunks.length,
    percent: 100,
  });

  return { added: words.length, totalTabWords: lastCount };
}
