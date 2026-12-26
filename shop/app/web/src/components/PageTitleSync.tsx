import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useStore } from '../context/StoreContext';
import { matchUtilityPageBySlug } from '../pages/UtilityPages';
import {
  applyDocumentTitle,
  normalizeRoutePath,
  resolveBrandName,
  resolveCustomRouteTitle,
  resolveHomepageGridLabelByPath,
  resolveMenuTitleByPath,
} from '../utils/pageTitle';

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

    const customTitle = resolveCustomRouteTitle(siteConfigs, normalizedPath);
    if (customTitle) {
      applyDocumentTitle(brand, customTitle);
      return;
    }

    const pageTitles = siteConfigs?.page_titles;

    if (normalizedPath === '/' || normalizedPath === '/home') {
      applyDocumentTitle(brand, pageTitles?.home);
      return;
    }

    if (normalizedPath === '/combo-thpt') {
      applyDocumentTitle(brand, resolveMenuTitleByPath(menus, '/combo-thpt'));
      return;
    }

    if (normalizedPath === '/flashcard') {
      const fcTitle =
        resolveMenuTitleByPath(menus, '/flashcard') ||
        resolveHomepageGridLabelByPath(siteConfigs, '/flashcard');
      applyDocumentTitle(brand, fcTitle);
      return;
    }

    if (normalizedPath === '/flashcard/dang-ky' || normalizedPath === '/flashcard/register') {
      applyDocumentTitle(brand, pageTitles?.flashcard_register);
      return;
    }

    if (normalizedPath === '/my-library') {
      applyDocumentTitle(brand, pageTitles?.my_library);
      return;
    }

    if (normalizedPath === '/admin') {
      applyDocumentTitle(brand, pageTitles?.admin);
      return;
    }

    if (normalizedPath === '/reset-password') {
      applyDocumentTitle(brand, pageTitles?.reset_password);
      return;
    }

    const segments = normalizedPath.slice(1).split('/').filter(Boolean);

    // Category route: /category/:categorySlug
    if (segments.length === 2 && segments[0] === 'category') {
      const targetCatSlug = segments[1];
      const matchedCat = categories.find(
        (c) => c.is_active !== false && c.slug.trim().toLowerCase() === targetCatSlug
      );
      applyDocumentTitle(brand, matchedCat?.name);
      return;
    }

    // Single-segment category routes (static category routes or active categories in DB)
    if (segments.length === 1) {
      const singleSlug = segments[0];

      // Skip async /blog so BlogListPage manages its own title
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
        applyDocumentTitle(brand, matchedCat?.name);
        return;
      }

      // Unmatched single-segment routes (custom page fetch, redirect, or 404) are handled by SingleSegmentRedirectHandler / NotFoundPage
      return;
    }

    // Skip async routes (/blog/:slug, /p/:slug, /:categorySlug/:productSlug) and unmatched 404 routes
  }, [pathname, siteConfigs, menus, categories, utilityPages]);

  return null;
};
