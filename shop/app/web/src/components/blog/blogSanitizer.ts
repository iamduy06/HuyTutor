import DOMPurify from 'dompurify';

export interface BlogTocItem {
  id: string;
  text: string;
  level: 2 | 3;
}

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_EMBED_SRC_REGEX =
  /^https:\/\/(www\.)?(youtube\.com|youtube-nocookie\.com)\/embed\/[A-Za-z0-9_-]{11}(\?.*)?$/;

const SAFE_CSS_PROPERTIES = new Set([
  'color',
  'background-color',
  'font-family',
  'font-size',
  'text-align',
  'max-width',
  'width',
]);

const FORBIDDEN_BLOG_TAGS = [
  'script',
  'style',
  'object',
  'embed',
  'video',
  'audio',
  'source',
  'form',
  'input',
  'textarea',
  'select',
  'meta',
  'link',
  'base',
  'noscript',
  'noembed',
  'xmp',
  'noframes',
  'title',
  'template',
  'svg',
  'math',
];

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

function toBlogSlug(raw: string): string {
  return (raw || '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseYoutubeVideoUrl(
  rawUrl: string
): { videoId: string; embedUrl: string } | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;

  let normalized = trimmed;
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  let videoId = '';

  if (host === 'youtu.be') {
    const seg = parsed.pathname.split('/').filter(Boolean)[0] || '';
    videoId = seg;
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (parsed.pathname === '/watch' || parsed.searchParams.has('v')) {
      videoId = parsed.searchParams.get('v') || '';
    } else if (
      segments.length >= 2 &&
      (segments[0] === 'embed' || segments[0] === 'shorts' || segments[0] === 'live')
    ) {
      videoId = segments[1] || '';
    }
  } else {
    return null;
  }

  if (!YOUTUBE_ID_REGEX.test(videoId)) {
    return null;
  }

  return {
    videoId,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
  };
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
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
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

function sanitizeInlineCss(styleValue: string): string {
  if (!styleValue) return '';
  const decoded = decodeHtmlEntitiesForCheck(styleValue);
  const declarations = decoded.split(';');
  const safeParts: string[] = [];

  for (const decl of declarations) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (!prop || !val || !SAFE_CSS_PROPERTIES.has(prop)) continue;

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

function isDangerousUri(val: string): boolean {
  const decoded = decodeHtmlEntitiesForCheck(val);
  const cleaned = decoded.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (cleaned.startsWith('javascript:') || cleaned.startsWith('vbscript:')) {
    return true;
  }
  if (
    cleaned.startsWith('data:') &&
    !/^data:image\/(?:png|jpe?g|webp|gif|avif);base64,/i.test(cleaned)
  ) {
    return true;
  }
  return false;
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
      safeAttrStrings.push(`${lowerName}="${escapeAttrValue(attr.value)}"`);
      continue;
    }

    if (lowerName === 'style') {
      if (attr.value === null) continue;
      const safeStyle = sanitizeInlineCss(attr.value);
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
          out.push(
            `<iframe src="${escapeAttrValue(rawSrc)}" allowfullscreen="true" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>`
          );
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

function sanitizeBlogHtmlFallback(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';

  let current = rawHtml;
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

function sanitizeBlogHtmlClient(html: string): string {
  if (!html || !html.trim()) return '';

  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return sanitizeBlogHtmlFallback(html);
  }

  const purifier = DOMPurify(window);
  if (!purifier || !purifier.isSupported) {
    return sanitizeBlogHtmlFallback(html);
  }

  purifier.addHook('uponSanitizeElement', (node, data) => {
    const tag = (data.tagName || '').toLowerCase();
    if (tag === 'iframe' && node instanceof Element) {
      node.removeAttribute('srcdoc');
      const src = (node.getAttribute('src') || '').trim();
      if (!YOUTUBE_EMBED_SRC_REGEX.test(src)) {
        node.parentNode?.removeChild(node);
        return;
      }
      node.setAttribute('allowfullscreen', 'true');
      node.setAttribute('loading', 'lazy');
      node.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    }
  });

  purifier.addHook('uponSanitizeAttribute', (_node, data) => {
    const attrName = (data.attrName || '').toLowerCase();
    if (attrName.startsWith('on') || attrName === 'srcdoc') {
      data.keepAttr = false;
      return;
    }
    if ((attrName === 'href' || attrName === 'src') && isDangerousUri(data.attrValue || '')) {
      data.keepAttr = false;
      return;
    }
    if (attrName === 'style') {
      const cleanStyle = sanitizeInlineCss(data.attrValue || '');
      if (!cleanStyle) {
        data.keepAttr = false;
      } else {
        data.attrValue = cleanStyle;
      }
    }
  });

  try {
    return purifier.sanitize(html, {
      FORBID_TAGS: FORBIDDEN_BLOG_TAGS,
      FORBID_ATTR: ['srcdoc'],
      ADD_TAGS: [
        'iframe',
        'figure',
        'figcaption',
        'mark',
        'u',
        'table',
        'thead',
        'tbody',
        'tfoot',
        'tr',
        'th',
        'td',
        'colgroup',
        'col',
      ],
      ADD_ATTR: [
        'allow',
        'allowfullscreen',
        'frameborder',
        'loading',
        'referrerpolicy',
        'colspan',
        'rowspan',
        'scope',
        'target',
        'rel',
        'data-width',
        'data-align',
        'data-link-style',
        'data-callout-variant',
        'data-callout-title',
        'data-blog-product-cta',
        'data-product-id',
        'data-product-slug',
        'data-product-title',
        'data-badge-text',
        'data-short-desc',
        'data-thumbnail-url',
        'data-target-url',
        'data-youtube-video',
      ],
      ALLOW_DATA_ATTR: true,
    });
  } finally {
    purifier.removeAllHooks();
  }
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function getUniqueHeadingId(rawText: string, index: number, usedIds: Set<string>): string {
  const base = toBlogSlug(rawText) || `muc-${index + 1}`;
  let candidate = base;
  let suffix = 2;
  while (usedIds.has(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix++;
  }
  usedIds.add(candidate);
  return candidate;
}

function extractHeadingsFromHtml(html: string): {
  htmlWithIds: string;
  toc: BlogTocItem[];
} {
  if (!html || !html.trim()) {
    return { htmlWithIds: html || '', toc: [] };
  }

  const toc: BlogTocItem[] = [];
  const usedIds = new Set<string>();

  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const headings = doc.body.querySelectorAll('h2, h3');

    headings.forEach((el) => {
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text) return;
      const level: 2 | 3 = el.tagName.toLowerCase() === 'h2' ? 2 : 3;
      const id = getUniqueHeadingId(text, toc.length, usedIds);
      el.setAttribute('id', id);
      toc.push({ id, text, level });
    });

    return {
      htmlWithIds: doc.body.innerHTML,
      toc,
    };
  }

  // Isomorphic fallback for Node/SSR environments without DOMParser
  const htmlWithIds = html.replace(
    /<(h[23])\b([^>]*)>([\s\S]*?)<\/\1>/gi,
    (fullMatch, tagName: string, attrs: string, innerHtml: string) => {
      const plainText = decodeHtmlEntities(innerHtml.replace(/<[^>]+>/g, ''))
        .replace(/\s+/g, ' ')
        .trim();
      if (!plainText) {
        return fullMatch;
      }

      const level: 2 | 3 = tagName.toLowerCase() === 'h2' ? 2 : 3;
      const id = getUniqueHeadingId(plainText, toc.length, usedIds);
      toc.push({ id, text: plainText, level });

      const attrsWithoutId = attrs.replace(/\s+id\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
      const cleanAttrs = attrsWithoutId.trim();
      const attrPrefix = cleanAttrs ? ` ${cleanAttrs}` : '';
      return `<${tagName.toLowerCase()} id="${id}"${attrPrefix}>${innerHtml}</${tagName.toLowerCase()}>`;
    }
  );

  return { htmlWithIds, toc };
}

export const blogSanitizer = {
  toBlogSlug,
  parseYoutubeVideoUrl,
  sanitizeBlogHtmlClient,
  extractHeadingsFromHtml,
};
