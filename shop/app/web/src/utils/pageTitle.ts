import { MenuItem, SiteConfigs } from '../types';

export function normalizeRoutePath(pathname?: string | null): string {
  const raw = (pathname || '').split(/[?#]/)[0].trim().toLowerCase();
  if (!raw || raw === '/') return '/';
  const collapsed = raw.replace(/\/+/g, '/').replace(/\/+$/, '');
  if (!collapsed) return '/';
  return collapsed.startsWith('/') ? collapsed : `/${collapsed}`;
}

export function resolveBrandName(siteConfigs?: SiteConfigs): string {
  const configuredBrand = siteConfigs?.page_titles?.brand_name?.trim();
  if (configuredBrand) return configuredBrand;
  const footerBrandAlt = siteConfigs?.footer_brand?.logo_alt?.trim();
  if (footerBrandAlt) return footerBrandAlt;
  return '';
}

export function formatDocumentTitle(brand: string, pageName?: string | null): string {
  const cleanBrand = (brand || '').trim();
  const cleanPage = (pageName || '').trim();

  if (cleanBrand && cleanPage) {
    return `${cleanBrand} | ${cleanPage}`;
  }
  if (cleanPage) {
    return cleanPage;
  }
  if (cleanBrand) {
    return cleanBrand;
  }
  return '';
}

export function applyDocumentTitle(brand: string, pageName?: string | null): void {
  if (typeof document === 'undefined') return;
  const formatted = formatDocumentTitle(brand, pageName);
  if (formatted) {
    document.title = formatted;
  }
}

export function resolveMenuTitleByPath(menus: MenuItem[], targetPath: string): string {
  if (!Array.isArray(menus) || menus.length === 0) return '';
  const normalizedTarget = normalizeRoutePath(targetPath);

  const exactMatch = menus.find(
    (m) => m.is_active !== false && normalizeRoutePath(m.slug) === normalizedTarget
  );
  if (exactMatch?.title?.trim()) {
    return exactMatch.title.trim();
  }

  for (const menu of menus) {
    if (menu.is_active === false || !Array.isArray(menu.children)) continue;
    const childMatch = menu.children.find(
      (c) => c.is_active !== false && normalizeRoutePath(c.url) === normalizedTarget
    );
    if (childMatch?.label?.trim()) {
      return childMatch.label.trim();
    }
  }

  return '';
}

export function resolveHomepageGridLabelByPath(
  siteConfigs: SiteConfigs | undefined,
  targetPath: string
): string {
  const items = siteConfigs?.homepage_categories_grid?.items;
  if (!Array.isArray(items) || items.length === 0) return '';
  const normalizedTarget = normalizeRoutePath(targetPath);
  const matched = items.find(
    (item) => item.is_active !== false && normalizeRoutePath(item.to) === normalizedTarget
  );
  return matched?.label?.trim() || '';
}

export function resolveBlogBaseTitle(menus: MenuItem[], siteConfigs?: SiteConfigs): string {
  const menuTitle = resolveMenuTitleByPath(menus, '/blog');
  if (menuTitle) return menuTitle;
  return siteConfigs?.page_titles?.blog?.trim() || '';
}

export function resolveCustomRouteTitle(
  siteConfigs: SiteConfigs | undefined,
  pathname: string
): string {
  const customRoutes = siteConfigs?.page_titles?.custom_routes;
  if (!Array.isArray(customRoutes) || customRoutes.length === 0) return '';
  const normalizedTarget = normalizeRoutePath(pathname);
  const matched = customRoutes.find(
    (item) =>
      Boolean(item?.path?.trim()) &&
      Boolean(item?.title?.trim()) &&
      normalizeRoutePath(item.path) === normalizedTarget
  );
  return matched?.title?.trim() || '';
}
