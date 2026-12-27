import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import TextStyle from '@tiptap/extension-text-style';
import Color from '@tiptap/extension-color';
import Highlight from '@tiptap/extension-highlight';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Image from '@tiptap/extension-image';
import Youtube from '@tiptap/extension-youtube';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import Placeholder from '@tiptap/extension-placeholder';
import { apiClient } from '../../api/client';
import { useStore } from '../../context/StoreContext';
import { Product } from '../../types';
import { parseYoutubeVideoUrl } from '../../utils/blogSanitizer';
import { getClientErrorMessage } from '../../utils/errorHandler';
import { ensureEditorialFontsLoaded } from '../../utils/editorialFonts';
import { assertNotVideoFileClient } from '../../utils/mediaValidation';
import { buildProductUrl } from '../../utils/urlHelper';
import { R2MediaPickerModal } from '../R2MediaPickerModal';
import {
  BLOG_FONT_FAMILY_OPTIONS,
  BLOG_FONT_SIZE_OPTIONS,
  BlogFigureAlign,
  BlogFigureImage,
  BlogFigureWidth,
  BlogFontFamily,
  BlogLink,
  BlogLinkVariant,
  CalloutBox,
  CalloutVariant,
  FontSize,
  ProductCtaCard,
  normalizeBlogFontFamily,
} from './tiptapExtensions';

export interface BlogRichEditorValue {
  content_json: Record<string, any>;
  content_html: string;
  reading_time_minutes: number;
}

export interface BlogRichEditorProps {
  editorKey?: string;
  initialJson?: Record<string, any>;
  initialHtml?: string;
  onChange: (value: BlogRichEditorValue) => void;
}

const TEXT_COLOR_SWATCHES = [
  { label: 'Đen chữ chuẩn', value: '#222222' },
  { label: 'Xám đậm', value: '#4b5563' },
  { label: 'Đỏ thương hiệu (#ED0046)', value: '#ED0046' },
  { label: 'Xanh dương', value: '#1d4ed8' },
  { label: 'Xanh ngọc', value: '#047857' },
  { label: 'Cam đất', value: '#b45309' },
];

const HIGHLIGHT_SWATCHES = [
  { label: 'Vàng nhạt', value: '#fef08a' },
  { label: 'Hồng phấn', value: '#fce7f3' },
  { label: 'Xanh dương nhạt', value: '#dbeafe' },
  { label: 'Xanh lá nhạt', value: '#d1fae5' },
];

function extractImageSrcFromMediaResult(markupOrUrl: string): string {
  const trimmed = (markupOrUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.includes('<img')) {
    if (typeof DOMParser !== 'undefined') {
      try {
        const doc = new DOMParser().parseFromString(trimmed, 'text/html');
        const src = doc.querySelector('img')?.getAttribute('src')?.trim();
        if (src) return src;
      } catch {
        // Fallback to regex below
      }
    }
    const match =
      trimmed.match(/\bsrc\s*=\s*"([^"]+)"/i) ||
      trimmed.match(/\bsrc\s*=\s*'([^']+)'/i);
    if (match?.[1]) return match[1].trim();
  }
  return trimmed;
}

function isSupportedImageFile(file: File): boolean {
  if (file.type && file.type.toLowerCase().startsWith('image/')) {
    return true;
  }
  return /\.(png|jpe?g|webp|gif|svg|bmp|ico|avif|jfif)$/i.test(file.name || '');
}

function computeEditorStats(plainText: string): {
  words: number;
  chars: number;
  readingTimeMinutes: number;
} {
  const normalized = (plainText || '').replace(/\s+/g, ' ').trim();
  const words = normalized ? normalized.split(' ').filter(Boolean).length : 0;
  const chars = (plainText || '').replace(/\n/g, '').length;
  const readingTimeMinutes = Math.max(1, Math.ceil(words / 220));
  return { words, chars, readingTimeMinutes };
}

function isValidLinkHref(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  const compact = trimmed.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (
    compact.startsWith('javascript:') ||
    compact.startsWith('vbscript:') ||
    compact.startsWith('data:text/html')
  ) {
    return false;
  }
  return trimmed.startsWith('/') || trimmed.startsWith('#') || /^https?:\/\//i.test(trimmed);
}

export const BlogRichEditor: React.FC<BlogRichEditorProps> = ({
  editorKey = 'default',
  initialJson,
  initialHtml = '',
  onChange,
}) => {
  const { products, showToast } = useStore();
  useEffect(() => {
    ensureEditorialFontsLoaded();
  }, []);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [editorError, setEditorError] = useState<string | null>(null);
  const [isUploadingDrop, setIsUploadingDrop] = useState(false);
  const [stats, setStats] = useState<{ words: number; chars: number; readingTimeMinutes: number }>(() =>
    computeEditorStats('')
  );

  // R2 Media Picker & Figure Dialog
  const [isR2PickerOpen, setIsR2PickerOpen] = useState(false);
  const [pendingFigureSrc, setPendingFigureSrc] = useState<string | null>(null);
  const [figureAlt, setFigureAlt] = useState('');
  const [figureCaption, setFigureCaption] = useState('');
  const [figureWidth, setFigureWidth] = useState<BlogFigureWidth>('100%');
  const [figureAlign, setFigureAlign] = useState<BlogFigureAlign>('center');

  // Link Modal
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkTextInput, setLinkTextInput] = useState('');
  const [linkVariant, setLinkVariant] = useState<BlogLinkVariant>('link');
  const [isLinkSelectionEmpty, setIsLinkSelectionEmpty] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  // YouTube Modal
  const [isYoutubeModalOpen, setIsYoutubeModalOpen] = useState(false);
  const [youtubeInput, setYoutubeInput] = useState('');
  const [youtubeError, setYoutubeError] = useState<string | null>(null);

  // Callout Modal
  const [isCalloutModalOpen, setIsCalloutModalOpen] = useState(false);
  const [calloutVariant, setCalloutVariant] = useState<CalloutVariant>('info');
  const [calloutTitle, setCalloutTitle] = useState('Lưu ý');

  // Product CTA Picker Modal
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [productSearch, setProductSearch] = useState('');

  const initialContent = useMemo(() => {
    if (
      initialJson &&
      typeof initialJson === 'object' &&
      initialJson.type === 'doc' &&
      Array.isArray(initialJson.content) &&
      initialJson.content.length > 0
    ) {
      return initialJson;
    }
    return initialHtml || '';
  }, [editorKey]);

  const editorRef = useRef<ReturnType<typeof useEditor>>(null);

  const handleDroppedOrPastedFiles = async (files: FileList | File[]) => {
    const fileList = Array.from(files || []);
    if (fileList.length === 0) return;

    setEditorError(null);
    for (const file of fileList) {
      try {
        assertNotVideoFileClient(file);
      } catch (err: any) {
        const msg = getClientErrorMessage(err, true);
        setEditorError(msg);
        showToast(msg);
        return;
      }
    }

    const imageFiles = fileList.filter(isSupportedImageFile);
    if (imageFiles.length === 0) {
      const msg = 'Chỉ hỗ trợ kéo thả hoặc dán tệp hình ảnh (PNG, JPG, WEBP, GIF, SVG).';
      setEditorError(msg);
      showToast(msg);
      return;
    }

    setIsUploadingDrop(true);
    try {
      for (const file of imageFiles) {
        const res = await apiClient.uploadFile(file, { folder: 'blog' });
        editorRef.current
          ?.chain()
          .focus()
          .insertBlogFigureImage({
            src: res.url,
            alt: '',
            caption: '',
            width: '100%',
            align: 'center',
          })
          .run();
      }
      showToast(`Đã tải ${imageFiles.length} ảnh lên thư mục blog/ trên Cloudflare R2.`);
    } catch (err: any) {
      const msg = getClientErrorMessage(err, true);
      setEditorError(msg);
      showToast(msg);
    } finally {
      setIsUploadingDrop(false);
    }
  };

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: {
          levels: [2, 3],
        },
      }),
      TextStyle,
      BlogFontFamily.configure({
        types: ['textStyle'],
      }),
      FontSize,
      Color.configure({
        types: ['textStyle'],
      }),
      Highlight.configure({
        multicolor: true,
      }),
      Underline,
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      BlogLink.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: {
          target: null,
          rel: null,
          class: null,
        },
      }),
      Image.configure({
        inline: false,
        allowBase64: false,
      }),
      BlogFigureImage,
      CalloutBox,
      ProductCtaCard,
      Youtube.configure({
        nocookie: true,
        allowFullscreen: true,
        addPasteHandler: false,
        HTMLAttributes: {
          loading: 'lazy',
          referrerpolicy: 'strict-origin-when-cross-origin',
        },
      }),
      Table.configure({
        resizable: false,
      }),
      TableRow,
      TableHeader,
      TableCell,
      Placeholder.configure({
        placeholder: 'Bắt đầu soạn thảo bài viết chuẩn báo chí tại đây...',
      }),
    ],
    content: initialContent,
    editorProps: {
      attributes: {
        class: 'ht-blog-prose min-h-[420px] p-5 focus:outline-none bg-white',
      },
      handleDrop: (_view, event) => {
        const files = event.dataTransfer?.files;
        if (files && files.length > 0) {
          event.preventDefault();
          void handleDroppedOrPastedFiles(files);
          return true;
        }
        return false;
      },
      handlePaste: (_view, event) => {
        const files = event.clipboardData?.files;
        if (files && files.length > 0) {
          event.preventDefault();
          void handleDroppedOrPastedFiles(files);
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: currentEditor }) => {
      const nextStats = computeEditorStats(currentEditor.getText());
      setStats(nextStats);
      onChangeRef.current({
        content_json: currentEditor.getJSON(),
        content_html: currentEditor.getHTML(),
        reading_time_minutes: nextStats.readingTimeMinutes,
      });
    },
  });

  editorRef.current = editor;

  // Đồng bộ nội dung khi chuyển giữa các bài viết (editorKey thay đổi)
  const prevKeyRef = useRef<string>(editorKey);
  useEffect(() => {
    if (!editor) return;
    const nextStats = computeEditorStats(editor.getText());
    setStats(nextStats);
    if (prevKeyRef.current !== editorKey) {
      prevKeyRef.current = editorKey;
      const targetContent =
        initialJson &&
        typeof initialJson === 'object' &&
        initialJson.type === 'doc' &&
        Array.isArray(initialJson.content) &&
        initialJson.content.length > 0
          ? initialJson
          : initialHtml || '';
      editor.commands.setContent(targetContent, false);
      const updatedStats = computeEditorStats(editor.getText());
      setStats(updatedStats);
    }
  }, [editor, editorKey, initialJson, initialHtml]);

  const filteredProducts = useMemo(() => {
    const active = products.filter((p) => p.is_active);
    const q = productSearch.trim().toLowerCase();
    if (!q) return active.slice(0, 30);
    return active
      .filter(
        (p) =>
          (p.title || '').toLowerCase().includes(q) ||
          (p.code || '').toLowerCase().includes(q) ||
          (p.category_name || '').toLowerCase().includes(q) ||
          (p.slug || '').toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [products, productSearch]);

  if (!editor) {
    return (
      <div className="border border-gray-300 rounded-sm bg-white p-6 text-xs text-gray-500">
        Đang khởi tạo trình soạn thảo bài viết...
      </div>
    );
  }

  const currentTextStyle = editor.getAttributes('textStyle') || {};
  const currentFontFamily = normalizeBlogFontFamily(currentTextStyle.fontFamily) || '';
  const currentFontSize = currentTextStyle.fontSize || '';
  const currentColor =
    currentTextStyle.color ||
    (editor.isActive('heading', { level: 2 }) ? '#ED0046' : '#222222');
  const currentHighlight = editor.getAttributes('highlight')?.color || '';
  const currentLinkAttrs = editor.getAttributes('link') || {};
  const isLinkButtonActive = editor.isActive('link') && currentLinkAttrs.variant === 'button';

  const openLinkModal = () => {
    const isInLink = editor.isActive('link');
    const prevAttrs = isInLink ? editor.getAttributes('link') || {} : {};
    setLinkUrlInput(prevAttrs.href || '');
    setLinkVariant(prevAttrs.variant === 'button' ? 'button' : 'link');
    setIsLinkSelectionEmpty(!isInLink && editor.state.selection.empty);
    setLinkTextInput('');
    setLinkError(null);
    setIsLinkModalOpen(true);
  };

  const handleApplyLink = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = linkUrlInput.trim();
    if (!trimmed) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      setIsLinkModalOpen(false);
      return;
    }
    if (!isValidLinkHref(trimmed)) {
      setLinkError('Liên kết không hợp lệ. Chỉ chấp nhận đường dẫn nội bộ (/...) hoặc https://...');
      return;
    }
    const isExternal = /^https?:\/\//i.test(trimmed);
    const linkMarkAttrs = {
      href: trimmed,
      variant: linkVariant,
      target: isExternal ? '_blank' : null,
      rel: isExternal ? 'noopener noreferrer' : null,
      class: linkVariant === 'button' ? 'ht-blog-link-btn' : null,
    };

    if (isLinkSelectionEmpty) {
      const label = linkTextInput.trim() || trimmed;
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'text',
          text: label,
          marks: [
            {
              type: 'link',
              attrs: linkMarkAttrs,
            },
          ],
        })
        .run();
    } else {
      editor
        .chain()
        .focus()
        .extendMarkRange('link')
        .setBlogLink({
          href: trimmed,
          variant: linkVariant,
          target: isExternal ? '_blank' : null,
          rel: isExternal ? 'noopener noreferrer' : null,
        })
        .run();
    }
    setIsLinkModalOpen(false);
  };

  const handleConfirmYoutube = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseYoutubeVideoUrl(youtubeInput);
    if (!parsed) {
      setYoutubeError(
        'Liên kết YouTube không hợp lệ. Hỗ trợ dạng youtube.com/watch?v=..., youtu.be/..., youtube.com/shorts/..., youtube.com/embed/...'
      );
      return;
    }
    editor.chain().focus().setYoutubeVideo({ src: parsed.embedUrl }).run();
    setYoutubeError(null);
    setYoutubeInput('');
    setIsYoutubeModalOpen(false);
  };

  const handleInsertCallout = (e: React.FormEvent) => {
    e.preventDefault();
    editor
      .chain()
      .focus()
      .insertCalloutBox({
        variant: calloutVariant,
        title: calloutTitle.trim(),
      })
      .run();
    setIsCalloutModalOpen(false);
  };

  const handleR2MediaSelected = (markupOrUrl: string) => {
    const cleanSrc = extractImageSrcFromMediaResult(markupOrUrl);
    if (!cleanSrc) {
      showToast('Không thể trích xuất đường dẫn ảnh từ thư viện R2.');
      return;
    }
    setPendingFigureSrc(cleanSrc);
    setFigureAlt('');
    setFigureCaption('');
    setFigureWidth('100%');
    setFigureAlign('center');
  };

  const handleConfirmFigureInsert = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingFigureSrc) return;
    editor
      .chain()
      .focus()
      .insertBlogFigureImage({
        src: pendingFigureSrc,
        alt: figureAlt.trim(),
        caption: figureCaption.trim(),
        width: figureWidth,
        align: figureAlign,
      })
      .run();
    setPendingFigureSrc(null);
  };

  const handleInsertProductCta = (product: Product) => {
    const targetUrl = buildProductUrl(product.category_slug, product.slug);
    editor
      .chain()
      .focus()
      .insertProductCtaCard({
        productId: product.id,
        productSlug: product.slug,
        title: product.title,
        badgeText: product.badge_text || product.category_name || 'Tài liệu gợi ý',
        shortDesc: (product.short_desc || '').split('\n')[0]?.slice(0, 160) || '',
        thumbnailUrl: product.thumbnail_url || '',
        targetUrl,
      })
      .run();
    setIsProductModalOpen(false);
    setProductSearch('');
  };

  const activeFigureAttrs = editor.isActive('blogFigureImage')
    ? editor.getAttributes('blogFigureImage')
    : null;

  const toolBtnClass = (isActive: boolean) =>
    `px-2 py-1 text-xs font-bold border rounded-sm transition cursor-pointer ${
      isActive
        ? 'bg-[#e60049] text-white border-[#e60049]'
        : 'bg-white text-gray-700 border-gray-300 hover:border-gray-400 hover:bg-gray-50'
    }`;

  return (
    <div className="border border-gray-300 rounded-sm bg-white overflow-hidden">
      {/* Toolbar Container */}
      <div className="bg-gray-50 border-b border-gray-200 p-2.5 space-y-2 sticky top-0 z-10">
        {/* ROW 1: Typography & Inline Formatting */}
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Block styles */}
          <div className="flex items-center gap-1 pr-1.5 border-r border-gray-300">
            <button
              type="button"
              onClick={() => editor.chain().focus().setParagraph().run()}
              className={toolBtnClass(editor.isActive('paragraph'))}
              title="Đoạn văn chuẩn"
            >
              P
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
              className={toolBtnClass(editor.isActive('heading', { level: 2 }))}
              title="Tiêu đề mục H2 (tạo Mục lục)"
            >
              H2
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
              className={toolBtnClass(editor.isActive('heading', { level: 3 }))}
              title="Tiêu đề phụ H3 (tạo Mục lục)"
            >
              H3
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
              className={toolBtnClass(editor.isActive('blockquote'))}
              title="Trích dẫn báo chí"
            >
              Trích dẫn
            </button>
          </div>

          {/* Font family */}
          <select
            value={currentFontFamily}
            onChange={(e) => {
              const val = e.target.value;
              if (!val) {
                editor.chain().focus().unsetFontFamily().run();
              } else {
                editor.chain().focus().setFontFamily(val).run();
              }
            }}
            className="text-xs border border-gray-300 rounded-sm px-2 py-1 bg-white text-gray-800 font-medium focus:border-[#e60049] outline-none max-w-[165px]"
            title="Phông chữ tiếng Việt"
          >
            {BLOG_FONT_FAMILY_OPTIONS.map((opt) => (
              <option key={opt.label} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          {/* Font size */}
          <select
            value={currentFontSize}
            onChange={(e) => {
              const val = e.target.value;
              if (!val) {
                editor.chain().focus().unsetFontSize().run();
              } else {
                editor.chain().focus().setFontSize(val).run();
              }
            }}
            className="text-xs border border-gray-300 rounded-sm px-2 py-1 bg-white text-gray-800 font-medium focus:border-[#e60049] outline-none"
            title="Cỡ chữ (12px - 48px)"
          >
            <option value="">Cỡ chữ</option>
            {BLOG_FONT_SIZE_OPTIONS.map((sz) => (
              <option key={sz} value={sz}>
                {sz}
              </option>
            ))}
          </select>

          {/* Marks */}
          <div className="flex items-center gap-1 px-1.5 border-l border-r border-gray-300">
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleBold().run()}
              className={toolBtnClass(editor.isActive('bold'))}
              title="In đậm"
            >
              B
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleItalic().run()}
              className={`${toolBtnClass(editor.isActive('italic'))} italic`}
              title="In nghiêng"
            >
              I
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleUnderline().run()}
              className={`${toolBtnClass(editor.isActive('underline'))} underline`}
              title="Gạch chân"
            >
              U
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleStrike().run()}
              className={`${toolBtnClass(editor.isActive('strike'))} line-through`}
              title="Gạch ngang"
            >
              S
            </button>
          </div>

          {/* Text Color */}
          <div className="flex items-center gap-1 px-1.5 border-r border-gray-300">
            <span className="text-[11px] font-bold text-gray-600">Màu:</span>
            {TEXT_COLOR_SWATCHES.map((swatch) => (
              <button
                key={swatch.value}
                type="button"
                onClick={() => editor.chain().focus().setColor(swatch.value).run()}
                className={`w-4 h-4 rounded-xs border cursor-pointer ${
                  currentColor.toLowerCase() === swatch.value.toLowerCase()
                    ? 'ring-2 ring-[#e60049] border-white'
                    : 'border-gray-300'
                }`}
                style={{ backgroundColor: swatch.value }}
                title={swatch.label}
              />
            ))}
            <input
              type="color"
              value={/^#[0-9a-f]{6}$/i.test(currentColor) ? currentColor : '#222222'}
              onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
              className="w-5 h-5 p-0 border border-gray-300 rounded-xs cursor-pointer bg-white"
              title="Chọn màu chữ tùy chỉnh"
            />
            <button
              type="button"
              onClick={() => editor.chain().focus().unsetColor().run()}
              className="px-1.5 py-0.5 text-[10px] font-bold border border-gray-300 rounded-sm bg-white hover:bg-gray-100 text-gray-600 cursor-pointer"
              title="Đặt lại màu chữ"
            >
              Reset
            </button>
          </div>

          {/* Highlight */}
          <div className="flex items-center gap-1 px-1.5 border-r border-gray-300">
            <span className="text-[11px] font-bold text-gray-600">Nền:</span>
            {HIGHLIGHT_SWATCHES.map((swatch) => (
              <button
                key={swatch.value}
                type="button"
                onClick={() => editor.chain().focus().setHighlight({ color: swatch.value }).run()}
                className={`w-4 h-4 rounded-xs border cursor-pointer ${
                  currentHighlight.toLowerCase() === swatch.value.toLowerCase()
                    ? 'ring-2 ring-[#e60049] border-white'
                    : 'border-gray-300'
                }`}
                style={{ backgroundColor: swatch.value }}
                title={`Highlight: ${swatch.label}`}
              />
            ))}
            <button
              type="button"
              onClick={() => editor.chain().focus().unsetHighlight().run()}
              className="px-1.5 py-0.5 text-[10px] font-bold border border-gray-300 rounded-sm bg-white hover:bg-gray-100 text-gray-600 cursor-pointer"
              title="Xóa highlight"
            >
              Xóa nền
            </button>
          </div>

          {/* Alignment */}
          <div className="flex items-center gap-1 pr-1.5 border-r border-gray-300">
            {(
              [
                { align: 'left', label: 'Trái' },
                { align: 'center', label: 'Giữa' },
                { align: 'right', label: 'Phải' },
                { align: 'justify', label: 'Đều' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.align}
                type="button"
                onClick={() => editor.chain().focus().setTextAlign(opt.align).run()}
                className={toolBtnClass(editor.isActive({ textAlign: opt.align }))}
                title={`Căn ${opt.label.toLowerCase()}`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Lists & Link */}
          <div className="flex items-center gap-1 pr-1.5 border-r border-gray-300">
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              className={toolBtnClass(editor.isActive('bulletList'))}
              title="Danh sách chấm"
            >
              UL
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
              className={toolBtnClass(editor.isActive('orderedList'))}
              title="Danh sách số"
            >
              OL
            </button>
            <button
              type="button"
              onClick={openLinkModal}
              className={toolBtnClass(editor.isActive('link'))}
              title="Chèn hoặc sửa liên kết"
            >
              Link
            </button>
            {editor.isActive('link') && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    editor
                      .chain()
                      .focus()
                      .extendMarkRange('link')
                      .setBlogLinkVariant(isLinkButtonActive ? 'link' : 'button')
                      .run()
                  }
                  className={toolBtnClass(isLinkButtonActive)}
                  title="Chuyển nhanh giữa liên kết chữ thường và nút bấm CTA (#ED0046)"
                >
                  Dạng nút
                </button>
                <button
                  type="button"
                  onClick={() => editor.chain().focus().unsetLink().run()}
                  className="px-2 py-1 text-xs font-bold border border-gray-300 rounded-sm bg-white hover:bg-red-50 text-red-600 cursor-pointer"
                  title="Gỡ liên kết"
                >
                  Gỡ link
                </button>
              </>
            )}
          </div>

          {/* Undo / Redo */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => editor.chain().focus().undo().run()}
              disabled={!editor.can().undo()}
              className="px-2 py-1 text-xs font-bold border border-gray-300 rounded-sm bg-white hover:bg-gray-100 text-gray-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              title="Hoàn tác"
            >
              Hoàn tác
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().redo().run()}
              disabled={!editor.can().redo()}
              className="px-2 py-1 text-xs font-bold border border-gray-300 rounded-sm bg-white hover:bg-gray-100 text-gray-700 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
              title="Làm lại"
            >
              Làm lại
            </button>
          </div>
        </div>

        {/* ROW 2: Editorial Blocks */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-gray-200">
          <button
            type="button"
            onClick={() => setIsR2PickerOpen(true)}
            className="px-2.5 py-1 text-xs font-bold border border-gray-300 rounded-sm bg-white hover:border-[#e60049] hover:text-[#e60049] text-gray-800 transition cursor-pointer"
          >
            Chèn ảnh R2
          </button>

          <button
            type="button"
            onClick={() => {
              setYoutubeError(null);
              setYoutubeInput('');
              setIsYoutubeModalOpen(true);
            }}
            className="px-2.5 py-1 text-xs font-bold border border-gray-300 rounded-sm bg-white hover:border-[#e60049] hover:text-[#e60049] text-gray-800 transition cursor-pointer"
          >
            Chèn Video YouTube
          </button>

          <button
            type="button"
            onClick={() => {
              setCalloutVariant('info');
              setCalloutTitle('Lưu ý');
              setIsCalloutModalOpen(true);
            }}
            className="px-2.5 py-1 text-xs font-bold border border-gray-300 rounded-sm bg-white hover:border-[#e60049] hover:text-[#e60049] text-gray-800 transition cursor-pointer"
          >
            Hộp lưu ý (Callout)
          </button>

          <button
            type="button"
            onClick={() => {
              setProductSearch('');
              setIsProductModalOpen(true);
            }}
            className="px-2.5 py-1 text-xs font-bold border border-[#e60049] rounded-sm bg-[#fff5f7] hover:bg-[#e60049] text-[#e60049] hover:text-white transition cursor-pointer"
          >
            Thẻ Tài liệu
          </button>

          <button
            type="button"
            onClick={() =>
              editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
            }
            className="px-2.5 py-1 text-xs font-bold border border-gray-300 rounded-sm bg-white hover:border-[#e60049] hover:text-[#e60049] text-gray-800 transition cursor-pointer"
          >
            Bảng 3x3
          </button>

          <button
            type="button"
            onClick={() => editor.chain().focus().setHorizontalRule().run()}
            className="px-2.5 py-1 text-xs font-bold border border-gray-300 rounded-sm bg-white hover:border-[#e60049] hover:text-[#e60049] text-gray-800 transition cursor-pointer"
          >
            Kẻ ngang
          </button>
        </div>

        {/* Contextual Table Controls */}
        {editor.isActive('table') && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-gray-200 bg-amber-50/70 px-2 py-1.5 rounded-sm">
            <span className="text-[11px] font-bold text-amber-900 mr-1">Điều chỉnh bảng:</span>
            <button
              type="button"
              onClick={() => editor.chain().focus().addRowBefore().run()}
              className="px-2 py-0.5 text-[11px] font-bold border border-amber-300 bg-white hover:bg-amber-100 rounded-sm cursor-pointer"
            >
              + Hàng trên
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().addRowAfter().run()}
              className="px-2 py-0.5 text-[11px] font-bold border border-amber-300 bg-white hover:bg-amber-100 rounded-sm cursor-pointer"
            >
              + Hàng dưới
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().deleteRow().run()}
              className="px-2 py-0.5 text-[11px] font-bold border border-amber-300 bg-white hover:bg-red-50 text-red-700 rounded-sm cursor-pointer"
            >
              Xóa hàng
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().addColumnBefore().run()}
              className="px-2 py-0.5 text-[11px] font-bold border border-amber-300 bg-white hover:bg-amber-100 rounded-sm cursor-pointer"
            >
              + Cột trái
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().addColumnAfter().run()}
              className="px-2 py-0.5 text-[11px] font-bold border border-amber-300 bg-white hover:bg-amber-100 rounded-sm cursor-pointer"
            >
              + Cột phải
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().deleteColumn().run()}
              className="px-2 py-0.5 text-[11px] font-bold border border-amber-300 bg-white hover:bg-red-50 text-red-700 rounded-sm cursor-pointer"
            >
              Xóa cột
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().deleteTable().run()}
              className="px-2 py-0.5 text-[11px] font-bold border border-red-300 bg-red-600 text-white hover:bg-red-700 rounded-sm cursor-pointer"
            >
              Xóa bảng
            </button>
          </div>
        )}

        {/* Contextual Figure Controls when selected */}
        {activeFigureAttrs && (
          <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-gray-200 bg-pink-50/70 px-2 py-1.5 rounded-sm">
            <span className="text-[11px] font-bold text-[#e60049]">Thuộc tính ảnh đang chọn:</span>
            {(['100%', '75%', '50%'] as BlogFigureWidth[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => editor.chain().focus().updateBlogFigureImage({ width: w }).run()}
                className={`px-2 py-0.5 text-[11px] font-bold border rounded-sm cursor-pointer ${
                  activeFigureAttrs.width === w
                    ? 'bg-[#e60049] text-white border-[#e60049]'
                    : 'bg-white text-gray-700 border-gray-300'
                }`}
              >
                Rộng {w}
              </button>
            ))}
            {(['left', 'center', 'right'] as BlogFigureAlign[]).map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => editor.chain().focus().updateBlogFigureImage({ align: a }).run()}
                className={`px-2 py-0.5 text-[11px] font-bold border rounded-sm cursor-pointer ${
                  activeFigureAttrs.align === a
                    ? 'bg-gray-900 text-white border-gray-900'
                    : 'bg-white text-gray-700 border-gray-300'
                }`}
              >
                {a === 'left' ? 'Căn trái' : a === 'center' ? 'Căn giữa' : 'Căn phải'}
              </button>
            ))}
            <input
              type="text"
              value={activeFigureAttrs.caption || ''}
              onChange={(e) =>
                editor.chain().focus().updateBlogFigureImage({ caption: e.target.value }).run()
              }
              placeholder="Chú thích ảnh..."
              className="flex-1 min-w-[160px] text-xs border border-gray-300 rounded-sm px-2 py-0.5 bg-white outline-none focus:border-[#e60049]"
            />
          </div>
        )}
      </div>

      {/* Inline Error / Upload Status Banner */}
      {editorError && (
        <div className="bg-red-50 border-b border-red-200 px-3 py-2 flex items-center justify-between gap-2 text-xs text-red-700">
          <span className="font-semibold">{editorError}</span>
          <button
            type="button"
            onClick={() => setEditorError(null)}
            className="text-red-700 font-bold px-1.5 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}
      {isUploadingDrop && (
        <div className="bg-pink-50 border-b border-pink-200 px-3 py-2 text-xs font-bold text-[#e60049]">
          Đang tải ảnh kéo thả lên Cloudflare R2 (thư mục blog/)...
        </div>
      )}

      {/* Editor Canvas */}
      <div className="max-h-[680px] overflow-y-auto bg-white">
        <EditorContent editor={editor} />
      </div>

      {/* Footer Stats Bar */}
      <div className="bg-gray-50 border-t border-gray-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-600">
        <div className="flex items-center gap-3 font-medium">
          <span>
            <strong className="text-gray-900">{stats.words}</strong> từ
          </span>
          <span>
            <strong className="text-gray-900">{stats.chars}</strong> ký tự
          </span>
          <span>
            Ước tính <strong className="text-[#e60049]">{stats.readingTimeMinutes}</strong> phút đọc
          </span>
        </div>
        <span className="text-[11px] text-gray-500">
          Hỗ trợ kéo thả hoặc dán ảnh trực tiếp vào bài viết (video chỉ nhúng qua YouTube)
        </span>
      </div>

      {/* R2 Media Picker Modal */}
      <R2MediaPickerModal
        isOpen={isR2PickerOpen}
        onClose={() => setIsR2PickerOpen(false)}
        onInsertMedia={handleR2MediaSelected}
        initialFolder="blog"
      />

      {/* Figure Details Modal (sau khi chọn ảnh R2) */}
      {pendingFigureSrc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleConfirmFigureInsert}
            className="bg-white border border-gray-300 rounded-sm shadow-xl max-w-md w-full overflow-hidden"
          >
            <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
              <h4 className="text-xs font-black uppercase text-gray-900">
                [CẤU HÌNH HÌNH ẢNH BÀI VIẾT] - [Chú thích &amp; kích thước hiển thị]
              </h4>
              <button
                type="button"
                onClick={() => setPendingFigureSrc(null)}
                className="text-gray-500 hover:text-gray-900 font-bold text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="border border-gray-200 bg-gray-50 p-2 rounded-sm flex justify-center">
                <img
                  src={pendingFigureSrc}
                  alt="Xem trước ảnh chọn"
                  className="max-h-40 object-contain"
                />
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">
                  Chú thích dưới ảnh (&lt;figcaption&gt;)
                </label>
                <input
                  type="text"
                  value={figureCaption}
                  onChange={(e) => setFigureCaption(e.target.value)}
                  placeholder="Ví dụ: Sơ đồ cấu trúc đề thi THPT Quốc gia..."
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                />
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">
                  Văn bản thay thế (Alt SEO)
                </label>
                <input
                  type="text"
                  value={figureAlt}
                  onChange={(e) => setFigureAlt(e.target.value)}
                  placeholder="Mô tả ngắn gọn nội dung ảnh"
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Chiều rộng</label>
                  <select
                    value={figureWidth}
                    onChange={(e) => setFigureWidth(e.target.value as BlogFigureWidth)}
                    className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 bg-white outline-none focus:border-[#e60049]"
                  >
                    <option value="100%">100% (Toàn cột)</option>
                    <option value="75%">75% (Trung bình)</option>
                    <option value="50%">50% (Nhỏ gọn)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Căn lề</label>
                  <select
                    value={figureAlign}
                    onChange={(e) => setFigureAlign(e.target.value as BlogFigureAlign)}
                    className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 bg-white outline-none focus:border-[#e60049]"
                  >
                    <option value="center">Căn giữa</option>
                    <option value="left">Căn trái</option>
                    <option value="right">Căn phải</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="px-4 py-3 bg-gray-50 border-t border-gray-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingFigureSrc(null)}
                className="px-3 py-1.5 text-xs font-bold border border-gray-300 rounded-sm bg-white hover:bg-gray-100 text-gray-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-bold rounded-sm bg-[#e60049] hover:bg-[#c4003e] text-white cursor-pointer"
              >
                Chèn vào bài viết
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Link Modal */}
      {isLinkModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleApplyLink}
            className="bg-white border border-gray-300 rounded-sm shadow-xl max-w-md w-full overflow-hidden"
          >
            <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
              <h4 className="text-xs font-black uppercase text-gray-900">
                [CHÈN LIÊN KẾT] - [Nhập đường dẫn và chọn kiểu hiển thị]
              </h4>
              <button
                type="button"
                onClick={() => setIsLinkModalOpen(false)}
                className="text-gray-500 hover:text-gray-900 font-bold text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Đường dẫn (URL)</label>
                <input
                  type="text"
                  value={linkUrlInput}
                  onChange={(e) => {
                    setLinkUrlInput(e.target.value);
                    setLinkError(null);
                  }}
                  placeholder="/high-school/ten-tai-lieu hoặc https://..."
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                  autoFocus
                />
              </div>

              {isLinkSelectionEmpty && (
                <div>
                  <label className="block font-bold text-gray-700 mb-1">
                    Văn bản hiển thị (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={linkTextInput}
                    onChange={(e) => setLinkTextInput(e.target.value)}
                    placeholder="Ví dụ: ĐĂNG KÝ NGAY"
                    className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                  />
                </div>
              )}

              <div>
                <label className="block font-bold text-gray-700 mb-1.5">
                  Kiểu hiển thị liên kết
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setLinkVariant('link')}
                    className={`p-2.5 border rounded-sm text-left transition cursor-pointer flex flex-col items-start gap-1.5 ${
                      linkVariant === 'link'
                        ? 'border-[#ED0046] bg-[#fff5f7]'
                        : 'border-gray-300 bg-white hover:border-gray-400'
                    }`}
                  >
                    <span className="font-bold text-gray-900">Liên kết chữ thường</span>
                    <span className="text-[#e60049] font-semibold underline underline-offset-2">
                      Xem thêm tại đây
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setLinkVariant('button')}
                    className={`p-2.5 border rounded-sm text-left transition cursor-pointer flex flex-col items-start gap-1.5 ${
                      linkVariant === 'button'
                        ? 'border-[#ED0046] bg-[#fff5f7]'
                        : 'border-gray-300 bg-white hover:border-gray-400'
                    }`}
                  >
                    <span className="font-bold text-gray-900">Nút bấm CTA</span>
                    <span className="inline-block bg-[#ED0046] text-white font-bold px-3 py-1 rounded-none text-[11px] leading-tight">
                      ĐĂNG KÝ NGAY
                    </span>
                    <span className="text-[10px] text-gray-500">
                      Không bo góc, nền #ED0046, chữ trắng
                    </span>
                  </button>
                </div>
              </div>

              {linkError && <p className="text-red-600 font-semibold">{linkError}</p>}
              <p className="text-[11px] text-gray-500">Để trống và nhấn Áp dụng để gỡ liên kết hiện tại.</p>
            </div>
            <div className="px-4 py-3 bg-gray-50 border-t border-gray-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsLinkModalOpen(false)}
                className="px-3 py-1.5 text-xs font-bold border border-gray-300 rounded-sm bg-white hover:bg-gray-100 text-gray-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-bold rounded-sm bg-[#e60049] hover:bg-[#c4003e] text-white cursor-pointer"
              >
                Áp dụng
              </button>
            </div>
          </form>
        </div>
      )}

      {/* YouTube Modal */}
      {isYoutubeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleConfirmYoutube}
            className="bg-white border border-gray-300 rounded-sm shadow-xl max-w-md w-full overflow-hidden"
          >
            <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
              <h4 className="text-xs font-black uppercase text-gray-900">
                [NHÚNG VIDEO YOUTUBE] - [Chỉ chấp nhận liên kết YouTube hợp lệ]
              </h4>
              <button
                type="button"
                onClick={() => setIsYoutubeModalOpen(false)}
                className="text-gray-500 hover:text-gray-900 font-bold text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-4 space-y-2.5 text-xs">
              <label className="block font-bold text-gray-700">Liên kết Video YouTube *</label>
              <input
                type="text"
                value={youtubeInput}
                onChange={(e) => {
                  setYoutubeInput(e.target.value);
                  setYoutubeError(null);
                }}
                placeholder="https://www.youtube.com/watch?v=... hoặc https://youtu.be/..."
                className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                autoFocus
              />
              {youtubeError && <p className="text-red-600 font-semibold">{youtubeError}</p>}
              <p className="text-[11px] text-gray-500">
                Video sẽ được nhúng theo chuẩn bảo mật youtube-nocookie.com/embed (16:9).
              </p>
            </div>
            <div className="px-4 py-3 bg-gray-50 border-t border-gray-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsYoutubeModalOpen(false)}
                className="px-3 py-1.5 text-xs font-bold border border-gray-300 rounded-sm bg-white hover:bg-gray-100 text-gray-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-bold rounded-sm bg-[#e60049] hover:bg-[#c4003e] text-white cursor-pointer"
              >
                Nhúng Video
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Callout Modal */}
      {isCalloutModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleInsertCallout}
            className="bg-white border border-gray-300 rounded-sm shadow-xl max-w-md w-full overflow-hidden"
          >
            <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
              <h4 className="text-xs font-black uppercase text-gray-900">
                [CHÈN HỘP LƯU Ý] - [Chọn phân loại và tiêu đề khung nổi bật]
              </h4>
              <button
                type="button"
                onClick={() => setIsCalloutModalOpen(false)}
                className="text-gray-500 hover:text-gray-900 font-bold text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Kiểu hộp lưu ý</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { key: 'info', label: 'Lưu ý', defaultTitle: 'Lưu ý' },
                      { key: 'tip', label: 'Mẹo hay', defaultTitle: 'Mẹo hay' },
                      { key: 'warning', label: 'Cảnh báo', defaultTitle: 'Cảnh báo' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setCalloutVariant(item.key);
                        setCalloutTitle(item.defaultTitle);
                      }}
                      className={`py-2 px-2 font-bold border rounded-sm cursor-pointer ${
                        calloutVariant === item.key
                          ? 'border-[#e60049] bg-[#fff5f7] text-[#e60049]'
                          : 'border-gray-300 bg-white text-gray-700'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block font-bold text-gray-700 mb-1">
                  Tiêu đề hộp (có thể để trống)
                </label>
                <input
                  type="text"
                  value={calloutTitle}
                  onChange={(e) => setCalloutTitle(e.target.value)}
                  placeholder="Ví dụ: Ghi nhớ trọng tâm"
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
                />
              </div>
            </div>
            <div className="px-4 py-3 bg-gray-50 border-t border-gray-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsCalloutModalOpen(false)}
                className="px-3 py-1.5 text-xs font-bold border border-gray-300 rounded-sm bg-white hover:bg-gray-100 text-gray-700 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 text-xs font-bold rounded-sm bg-[#e60049] hover:bg-[#c4003e] text-white cursor-pointer"
              >
                Chèn hộp lưu ý
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Product CTA Picker Modal */}
      {isProductModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-white border border-gray-300 rounded-sm shadow-xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between">
              <h4 className="text-xs font-black uppercase text-gray-900">
                [CHÈN THẺ TÀI LIỆU GỢI Ý] - [Liên kết trực tiếp sản phẩm Shop vào bài viết]
              </h4>
              <button
                type="button"
                onClick={() => setIsProductModalOpen(false)}
                className="text-gray-500 hover:text-gray-900 font-bold text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>
            <div className="p-3 border-b border-gray-200 bg-white">
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder="Tìm theo tên tài liệu, mã sách hoặc danh mục..."
                className="w-full text-xs border border-gray-300 rounded-sm px-3 py-2 outline-none focus:border-[#e60049]"
                autoFocus
              />
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-gray-50">
              {filteredProducts.length === 0 ? (
                <div className="text-center py-8 text-xs text-gray-500 bg-white border border-dashed border-gray-300 rounded-sm">
                  Không tìm thấy sản phẩm đang hoạt động phù hợp.
                </div>
              ) : (
                filteredProducts.map((prod) => (
                  <div
                    key={prod.id || prod.slug}
                    className="bg-white border border-gray-200 rounded-sm p-2.5 flex items-center justify-between gap-3 hover:border-[#e60049] transition"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {prod.thumbnail_url ? (
                        <img
                          src={prod.thumbnail_url}
                          alt={prod.title}
                          className="w-10 h-13 object-cover border border-gray-200 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-13 bg-gray-100 border border-gray-200 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {prod.code && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 bg-gray-100 text-gray-700 rounded-xs">
                              {prod.code}
                            </span>
                          )}
                          <span className="text-[10px] font-bold text-[#e60049] uppercase">
                            {prod.category_name || prod.category_slug}
                          </span>
                        </div>
                        <p className="text-xs font-bold text-gray-900 truncate">{prod.title}</p>
                        <p className="text-[11px] font-mono text-gray-500 truncate">
                          {buildProductUrl(prod.category_slug, prod.slug)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleInsertProductCta(prod)}
                      className="px-3 py-1.5 text-xs font-bold bg-[#e60049] hover:bg-[#c4003e] text-white rounded-sm shrink-0 cursor-pointer"
                    >
                      Chèn thẻ
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
