import { Extension, Node, mergeAttributes } from '@tiptap/core';
import FontFamily from '@tiptap/extension-font-family';
import Link, { isAllowedUri } from '@tiptap/extension-link';
import '@tiptap/extension-text-style';

export type BlogFigureWidth = '100%' | '75%' | '50%';
export type BlogFigureAlign = 'center' | 'left' | 'right';
export type CalloutVariant = 'info' | 'warning' | 'tip';
export type BlogLinkVariant = 'link' | 'button';

export const BLOG_FONT_FAMILY_OPTIONS = [
  { label: 'Mặc định (Bricolage Grotesque)', value: '' },
  { label: 'Bricolage Grotesque', value: "'Bricolage Grotesque', sans-serif" },
  { label: 'Be Vietnam Pro', value: "'Be Vietnam Pro', sans-serif" },
  { label: 'Merriweather (Báo chí)', value: "'Merriweather', Georgia, serif" },
  { label: 'Lora (Biên tập)', value: "'Lora', Georgia, serif" },
  { label: 'Playfair Display (Tiêu đề)', value: "'Playfair Display', Georgia, serif" },
  { label: 'JetBrains Mono (Code)', value: "'JetBrains Mono', monospace" },
] as const;

const ALLOWED_FONT_FAMILY_MAP: Record<string, string> = {
  'bricolage grotesque': "'Bricolage Grotesque', sans-serif",
  'be vietnam pro': "'Be Vietnam Pro', sans-serif",
  merriweather: "'Merriweather', Georgia, serif",
  lora: "'Lora', Georgia, serif",
  'playfair display': "'Playfair Display', Georgia, serif",
  'jetbrains mono': "'JetBrains Mono', monospace",
};

export function normalizeBlogFontFamily(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const firstToken = raw.split(',')[0] || '';
  const cleaned = firstToken.replace(/["']/g, '').trim().toLowerCase();
  if (!cleaned) return null;
  return ALLOWED_FONT_FAMILY_MAP[cleaned] || null;
}

export interface SetBlogLinkAttrs {
  href: string;
  variant?: BlogLinkVariant;
  target?: string | null;
  rel?: string | null;
}

export interface BlogFigureImageAttrs {
  src: string;
  alt?: string;
  caption?: string;
  width?: BlogFigureWidth;
  align?: BlogFigureAlign;
}

export interface CalloutBoxAttrs {
  variant?: CalloutVariant;
  title?: string;
}

export interface ProductCtaCardAttrs {
  productId: string;
  productSlug: string;
  title: string;
  badgeText?: string;
  shortDesc?: string;
  thumbnailUrl?: string;
  targetUrl: string;
}

export const BLOG_FONT_SIZE_OPTIONS = [
  '12px',
  '14px',
  '15px',
  '16px',
  '18px',
  '20px',
  '24px',
  '28px',
  '32px',
  '36px',
  '40px',
  '48px',
] as const;

function normalizeFontSize(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  const match = trimmed.match(/^(\d+(?:\.\d+)?)px$/);
  if (!match) return null;
  const num = Math.round(Number(match[1]));
  if (Number.isNaN(num) || num < 12 || num > 48) return null;
  return `${num}px`;
}

function normalizeSafeHref(raw?: string | null): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '#';
  const compact = trimmed.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (
    compact.startsWith('javascript:') ||
    compact.startsWith('vbscript:') ||
    compact.startsWith('data:text/html')
  ) {
    return '#';
  }
  return trimmed;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    fontSize: {
      setFontSize: (fontSize: string) => ReturnType;
      unsetFontSize: () => ReturnType;
    };
    blogFigureImage: {
      insertBlogFigureImage: (attrs: BlogFigureImageAttrs) => ReturnType;
      updateBlogFigureImage: (attrs: Partial<BlogFigureImageAttrs>) => ReturnType;
    };
    calloutBox: {
      insertCalloutBox: (attrs?: CalloutBoxAttrs) => ReturnType;
    };
    productCtaCard: {
      insertProductCtaCard: (attrs: ProductCtaCardAttrs) => ReturnType;
    };
    blogLink: {
      setBlogLink: (attrs: SetBlogLinkAttrs) => ReturnType;
      setBlogLinkVariant: (variant: BlogLinkVariant) => ReturnType;
    };
  }
}

export const BlogFontFamily = FontFamily.extend({
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontFamily: {
            default: null,
            parseHTML: (element) => normalizeBlogFontFamily(element.style.fontFamily),
            renderHTML: (attributes) => {
              const normalized = normalizeBlogFontFamily(attributes.fontFamily);
              if (!normalized) return {};
              return {
                style: `font-family: ${normalized}`,
              };
            },
          },
        },
      },
    ];
  },
});

export const BlogLink = Link.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      class: {
        default: null,
        parseHTML: (element) => {
          const rawClass = element.getAttribute('class') || '';
          const cleaned = rawClass
            .split(/\s+/)
            .filter((c) => c && c !== 'ht-blog-link-btn')
            .join(' ');
          return cleaned || null;
        },
        renderHTML: (attributes) => {
          if (!attributes.class || typeof attributes.class !== 'string') {
            return {};
          }
          const cleaned = attributes.class
            .split(/\s+/)
            .filter((c: string) => c && c !== 'ht-blog-link-btn')
            .join(' ');
          return cleaned ? { class: cleaned } : {};
        },
      },
      variant: {
        default: 'link' as BlogLinkVariant,
        parseHTML: (element) =>
          element.getAttribute('data-link-style') === 'button' ||
          element.classList.contains('ht-blog-link-btn')
            ? 'button'
            : 'link',
        renderHTML: (attributes) =>
          attributes.variant === 'button'
            ? {
                'data-link-style': 'button',
                class: 'ht-blog-link-btn',
              }
            : {},
      },
    };
  },

  renderHTML({ HTMLAttributes }) {
    const rawHref = typeof HTMLAttributes.href === 'string' ? HTMLAttributes.href : '';
    const isAllowed = this.options.isAllowedUri(rawHref, {
      defaultValidate: (url: string) => !!isAllowedUri(url, this.options.protocols),
      protocols: this.options.protocols,
      defaultProtocol: this.options.defaultProtocol,
    });

    if (!isAllowed) {
      return [
        'a',
        mergeAttributes(this.options.HTMLAttributes, { ...HTMLAttributes, href: '' }),
        0,
      ];
    }

    const isExternal = /^https?:\/\//i.test(rawHref.trim());
    const linkAttrs: Record<string, any> = {
      ...this.options.HTMLAttributes,
      ...HTMLAttributes,
    };

    if (isExternal) {
      linkAttrs.target = '_blank';
      linkAttrs.rel = 'noopener noreferrer';
    } else {
      delete linkAttrs.target;
      delete linkAttrs.rel;
    }

    if (HTMLAttributes['data-link-style'] === 'button') {
      linkAttrs['data-link-style'] = 'button';
      linkAttrs.class = 'ht-blog-link-btn';
    } else {
      delete linkAttrs['data-link-style'];
      if (typeof linkAttrs.class === 'string') {
        const cleanedClass = linkAttrs.class
          .split(/\s+/)
          .filter((c: string) => c && c !== 'ht-blog-link-btn')
          .join(' ');
        if (cleanedClass) {
          linkAttrs.class = cleanedClass;
        } else {
          delete linkAttrs.class;
        }
      } else {
        delete linkAttrs.class;
      }
    }

    return ['a', linkAttrs, 0];
  },

  addCommands() {
    return {
      ...this.parent?.(),
      setBlogLink:
        (attrs: SetBlogLinkAttrs) =>
        ({ chain }) => {
          const href = (attrs.href || '').trim();
          if (
            !this.options.isAllowedUri(href, {
              defaultValidate: (url: string) => !!isAllowedUri(url, this.options.protocols),
              protocols: this.options.protocols,
              defaultProtocol: this.options.defaultProtocol,
            })
          ) {
            return false;
          }
          const variant: BlogLinkVariant = attrs.variant === 'button' ? 'button' : 'link';
          const isExternal = /^https?:\/\//i.test(href);
          return chain()
            .setMark(this.name, {
              href,
              variant,
              target: attrs.target !== undefined ? attrs.target : isExternal ? '_blank' : null,
              rel: attrs.rel !== undefined ? attrs.rel : isExternal ? 'noopener noreferrer' : null,
              class: variant === 'button' ? 'ht-blog-link-btn' : null,
            })
            .setMeta('preventAutolink', true)
            .run();
        },
      setBlogLinkVariant:
        (variant: BlogLinkVariant) =>
        ({ chain, editor }) => {
          if (!editor.isActive(this.name)) return false;
          const currentAttrs = editor.getAttributes(this.name) || {};
          const href = String(currentAttrs.href || '').trim();
          if (!href) return false;
          const nextVariant: BlogLinkVariant = variant === 'button' ? 'button' : 'link';
          const isExternal = /^https?:\/\//i.test(href);
          return chain()
            .extendMarkRange(this.name)
            .setMark(this.name, {
              ...currentAttrs,
              href,
              variant: nextVariant,
              target: isExternal ? '_blank' : null,
              rel: isExternal ? 'noopener noreferrer' : null,
              class: nextVariant === 'button' ? 'ht-blog-link-btn' : null,
            })
            .setMeta('preventAutolink', true)
            .run();
        },
    };
  },
});

export const FontSize = Extension.create<{ types: string[] }>({
  name: 'fontSize',

  addOptions() {
    return {
      types: ['textStyle'],
    };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) => normalizeFontSize(element.style.fontSize),
            renderHTML: (attributes) => {
              const normalized = normalizeFontSize(attributes.fontSize);
              if (!normalized) return {};
              return {
                style: `font-size: ${normalized}`,
              };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setFontSize:
        (fontSize: string) =>
        ({ chain }) => {
          const normalized = normalizeFontSize(fontSize);
          if (!normalized) return false;
          return chain().setMark('textStyle', { fontSize: normalized }).run();
        },
      unsetFontSize:
        () =>
        ({ chain }) => {
          return chain()
            .setMark('textStyle', { fontSize: null })
            .removeEmptyTextStyle()
            .run();
        },
    };
  },
});

export const BlogFigureImage = Node.create({
  name: 'blogFigureImage',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      src: {
        default: '',
      },
      alt: {
        default: '',
      },
      caption: {
        default: '',
      },
      width: {
        default: '100%' as BlogFigureWidth,
      },
      align: {
        default: 'center' as BlogFigureAlign,
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'figure.ht-blog-figure',
        getAttrs: (element) => {
          if (!(element instanceof HTMLElement)) return false;
          const img = element.querySelector('img');
          const src = img?.getAttribute('src') || '';
          if (!src) return false;
          const alt = img?.getAttribute('alt') || '';
          const figcaption = element.querySelector('figcaption');
          const caption = figcaption?.textContent?.trim() || '';
          const rawWidth = element.getAttribute('data-width');
          const width: BlogFigureWidth =
            rawWidth === '75%' || rawWidth === '50%' ? rawWidth : '100%';
          const rawAlign = element.getAttribute('data-align');
          const align: BlogFigureAlign =
            rawAlign === 'left' || rawAlign === 'right' ? rawAlign : 'center';
          return { src, alt, caption, width, align };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const src = normalizeSafeHref(HTMLAttributes.src);
    const alt = String(HTMLAttributes.alt || '');
    const caption = String(HTMLAttributes.caption || '').trim();
    const rawWidth = HTMLAttributes.width;
    const width: BlogFigureWidth =
      rawWidth === '75%' || rawWidth === '50%' ? rawWidth : '100%';
    const rawAlign = HTMLAttributes.align;
    const align: BlogFigureAlign =
      rawAlign === 'left' || rawAlign === 'right' ? rawAlign : 'center';

    const figureAttrs = {
      class: 'ht-blog-figure',
      'data-width': width,
      'data-align': align,
    };

    if (caption) {
      return [
        'figure',
        figureAttrs,
        ['img', { src, alt }],
        ['figcaption', {}, caption],
      ];
    }

    return ['figure', figureAttrs, ['img', { src, alt }]];
  },

  addCommands() {
    return {
      insertBlogFigureImage:
        (attrs: BlogFigureImageAttrs) =>
        ({ commands }) => {
          if (!attrs?.src) return false;
          return commands.insertContent({
            type: this.name,
            attrs: {
              src: attrs.src,
              alt: attrs.alt || '',
              caption: attrs.caption || '',
              width: attrs.width || '100%',
              align: attrs.align || 'center',
            },
          });
        },
      updateBlogFigureImage:
        (attrs: Partial<BlogFigureImageAttrs>) =>
        ({ commands }) => {
          return commands.updateAttributes(this.name, attrs);
        },
    };
  },
});

export const CalloutBox = Node.create({
  name: 'calloutBox',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      variant: {
        default: 'info' as CalloutVariant,
        parseHTML: (element) => {
          const v = element.getAttribute('data-callout-variant');
          return v === 'warning' || v === 'tip' ? v : 'info';
        },
        renderHTML: (attributes) => ({
          'data-callout-variant': attributes.variant || 'info',
        }),
      },
      title: {
        default: 'Lưu ý',
        parseHTML: (element) => element.getAttribute('data-callout-title') ?? '',
        renderHTML: (attributes) => ({
          'data-callout-title': attributes.title ?? '',
        }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div.ht-blog-callout',
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        class: 'ht-blog-callout',
      }),
      0,
    ];
  },

  addCommands() {
    return {
      insertCalloutBox:
        (attrs?: CalloutBoxAttrs) =>
        ({ commands }) => {
          const variant: CalloutVariant =
            attrs?.variant === 'warning' || attrs?.variant === 'tip' ? attrs.variant : 'info';
          const defaultTitle =
            variant === 'warning' ? 'Cảnh báo' : variant === 'tip' ? 'Mẹo hay' : 'Lưu ý';
          const title = attrs?.title !== undefined ? attrs.title : defaultTitle;

          return commands.insertContent({
            type: this.name,
            attrs: { variant, title },
            content: [
              {
                type: 'paragraph',
              },
            ],
          });
        },
    };
  },
});

export const ProductCtaCard = Node.create({
  name: 'productCtaCard',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addAttributes() {
    return {
      productId: { default: '' },
      productSlug: { default: '' },
      title: { default: '' },
      badgeText: { default: '' },
      shortDesc: { default: '' },
      thumbnailUrl: { default: '' },
      targetUrl: { default: '' },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-blog-product-cta="true"]',
        getAttrs: (element) => {
          if (!(element instanceof HTMLElement)) return false;
          const productId = element.getAttribute('data-product-id') || '';
          const productSlug = element.getAttribute('data-product-slug') || '';
          const title =
            element.getAttribute('data-product-title') ||
            element.querySelector('.ht-blog-product-cta__title')?.textContent?.trim() ||
            '';
          if (!title && !productSlug) return false;
          const badgeText = element.getAttribute('data-badge-text') || '';
          const shortDesc = element.getAttribute('data-short-desc') || '';
          const thumbnailUrl = element.getAttribute('data-thumbnail-url') || '';
          const targetUrl =
            element.getAttribute('data-target-url') ||
            element.querySelector('a.ht-blog-product-cta__btn')?.getAttribute('href') ||
            '';
          return {
            productId,
            productSlug,
            title,
            badgeText,
            shortDesc,
            thumbnailUrl,
            targetUrl,
          };
        },
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const productId = String(HTMLAttributes.productId || '');
    const productSlug = String(HTMLAttributes.productSlug || '');
    const title = String(HTMLAttributes.title || 'Tài liệu gợi ý');
    const badgeText = String(HTMLAttributes.badgeText || '');
    const shortDesc = String(HTMLAttributes.shortDesc || '');
    const thumbnailUrl = String(HTMLAttributes.thumbnailUrl || '').trim();
    const targetUrl = normalizeSafeHref(HTMLAttributes.targetUrl || '/');

    const children: any[] = [];

    if (thumbnailUrl) {
      children.push([
        'div',
        { class: 'ht-blog-product-cta__media' },
        ['img', { src: normalizeSafeHref(thumbnailUrl), alt: title }],
      ]);
    }

    const bodyChildren: any[] = [];
    if (badgeText) {
      bodyChildren.push(['span', { class: 'ht-blog-product-cta__badge' }, badgeText]);
    }
    bodyChildren.push(['div', { class: 'ht-blog-product-cta__title' }, title]);
    if (shortDesc) {
      bodyChildren.push(['p', { class: 'ht-blog-product-cta__desc' }, shortDesc]);
    }

    children.push(['div', { class: 'ht-blog-product-cta__body' }, ...bodyChildren]);
    children.push([
      'a',
      { class: 'ht-blog-product-cta__btn', href: targetUrl },
      'Xem chi tiết',
    ]);

    return [
      'div',
      {
        class: 'ht-blog-product-cta',
        'data-blog-product-cta': 'true',
        'data-product-id': productId,
        'data-product-slug': productSlug,
        'data-product-title': title,
        'data-badge-text': badgeText,
        'data-short-desc': shortDesc,
        'data-thumbnail-url': thumbnailUrl,
        'data-target-url': targetUrl,
      },
      ...children,
    ];
  },

  addCommands() {
    return {
      insertProductCtaCard:
        (attrs: ProductCtaCardAttrs) =>
        ({ commands }) => {
          return commands.insertContent({
            type: this.name,
            attrs: {
              productId: attrs.productId || '',
              productSlug: attrs.productSlug || '',
              title: attrs.title || '',
              badgeText: attrs.badgeText || '',
              shortDesc: attrs.shortDesc || '',
              thumbnailUrl: attrs.thumbnailUrl || '',
              targetUrl: attrs.targetUrl || '/',
            },
          });
        },
    };
  },
});
