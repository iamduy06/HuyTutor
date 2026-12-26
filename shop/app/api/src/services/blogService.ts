import { SupabaseClient } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabaseAdmin } from '../config/supabase';

export type BlogPostStatus = 'draft' | 'published';

export interface BlogCategoryItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  post_count?: number;
}

export interface BlogPostSummary {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  cover_image: string;
  cover_caption: string;
  category_slug: string;
  category_name: string;
  tags: string[];
  author_name: string;
  status: BlogPostStatus;
  is_featured: boolean;
  reading_time_minutes: number;
  view_count: number;
  meta_title: string;
  meta_description: string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BlogPostDetail extends BlogPostSummary {
  content_json: Record<string, any>;
  content_html: string;
}

export interface BlogPagination {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface PublicBlogListParams {
  category?: string;
  tag?: string;
  search?: string;
  featured?: boolean;
  ids?: string | string[];
  page?: number;
  limit?: number;
}

export interface AdminBlogListParams {
  status?: string;
  category?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export interface BlogPostPayload {
  slug?: string;
  title?: string;
  excerpt?: string;
  cover_image?: string;
  cover_caption?: string;
  category_slug?: string;
  category_name?: string;
  tags?: string[] | string;
  author_name?: string;
  content_json?: Record<string, any>;
  content_html?: string;
  status?: BlogPostStatus;
  is_featured?: boolean;
  meta_title?: string;
  meta_description?: string;
  published_at?: string | null;
}

export interface BlogCategoryPayload {
  slug?: string;
  name?: string;
  description?: string;
  sort_order?: number;
  is_active?: boolean;
}

export class BlogServiceError extends Error {
  statusCode: number;
  code?: string;
  details?: string;

  constructor(message: string, statusCode = 400, code?: string, details?: string) {
    super(message);
    this.name = 'BlogServiceError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const STRICT_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const YOUTUBE_EMBED_SRC_REGEX =
  /^https:\/\/(www\.)?(youtube\.com|youtube-nocookie\.com)\/embed\/[A-Za-z0-9_-]{11}(\?.*)?$/;

const SUMMARY_COLUMNS = [
  'id',
  'slug',
  'title',
  'excerpt',
  'cover_image',
  'cover_caption',
  'category_slug',
  'category_name',
  'tags',
  'author_name',
  'status',
  'is_featured',
  'reading_time_minutes',
  'view_count',
  'meta_title',
  'meta_description',
  'published_at',
  'created_at',
  'updated_at',
].join(', ');

const ALLOWED_INLINE_CSS_PROPERTIES = new Set([
  'color',
  'background-color',
  'font-family',
  'font-size',
  'text-align',
  'max-width',
  'width',
]);

export function requireSupabaseAdmin(): SupabaseClient {
  if (!isSupabaseConfigured || !supabaseAdmin) {
    throw new BlogServiceError(
      'Supabase chưa được cấu hình trên máy chủ API.',
      500,
      'SUPABASE_NOT_CONFIGURED'
    );
  }
  return supabaseAdmin;
}

export function toBlogSlug(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
    .replace(/-+$/g, '');
}

function decodeHtmlEntitiesForCheck(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff
        ? String.fromCodePoint(cp)
        : '';
    })
    .replace(/&#([0-9]+);?/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff
        ? String.fromCodePoint(cp)
        : '';
    })
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '\t')
    .replace(/&newline;/gi, '\n')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function sanitizeFontFamilyValue(rawVal: string): string | null {
  const trimmed = (rawVal || '').trim();
  if (!trimmed) return null;
  if (
    /expression\s*\(|url\s*\(|javascript:|vbscript:|-moz-binding|@import/i.test(
      trimmed
    ) ||
    /[{}<>;:]/.test(trimmed)
  ) {
    return null;
  }

  const normalized = trimmed.replace(/"/g, "'");
  const rawTokens = normalized.split(',').map((t) => t.trim()).filter(Boolean);
  if (rawTokens.length === 0) return null;

  const validTokens: string[] = [];
  for (const token of rawTokens) {
    const startsWithQuote = token.startsWith("'");
    const endsWithQuote = token.endsWith("'");
    if (startsWithQuote || endsWithQuote) {
      if (!startsWithQuote || !endsWithQuote || token.length < 3) {
        return null;
      }
      const inner = token.slice(1, -1).trim();
      if (!inner || !/^[a-zA-Z0-9\s_-]+$/.test(inner) || !/[a-zA-Z0-9]/.test(inner)) {
        return null;
      }
      validTokens.push(`'${inner}'`);
    } else {
      if (!/^[a-zA-Z0-9\s_-]+$/.test(token) || !/[a-zA-Z0-9]/.test(token)) {
        return null;
      }
      validTokens.push(token);
    }
  }

  return validTokens.join(', ');
}

function isDangerousUri(rawValue: string): boolean {
  const decoded = decodeHtmlEntitiesForCheck(rawValue);
  const normalized = decoded.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (/^(?:javascript|vbscript):/i.test(normalized)) {
    return true;
  }
  if (
    /^data:/i.test(normalized) &&
    !/^data:image\/(?:png|jpe?g|webp|gif|avif);base64,/i.test(normalized)
  ) {
    return true;
  }
  return false;
}

function sanitizeInlineStyle(rawStyle: string): string {
  if (!rawStyle || typeof rawStyle !== 'string') return '';
  const decoded = decodeHtmlEntitiesForCheck(rawStyle);
  const declarations = decoded.split(';');
  const safeParts: string[] = [];

  for (const decl of declarations) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (!prop || !val) continue;
    if (!ALLOWED_INLINE_CSS_PROPERTIES.has(prop)) continue;

    if (prop === 'font-family') {
      const cleanFont = sanitizeFontFamilyValue(val);
      if (cleanFont) {
        safeParts.push(`font-family: ${cleanFont}`);
      }
      continue;
    }

    if (
      /expression\s*\(|url\s*\(|javascript:|vbscript:|-moz-binding|@import/i.test(
        val
      ) ||
      /[{}<>"]/.test(val)
    ) {
      continue;
    }

    safeParts.push(`${prop}: ${val}`);
  }

  return safeParts.join('; ');
}

interface ParsedHtmlAttribute {
  name: string;
  value: string | null;
}

function parseHtmlAttributes(rawAttrs: string): {
  attrs: ParsedHtmlAttribute[];
  selfClosing: boolean;
} {
  const attrs: ParsedHtmlAttribute[] = [];
  let selfClosing = false;
  const trimmedRaw = rawAttrs.trimEnd();
  let i = 0;
  const len = trimmedRaw.length;

  while (i < len) {
    while (i < len && /[\s/]/.test(trimmedRaw[i])) {
      if (trimmedRaw[i] === '/' && i === len - 1) {
        selfClosing = true;
      }
      i++;
    }
    if (i >= len) break;

    const nameStart = i;
    while (i < len && !/[\s=/>]/.test(trimmedRaw[i])) {
      i++;
    }
    const name = trimmedRaw.slice(nameStart, i).trim();
    if (!name) {
      i++;
      continue;
    }

    while (i < len && /\s/.test(trimmedRaw[i])) i++;

    let value: string | null = null;
    if (i < len && trimmedRaw[i] === '=') {
      i++;
      while (i < len && /\s/.test(trimmedRaw[i])) i++;

      if (i < len && (trimmedRaw[i] === '"' || trimmedRaw[i] === "'")) {
        const quote = trimmedRaw[i];
        i++;
        const valStart = i;
        while (i < len && trimmedRaw[i] !== quote) {
          i++;
        }
        value = trimmedRaw.slice(valStart, i);
        if (i < len && trimmedRaw[i] === quote) i++;
      } else {
        const valStart = i;
        while (i < len && !/[\s>]/.test(trimmedRaw[i])) {
          i++;
        }
        value = trimmedRaw.slice(valStart, i);
      }
    }

    attrs.push({ name, value });
  }

  return { attrs, selfClosing };
}

function escapeAttrValue(value: string): string {
  return value
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function serializeSafeTag(tagName: string, rawAttrs: string): string {
  const lowerTag = tagName.toLowerCase();
  const { attrs, selfClosing } = parseHtmlAttributes(rawAttrs);
  const safeAttrStrings: string[] = [];
  const seenAttrNames = new Set<string>();

  for (const attr of attrs) {
    const lowerName = attr.name.toLowerCase();
    if (!lowerName || !/^[a-z_:][a-z0-9_.:-]*$/.test(lowerName)) continue;

    // Ignore duplicate attribute names (preserve HTML5 first-attribute semantics)
    if (seenAttrNames.has(lowerName)) continue;
    seenAttrNames.add(lowerName);

    // Strip all event handlers and dangerous attributes
    if (lowerName.startsWith('on')) continue;
    if (lowerName === 'srcdoc' || lowerName === 'formaction') continue;

    if (
      lowerName === 'href' ||
      lowerName === 'src' ||
      lowerName === 'action' ||
      lowerName === 'poster' ||
      lowerName === 'xlink:href'
    ) {
      if (attr.value === null || isDangerousUri(attr.value)) {
        continue;
      }
      const escapedVal = escapeAttrValue(attr.value);
      safeAttrStrings.push(`${lowerName}="${escapedVal}"`);
      continue;
    }

    if (lowerName === 'style') {
      if (attr.value === null) continue;
      const safeStyle = sanitizeInlineStyle(attr.value);
      if (!safeStyle) continue;
      safeAttrStrings.push(`style="${escapeAttrValue(safeStyle)}"`);
      continue;
    }

    if (attr.value === null) {
      safeAttrStrings.push(lowerName);
    } else {
      safeAttrStrings.push(`${lowerName}="${escapeAttrValue(attr.value)}"`);
    }
  }

  const attrPart = safeAttrStrings.length > 0 ? ' ' + safeAttrStrings.join(' ') : '';
  return `<${lowerTag}${attrPart}${selfClosing ? ' /' : ''}>`;
}

const FORBIDDEN_RAWTEXT_AND_CONTAINER_TAGS = new Set([
  'script',
  'style',
  'textarea',
  'xmp',
  'noembed',
  'noframes',
  'noscript',
  'title',
  'svg',
  'math',
  'template',
]);

const FORBIDDEN_OTHER_PAIRED_TAGS = new Set([
  'object',
  'embed',
  'video',
  'audio',
  'form',
  'select',
]);

const FORBIDDEN_VOID_TAGS = new Set([
  'source',
  'input',
  'meta',
  'link',
  'base',
]);

function isAsciiLetterChar(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function isTagNameChar(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (
    (code >= 97 && code <= 122) ||
    (code >= 48 && code <= 57) ||
    ch === '-'
  );
}

function isTagBoundaryChar(ch: string): boolean {
  return ch === '>' || ch === '/' || /\s/.test(ch);
}

function findTagEnd(html: string, startAfterTagName: number): number {
  let inQuote: '"' | "'" | null = null;
  let expectingAttrValue = false;
  const len = html.length;

  for (let i = startAfterTagName; i < len; i++) {
    const ch = html[i];
    if (inQuote !== null) {
      if (ch === inQuote) {
        inQuote = null;
      }
      continue;
    }

    if (ch === '>') {
      return i;
    }
    if (ch === '=') {
      expectingAttrValue = true;
    } else if (expectingAttrValue && (ch === '"' || ch === "'")) {
      inQuote = ch;
      expectingAttrValue = false;
    } else if (!/\s/.test(ch)) {
      expectingAttrValue = false;
    }
  }

  return -1;
}

function findClosingTagEnd(lower: string, tagName: string, fromIndex: number): number {
  const needle = `</${tagName}`;
  let idx = lower.indexOf(needle, fromIndex);
  while (idx !== -1) {
    const after = idx + needle.length;
    if (after >= lower.length) return -1;
    const ch = lower[after];
    if (ch === '>' || ch === '/' || /\s/.test(ch)) {
      const gt = lower.indexOf('>', after);
      return gt !== -1 ? gt + 1 : -1;
    }
    idx = lower.indexOf(needle, after);
  }
  return -1;
}

function sanitizeBlogHtmlPass(current: string): string {
  const len = current.length;
  if (len === 0) return '';

  const lower = current.toLowerCase();
  const lastGt = current.lastIndexOf('>');
  const exhaustedClosingTags = new Set<string>();
  const out: string[] = [];
  let pos = 0;

  while (pos < len) {
    const lt = lower.indexOf('<', pos);
    if (lt === -1) {
      out.push(current.slice(pos));
      break;
    }

    if (lt > pos) {
      out.push(current.slice(pos, lt));
    }

    if (lt + 1 >= len) {
      out.push('<');
      break;
    }

    const nextCh = lower[lt + 1];

    // Strip any EOF-unclosed tag/comment/declaration (<[a-zA-Z!/] with no closing '>')
    if (lt > lastGt && (isAsciiLetterChar(nextCh) || nextCh === '!' || nextCh === '/')) {
      break;
    }

    // Comments & declarations: <!--...-->, <!...>, <?...>
    if (nextCh === '!' || nextCh === '?') {
      if (lower.startsWith('<!--', lt)) {
        if (lower.startsWith('<!-->', lt)) {
          pos = lt + 5;
          continue;
        }
        if (lower.startsWith('<!--->', lt)) {
          pos = lt + 6;
          continue;
        }
        const commentEnd = lower.indexOf('-->', lt + 4);
        if (commentEnd === -1) {
          break;
        }
        pos = commentEnd + 3;
        continue;
      }
      const gt = lower.indexOf('>', lt + 2);
      if (gt === -1) {
        break;
      }
      pos = gt + 1;
      continue;
    }

    // Closing tags: </tagName...>
    if (nextCh === '/') {
      if (lt + 2 >= len || !isAsciiLetterChar(lower[lt + 2])) {
        const gt = lower.indexOf('>', lt + 2);
        if (gt === -1) {
          break;
        }
        out.push(current.slice(lt, lt + 2));
        pos = lt + 2;
        continue;
      }

      let nameEnd = lt + 2;
      while (nameEnd < len && isTagNameChar(lower[nameEnd])) {
        nameEnd++;
      }
      const tagName = lower.slice(lt + 2, nameEnd);
      const gt = lower.indexOf('>', nameEnd);
      if (gt === -1) {
        break;
      }

      if (
        FORBIDDEN_RAWTEXT_AND_CONTAINER_TAGS.has(tagName) ||
        FORBIDDEN_OTHER_PAIRED_TAGS.has(tagName) ||
        FORBIDDEN_VOID_TAGS.has(tagName) ||
        tagName === 'iframe'
      ) {
        pos = gt + 1;
        continue;
      }

      if (nameEnd < gt && !isTagBoundaryChar(lower[nameEnd])) {
        out.push('<');
        pos = lt + 1;
        continue;
      }

      out.push(`</${tagName}>`);
      pos = gt + 1;
      continue;
    }

    // Opening tags: <tagName...>
    if (isAsciiLetterChar(nextCh)) {
      let nameEnd = lt + 1;
      while (nameEnd < len && isTagNameChar(lower[nameEnd])) {
        nameEnd++;
      }
      const tagName = lower.slice(lt + 1, nameEnd);

      if (nameEnd < len && !isTagBoundaryChar(lower[nameEnd])) {
        out.push('<');
        pos = lt + 1;
        continue;
      }

      const gt = findTagEnd(current, nameEnd);
      if (gt === -1) {
        break;
      }

      const rawAttrs = current.slice(nameEnd, gt);

      if (FORBIDDEN_RAWTEXT_AND_CONTAINER_TAGS.has(tagName)) {
        let closeEnd = -1;
        if (!exhaustedClosingTags.has(tagName)) {
          closeEnd = findClosingTagEnd(lower, tagName, gt + 1);
          if (closeEnd === -1) {
            exhaustedClosingTags.add(tagName);
          }
        }
        if (closeEnd === -1) {
          break;
        }
        pos = closeEnd;
        continue;
      }

      if (FORBIDDEN_OTHER_PAIRED_TAGS.has(tagName)) {
        let closeEnd = -1;
        if (!exhaustedClosingTags.has(tagName)) {
          closeEnd = findClosingTagEnd(lower, tagName, gt + 1);
          if (closeEnd === -1) {
            exhaustedClosingTags.add(tagName);
          }
        }
        pos = closeEnd !== -1 ? closeEnd : gt + 1;
        continue;
      }

      if (FORBIDDEN_VOID_TAGS.has(tagName)) {
        pos = gt + 1;
        continue;
      }

      if (tagName === 'iframe') {
        let closeEnd = -1;
        if (!exhaustedClosingTags.has('iframe')) {
          closeEnd = findClosingTagEnd(lower, 'iframe', gt + 1);
          if (closeEnd === -1) {
            exhaustedClosingTags.add('iframe');
          }
        }
        if (closeEnd === -1) {
          break;
        }
        const { attrs } = parseHtmlAttributes(rawAttrs);
        const srcAttrs = attrs.filter((a) => a.name.toLowerCase() === 'src');
        const rawSrc =
          srcAttrs.length === 1 && srcAttrs[0].value !== null
            ? decodeHtmlEntitiesForCheck(srcAttrs[0].value).trim()
            : '';
        if (srcAttrs.length === 1 && rawSrc && YOUTUBE_EMBED_SRC_REGEX.test(rawSrc)) {
          out.push(`${serializeSafeTag('iframe', rawAttrs)}</iframe>`);
        }
        pos = closeEnd;
        continue;
      }

      out.push(serializeSafeTag(tagName, rawAttrs));
      pos = gt + 1;
      continue;
    }

    out.push('<');
    pos = lt + 1;
  }

  return out.join('');
}

export function sanitizeBlogHtml(html: string): string {
  if (!html || typeof html !== 'string') return '';

  let current = html;
  let prev = '';
  let iterations = 0;
  const MAX_ITERATIONS = 500;

  do {
    prev = current;
    iterations++;
    current = sanitizeBlogHtmlPass(current);
  } while (current !== prev && iterations < MAX_ITERATIONS);

  current = current.replace(/<[a-zA-Z!/][^>]*$/, '');

  return current.trim();
}

export function computeReadingTimeMinutes(sanitizedHtml: string): number {
  if (!sanitizedHtml || typeof sanitizedHtml !== 'string') return 1;
  const plainText = sanitizedHtml
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!plainText) return 1;
  const words = plainText.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 220));
}

function sanitizePostgrestSearch(search?: string): string {
  if (!search || typeof search !== 'string') return '';
  return search
    .trim()
    .replace(/[,.()*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeTags(rawTags: unknown): string[] {
  let list: string[] = [];
  if (Array.isArray(rawTags)) {
    list = rawTags.map((t) =>
      typeof t === 'string' ? t.trim().replace(/^#+/, '').trim() : ''
    );
  } else if (typeof rawTags === 'string') {
    list = rawTags.split(',').map((t) => t.trim().replace(/^#+/, '').trim());
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const tag of list) {
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    result.push(tag);
  }
  return result;
}

function normalizePostSummary(row: any): BlogPostSummary {
  return {
    id: String(row.id),
    slug: String(row.slug || ''),
    title: String(row.title || ''),
    excerpt: String(row.excerpt || ''),
    cover_image: String(row.cover_image || ''),
    cover_caption: String(row.cover_caption || ''),
    category_slug: String(row.category_slug || ''),
    category_name: String(row.category_name || ''),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    author_name: String(row.author_name || 'Huy Tutor'),
    status: row.status === 'published' ? 'published' : 'draft',
    is_featured: Boolean(row.is_featured),
    reading_time_minutes: Math.max(1, Number(row.reading_time_minutes) || 1),
    view_count: Math.max(0, Number(row.view_count) || 0),
    meta_title: String(row.meta_title || ''),
    meta_description: String(row.meta_description || ''),
    published_at: row.published_at || null,
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || new Date().toISOString(),
  };
}

function normalizePostDetail(row: any): BlogPostDetail {
  return {
    ...normalizePostSummary(row),
    content_json:
      row.content_json && typeof row.content_json === 'object' && !Array.isArray(row.content_json)
        ? row.content_json
        : { type: 'doc', content: [] },
    content_html: String(row.content_html || ''),
  };
}

function normalizeCategory(row: any, postCount?: number): BlogCategoryItem {
  return {
    id: String(row.id),
    slug: String(row.slug || ''),
    name: String(row.name || ''),
    description: String(row.description || ''),
    sort_order: Number(row.sort_order) || 0,
    is_active: row.is_active !== false,
    created_at: row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || new Date().toISOString(),
    ...(postCount !== undefined ? { post_count: postCount } : {}),
  };
}

export const blogService = {
  async listPublicPosts(params: PublicBlogListParams = {}): Promise<{
    posts: BlogPostSummary[];
    pagination: BlogPagination;
  }> {
    const db = requireSupabaseAdmin();
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(params.limit) || 12));

    let validIds: string[] | null = null;
    if (params.ids !== undefined) {
      const rawIdList = Array.isArray(params.ids)
        ? params.ids
        : String(params.ids).split(',');
      validIds = Array.from(
        new Set(
          rawIdList
            .map((id) => String(id || '').trim())
            .filter((id) => UUID_REGEX.test(id))
        )
      );
      if (validIds.length === 0) {
        return {
          posts: [],
          pagination: { page, limit, totalItems: 0, totalPages: 1 },
        };
      }
    }

    let query = db
      .from('blog_posts')
      .select(SUMMARY_COLUMNS, { count: 'exact' })
      .eq('status', 'published');

    if (params.category && params.category.trim()) {
      query = query.eq('category_slug', params.category.trim());
    }

    const cleanTag = params.tag?.trim().replace(/^#+/, '').trim();
    if (cleanTag) {
      query = query.contains('tags', JSON.stringify([cleanTag]));
    }

    if (params.featured === true) {
      query = query.eq('is_featured', true);
    }

    if (validIds && validIds.length > 0) {
      query = query.in('id', validIds);
    }

    const safeSearch = sanitizePostgrestSearch(params.search);
    if (safeSearch) {
      query = query.or(`title.ilike.%${safeSearch}%,excerpt.ilike.%${safeSearch}%`);
    }

    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { data, error, count } = await query
      .order('published_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      throw new BlogServiceError(
        error.message || 'Lỗi truy vấn danh sách bài viết công khai.',
        500,
        error.code,
        error.details
      );
    }

    const totalItems = typeof count === 'number' ? count : 0;
    const totalPages = Math.max(1, Math.ceil(totalItems / limit));

    return {
      posts: Array.isArray(data) ? data.map(normalizePostSummary) : [],
      pagination: { page, limit, totalItems, totalPages },
    };
  },

  async getPublicPostBySlug(slug: string): Promise<{
    post: BlogPostDetail;
    relatedPosts: BlogPostSummary[];
  } | null> {
    const db = requireSupabaseAdmin();
    const cleanSlug = toBlogSlug(slug);
    if (!cleanSlug || !STRICT_SLUG_REGEX.test(cleanSlug)) {
      return null;
    }

    const { data: postRow, error } = await db
      .from('blog_posts')
      .select('*')
      .eq('slug', cleanSlug)
      .eq('status', 'published')
      .maybeSingle();

    if (error) {
      throw new BlogServiceError(
        error.message || 'Lỗi truy vấn chi tiết bài viết.',
        500,
        error.code,
        error.details
      );
    }

    if (!postRow) {
      return null;
    }

    // Tăng lượt xem nguyên tử (không chặn phản hồi nếu RPC gặp lỗi)
    let viewIncremented = false;
    try {
      const { error: rpcError } = await db.rpc('increment_blog_post_views', {
        p_slug: cleanSlug,
      });
      if (!rpcError) {
        viewIncremented = true;
      }
    } catch {
      // Bỏ qua lỗi RPC tăng view
    }

    let relatedPosts: BlogPostSummary[] = [];
    if (postRow.category_slug) {
      const { data: relData, error: relErr } = await db
        .from('blog_posts')
        .select(SUMMARY_COLUMNS)
        .eq('status', 'published')
        .eq('category_slug', postRow.category_slug)
        .neq('slug', cleanSlug)
        .order('published_at', { ascending: false, nullsFirst: false })
        .limit(4);

      if (!relErr && Array.isArray(relData)) {
        relatedPosts = relData.map(normalizePostSummary);
      }
    }

    const detail = normalizePostDetail(postRow);
    if (viewIncremented) {
      detail.view_count = detail.view_count + 1;
    }

    return {
      post: detail,
      relatedPosts,
    };
  },

  async listPublicCategories(): Promise<BlogCategoryItem[]> {
    const db = requireSupabaseAdmin();

    const [catRes, countRes] = await Promise.all([
      db
        .from('blog_categories')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      db
        .from('blog_posts')
        .select('category_slug')
        .eq('status', 'published'),
    ]);

    if (catRes.error) {
      throw new BlogServiceError(
        catRes.error.message || 'Lỗi truy vấn danh sách chuyên mục Blog.',
        500,
        catRes.error.code,
        catRes.error.details
      );
    }

    const countMap = new Map<string, number>();
    if (!countRes.error && Array.isArray(countRes.data)) {
      for (const row of countRes.data) {
        const cSlug = String(row.category_slug || '').trim();
        if (cSlug) {
          countMap.set(cSlug, (countMap.get(cSlug) || 0) + 1);
        }
      }
    }

    return Array.isArray(catRes.data)
      ? catRes.data.map((row) => normalizeCategory(row, countMap.get(row.slug) || 0))
      : [];
  },

  async listAdminPosts(params: AdminBlogListParams = {}): Promise<{
    posts: BlogPostSummary[];
    pagination: BlogPagination;
  }> {
    const db = requireSupabaseAdmin();
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 20));

    let query = db
      .from('blog_posts')
      .select(SUMMARY_COLUMNS, { count: 'exact' });

    if (params.status === 'draft' || params.status === 'published') {
      query = query.eq('status', params.status);
    }

    if (params.category && params.category.trim()) {
      query = query.eq('category_slug', params.category.trim());
    }

    const safeSearch = sanitizePostgrestSearch(params.search);
    if (safeSearch) {
      query = query.or(
        `title.ilike.%${safeSearch}%,slug.ilike.%${safeSearch}%,excerpt.ilike.%${safeSearch}%`
      );
    }

    const from = (page - 1) * limit;
    const to = from + limit - 1;

    const { data, error, count } = await query
      .order('updated_at', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      throw new BlogServiceError(
        error.message || 'Lỗi tải danh sách bài viết Blog (Admin).',
        500,
        error.code,
        error.details
      );
    }

    const totalItems = typeof count === 'number' ? count : 0;
    const totalPages = Math.max(1, Math.ceil(totalItems / limit));

    return {
      posts: Array.isArray(data) ? data.map(normalizePostSummary) : [],
      pagination: { page, limit, totalItems, totalPages },
    };
  },

  async getAdminPostById(id: string): Promise<BlogPostDetail | null> {
    const db = requireSupabaseAdmin();
    const cleanId = String(id || '').trim();
    if (!UUID_REGEX.test(cleanId)) {
      return null;
    }

    const { data, error } = await db
      .from('blog_posts')
      .select('*')
      .eq('id', cleanId)
      .maybeSingle();

    if (error) {
      throw new BlogServiceError(
        error.message || 'Lỗi tải chi tiết bài viết Blog.',
        500,
        error.code,
        error.details
      );
    }

    return data ? normalizePostDetail(data) : null;
  },

  async createPost(payload: BlogPostPayload): Promise<BlogPostDetail> {
    const db = requireSupabaseAdmin();
    const title = typeof payload.title === 'string' ? payload.title.trim() : '';
    if (!title) {
      throw new BlogServiceError('Vui lòng nhập tiêu đề bài viết.', 400, 'MISSING_TITLE');
    }

    const rawSlug =
      typeof payload.slug === 'string' && payload.slug.trim() ? payload.slug : title;
    const slug = toBlogSlug(rawSlug);
    if (!slug || !STRICT_SLUG_REGEX.test(slug)) {
      throw new BlogServiceError(
        'Slug bài viết không hợp lệ (chỉ gồm chữ thường không dấu, số và dấu gạch ngang).',
        400,
        'INVALID_SLUG'
      );
    }

    let categorySlug =
      typeof payload.category_slug === 'string' ? payload.category_slug.trim() : '';
    let categoryName = '';
    if (categorySlug) {
      const { data: catRow } = await db
        .from('blog_categories')
        .select('slug, name')
        .eq('slug', categorySlug)
        .maybeSingle();
      if (catRow) {
        categorySlug = catRow.slug;
        categoryName = catRow.name;
      } else {
        categoryName =
          typeof payload.category_name === 'string' ? payload.category_name.trim() : '';
      }
    }

    const sanitizedHtml = sanitizeBlogHtml(
      typeof payload.content_html === 'string' ? payload.content_html : ''
    );
    const readingTimeMinutes = computeReadingTimeMinutes(sanitizedHtml);
    const status: BlogPostStatus =
      payload.status === 'published' ? 'published' : 'draft';
    const publishedAt =
      status === 'published'
        ? payload.published_at || new Date().toISOString()
        : null;

    const contentJson =
      payload.content_json &&
      typeof payload.content_json === 'object' &&
      !Array.isArray(payload.content_json)
        ? payload.content_json
        : { type: 'doc', content: [] };

    const insertRow = {
      slug,
      title,
      excerpt: typeof payload.excerpt === 'string' ? payload.excerpt.trim() : '',
      cover_image:
        typeof payload.cover_image === 'string' ? payload.cover_image.trim() : '',
      cover_caption:
        typeof payload.cover_caption === 'string' ? payload.cover_caption.trim() : '',
      category_slug: categorySlug,
      category_name: categoryName,
      tags: normalizeTags(payload.tags),
      author_name:
        typeof payload.author_name === 'string' && payload.author_name.trim()
          ? payload.author_name.trim()
          : 'Huy Tutor',
      content_json: contentJson,
      content_html: sanitizedHtml,
      status,
      is_featured: Boolean(payload.is_featured),
      reading_time_minutes: readingTimeMinutes,
      meta_title:
        typeof payload.meta_title === 'string' ? payload.meta_title.trim() : '',
      meta_description:
        typeof payload.meta_description === 'string'
          ? payload.meta_description.trim()
          : '',
      published_at: publishedAt,
    };

    const { data, error } = await db
      .from('blog_posts')
      .insert(insertRow)
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new BlogServiceError(
          `Slug bài viết "${slug}" đã tồn tại. Vui lòng chọn slug khác.`,
          409,
          'DUPLICATE_SLUG',
          error.details
        );
      }
      throw new BlogServiceError(
        error.message || 'Lỗi tạo mới bài viết Blog.',
        500,
        error.code,
        error.details
      );
    }

    return normalizePostDetail(data);
  },

  async updatePost(id: string, payload: BlogPostPayload): Promise<BlogPostDetail> {
    const db = requireSupabaseAdmin();
    const cleanId = String(id || '').trim();
    if (!UUID_REGEX.test(cleanId)) {
      throw new BlogServiceError('Không tìm thấy bài viết cần cập nhật.', 404, 'NOT_FOUND');
    }

    const existing = await this.getAdminPostById(cleanId);
    if (!existing) {
      throw new BlogServiceError('Không tìm thấy bài viết cần cập nhật.', 404, 'NOT_FOUND');
    }

    const updates: Record<string, any> = {};

    if (payload.title !== undefined) {
      const nextTitle = String(payload.title || '').trim();
      if (!nextTitle) {
        throw new BlogServiceError('Tiêu đề bài viết không được để trống.', 400, 'MISSING_TITLE');
      }
      updates.title = nextTitle;
    }

    if (payload.slug !== undefined) {
      const nextSlug = toBlogSlug(String(payload.slug || ''));
      if (!nextSlug || !STRICT_SLUG_REGEX.test(nextSlug)) {
        throw new BlogServiceError(
          'Slug bài viết không hợp lệ (chỉ gồm chữ thường không dấu, số và dấu gạch ngang).',
          400,
          'INVALID_SLUG'
        );
      }
      updates.slug = nextSlug;
    }

    if (payload.excerpt !== undefined) {
      updates.excerpt = String(payload.excerpt || '').trim();
    }
    if (payload.cover_image !== undefined) {
      updates.cover_image = String(payload.cover_image || '').trim();
    }
    if (payload.cover_caption !== undefined) {
      updates.cover_caption = String(payload.cover_caption || '').trim();
    }

    if (payload.category_slug !== undefined) {
      const nextCatSlug = String(payload.category_slug || '').trim();
      if (nextCatSlug === '') {
        updates.category_slug = '';
        updates.category_name = '';
      } else {
        const { data: catRow } = await db
          .from('blog_categories')
          .select('slug, name')
          .eq('slug', nextCatSlug)
          .maybeSingle();
        updates.category_slug = catRow ? catRow.slug : nextCatSlug;
        updates.category_name = catRow
          ? catRow.name
          : typeof payload.category_name === 'string'
            ? payload.category_name.trim()
            : '';
      }
    } else if (payload.category_name !== undefined) {
      updates.category_name = String(payload.category_name || '').trim();
    }

    if (payload.tags !== undefined) {
      updates.tags = normalizeTags(payload.tags);
    }

    if (payload.author_name !== undefined) {
      const author = String(payload.author_name || '').trim();
      updates.author_name = author || 'Huy Tutor';
    }

    if (payload.content_json !== undefined) {
      updates.content_json =
        payload.content_json &&
        typeof payload.content_json === 'object' &&
        !Array.isArray(payload.content_json)
          ? payload.content_json
          : { type: 'doc', content: [] };
    }

    if (payload.content_html !== undefined) {
      const sanitizedHtml = sanitizeBlogHtml(String(payload.content_html || ''));
      updates.content_html = sanitizedHtml;
      updates.reading_time_minutes = computeReadingTimeMinutes(sanitizedHtml);
    }

    if (payload.is_featured !== undefined) {
      updates.is_featured = Boolean(payload.is_featured);
    }
    if (payload.meta_title !== undefined) {
      updates.meta_title = String(payload.meta_title || '').trim();
    }
    if (payload.meta_description !== undefined) {
      updates.meta_description = String(payload.meta_description || '').trim();
    }

    if (payload.status !== undefined) {
      const nextStatus: BlogPostStatus =
        payload.status === 'published' ? 'published' : 'draft';
      updates.status = nextStatus;
      if (nextStatus === 'published') {
        updates.published_at =
          payload.published_at || existing.published_at || new Date().toISOString();
      } else if (payload.published_at !== undefined) {
        updates.published_at = payload.published_at;
      }
    } else if (payload.published_at !== undefined) {
      updates.published_at = payload.published_at;
    }

    updates.updated_at = new Date().toISOString();

    const { data, error } = await db
      .from('blog_posts')
      .update(updates)
      .eq('id', cleanId)
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new BlogServiceError(
          `Slug bài viết "${updates.slug}" đã tồn tại. Vui lòng chọn slug khác.`,
          409,
          'DUPLICATE_SLUG',
          error.details
        );
      }
      throw new BlogServiceError(
        error.message || 'Lỗi cập nhật bài viết Blog.',
        500,
        error.code,
        error.details
      );
    }

    return normalizePostDetail(data);
  },

  async deletePost(id: string): Promise<{ deletedId: string }> {
    const db = requireSupabaseAdmin();
    const cleanId = String(id || '').trim();
    if (!UUID_REGEX.test(cleanId)) {
      throw new BlogServiceError('Không tìm thấy bài viết cần xóa.', 404, 'NOT_FOUND');
    }

    const { data, error } = await db
      .from('blog_posts')
      .delete()
      .eq('id', cleanId)
      .select('id')
      .maybeSingle();

    if (error) {
      throw new BlogServiceError(
        error.message || 'Lỗi xóa bài viết Blog.',
        500,
        error.code,
        error.details
      );
    }

    if (!data) {
      throw new BlogServiceError('Không tìm thấy bài viết cần xóa.', 404, 'NOT_FOUND');
    }

    return { deletedId: String(data.id) };
  },

  async listAdminCategories(): Promise<BlogCategoryItem[]> {
    const db = requireSupabaseAdmin();
    const [catRes, postRes] = await Promise.all([
      db
        .from('blog_categories')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('name', { ascending: true }),
      db.from('blog_posts').select('category_slug'),
    ]);

    if (catRes.error) {
      throw new BlogServiceError(
        catRes.error.message || 'Lỗi tải danh sách chuyên mục Blog.',
        500,
        catRes.error.code,
        catRes.error.details
      );
    }

    const countMap = new Map<string, number>();
    if (!postRes.error && Array.isArray(postRes.data)) {
      for (const row of postRes.data) {
        const cSlug = String(row.category_slug || '').trim();
        if (cSlug) {
          countMap.set(cSlug, (countMap.get(cSlug) || 0) + 1);
        }
      }
    }

    return Array.isArray(catRes.data)
      ? catRes.data.map((row) => normalizeCategory(row, countMap.get(row.slug) || 0))
      : [];
  },

  async createCategory(payload: BlogCategoryPayload): Promise<BlogCategoryItem> {
    const db = requireSupabaseAdmin();
    const name = typeof payload.name === 'string' ? payload.name.trim() : '';
    if (!name) {
      throw new BlogServiceError('Vui lòng nhập tên chuyên mục.', 400, 'MISSING_NAME');
    }

    const rawSlug =
      typeof payload.slug === 'string' && payload.slug.trim() ? payload.slug : name;
    const slug = toBlogSlug(rawSlug);
    if (!slug || !STRICT_SLUG_REGEX.test(slug)) {
      throw new BlogServiceError(
        'Slug chuyên mục không hợp lệ (chỉ gồm chữ thường không dấu, số và dấu gạch ngang).',
        400,
        'INVALID_SLUG'
      );
    }

    const insertRow = {
      slug,
      name,
      description:
        typeof payload.description === 'string' ? payload.description.trim() : '',
      sort_order: Number.isFinite(Number(payload.sort_order))
        ? Number(payload.sort_order)
        : 0,
      is_active: payload.is_active !== false,
    };

    const { data, error } = await db
      .from('blog_categories')
      .insert(insertRow)
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new BlogServiceError(
          `Slug chuyên mục "${slug}" đã tồn tại.`,
          409,
          'DUPLICATE_SLUG',
          error.details
        );
      }
      throw new BlogServiceError(
        error.message || 'Lỗi tạo chuyên mục Blog.',
        500,
        error.code,
        error.details
      );
    }

    return normalizeCategory(data, 0);
  },

  async updateCategory(
    id: string,
    payload: BlogCategoryPayload
  ): Promise<BlogCategoryItem> {
    const db = requireSupabaseAdmin();
    const cleanId = String(id || '').trim();
    if (!UUID_REGEX.test(cleanId)) {
      throw new BlogServiceError('Không tìm thấy chuyên mục cần cập nhật.', 404, 'NOT_FOUND');
    }

    const { data: existing, error: fetchErr } = await db
      .from('blog_categories')
      .select('*')
      .eq('id', cleanId)
      .maybeSingle();

    if (fetchErr) {
      throw new BlogServiceError(
        fetchErr.message || 'Lỗi tải thông tin chuyên mục.',
        500,
        fetchErr.code,
        fetchErr.details
      );
    }

    if (!existing) {
      throw new BlogServiceError('Không tìm thấy chuyên mục cần cập nhật.', 404, 'NOT_FOUND');
    }

    const updates: Record<string, any> = {};

    if (payload.name !== undefined) {
      const nextName = String(payload.name || '').trim();
      if (!nextName) {
        throw new BlogServiceError('Tên chuyên mục không được để trống.', 400, 'MISSING_NAME');
      }
      updates.name = nextName;
    }

    if (payload.slug !== undefined) {
      const nextSlug = toBlogSlug(String(payload.slug || ''));
      if (!nextSlug || !STRICT_SLUG_REGEX.test(nextSlug)) {
        throw new BlogServiceError(
          'Slug chuyên mục không hợp lệ (chỉ gồm chữ thường không dấu, số và dấu gạch ngang).',
          400,
          'INVALID_SLUG'
        );
      }
      updates.slug = nextSlug;
    }

    if (payload.description !== undefined) {
      updates.description = String(payload.description || '').trim();
    }
    if (payload.sort_order !== undefined && Number.isFinite(Number(payload.sort_order))) {
      updates.sort_order = Number(payload.sort_order);
    }
    if (payload.is_active !== undefined) {
      updates.is_active = Boolean(payload.is_active);
    }

    updates.updated_at = new Date().toISOString();

    const { data, error } = await db
      .from('blog_categories')
      .update(updates)
      .eq('id', cleanId)
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new BlogServiceError(
          `Slug chuyên mục "${updates.slug}" đã tồn tại.`,
          409,
          'DUPLICATE_SLUG',
          error.details
        );
      }
      throw new BlogServiceError(
        error.message || 'Lỗi cập nhật chuyên mục Blog.',
        500,
        error.code,
        error.details
      );
    }

    // Đồng bộ lại category_slug / category_name trên các bài viết liên quan nếu có thay đổi
    if (
      (updates.slug && updates.slug !== existing.slug) ||
      (updates.name && updates.name !== existing.name)
    ) {
      await db
        .from('blog_posts')
        .update({
          category_slug: data.slug,
          category_name: data.name,
          updated_at: new Date().toISOString(),
        })
        .eq('category_slug', existing.slug);
    }

    return normalizeCategory(data);
  },

  async deleteCategory(id: string): Promise<{ deletedId: string }> {
    const db = requireSupabaseAdmin();
    const cleanId = String(id || '').trim();
    if (!UUID_REGEX.test(cleanId)) {
      throw new BlogServiceError('Không tìm thấy chuyên mục cần xóa.', 404, 'NOT_FOUND');
    }

    const { data, error } = await db
      .from('blog_categories')
      .delete()
      .eq('id', cleanId)
      .select('id, slug')
      .maybeSingle();

    if (error) {
      throw new BlogServiceError(
        error.message || 'Lỗi xóa chuyên mục Blog.',
        500,
        error.code,
        error.details
      );
    }

    if (!data) {
      throw new BlogServiceError('Không tìm thấy chuyên mục cần xóa.', 404, 'NOT_FOUND');
    }

    if (data.slug) {
      await db
        .from('blog_posts')
        .update({
          category_slug: '',
          category_name: '',
          updated_at: new Date().toISOString(),
        })
        .eq('category_slug', data.slug);
    }

    return { deletedId: String(data.id) };
  },
};
