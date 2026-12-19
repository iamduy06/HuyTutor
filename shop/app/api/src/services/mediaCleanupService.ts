import fs from 'fs';
import path from 'path';
import { extractR2ObjectKey } from './r2Service';
import { isSupabaseConfigured, supabaseAdmin } from '../config/supabase';

export interface CleanupReport {
  totalCleaned: number;
  details: Record<string, number>;
}

export interface MatcherTarget {
  key: string;
  cleanKey: string;
  filename: string;
  exactPatterns: Set<string>;
  urlSubstrings: string[];
}

function isR2OrRelative(urlStr: string, r2Host: string): boolean {
  if (!urlStr || typeof urlStr !== 'string') return false;
  const trimmed = urlStr.trim();
  if (!trimmed.startsWith('//') && !trimmed.includes('://')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed.startsWith('//') ? `https:${trimmed}` : trimmed);
    if (r2Host && (parsed.host === r2Host || parsed.hostname === r2Host)) {
      return true;
    }
    return false;
  } catch {
    return !trimmed.includes('://') && !trimmed.startsWith('//');
  }
}

export function createMediaMatchers(keys: string[]): {
  isMatch: (value: string) => boolean;
  replaceInText: (text: string) => { replaced: string; count: number };
  targets: MatcherTarget[];
} {
  const r2Domain = (process.env.R2_DOMAIN || '').replace(/\/+$/, '');
  let r2Host = '';
  try {
    if (r2Domain) {
      r2Host = new URL(r2Domain).host;
    }
  } catch {
    // Invalid domain URL in env, proceed without host variants
  }

  const exactSet = new Set<string>();
  const substringPatterns: string[] = [];
  const targets: MatcherTarget[] = [];

  for (const rawKey of keys) {
    if (!rawKey || typeof rawKey !== 'string') continue;
    const trimmed = rawKey.trim();
    if (!trimmed) continue;

    let decodedTrimmed = trimmed;
    try {
      decodedTrimmed = decodeURIComponent(trimmed);
    } catch {
      // Keep trimmed if decoding throws
    }

    const cleanKey = (
      extractR2ObjectKey(decodedTrimmed) ||
      extractR2ObjectKey(trimmed) ||
      decodedTrimmed.replace(/^\/+/, '')
    ).trim();
    if (!cleanKey) continue;

    const filename = path.basename(cleanKey);

    const patterns = new Set<string>();
    patterns.add(trimmed);
    patterns.add(decodedTrimmed);
    patterns.add(cleanKey);
    patterns.add(`/${cleanKey}`);
    patterns.add(encodeURI(cleanKey));
    patterns.add(`/${encodeURI(cleanKey)}`);
    patterns.add(encodeURIComponent(cleanKey));
    patterns.add(`/${encodeURIComponent(cleanKey)}`);
    patterns.add(decodeURIComponent(cleanKey));
    patterns.add(`/${decodeURIComponent(cleanKey)}`);

    if (r2Domain) {
      patterns.add(`${r2Domain}/${cleanKey}`);
      patterns.add(`${r2Domain}/${encodeURI(cleanKey)}`);
      patterns.add(`${r2Domain}/${encodeURIComponent(cleanKey)}`);
      patterns.add(`${r2Domain}/${decodeURIComponent(cleanKey)}`);
    }

    if (r2Host) {
      patterns.add(`https://${r2Host}/${cleanKey}`);
      patterns.add(`http://${r2Host}/${cleanKey}`);
      patterns.add(`//${r2Host}/${cleanKey}`);
      patterns.add(`${r2Host}/${cleanKey}`);
      patterns.add(`https://${r2Host}/${encodeURI(cleanKey)}`);
      patterns.add(`http://${r2Host}/${encodeURI(cleanKey)}`);
      patterns.add(`//${r2Host}/${encodeURI(cleanKey)}`);
      patterns.add(`https://${r2Host}/${encodeURIComponent(cleanKey)}`);
      patterns.add(`http://${r2Host}/${encodeURIComponent(cleanKey)}`);
      patterns.add(`//${r2Host}/${encodeURIComponent(cleanKey)}`);
    }

    for (const p of patterns) {
      exactSet.add(p);
      substringPatterns.push(p);
    }

    if (/^\d{12}/.test(filename)) {
      exactSet.add(filename);
      exactSet.add(encodeURI(filename));
      exactSet.add(encodeURIComponent(filename));
      exactSet.add(decodeURIComponent(filename));
      substringPatterns.push(filename);
      substringPatterns.push(encodeURIComponent(filename));
    }

    targets.push({
      key: trimmed,
      cleanKey,
      filename,
      exactPatterns: patterns,
      urlSubstrings: Array.from(patterns),
    });
  }

  // Sort substring patterns descending by length to replace longest matches first
  substringPatterns.sort((a, b) => b.length - a.length);

  const isMatch = (value: string): boolean => {
    if (!value || typeof value !== 'string') return false;
    const trimmed = value.trim();
    if (!trimmed) return false;

    const baseVal = trimmed.split('?')[0].split('#')[0];
    let decodedVal = baseVal;
    try {
      decodedVal = decodeURIComponent(baseVal);
    } catch {
      // Keep baseVal if decoding throws
    }

    if (
      exactSet.has(trimmed) ||
      exactSet.has(baseVal) ||
      exactSet.has(decodedVal)
    ) {
      return true;
    }

    const unslashed = baseVal.replace(/^\/+/, '');
    const unslashedDecoded = decodedVal.replace(/^\/+/, '');
    if (exactSet.has(unslashed) || exactSet.has(unslashedDecoded)) {
      return true;
    }

    for (const target of targets) {
      const isTimestamp = /^\d{12}/.test(target.filename);
      const isAllowed =
        isTimestamp ||
        isR2OrRelative(baseVal, r2Host) ||
        isR2OrRelative(decodedVal, r2Host);

      if (
        baseVal === target.cleanKey ||
        decodedVal === target.cleanKey ||
        (isAllowed &&
          (baseVal.endsWith('/' + target.cleanKey) ||
            decodedVal.endsWith('/' + target.cleanKey)))
      ) {
        return true;
      }

      if (isAllowed) {
        if (
          baseVal === target.filename ||
          decodedVal === target.filename ||
          baseVal.endsWith('/' + target.filename) ||
          decodedVal.endsWith('/' + target.filename)
        ) {
          return true;
        }
      }
    }

    return false;
  };

  const replaceInText = (text: string): { replaced: string; count: number } => {
    if (!text || typeof text !== 'string') return { replaced: text, count: 0 };
    let current = text;
    let count = 0;

    for (const pattern of substringPatterns) {
      if (!pattern || pattern.length < 5) continue;
      const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // Match pattern optionally followed by query string (?...) or hash fragment (#...)
      // terminated by quotes, whitespace, or HTML/Markdown/CSS delimiters (<, >, ))
      const regex = new RegExp(escaped + '(?:[?#][^"\'\\s<>()]*)?', 'g');
      const matches = current.match(regex);
      if (matches && matches.length > 0) {
        count += matches.length;
        current = current.replace(regex, '');
      }
    }

    return { replaced: current, count };
  };

  return { isMatch, replaceInText, targets };
}

export interface TraversalResult<T> {
  value: T;
  hasChanged: boolean;
  cleanedCount: number;
}

export function cleanValueRecursive(
  val: any,
  isMatch: (str: string) => boolean,
  replaceInText: (str: string) => { replaced: string; count: number }
): TraversalResult<any> {
  if (val === null || val === undefined) {
    return { value: val, hasChanged: false, cleanedCount: 0 };
  }

  // String field
  if (typeof val === 'string') {
    if (isMatch(val)) {
      return { value: '', hasChanged: true, cleanedCount: 1 };
    }
    // Large text, HTML, or Markdown/URL strings containing embedded media URLs
    if (
      val.includes('<') ||
      val.includes('](') ||
      val.includes('http') ||
      val.length > 200
    ) {
      const rep = replaceInText(val);
      if (rep.count > 0) {
        return { value: rep.replaced, hasChanged: true, cleanedCount: rep.count };
      }
    }
    return { value: val, hasChanged: false, cleanedCount: 0 };
  }

  // Array field
  if (Array.isArray(val)) {
    let hasChanged = false;
    let cleanedCount = 0;
    const newArr: any[] = [];

    for (const item of val) {
      if (item === null || item === undefined) {
        newArr.push(item);
        continue;
      }

      if (typeof item === 'string') {
        if (isMatch(item)) {
          // Pure string URL in array -> filter out of array to prevent blank preview/read entries
          hasChanged = true;
          cleanedCount += 1;
          continue;
        }
        if (
          item.includes('<') ||
          item.includes('](') ||
          item.includes('http') ||
          item.length > 200
        ) {
          const rep = replaceInText(item);
          if (rep.count > 0) {
            hasChanged = true;
            cleanedCount += rep.count;
            newArr.push(rep.replaced);
            continue;
          }
        }
        newArr.push(item);
      } else {
        // Object or nested array -> recurse without deleting parent block
        const childRes = cleanValueRecursive(item, isMatch, replaceInText);
        if (childRes.hasChanged) {
          hasChanged = true;
          cleanedCount += childRes.cleanedCount;
        }
        newArr.push(childRes.value);
      }
    }

    return {
      value: hasChanged ? newArr : val,
      hasChanged,
      cleanedCount,
    };
  }

  // Object field
  if (typeof val === 'object') {
    if (val instanceof Date) {
      return { value: val, hasChanged: false, cleanedCount: 0 };
    }

    let hasChanged = false;
    let cleanedCount = 0;
    const newObj: Record<string, any> = {};

    for (const [k, v] of Object.entries(val)) {
      if (k === 'password_hash' || k === 'session_token' || k === 'rawBody') {
        newObj[k] = v;
        continue;
      }
      const childRes = cleanValueRecursive(v, isMatch, replaceInText);
      if (childRes.hasChanged) {
        hasChanged = true;
        cleanedCount += childRes.cleanedCount;
      }
      newObj[k] = childRes.value;
    }

    return {
      value: hasChanged ? newObj : val,
      hasChanged,
      cleanedCount,
    };
  }

  // Numbers, booleans, and other primitives
  return { value: val, hasChanged: false, cleanedCount: 0 };
}

export async function cleanDatabaseReferences(keys: string[]): Promise<CleanupReport> {
  const report: CleanupReport = {
    totalCleaned: 0,
    details: {},
  };

  if (!Array.isArray(keys) || keys.length === 0) {
    return report;
  }

  const { isMatch, replaceInText } = createMediaMatchers(keys);

  // 1. Supabase PostgreSQL Execution
  if (isSupabaseConfigured && supabaseAdmin) {
    // 1.1 Products
    try {
      const { data: prods } = await supabaseAdmin.from('products').select('*');

      if (Array.isArray(prods)) {
        for (const prod of prods) {
          let rowChanged = false;
          let rowCleaned = 0;
          const updates: Record<string, any> = {};

          for (const col of [
            'thumbnail_url',
            'r2_thumbnail_url',
            'sample_pdf_url',
            'custom_campaign_frame_url',
            'short_desc',
          ]) {
            if (typeof prod[col] === 'string' && prod[col]) {
              const res = cleanValueRecursive(prod[col], isMatch, replaceInText);
              if (res.hasChanged) {
                updates[col] = res.value;
                rowChanged = true;
                rowCleaned += res.cleanedCount;
              }
            }
          }

          for (const col of [
            'preview_images',
            'r2_demo_images_urls',
            'detail_blocks',
            'specs',
            'topics',
            'features',
          ]) {
            if (prod[col] !== undefined && prod[col] !== null) {
              const res = cleanValueRecursive(prod[col], isMatch, replaceInText);
              if (res.hasChanged) {
                updates[col] = res.value;
                rowChanged = true;
                rowCleaned += res.cleanedCount;
              }
            }
          }

          if (rowChanged) {
            updates.updated_at = new Date().toISOString();
            await supabaseAdmin.from('products').update(updates).eq('id', prod.id);
            report.details.products = (report.details.products || 0) + rowCleaned;
            report.totalCleaned += rowCleaned;
          }
        }
      }
    } catch (err) {
      console.error('[mediaCleanupService] Error scanning products:', err);
    }

    // 1.2 Categories
    try {
      const { data: cats } = await supabaseAdmin.from('categories').select('*');
      if (Array.isArray(cats)) {
        for (const cat of cats) {
          let rowChanged = false;
          let rowCleaned = 0;
          const updates: Record<string, any> = {};

          if (cat.blocks) {
            const res = cleanValueRecursive(cat.blocks, isMatch, replaceInText);
            if (res.hasChanged) {
              updates.blocks = res.value;
              rowChanged = true;
              rowCleaned += res.cleanedCount;
            }
          }

          for (const col of ['image_url', 'banner_url']) {
            if (typeof cat[col] === 'string' && cat[col]) {
              const res = cleanValueRecursive(cat[col], isMatch, replaceInText);
              if (res.hasChanged) {
                updates[col] = res.value;
                rowChanged = true;
                rowCleaned += res.cleanedCount;
              }
            }
          }

          if (rowChanged) {
            updates.updated_at = new Date().toISOString();
            await supabaseAdmin.from('categories').update(updates).eq('id', cat.id);
            if (updates.blocks && cat.slug) {
              await supabaseAdmin.from('site_configs').upsert({
                key: `category_blocks:${cat.slug}`,
                value: updates.blocks,
                updated_at: new Date().toISOString(),
              });
            }
            report.details.categories = (report.details.categories || 0) + rowCleaned;
            report.totalCleaned += rowCleaned;
          }
        }
      }
    } catch (err) {
      console.error('[mediaCleanupService] Error scanning categories:', err);
    }

    // 1.3 Site Configs (covers homepage_blocks, hero, banner, campaign_frame, etc.)
    try {
      const { data: configs } = await supabaseAdmin.from('site_configs').select('key, value');
      if (Array.isArray(configs)) {
        for (const cfg of configs) {
          const res = cleanValueRecursive(cfg.value, isMatch, replaceInText);
          if (res.hasChanged) {
            await supabaseAdmin
              .from('site_configs')
              .update({ value: res.value, updated_at: new Date().toISOString() })
              .eq('key', cfg.key);
            report.details.site_configs = (report.details.site_configs || 0) + res.cleanedCount;
            report.totalCleaned += res.cleanedCount;
          }
        }
      }
    } catch (err) {
      console.error('[mediaCleanupService] Error scanning site_configs:', err);
    }

    // 1.4 Safe Auxiliary Tables: menus, homepage_blocks, groups, flashcards
    const auxiliaryTables = [
      { name: 'menus', cols: ['items', 'children'] },
      { name: 'homepage_blocks', cols: ['content', 'config'] },
      { name: 'groups', cols: ['branding'] },
      { name: 'flashcards', cols: ['content'] },
    ];

    for (const aux of auxiliaryTables) {
      try {
        const { data: rows, error: selErr } = await supabaseAdmin.from(aux.name).select('*');
        if (!selErr && Array.isArray(rows)) {
          for (const row of rows) {
            let rowChanged = false;
            let rowCleaned = 0;
            const updates: Record<string, any> = {};

            for (const col of aux.cols) {
              if (row[col] !== undefined && row[col] !== null) {
                const res = cleanValueRecursive(row[col], isMatch, replaceInText);
                if (res.hasChanged) {
                  updates[col] = res.value;
                  rowChanged = true;
                  rowCleaned += res.cleanedCount;
                }
              }
            }

            if (rowChanged) {
              await supabaseAdmin.from(aux.name).update(updates).eq('id', row.id);
              report.details[aux.name] = (report.details[aux.name] || 0) + rowCleaned;
              report.totalCleaned += rowCleaned;
            }
          }
        }
      } catch {
        // Table not present in current schema, ignore safely
      }
    }

    // 1.5 Custom Pages (public.custom_pages.blocks)
    try {
      const { data: customPages, error: cpErr } = await supabaseAdmin
        .from('custom_pages')
        .select('id, slug, blocks');
      if (!cpErr && Array.isArray(customPages)) {
        for (const page of customPages) {
          if (page.blocks !== undefined && page.blocks !== null) {
            const res = cleanValueRecursive(page.blocks, isMatch, replaceInText);
            if (res.hasChanged) {
              await supabaseAdmin
                .from('custom_pages')
                .update({
                  blocks: res.value,
                  updated_at: new Date().toISOString(),
                })
                .eq('id', page.id);
              report.details.custom_pages =
                (report.details.custom_pages || 0) + res.cleanedCount;
              report.totalCleaned += res.cleanedCount;
            }
          }
        }
      }
    } catch {
      // Table not present in current schema, ignore safely
    }

    // 1.6 Blog Posts (public.blog_posts)
    try {
      const { data: blogPosts, error: bpErr } = await supabaseAdmin
        .from('blog_posts')
        .select('id, slug, cover_image, content_html, content_json');
      if (!bpErr && Array.isArray(blogPosts)) {
        for (const post of blogPosts) {
          let rowChanged = false;
          let rowCleaned = 0;
          const updates: Record<string, any> = {};

          for (const col of ['cover_image', 'content_html', 'content_json'] as const) {
            if (post[col] !== undefined && post[col] !== null) {
              const res = cleanValueRecursive(post[col], isMatch, replaceInText);
              if (res.hasChanged) {
                updates[col] = res.value;
                rowChanged = true;
                rowCleaned += res.cleanedCount;
              }
            }
          }

          if (rowChanged) {
            updates.updated_at = new Date().toISOString();
            await supabaseAdmin.from('blog_posts').update(updates).eq('id', post.id);
            report.details.blog_posts = (report.details.blog_posts || 0) + rowCleaned;
            report.totalCleaned += rowCleaned;
          }
        }
      }
    } catch {
      // Table not present in current schema, ignore safely
    }
  }

  // 2. Local JSON DB Fallback Execution
  try {
    const localDbPath = path.resolve(__dirname, '../../data/local_db.json');
    if (fs.existsSync(localDbPath)) {
      const raw = fs.readFileSync(localDbPath, 'utf-8');
      const db = JSON.parse(raw);
      let localChanged = false;
      let localCleaned = 0;

      if (Array.isArray(db.products)) {
        const pRes = cleanValueRecursive(db.products, isMatch, replaceInText);
        if (pRes.hasChanged) {
          db.products = pRes.value;
          localChanged = true;
          localCleaned += pRes.cleanedCount;
        }
      }

      if (Array.isArray(db.categories)) {
        const cRes = cleanValueRecursive(db.categories, isMatch, replaceInText);
        if (cRes.hasChanged) {
          db.categories = cRes.value;
          localChanged = true;
          localCleaned += cRes.cleanedCount;
        }
      }

      if (db.site_configs && typeof db.site_configs === 'object') {
        const sRes = cleanValueRecursive(db.site_configs, isMatch, replaceInText);
        if (sRes.hasChanged) {
          db.site_configs = sRes.value;
          localChanged = true;
          localCleaned += sRes.cleanedCount;
        }
      }

      if (Array.isArray(db.menus)) {
        const mRes = cleanValueRecursive(db.menus, isMatch, replaceInText);
        if (mRes.hasChanged) {
          db.menus = mRes.value;
          localChanged = true;
          localCleaned += mRes.cleanedCount;
        }
      }

      if (Array.isArray(db.custom_pages)) {
        for (const page of db.custom_pages) {
          if (page && page.blocks !== undefined && page.blocks !== null) {
            const cpRes = cleanValueRecursive(page.blocks, isMatch, replaceInText);
            if (cpRes.hasChanged) {
              page.blocks = cpRes.value;
              page.updated_at = new Date().toISOString();
              localChanged = true;
              localCleaned += cpRes.cleanedCount;
            }
          }
        }
      }

      if (Array.isArray(db.blog_posts)) {
        for (const post of db.blog_posts) {
          if (!post || typeof post !== 'object') continue;
          let postChanged = false;
          for (const col of ['cover_image', 'content_html', 'content_json']) {
            if (post[col] !== undefined && post[col] !== null) {
              const bpRes = cleanValueRecursive(post[col], isMatch, replaceInText);
              if (bpRes.hasChanged) {
                post[col] = bpRes.value;
                postChanged = true;
                localCleaned += bpRes.cleanedCount;
              }
            }
          }
          if (postChanged) {
            post.updated_at = new Date().toISOString();
            localChanged = true;
          }
        }
      }

      if (localChanged) {
        fs.writeFileSync(localDbPath, JSON.stringify(db, null, 2), 'utf-8');
        report.details.local_db = (report.details.local_db || 0) + localCleaned;
        if (!isSupabaseConfigured || !supabaseAdmin) {
          report.totalCleaned += localCleaned;
        }
      }
    }
  } catch (err) {
    console.error('[mediaCleanupService] Error cleaning local_db.json:', err);
  }

  return report;
}

export const mediaCleanupService = {
  createMediaMatchers,
  cleanValueRecursive,
  cleanDatabaseReferences,
};

export default mediaCleanupService;
