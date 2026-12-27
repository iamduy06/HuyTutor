export interface SpaSeoMetaPayload {
  title?: string;
  description?: string;
  pathname?: string;
  ogType?: 'website' | 'product' | 'article';
  ogImage?: string;
  siteName?: string;
}

function normalizePath(pathname: string): string {
  const raw = (pathname || '/').split(/[?#]/)[0].trim();
  if (!raw || raw === '/') return '/';
  const collapsed = raw.replace(/\/+/g, '/').replace(/\/+$/, '').toLowerCase();
  if (!collapsed || collapsed === '/home') return '/';
  return collapsed.startsWith('/') ? collapsed : `/${collapsed}`;
}

function upsertMetaByName(name: string, content: string): void {
  if (!content) return;
  let meta = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = name;
    document.head.appendChild(meta);
  }
  meta.content = content;
}

function upsertMetaByProperty(property: string, content: string): void {
  if (!content) return;
  let meta = document.querySelector<HTMLMetaElement>(`meta[property="${property}"]`);
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('property', property);
    document.head.appendChild(meta);
  }
  meta.content = content;
}

function upsertCanonical(href: string): void {
  if (!href) return;
  let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'canonical';
    document.head.appendChild(link);
  }
  link.href = href;
}

export function resolveAbsoluteAssetUrl(rawUrl?: string | null): string {
  const trimmed = (rawUrl || '').trim();
  if (typeof window === 'undefined') return '';
  const origin = window.location.origin;
  if (!trimmed) return `${origin}/logo.png`;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/')) return `${origin}${trimmed}`;
  return `${origin}/logo.png`;
}

export function syncSeoMetaTags(payload: SpaSeoMetaPayload): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  const origin = window.location.origin;
  const cleanPath = normalizePath(payload.pathname || window.location.pathname);
  const canonicalUrl = `${origin}${cleanPath}`;

  const effectiveTitle = (payload.title || document.title || '').trim();
  const existingDesc =
    document.querySelector<HTMLMetaElement>('meta[name="description"]')?.content || '';
  const effectiveDescription = (payload.description || existingDesc).trim();
  const effectiveImage = resolveAbsoluteAssetUrl(payload.ogImage);
  const effectiveType = payload.ogType || 'website';

  upsertCanonical(canonicalUrl);

  if (effectiveDescription) {
    upsertMetaByName('description', effectiveDescription);
    upsertMetaByProperty('og:description', effectiveDescription);
    upsertMetaByName('twitter:description', effectiveDescription);
  }

  if (effectiveTitle) {
    upsertMetaByProperty('og:title', effectiveTitle);
    upsertMetaByName('twitter:title', effectiveTitle);
  }

  if (payload.siteName?.trim()) {
    upsertMetaByProperty('og:site_name', payload.siteName.trim());
  }

  upsertMetaByProperty('og:type', effectiveType);
  upsertMetaByProperty('og:url', canonicalUrl);
  upsertMetaByProperty('og:image', effectiveImage);

  upsertMetaByName('twitter:card', 'summary_large_image');
  upsertMetaByName('twitter:image', effectiveImage);
}
