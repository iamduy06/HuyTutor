export interface NormalizedMenuChild {
  id: string;
  label: string;
  url: string;
  order_index: number;
  is_highlight?: boolean;
  is_active?: boolean;
}

export interface NormalizedMenu {
  id: string;
  title: string;
  slug: string;
  parent_id: string | null;
  sort_order: number;
  is_active: boolean;
  children?: NormalizedMenuChild[];
}

function getFiniteOrderOrFallback(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function normalizeChildrenForPersistence(
  children: any[] | undefined
): NormalizedMenuChild[] {
  if (!Array.isArray(children)) return [];

  return children
    .filter((sub) => sub && typeof sub === 'object' && !Array.isArray(sub))
    .map((sub, origIdx) => ({ sub, origIdx }))
    .sort((a, b) => {
      const orderA = getFiniteOrderOrFallback(a.sub.order_index, a.origIdx + 1);
      const orderB = getFiniteOrderOrFallback(b.sub.order_index, b.origIdx + 1);
      if (orderA !== orderB) return orderA - orderB;
      return a.origIdx - b.origIdx;
    })
    .map(({ sub }, sIdx) => ({
      id: typeof sub.id === 'string' && sub.id.trim() ? sub.id.trim() : `sub_${sIdx + 1}`,
      label: typeof sub.label === 'string' ? sub.label.trim() : '',
      url: typeof sub.url === 'string' ? sub.url.trim() : '',
      order_index: sIdx + 1,
      is_highlight: Boolean(sub.is_highlight),
      is_active: sub.is_active !== false,
    }));
}

export function normalizeMenusForPersistence(menus: any[]): NormalizedMenu[] {
  if (!Array.isArray(menus)) return [];

  return menus
    .filter((m) => m && typeof m === 'object' && !Array.isArray(m))
    .map((menu, origIdx) => ({ menu, origIdx }))
    .sort((a, b) => {
      const orderA = getFiniteOrderOrFallback(a.menu.sort_order, a.origIdx + 1);
      const orderB = getFiniteOrderOrFallback(b.menu.sort_order, b.origIdx + 1);
      if (orderA !== orderB) return orderA - orderB;
      return a.origIdx - b.origIdx;
    })
    .map(({ menu }, idx) => ({
      id: typeof menu.id === 'string' ? menu.id : String(menu.id ?? ''),
      title: typeof menu.title === 'string' ? menu.title.trim() : '',
      slug: typeof menu.slug === 'string' ? menu.slug.trim() : '',
      parent_id: typeof menu.parent_id === 'string' && menu.parent_id ? menu.parent_id : null,
      sort_order: idx + 1,
      is_active: menu.is_active !== false,
      children: normalizeChildrenForPersistence(menu.children),
    }));
}

export function sortMenusForRead(
  menus: any[],
  includeInactive = false
): NormalizedMenu[] {
  if (!Array.isArray(menus)) return [];

  return menus
    .filter((m) => m && typeof m === 'object' && (includeInactive || m.is_active !== false))
    .map((m, origIdx) => ({ m, origIdx }))
    .sort((a, b) => {
      const orderA = getFiniteOrderOrFallback(a.m.sort_order, a.origIdx + 1);
      const orderB = getFiniteOrderOrFallback(b.m.sort_order, b.origIdx + 1);
      if (orderA !== orderB) return orderA - orderB;
      return a.origIdx - b.origIdx;
    })
    .map(({ m }, idx) => {
      const rawChildren = Array.isArray(m.children) ? m.children : [];
      const sortedChildren = rawChildren
        .filter(
          (sub: any) =>
            sub &&
            typeof sub === 'object' &&
            (includeInactive || sub.is_active !== false)
        )
        .map((sub: any, origSubIdx: number) => ({ sub, origSubIdx }))
        .sort((a: { sub: any; origSubIdx: number }, b: { sub: any; origSubIdx: number }) => {
          const orderA = getFiniteOrderOrFallback(a.sub.order_index, a.origSubIdx + 1);
          const orderB = getFiniteOrderOrFallback(b.sub.order_index, b.origSubIdx + 1);
          if (orderA !== orderB) return orderA - orderB;
          return a.origSubIdx - b.origSubIdx;
        })
        .map(({ sub, origSubIdx }: { sub: any; origSubIdx: number }) => ({
          id: String(sub.id || `sub_${origSubIdx + 1}`),
          label: sub.label || sub.title || '',
          url: sub.url || sub.slug || '',
          order_index: getFiniteOrderOrFallback(sub.order_index, origSubIdx + 1),
          is_highlight: Boolean(sub.is_highlight),
          is_active: sub.is_active !== false,
        }));

      return {
        id: String(m.id),
        title: m.title || '',
        slug: m.slug || '',
        parent_id: m.parent_id ? String(m.parent_id) : null,
        sort_order: getFiniteOrderOrFallback(m.sort_order, idx + 1),
        is_active: m.is_active !== false,
        children: sortedChildren,
      };
    });
}
