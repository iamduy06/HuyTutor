import type {
  FooterBlockSection,
  FooterBrandConfig,
  FooterPolicyLink,
  FooterSocialLink,
  SharedFooterConfig,
} from './types';

export const DEFAULT_COPYRIGHT_TEXT =
  '© Bản quyền thuộc về Huy Tutor. Mọi quyền được bảo lưu.';

export function normalizeFooterConfig(raw: unknown): SharedFooterConfig {
  const source =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawBrand =
    source.footer_brand && typeof source.footer_brand === 'object'
      ? (source.footer_brand as FooterBrandConfig)
      : null;

  return {
    footer_brand: rawBrand,
    footer_info_sections: Array.isArray(source.footer_info_sections)
      ? (source.footer_info_sections as FooterBlockSection[])
      : [],
    footer_policy_links: Array.isArray(source.footer_policy_links)
      ? (source.footer_policy_links as FooterPolicyLink[])
      : [],
    footer_social_links: Array.isArray(source.footer_social_links)
      ? (source.footer_social_links as FooterSocialLink[])
      : [],
  };
}

/**
 * Chặn các URL scheme nguy hiểm (javascript:, vbscript:, data:text/html, các scheme không nhận diện).
 * Cho phép http://, https://, mailto:, tel:, /, #, ?, ./, ../ và đường dẫn tương đối.
 */
export function safeUrlTransform(url: string): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';

  const normalized = trimmed.replace(/[\x00-\x20\s]+/g, '').toLowerCase();

  if (
    normalized.startsWith('javascript:') ||
    normalized.startsWith('vbscript:') ||
    normalized.startsWith('data:text/html')
  ) {
    return '';
  }

  if (
    normalized.startsWith('/') ||
    normalized.startsWith('#') ||
    normalized.startsWith('?') ||
    normalized.startsWith('./') ||
    normalized.startsWith('../')
  ) {
    return trimmed;
  }

  const colonIdx = normalized.indexOf(':');
  if (colonIdx !== -1) {
    const firstDelim = normalized.search(/[/?#]/);
    if (firstDelim === -1 || colonIdx < firstDelim) {
      const scheme = normalized.slice(0, colonIdx + 1);
      if (
        scheme === 'http:' ||
        scheme === 'https:' ||
        scheme === 'mailto:' ||
        scheme === 'tel:'
      ) {
        return trimmed;
      }
      return '';
    }
  }

  return trimmed;
}

export function resolveFooterHref(
  rawUrl?: string | null,
  baseUrl?: string | null
): { href: string; external: boolean } {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || trimmed === '#') {
    return { href: '#', external: false };
  }

  if (/^www\./i.test(trimmed)) {
    return { href: `https://${trimmed}`, external: true };
  }

  if (/^(mailto:|tel:)/i.test(trimmed)) {
    return { href: trimmed, external: false };
  }

  if (/^(https?:)?\/\//i.test(trimmed)) {
    return { href: trimmed, external: true };
  }

  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const cleanBase = (baseUrl || '').trim().replace(/\/+$/, '');
  if (cleanBase) {
    return {
      href:
        normalizedPath === '/'
          ? `${cleanBase}/`
          : `${cleanBase}${normalizedPath}`,
      external: true,
    };
  }

  return { href: normalizedPath, external: false };
}

export function resolveFooterAssetUrl(
  rawUrl?: string | null,
  baseUrl?: string | null
): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';

  if (/^(https?:)?\/\//i.test(trimmed) || /^data:/i.test(trimmed)) {
    return trimmed;
  }

  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const cleanBase = (baseUrl || '').trim().replace(/\/+$/, '');
  if (cleanBase) {
    return `${cleanBase}${normalizedPath}`;
  }

  return normalizedPath;
}
