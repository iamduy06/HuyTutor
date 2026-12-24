export interface BuildProductImageAltParams {
  customAlt?: string | null;
  title?: string | null;
  tagText?: string | null;
  categoryName?: string | null;
  sectionTitle?: string | null;
  brandName?: string;
  maxLength?: number;
}

const GENERIC_SECTION_TITLES = new Set([
  'tài liệu trọng tâm',
  'nhiều thầy/cô cũng chọn',
  'tài liệu mới',
  'nhóm tài liệu mới',
]);

function cleanText(raw?: string | null): string {
  if (!raw) return '';
  return String(raw).replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
}

function truncateAtWordBoundary(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const sliced = text.slice(0, maxLen).trim();
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > Math.floor(maxLen * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return cut.replace(/[-–—|,;:\s]+$/, '').trim();
}

/**
 * Tạo chuỗi alt chuẩn SEO & AI crawler giàu ngữ nghĩa cho hình ảnh sản phẩm/tài liệu.
 * Ưu tiên alt tùy chỉnh từ Admin CMS; nếu để trống sẽ tự động ghép từ dữ liệu thật.
 */
export function buildProductImageAlt(params: BuildProductImageAltParams): string {
  const {
    customAlt,
    title,
    tagText,
    categoryName,
    sectionTitle,
    brandName = 'Huy Tutor',
    maxLength = 150,
  } = params || {};

  const cleanedCustom = cleanText(customAlt);
  if (cleanedCustom) {
    return cleanedCustom;
  }

  const cleanedBrand = cleanText(brandName) || 'Huy Tutor';
  const parts: string[] = [];

  const cleanedTitle = cleanText(title);
  if (cleanedTitle) {
    parts.push(cleanedTitle);
  }

  const currentJoinedLower = () => parts.join(' ').toLowerCase();

  const cleanedTag = cleanText(tagText);
  if (cleanedTag && !currentJoinedLower().includes(cleanedTag.toLowerCase())) {
    parts.push(cleanedTag);
  }

  const cleanedCategory = cleanText(categoryName);
  const cleanedSection = cleanText(sectionTitle);

  if (cleanedCategory && !currentJoinedLower().includes(cleanedCategory.toLowerCase())) {
    parts.push(cleanedCategory);
  } else if (
    cleanedSection &&
    !GENERIC_SECTION_TITLES.has(cleanedSection.toLowerCase()) &&
    !currentJoinedLower().includes(cleanedSection.toLowerCase())
  ) {
    parts.push(cleanedSection);
  }

  if (parts.length === 0) {
    return `Tài liệu Tiếng Anh ${cleanedBrand}`;
  }

  const body = parts.join(' - ');
  const hasBrand = body.toLowerCase().includes(cleanedBrand.toLowerCase());
  const suffix = hasBrand ? '' : ` | ${cleanedBrand}`;

  const fullText = `${body}${suffix}`;
  if (fullText.length <= maxLength) {
    return fullText;
  }

  if (suffix) {
    const allowedBodyLen = maxLength - suffix.length;
    if (allowedBodyLen >= 30) {
      return `${truncateAtWordBoundary(body, allowedBodyLen)}${suffix}`;
    }
  }

  return truncateAtWordBoundary(fullText, maxLength);
}
