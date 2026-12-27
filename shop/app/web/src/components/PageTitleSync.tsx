import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useStore } from '../context/StoreContext';
import { matchUtilityPageBySlug } from '../utils/slugLookup';
import {
  applyDocumentTitle,
  formatDocumentTitle,
  normalizeRoutePath,
  resolveBrandName,
  resolveCustomRouteTitle,
  resolveHomepageGridLabelByPath,
  resolveMenuTitleByPath,
} from '../utils/pageTitle';
import { syncSeoMetaTags } from '../utils/seoMeta';

const STATIC_CATEGORY_SLUGS = new Set([
  'high-school',
  'secondary-school',
  'gifted-students',
  'gifts',
  'other',
  'template',
  'do-dung-day-hoc',
]);

export const PageTitleSync: React.FC = () => {
  const { pathname } = useLocation();
  const { siteConfigs, menus, categories, utilityPages } = useStore();

  useEffect(() => {
    const normalizedPath = normalizeRoutePath(pathname);
    const brand = resolveBrandName(siteConfigs);
    const defaultLogo = siteConfigs?.footer_brand?.logo_url;
    const siteSlogan = siteConfigs?.footer_brand?.slogan?.trim();

    const syncStaticRoute = (pageName?: string | null, description?: string, ogImage?: string) => {
      applyDocumentTitle(brand, pageName);
      syncSeoMetaTags({
        title: formatDocumentTitle(brand, pageName) || document.title,
        description: description || siteSlogan,
        pathname: normalizedPath,
        ogType: 'website',
        ogImage: ogImage || defaultLogo,
        siteName: brand,
      });
    };

    const customTitle = resolveCustomRouteTitle(siteConfigs, normalizedPath);
    if (customTitle) {
      syncStaticRoute(customTitle);
      return;
    }

    const pageTitles = siteConfigs?.page_titles;

    if (normalizedPath === '/' || normalizedPath === '/home') {
      const heroImg =
        siteConfigs?.homepage_hero?.custom_image_url ||
        siteConfigs?.homepage_hero?.image_url ||
        defaultLogo;
      syncStaticRoute(pageTitles?.home, siteSlogan, heroImg);
      return;
    }

    if (normalizedPath === '/combo-thpt') {
      syncStaticRoute(resolveMenuTitleByPath(menus, '/combo-thpt'));
      return;
    }

    if (normalizedPath === '/flashcard') {
      const fcTitle =
        resolveMenuTitleByPath(menus, '/flashcard') ||
        resolveHomepageGridLabelByPath(siteConfigs, '/flashcard');
      syncStaticRoute(fcTitle);
      return;
    }

    if (normalizedPath === '/flashcard/dang-ky' || normalizedPath === '/flashcard/register') {
      syncStaticRoute(pageTitles?.flashcard_register);
      return;
    }

    if (normalizedPath === '/my-library') {
      syncStaticRoute(pageTitles?.my_library);
      return;
    }

    if (normalizedPath === '/admin') {
      syncStaticRoute(pageTitles?.admin);
      return;
    }

    if (normalizedPath === '/reset-password') {
      syncStaticRoute(pageTitles?.reset_password);
      return;
    }

    const segments = normalizedPath.slice(1).split('/').filter(Boolean);

    // Category route: /category/:categorySlug
    if (segments.length === 2 && segments[0] === 'category') {
      const targetCatSlug = segments[1];
      const matchedCat = categories.find(
        (c) => c.is_active !== false && c.slug.trim().toLowerCase() === targetCatSlug
      );
      syncStaticRoute(matchedCat?.name, matchedCat?.description?.trim());
      return;
    }

    // Single-segment category routes (static category routes or active categories in DB)
    if (segments.length === 1) {
      const singleSlug = segments[0];

      // Skip async /blog so BlogListPage manages its own title & meta
      if (singleSlug === 'blog') {
        return;
      }

      // Skip if it matches an active utility/custom page (handled by CustomPageRenderer)
      if (matchUtilityPageBySlug(utilityPages, singleSlug)) {
        return;
      }

      const matchedCat = categories.find(
        (c) => c.is_active !== false && c.slug.trim().toLowerCase() === singleSlug
      );

      if (matchedCat || STATIC_CATEGORY_SLUGS.has(singleSlug)) {
        syncStaticRoute(matchedCat?.name, matchedCat?.description?.trim());
        return;
      }

      // Unmatched single-segment routes (custom page fetch, redirect, or 404) are handled by SingleSegmentRedirectHandler / NotFoundPage
      return;
    }

    // Skip async routes (/blog/:slug, /p/:slug, /:categorySlug/:productSlug) and unmatched 404 routes
  }, [pathname, siteConfigs, menus, categories, utilityPages]);

  return null;
};
