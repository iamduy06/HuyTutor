import React, { useEffect, useRef, useState } from 'react';
import { TextContentFormat } from '../../types';
import { FormattedTextRenderer } from './FormattedTextRenderer';
import { IsolatedHtmlBlock } from './IsolatedHtmlBlock';
import { R2MediaPickerModal } from '../media/R2MediaPickerModal';

export interface FormatModeSwitcherProps {
  value?: TextContentFormat;
  onChange: (format: TextContentFormat) => void;
  size?: 'xs' | 'sm';
}

const FORMAT_OPTIONS: Array<{ value: TextContentFormat; label: string }> = [
  { value: 'plain', label: 'Plain Text' },
  { value: 'markdown', label: 'Markdown (MD)' },
  { value: 'html', label: 'HTML' },
];

export const FormatModeSwitcher: React.FC<FormatModeSwitcherProps> = ({
  value,
  onChange,
  size = 'xs',
}) => {
  const activeFormat: TextContentFormat = value || 'plain';
  const btnPadding = size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-2 py-0.5 text-[10px]';

  return (
    <div className="inline-flex items-center gap-1.5 flex-wrap">
      <span className="text-[11px] font-semibold text-gray-500">Định dạng:</span>
      <div className="inline-flex items-center gap-1" role="group" aria-label="Chọn định dạng văn bản">
        {FORMAT_OPTIONS.map((opt) => {
          const isActive = activeFormat === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(opt.value)}
              aria-pressed={isActive}
              className={`${btnPadding} font-bold border rounded-sm transition cursor-pointer ${
                isActive
                  ? 'bg-[#e60049] text-white border-[#e60049]'
                  : 'bg-white text-gray-700 border-gray-300 hover:border-[#e60049]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};

export interface RichTextBlockInputProps {
  label: string;
  value: string;
  format?: TextContentFormat;
  onChangeValue: (val: string) => void;
  onChangeFormat: (fmt: TextContentFormat) => void;
  rows?: number;
  placeholder?: string;
  helperText?: string;
  allowInlinePreview?: boolean;
}

const ImageSvgIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="square"
    strokeLinejoin="miter"
    aria-hidden="true"
  >
    <rect x="3" y="3" width="18" height="18" />
    <circle cx="8.5" cy="8.5" r="1.5" />
    <path d="M21 15l-5-5L5 21" />
  </svg>
);

const CodeSvgIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="square"
    strokeLinejoin="miter"
    aria-hidden="true"
  >
    <polyline points="16 18 22 12 16 6" />
    <polyline points="8 6 2 12 8 18" />
  </svg>
);

const EyeSvgIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    className={className}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="square"
    strokeLinejoin="miter"
    aria-hidden="true"
  >
    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

function extractImageSrc(markupOrUrl: string): string {
  const trimmed = markupOrUrl.trim();
  if (trimmed.toLowerCase().startsWith('<img')) {
    const doubleQuoteMatch = trimmed.match(/\bsrc\s*=\s*"([^"]+)"/i);
    if (doubleQuoteMatch && doubleQuoteMatch[1]) {
      return doubleQuoteMatch[1];
    }
    const singleQuoteMatch = trimmed.match(/\bsrc\s*=\s*'([^']+)'/i);
    if (singleQuoteMatch && singleQuoteMatch[1]) {
      return singleQuoteMatch[1];
    }
  }
  return trimmed;
}

export const RichTextBlockInput: React.FC<RichTextBlockInputProps> = ({
  label,
  value,
  format,
  onChangeValue,
  onChangeFormat,
  rows = 4,
  placeholder,
  helperText,
  allowInlinePreview = false,
}) => {
  const activeFormat: TextContentFormat = format || 'plain';
  const [subTab, setSubTab] = useState<'edit' | 'preview'>('edit');
  const [isMediaModalOpen, setIsMediaModalOpen] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastSelectionRef = useRef<{ start: number; end: number }>({
    start: value.length,
    end: value.length,
  });

  useEffect(() => {
    setSubTab('edit');
  }, [activeFormat]);

  const syncSelection = () => {
    const el = textareaRef.current;
    if (!el) return;
    lastSelectionRef.current = {
      start: el.selectionStart ?? value.length,
      end: el.selectionEnd ?? value.length,
    };
  };

  const restoreFocusAndCursor = (cursorStart: number, cursorEnd = cursorStart) => {
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(cursorStart, cursorEnd);
      lastSelectionRef.current = { start: cursorStart, end: cursorEnd };
    });
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      const el = e.currentTarget;
      const start = el.selectionStart ?? value.length;
      const end = el.selectionEnd ?? value.length;
      const nextVal = `${value.slice(0, start)}  ${value.slice(end)}`;
      onChangeValue(nextVal);
      restoreFocusAndCursor(start + 2);
    }
  };

  const insertSnippet = (
    snippet: string,
    useSavedSelection = false,
    selectRangeOffset?: { startOffset: number; endOffset: number },
  ) => {
    const el = textareaRef.current;
    const rawStart = useSavedSelection
      ? lastSelectionRef.current.start
      : el?.selectionStart ?? lastSelectionRef.current.start;
    const rawEnd = useSavedSelection
      ? lastSelectionRef.current.end
      : el?.selectionEnd ?? lastSelectionRef.current.end;

    const start = Math.max(0, Math.min(rawStart, value.length));
    const end = Math.max(start, Math.min(rawEnd, value.length));

    const nextVal = `${value.slice(0, start)}${snippet}${value.slice(end)}`;
    onChangeValue(nextVal);

    if (selectRangeOffset) {
      restoreFocusAndCursor(
        start + selectRangeOffset.startOffset,
        start + selectRangeOffset.endOffset,
      );
    } else {
      restoreFocusAndCursor(start + snippet.length);
    }
  };

  const wrapSelection = (prefix: string, suffix: string, fallbackText: string) => {
    const el = textareaRef.current;
    const start = Math.max(0, Math.min(el?.selectionStart ?? value.length, value.length));
    const end = Math.max(start, Math.min(el?.selectionEnd ?? value.length, value.length));
    const selected = value.slice(start, end) || fallbackText;
    const nextVal = `${value.slice(0, start)}${prefix}${selected}${suffix}${value.slice(end)}`;
    onChangeValue(nextVal);
    restoreFocusAndCursor(start + prefix.length, start + prefix.length + selected.length);
  };

  const prefixLine = (linePrefix: string, fallbackText: string) => {
    const el = textareaRef.current;
    const start = Math.max(0, Math.min(el?.selectionStart ?? value.length, value.length));
    const end = Math.max(start, Math.min(el?.selectionEnd ?? value.length, value.length));

    if (start !== end) {
      const lineStart = value.lastIndexOf('\n', start - 1) + 1;
      const block = value.slice(lineStart, end);
      const prefixed = block
        .split('\n')
        .map((line) => `${linePrefix}${line}`)
        .join('\n');
      const nextVal = `${value.slice(0, lineStart)}${prefixed}${value.slice(end)}`;
      onChangeValue(nextVal);
      restoreFocusAndCursor(lineStart, lineStart + prefixed.length);
      return;
    }

    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const nextLineBreak = value.indexOf('\n', start);
    const lineEnd = nextLineBreak === -1 ? value.length : nextLineBreak;
    const currentLine = value.slice(lineStart, lineEnd);

    if (!currentLine.trim()) {
      const insertion = `${linePrefix}${fallbackText}`;
      const nextVal = `${value.slice(0, lineStart)}${insertion}${value.slice(lineEnd)}`;
      onChangeValue(nextVal);
      restoreFocusAndCursor(
        lineStart + linePrefix.length,
        lineStart + linePrefix.length + fallbackText.length,
      );
    } else {
      const nextVal = `${value.slice(0, lineStart)}${linePrefix}${value.slice(lineStart)}`;
      onChangeValue(nextVal);
      restoreFocusAndCursor(start + linePrefix.length);
    }
  };

  const openMediaPicker = () => {
    syncSelection();
    setIsMediaModalOpen(true);
  };

  const handleInsertMedia = (markupOrUrl: string) => {
    if (activeFormat === 'markdown') {
      const imageUrl = extractImageSrc(markupOrUrl);
      const mdImage = `![mô tả](${imageUrl})`;
      if (subTab !== 'edit') setSubTab('edit');
      insertSnippet(mdImage, true);
      return;
    }

    if (subTab !== 'edit') setSubTab('edit');
    insertSnippet(markupOrUrl, true);
  };

  return (
    <div className="space-y-1.5">
      {/* Header Row: Label + FormatModeSwitcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-[11px] font-bold text-gray-700">{label}</label>
        <FormatModeSwitcher value={activeFormat} onChange={onChangeFormat} />
      </div>

      {/* Mode: Plain Text */}
      {activeFormat === 'plain' && (
        <div className="space-y-1">
          <textarea
            ref={textareaRef}
            rows={rows}
            value={value}
            onChange={(e) => onChangeValue(e.target.value)}
            onSelect={syncSelection}
            onKeyUp={syncSelection}
            onClick={syncSelection}
            placeholder={placeholder}
            className="w-full px-3 py-2 text-xs text-gray-900 bg-white border border-gray-300 rounded-sm focus:outline-none focus:border-[#e60049] leading-relaxed"
          />
          <p className="text-[11px] text-gray-500">
            Chế độ Plain Text: xuống dòng giữ nguyên, không xử lý ký tự đặc biệt.
            {helperText ? ` ${helperText}` : ''}
          </p>
        </div>
      )}

      {/* Mode: Markdown */}
      {activeFormat === 'markdown' && (
        <div className="border border-gray-300 rounded-sm bg-white overflow-hidden">
          {/* Sub-tabs */}
          <div className="flex items-center justify-between border-b border-gray-200 bg-gray-50 px-2">
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => setSubTab('edit')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold border-b-2 transition cursor-pointer ${
                  subTab === 'edit'
                    ? 'border-[#e60049] text-[#e60049] bg-white'
                    : 'border-transparent text-gray-600 hover:text-gray-900'
                }`}
              >
                <CodeSvgIcon className="w-3 h-3" />
                <span>Soạn thảo</span>
              </button>
              <button
                type="button"
                onClick={() => setSubTab('preview')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold border-b-2 transition cursor-pointer ${
                  subTab === 'preview'
                    ? 'border-[#e60049] text-[#e60049] bg-white'
                    : 'border-transparent text-gray-600 hover:text-gray-900'
                }`}
              >
                <EyeSvgIcon className="w-3 h-3" />
                <span>Xem trước (MD)</span>
              </button>
            </div>
            <span className="text-[10px] font-semibold text-gray-500 hidden sm:inline">
              GFM + Ngắt dòng tự động
            </span>
          </div>

          {subTab === 'edit' ? (
            <>
              {/* Compact MD Quick Toolbar */}
              <div className="flex flex-wrap items-center gap-1 px-2 py-1.5 bg-gray-50/70 border-b border-gray-200">
                <button
                  type="button"
                  onClick={() => wrapSelection('**', '**', 'chữ đậm')}
                  title="In đậm (**...**)"
                  className="px-2 py-1 text-[11px] font-extrabold text-gray-700 bg-white border border-gray-300 rounded-xs hover:border-[#e60049] hover:text-[#e60049] transition cursor-pointer"
                >
                  B
                </button>
                <button
                  type="button"
                  onClick={() => wrapSelection('*', '*', 'chữ nghiêng')}
                  title="In nghiêng (*...*)"
                  className="px-2 py-1 text-[11px] italic font-serif font-bold text-gray-700 bg-white border border-gray-300 rounded-xs hover:border-[#e60049] hover:text-[#e60049] transition cursor-pointer"
                >
                  I
                </button>
                <button
                  type="button"
                  onClick={() => prefixLine('## ', 'Tiêu đề')}
                  title="Tiêu đề (## )"
                  className="px-2 py-1 text-[11px] font-bold text-gray-700 bg-white border border-gray-300 rounded-xs hover:border-[#e60049] hover:text-[#e60049] transition cursor-pointer"
                >
                  H
                </button>
                <button
                  type="button"
                  onClick={() => prefixLine('- ', 'Mục danh sách')}
                  title="Danh sách chấm (- )"
                  className="px-2 py-1 text-[11px] font-bold text-gray-700 bg-white border border-gray-300 rounded-xs hover:border-[#e60049] hover:text-[#e60049] transition cursor-pointer"
                >
                  • List
                </button>
                <button
                  type="button"
                  onClick={() => prefixLine('1. ', 'Mục đánh số')}
                  title="Danh sách số (1. )"
                  className="px-2 py-1 text-[11px] font-bold text-gray-700 bg-white border border-gray-300 rounded-xs hover:border-[#e60049] hover:text-[#e60049] transition cursor-pointer"
                >
                  1. List
                </button>
                <button
                  type="button"
                  onClick={() => prefixLine('> ', 'Trích dẫn')}
                  title="Trích dẫn (> )"
                  className="px-2 py-1 text-[11px] font-bold text-gray-700 bg-white border border-gray-300 rounded-xs hover:border-[#e60049] hover:text-[#e60049] transition cursor-pointer"
                >
                  Quote
                </button>
                <button
                  type="button"
                  onClick={() =>
                    insertSnippet('[văn bản](/duong-dan)', false, {
                      startOffset: 1,
                      endOffset: 8,
                    })
                  }
                  title="Chèn liên kết"
                  className="px-2 py-1 text-[11px] font-bold text-gray-700 bg-white border border-gray-300 rounded-xs hover:border-[#e60049] hover:text-[#e60049] transition cursor-pointer"
                >
                  Link
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const el = textareaRef.current;
                    const start = el?.selectionStart ?? value.length;
                    const needsLeadingNewline = start > 0 && value[start - 1] !== '\n';
                    const tableMd = `${needsLeadingNewline ? '\n' : ''}| Cột 1 | Cột 2 |\n| --- | --- |\n| ... | ... |`;
                    insertSnippet(tableMd);
                  }}
                  title="Chèn bảng Markdown"
                  className="px-2 py-1 text-[11px] font-bold text-gray-700 bg-white border border-gray-300 rounded-xs hover:border-[#e60049] hover:text-[#e60049] transition cursor-pointer"
                >
                  Bảng
                </button>
                <button
                  type="button"
                  onClick={openMediaPicker}
                  title="Chèn ảnh từ Cloudflare R2"
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-white bg-[#e60049] border border-[#e60049] rounded-xs hover:bg-[#c4003e] transition cursor-pointer ml-auto"
                >
                  <ImageSvgIcon className="w-3 h-3" />
                  <span>Ảnh R2</span>
                </button>
              </div>

              <textarea
                ref={textareaRef}
                rows={rows}
                value={value}
                onChange={(e) => onChangeValue(e.target.value)}
                onKeyDown={handleTextareaKeyDown}
                onSelect={syncSelection}
                onKeyUp={syncSelection}
                onClick={syncSelection}
                onBlur={syncSelection}
                placeholder={placeholder || 'Nhập nội dung Markdown (hỗ trợ **đậm**, *nghiêng*, bảng, liên kết...)'}
                className="w-full px-3 py-2 text-xs font-mono text-gray-900 bg-white focus:outline-none leading-relaxed block"
              />
            </>
          ) : (
            <div className="p-3 bg-white min-h-[96px] text-xs text-gray-800">
              {value.trim() ? (
                <FormattedTextRenderer
                  content={value}
                  format="markdown"
                  variant={allowInlinePreview ? 'inline' : 'block'}
                />
              ) : (
                <span className="text-gray-400 italic">Chưa có nội dung để xem trước.</span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Mode: HTML */}
      {activeFormat === 'html' && (
        <div className="border border-gray-300 rounded-sm bg-white overflow-hidden">
          {/* Sub-tabs + R2 Action */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-gray-50 px-2">
            <div className="flex items-center">
              <button
                type="button"
                onClick={() => setSubTab('edit')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold border-b-2 transition cursor-pointer ${
                  subTab === 'edit'
                    ? 'border-[#e60049] text-[#e60049] bg-white'
                    : 'border-transparent text-gray-600 hover:text-gray-900'
                }`}
              >
                <CodeSvgIcon className="w-3 h-3" />
                <span>Mã HTML</span>
              </button>
              <button
                type="button"
                onClick={() => setSubTab('preview')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold border-b-2 transition cursor-pointer ${
                  subTab === 'preview'
                    ? 'border-[#e60049] text-[#e60049] bg-white'
                    : 'border-transparent text-gray-600 hover:text-gray-900'
                }`}
              >
                <EyeSvgIcon className="w-3 h-3" />
                <span>Xem trước (HTML)</span>
              </button>
            </div>

            <div className="flex items-center gap-2 py-1">
              <span className="text-[10px] font-bold px-1.5 py-0.5 bg-gray-200 text-gray-700 rounded-xs">
                Shadow DOM Isolate
              </span>
              {subTab === 'edit' && (
                <button
                  type="button"
                  onClick={openMediaPicker}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-white bg-[#e60049] border border-[#e60049] rounded-xs hover:bg-[#c4003e] transition cursor-pointer"
                >
                  <ImageSvgIcon className="w-3 h-3" />
                  <span>Chèn ảnh R2</span>
                </button>
              )}
            </div>
          </div>

          {subTab === 'edit' ? (
            <textarea
              ref={textareaRef}
              rows={rows}
              value={value}
              onChange={(e) => onChangeValue(e.target.value)}
              onKeyDown={handleTextareaKeyDown}
              onSelect={syncSelection}
              onKeyUp={syncSelection}
              onClick={syncSelection}
              onBlur={syncSelection}
              placeholder={placeholder || 'Nhập mã HTML an toàn (ví dụ: <p>Nội dung <strong>nổi bật</strong></p>)'}
              className="w-full px-3 py-2 text-xs font-mono bg-[#18181b] text-[#f4f4f5] rounded-sm focus:outline-none leading-relaxed block"
            />
          ) : (
            <div className="p-3 bg-white min-h-[96px] text-xs text-gray-800">
              {value.trim() ? (
                <IsolatedHtmlBlock
                  htmlContent={value}
                  bare={true}
                  inline={allowInlinePreview}
                />
              ) : (
                <span className="text-gray-400 italic">Chưa có mã HTML để xem trước.</span>
              )}
            </div>
          )}
        </div>
      )}

      {activeFormat !== 'plain' && helperText && (
        <p className="text-[11px] text-gray-500">{helperText}</p>
      )}

      <R2MediaPickerModal
        isOpen={isMediaModalOpen}
        onClose={() => setIsMediaModalOpen(false)}
        onInsertMedia={handleInsertMedia}
      />
    </div>
  );
};

export default RichTextBlockInput;
