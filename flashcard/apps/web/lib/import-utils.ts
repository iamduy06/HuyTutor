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
