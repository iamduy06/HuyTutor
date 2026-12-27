import React, { useMemo } from 'react';
import ReactMarkdown, { Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';
import { TextContentFormat } from '../../types';
import { SmartLink } from '../layout/SmartLink';
import { IsolatedHtmlBlock } from './IsolatedHtmlBlock';

export interface FormattedTextRendererProps {
  content?: string | null;
  format?: TextContentFormat; // default: 'plain'
  variant?: 'block' | 'inline'; // default: 'block'
  className?: string;
  inheritTextColor?: boolean;
  align?: 'left' | 'center';
  disableLinks?: boolean;
}

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

/**
 * Chặn các URL scheme nguy hiểm (javascript:, vbscript:, data:text/html, các scheme không nhận diện).
 * Cho phép http://, https://, mailto:, tel:, /, #, và đường dẫn tương đối.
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

export const FormattedTextRenderer: React.FC<FormattedTextRendererProps> = ({
  content,
  format = 'plain',
  variant = 'block',
  className,
  inheritTextColor = false,
  align = 'left',
  disableLinks = false,
}) => {
  const markdownComponents = useMemo<Components>(() => {
    const linkClass = inheritTextColor
      ? 'text-inherit underline hover:opacity-80 font-medium'
      : 'text-[#e60049] underline hover:opacity-80 font-medium';

    const renderLink: Components['a'] = ({ href, children }) => {
      if (disableLinks || !href) {
        return <span>{children}</span>;
      }
      return (
        <SmartLink to={href} className={linkClass}>
          {children}
        </SmartLink>
      );
    };

    const renderImage: Components['img'] = ({ src, alt }) => {
      if (!src) return null;
      return (
        <img
          src={src}
          alt={alt || ''}
          className={
            variant === 'inline'
              ? 'max-w-full h-auto rounded-sm border border-gray-200 inline-block align-middle'
              : 'max-w-full h-auto rounded-sm border border-gray-200 my-2 inline-block'
          }
          loading="lazy"
        />
      );
    };

    if (variant === 'inline') {
      const inlineSpan: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
        <span>{children}</span>
      );
      const inlineBoldHeading: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
        <strong className="font-bold">{children}</strong>
      );

      return {
        p: ({ children }) => <React.Fragment>{children}</React.Fragment>,
        h1: inlineBoldHeading,
        h2: inlineBoldHeading,
        h3: inlineBoldHeading,
        h4: inlineBoldHeading,
        h5: inlineBoldHeading,
        h6: inlineBoldHeading,
        strong: ({ children }) => (
          <strong className={cx('font-bold', inheritTextColor ? 'text-inherit' : 'text-gray-900')}>
            {children}
          </strong>
        ),
        em: ({ children }) => <em className="italic">{children}</em>,
        del: ({ children }) => <del className="line-through opacity-75">{children}</del>,
        code: ({ children }) => (
          <code className="bg-gray-100 text-[#e60049] px-1 py-0.5 rounded-xs font-mono text-[0.9em]">
            {children}
          </code>
        ),
        br: () => <br />,
        a: renderLink,
        img: renderImage,
        ul: inlineSpan,
        ol: inlineSpan,
        li: ({ children }) => <span>{children} </span>,
        blockquote: inlineSpan,
        pre: inlineSpan,
        hr: () => <span className="mx-1 opacity-50">·</span>,
        table: inlineSpan,
        thead: inlineSpan,
        tbody: inlineSpan,
        tr: ({ children }) => <span>{children} </span>,
        th: ({ children }) => <span className="font-bold">{children} </span>,
        td: ({ children }) => <span>{children} </span>,
      };
    }

    return {
      h1: ({ children }) => (
        <h1
          className={cx(
            'text-base sm:text-lg font-extrabold mt-2 first:mt-0',
            inheritTextColor ? 'text-inherit' : 'text-[#e60049]',
          )}
        >
          {children}
        </h1>
      ),
      h2: ({ children }) => (
        <h2
          className={cx(
            'text-sm sm:text-base font-extrabold mt-2 first:mt-0',
            inheritTextColor ? 'text-inherit' : 'text-[#e60049]',
          )}
        >
          {children}
        </h2>
      ),
      h3: ({ children }) => (
        <h3
          className={cx(
            'text-xs sm:text-sm font-bold mt-2 first:mt-0',
            inheritTextColor ? 'text-inherit' : 'text-gray-900',
          )}
        >
          {children}
        </h3>
      ),
      h4: ({ children }) => (
        <h4
          className={cx(
            'text-xs font-bold mt-1.5 first:mt-0',
            inheritTextColor ? 'text-inherit' : 'text-gray-900',
          )}
        >
          {children}
        </h4>
      ),
      h5: ({ children }) => (
        <h5
          className={cx(
            'text-xs font-bold mt-1.5 first:mt-0',
            inheritTextColor ? 'text-inherit' : 'text-gray-900',
          )}
        >
          {children}
        </h5>
      ),
      h6: ({ children }) => (
        <h6
          className={cx(
            'text-xs font-bold mt-1.5 first:mt-0',
            inheritTextColor ? 'text-inherit' : 'text-gray-900',
          )}
        >
          {children}
        </h6>
      ),
      p: ({ children }) => <p className="leading-relaxed">{children}</p>,
      strong: ({ children }) => (
        <strong className={cx('font-bold', inheritTextColor ? 'text-inherit' : 'text-gray-900')}>
          {children}
        </strong>
      ),
      em: ({ children }) => <em className="italic">{children}</em>,
      del: ({ children }) => <del className="line-through opacity-75">{children}</del>,
      ul: ({ children }) => <ul className="list-disc pl-5 space-y-1 text-left">{children}</ul>,
      ol: ({ children }) => <ol className="list-decimal pl-5 space-y-1 text-left">{children}</ol>,
      li: ({ children }) => <li className="leading-relaxed">{children}</li>,
      blockquote: ({ children }) => (
        <blockquote className="border-l-4 border-[#e60049] bg-pink-50/40 pl-3.5 py-2 italic text-left text-gray-700">
          {children}
        </blockquote>
      ),
      code: ({ children }) => (
        <code className="bg-gray-100 text-[#e60049] px-1 py-0.5 rounded-xs font-mono text-[0.9em]">
          {children}
        </code>
      ),
      pre: ({ children }) => (
        <pre className="bg-gray-900 text-gray-100 p-3 rounded-sm overflow-x-auto text-left font-mono text-[11px] leading-relaxed [&>code]:bg-transparent [&>code]:text-inherit [&>code]:p-0 [&>code]:rounded-none [&>code]:text-[11px]">
          {children}
        </pre>
      ),
      hr: () => <hr className="border-t border-gray-200 my-2" />,
      table: ({ children }) => (
        <div className="overflow-x-auto text-left">
          <table className="w-full border-collapse border border-gray-300 text-xs">{children}</table>
        </div>
      ),
      thead: ({ children }) => <thead className="bg-gray-100">{children}</thead>,
      th: ({ children }) => (
        <th className="border border-gray-300 px-2.5 py-1.5 font-bold text-gray-900 text-left">
          {children}
        </th>
      ),
      td: ({ children }) => (
        <td className="border border-gray-300 px-2.5 py-1.5 text-gray-700">{children}</td>
      ),
      a: renderLink,
      img: renderImage,
    };
  }, [variant, inheritTextColor, disableLinks]);

  if (content === null || content === undefined || content === '') {
    return null;
  }

  if (format === 'html') {
    return (
      <IsolatedHtmlBlock
        htmlContent={content}
        bare={true}
        inline={variant === 'inline'}
        inheritColor={inheritTextColor}
        disableLinks={disableLinks}
        className={className}
      />
    );
  }

  if (format === 'markdown') {
    if (variant === 'inline') {
      return (
        <span className={className}>
          <ReactMarkdown
            remarkPlugins={[remarkGfm, remarkBreaks]}
            urlTransform={safeUrlTransform}
            components={markdownComponents}
          >
            {content}
          </ReactMarkdown>
        </span>
      );
    }

    return (
      <div className={cx('space-y-2', align === 'center' && 'text-center', className)}>
        <ReactMarkdown
          remarkPlugins={[remarkGfm, remarkBreaks]}
          urlTransform={safeUrlTransform}
          components={markdownComponents}
        >
          {content}
        </ReactMarkdown>
      </div>
    );
  }

  // Mặc định: 'plain' (giữ nguyên 100% ký tự và xuống dòng như hiện tại)
  if (variant === 'inline') {
    return <span className={cx('whitespace-pre-line', className)}>{content}</span>;
  }

  return (
    <div className={cx('whitespace-pre-line', align === 'center' && 'text-center', className)}>
      {content}
    </div>
  );
};

export default FormattedTextRenderer;
