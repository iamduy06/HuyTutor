import { CustomPageItem } from '../types';

export function normalizeSlugLookup(raw?: string | null): string {
  if (!raw) return '';
  return raw.toLowerCase().trim().replace(/^\/+|\/+$/g, '');
}

export function matchUtilityPageBySlug(
  pages: CustomPageItem[],
  rawSlug?: string | null
): CustomPageItem | null {
  const cleanSlug = normalizeSlugLookup(rawSlug);
  if (!cleanSlug || !Array.isArray(pages)) return null;
  return (
    pages.find((p) => {
      if (p.is_active === false) return false;
      if (normalizeSlugLookup(p.slug) === cleanSlug) return true;
      if (Array.isArray(p.aliases)) {
        return p.aliases.some((alias) => normalizeSlugLookup(alias) === cleanSlug);
      }
      return false;
    }) || null
  );
}
