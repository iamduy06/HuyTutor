import { Extension, Node, mergeAttributes } from '@tiptap/core';
import '@tiptap/extension-text-style';

export type BlogFigureWidth = '100%' | '75%' | '50%';
export type BlogFigureAlign = 'center' | 'left' | 'right';
export type CalloutVariant = 'info' | 'warning' | 'tip';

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
  }
}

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
