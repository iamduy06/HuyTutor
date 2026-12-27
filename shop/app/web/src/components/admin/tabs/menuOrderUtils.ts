import type { MenuItem, MenuItemChild } from '../../../types';

type MoveDirection = 'up' | 'down';

function getFiniteOrderOrFallback(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function generateMainMenuId(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function generateSubmenuId(): string {
  return `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function normalizeSubmenusOnLoad(
  children: MenuItemChild[] | undefined
): MenuItemChild[] {
  if (!Array.isArray(children)) return [];

  return children
    .map((sub, origIdx) => ({ sub, origIdx }))
    .sort((a, b) => {
      const orderA = getFiniteOrderOrFallback(a.sub.order_index, a.origIdx + 1);
      const orderB = getFiniteOrderOrFallback(b.sub.order_index, b.origIdx + 1);
      if (orderA !== orderB) return orderA - orderB;
      return a.origIdx - b.origIdx;
    })
    .map(({ sub }, idx) => ({
      ...sub,
      order_index: idx + 1,
    }));
}

function normalizeMenusOnLoad(menus: MenuItem[]): MenuItem[] {
  if (!Array.isArray(menus)) return [];

  return menus
    .map((menu, origIdx) => ({ menu, origIdx }))
    .sort((a, b) => {
      const orderA = getFiniteOrderOrFallback(a.menu.sort_order, a.origIdx + 1);
      const orderB = getFiniteOrderOrFallback(b.menu.sort_order, b.origIdx + 1);
      if (orderA !== orderB) return orderA - orderB;
      return a.origIdx - b.origIdx;
    })
    .map(({ menu }, idx) => ({
      ...menu,
      sort_order: idx + 1,
      children: normalizeSubmenusOnLoad(menu.children),
    }));
}

function renumberMenusSequential(menus: MenuItem[]): MenuItem[] {
  if (!Array.isArray(menus)) return [];

  return menus.map((menu, idx) => ({
    ...menu,
    sort_order: idx + 1,
    children: Array.isArray(menu.children)
      ? menu.children.map((sub, sIdx) => ({
          ...sub,
          order_index: sIdx + 1,
        }))
      : [],
  }));
}

function parseOrderInput(raw: string, totalCount: number): number | null {
  if (typeof raw !== 'string' || !Number.isFinite(totalCount) || totalCount <= 0) {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed === '') {
    return null;
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num)) {
    return null;
  }
  const maxPos = Math.trunc(totalCount);
  if (maxPos <= 0) {
    return null;
  }
  const truncated = Math.trunc(num);
  return Math.max(1, Math.min(maxPos, truncated));
}

function moveMainMenu(
  menus: MenuItem[],
  index: number,
  direction: MoveDirection
): MenuItem[] {
  if (!Array.isArray(menus) || index < 0 || index >= menus.length) {
    return menus;
  }
  const targetIdx = direction === 'up' ? index - 1 : index + 1;
  if (targetIdx < 0 || targetIdx >= menus.length) {
    return menus;
  }

  const next = [...menus];
  const [moved] = next.splice(index, 1);
  next.splice(targetIdx, 0, moved);
  return renumberMenusSequential(next);
}

function reorderMainMenuToPosition(
  menus: MenuItem[],
  fromIndex: number,
  targetPos1Based: number
): MenuItem[] {
  if (!Array.isArray(menus) || menus.length === 0) {
    return [];
  }
  if (fromIndex < 0 || fromIndex >= menus.length || !Number.isFinite(targetPos1Based)) {
    return renumberMenusSequential(menus);
  }

  const targetIdx = Math.max(
    0,
    Math.min(menus.length - 1, Math.trunc(targetPos1Based) - 1)
  );
  const next = [...menus];
  if (targetIdx !== fromIndex) {
    const [moved] = next.splice(fromIndex, 1);
    next.splice(targetIdx, 0, moved);
  }
  return renumberMenusSequential(next);
}

function renumberSubmenus(children: MenuItemChild[]): MenuItemChild[] {
  return children.map((sub, idx) => ({
    ...sub,
    order_index: idx + 1,
  }));
}

function moveSubmenu(
  menus: MenuItem[],
  parentMenuId: string,
  subIndex: number,
  direction: MoveDirection
): MenuItem[] {
  if (!Array.isArray(menus)) return [];

  return menus.map((menu) => {
    if (menu.id !== parentMenuId) return menu;
    const children = Array.isArray(menu.children) ? [...menu.children] : [];
    if (subIndex < 0 || subIndex >= children.length) {
      return menu;
    }
    const targetIdx = direction === 'up' ? subIndex - 1 : subIndex + 1;
    if (targetIdx < 0 || targetIdx >= children.length) {
      return menu;
    }
    const [moved] = children.splice(subIndex, 1);
    children.splice(targetIdx, 0, moved);
    return {
      ...menu,
      children: renumberSubmenus(children),
    };
  });
}

function reorderSubmenuToPosition(
  menus: MenuItem[],
  parentMenuId: string,
  fromSubIndex: number,
  targetPos1Based: number
): MenuItem[] {
  if (!Array.isArray(menus)) return [];

  return menus.map((menu) => {
    if (menu.id !== parentMenuId) return menu;
    const children = Array.isArray(menu.children) ? [...menu.children] : [];
    if (children.length === 0) {
      return { ...menu, children: [] };
    }
    if (
      fromSubIndex < 0 ||
      fromSubIndex >= children.length ||
      !Number.isFinite(targetPos1Based)
    ) {
      return { ...menu, children: renumberSubmenus(children) };
    }

    const targetIdx = Math.max(
      0,
      Math.min(children.length - 1, Math.trunc(targetPos1Based) - 1)
    );
    if (targetIdx !== fromSubIndex) {
      const [moved] = children.splice(fromSubIndex, 1);
      children.splice(targetIdx, 0, moved);
    }
    return {
      ...menu,
      children: renumberSubmenus(children),
    };
  });
}

function addMainMenu(
  menus: MenuItem[],
  newMenu: Omit<MenuItem, 'sort_order'>
): MenuItem[] {
  const next: MenuItem[] = [
    ...(Array.isArray(menus) ? menus : []),
    {
      ...newMenu,
      sort_order: (Array.isArray(menus) ? menus.length : 0) + 1,
      children: normalizeSubmenusOnLoad(newMenu.children),
    },
  ];
  return renumberMenusSequential(next);
}

function deleteMainMenu(menus: MenuItem[], index: number): MenuItem[] {
  if (!Array.isArray(menus) || index < 0 || index >= menus.length) {
    return renumberMenusSequential(Array.isArray(menus) ? menus : []);
  }
  return renumberMenusSequential(menus.filter((_, i) => i !== index));
}

function addSubmenu(
  menus: MenuItem[],
  parentMenuId: string,
  newSub: Omit<MenuItemChild, 'order_index'>
): MenuItem[] {
  if (!Array.isArray(menus)) return [];

  return menus.map((menu) => {
    if (menu.id !== parentMenuId) return menu;
    const currentChildren = Array.isArray(menu.children) ? menu.children : [];
    const nextChildren: MenuItemChild[] = [
      ...currentChildren,
      {
        ...newSub,
        order_index: currentChildren.length + 1,
      },
    ];
    return {
      ...menu,
      children: renumberSubmenus(nextChildren),
    };
  });
}

function deleteSubmenu(
  menus: MenuItem[],
  parentMenuId: string,
  subIndex: number
): MenuItem[] {
  if (!Array.isArray(menus)) return [];

  return menus.map((menu) => {
    if (menu.id !== parentMenuId) return menu;
    const currentChildren = Array.isArray(menu.children) ? menu.children : [];
    if (subIndex < 0 || subIndex >= currentChildren.length) {
      return {
        ...menu,
        children: renumberSubmenus(currentChildren),
      };
    }
    return {
      ...menu,
      children: renumberSubmenus(currentChildren.filter((_, ci) => ci !== subIndex)),
    };
  });
}

function applyPendingOrderDrafts(
  menus: MenuItem[],
  mainOrderDrafts: Record<string, string>,
  subOrderDrafts: Record<string, string>
): MenuItem[] {
  let next = Array.isArray(menus) ? [...menus] : [];

  for (const [subKey, rawDraft] of Object.entries(subOrderDrafts || {})) {
    const colonIdx = subKey.indexOf(':');
    if (colonIdx <= 0) continue;
    const parentId = subKey.slice(0, colonIdx);
    const subIdentifier = subKey.slice(colonIdx + 1);
    const parent = next.find((m) => m.id === parentId);
    if (!parent || !Array.isArray(parent.children) || parent.children.length === 0) {
      continue;
    }
    const subIdx = parent.children.findIndex(
      (c, ci) => (c.id || String(ci)) === subIdentifier
    );
    if (subIdx < 0) continue;
    const parsed = parseOrderInput(rawDraft, parent.children.length);
    if (parsed !== null) {
      next = reorderSubmenuToPosition(next, parentId, subIdx, parsed);
    }
  }

  for (const [menuId, rawDraft] of Object.entries(mainOrderDrafts || {})) {
    const fromIdx = next.findIndex((m) => m.id === menuId);
    if (fromIdx < 0) continue;
    const parsed = parseOrderInput(rawDraft, next.length);
    if (parsed !== null) {
      next = reorderMainMenuToPosition(next, fromIdx, parsed);
    }
  }

  return renumberMenusSequential(next);
}

async function commitMenuOrderSave(
  menus: MenuItem[],
  saveFn: (payload: MenuItem[]) => Promise<{ ok?: boolean; menus?: MenuItem[] }>
): Promise<MenuItem[]> {
  const payload = renumberMenusSequential(menus);
  const res = await saveFn(payload);
  if (res && Array.isArray(res.menus)) {
    return normalizeMenusOnLoad(res.menus);
  }
  return payload;
}

export const menuOrderHelper = {
  generateMainMenuId,
  generateSubmenuId,
  normalizeSubmenusOnLoad,
  normalizeMenusOnLoad,
  renumberMenusSequential,
  parseOrderInput,
  moveMainMenu,
  reorderMainMenuToPosition,
  moveSubmenu,
  reorderSubmenuToPosition,
  addMainMenu,
  deleteMainMenu,
  addSubmenu,
  deleteSubmenu,
  applyPendingOrderDrafts,
  commitMenuOrderSave,
};
