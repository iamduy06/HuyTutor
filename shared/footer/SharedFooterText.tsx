import { Fragment, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import type { SharedFooterFormattedTextProps } from './types';
import { resolveFooterHref, safeUrlTransform } from './utils';

export interface SharedFooterTextProps extends SharedFooterFormattedTextProps {
  baseUrl?: string;
}

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

function buildBareResetCss(inline: boolean, inheritColor: boolean): string {
  return `
<style>
  :host {
    display: ${inline ? 'inline' : 'block'};
    font-family: inherit;
    font-size: inherit;
    line-height: inherit;
    color: inherit;
  }
  *, *::before, *::after {
    box-sizing: border-box;
  }
  img, video, iframe {
    max-width: 100%;
    height: auto;
    ${inline ? 'display: inline-block; vertical-align: middle;' : 'display: block;'}
  }
  .ht-bare-root > :first-child {
    margin-top: 0;
  }
  .ht-bare-root > :last-child {
    margin-bottom: 0;
  }
  .ht-bare-root p {
    margin: 0 0 0.5em 0;
  }
  .ht-bare-root ul, .ht-bare-root ol {
    margin: 0.35em 0;
    padding-left: 1.25em;
  }
  .ht-bare-root h1, .ht-bare-root h2, .ht-bare-root h3, .ht-bare-root h4 {
    margin: 0.5em 0 0.25em 0;
    font-weight: 700;
  }
  .ht-bare-root blockquote {
    margin: 0.5em 0;
    padding-left: 0.75em;
    border-left: 3px solid #e60049;
  }
  .ht-bare-root table {
    border-collapse: collapse;
    width: 100%;
  }
  .ht-bare-root th, .ht-bare-root td {
    border: 1px solid #d1d5db;
    padding: 0.35em 0.5em;
  }
  ${inline ? '.ht-bare-root, .ht-bare-root p, .ht-bare-root div { display: inline; margin: 0; }' : ''}
  a {
    color: ${inheritColor ? 'inherit' : '#e60049'};
    text-decoration: underline;
  }
</style>
`;
}

const SAFE_DATA_IMAGE_REGEX = /^data:image\/(?:png|jpeg|gif|webp)(?:;[a-z0-9=+.-]+)*,/i;

function stripTagBlockFallback(html: string, tagName: string): string {
  const pairRegex = new RegExp(`<${tagName}\\b[^>]*>[\\s\\S]*?<\\/${tagName}>`, 'gi');
  let prev = html;
  let next = html.replace(pairRegex, '');
  while (next !== prev) {
    prev = next;
    next = next.replace(pairRegex, '');
  }
  return next.replace(new RegExp(`<\\/?${tagName}\\b[^>]*>`, 'gi'), '');
}

function sanitizeHtmlContent(rawHtml: string, disableLinks = false): string {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    let fallbackHtml = rawHtml;
    for (const tag of [
      'script',
      'template',
      'style',
      'form',
      'svg',
      'math',
      'object',
      'embed',
      'applet',
      'base',
      'meta',
    ]) {
      fallbackHtml = stripTagBlockFallback(fallbackHtml, tag);
    }
    fallbackHtml = fallbackHtml
      .replace(/<iframe\b[^>]*\bsrcdoc\b[^>]*>[\s\S]*?<\/iframe>/gi, '')
      .replace(/\bsrcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\bon\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(
        /\b(?:href|src|xlink:href|action|formaction|poster|data)\s*=\s*(?:"\s*(?:javascript|vbscript):[^"]*"|'\s*(?:javascript|vbscript):[^']*'|(?:javascript|vbscript):[^\s>]*)/gi,
        ''
      )
      .replace(
        /\b(?:href|xlink:href|action|formaction|poster|data)\s*=\s*(?:"\s*data:[^"]*"|'\s*data:[^']*'|data:[^\s>]*)/gi,
        ''
      )
      .replace(
        /\bsrc\s*=\s*(?:"\s*data:(?!image\/(?:png|jpeg|gif|webp)(?:;|,))[^"]*"|'\s*data:(?!image\/(?:png|jpeg|gif|webp)(?:;|,))[^']*'|data:(?!image\/(?:png|jpeg|gif|webp)(?:;|,))[^\s>]*)/gi,
        ''
      );

    if (disableLinks) {
      fallbackHtml = fallbackHtml
        .replace(/<a\b[^>]*>/gi, '<span>')
        .replace(/<\/a>/gi, '</span>')
        .replace(/<button\b[^>]*>/gi, '<span>')
        .replace(/<\/button>/gi, '</span>');
    }

    return fallbackHtml;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');

  const dangerousTags = [
    'script',
    'template',
    'style',
    'form',
    'svg',
    'math',
    'object',
    'embed',
    'applet',
    'base',
    'meta',
  ];
  for (const tag of dangerousTags) {
    doc.querySelectorAll(tag).forEach((el) => el.remove());
  }

  doc.querySelectorAll('iframe').forEach((iframe) => {
    if (iframe.hasAttribute('srcdoc')) {
      iframe.removeAttribute('srcdoc');
    }
    const src = iframe.getAttribute('src');
    if (src) {
      const cleanSrc = src.replace(/[\x00-\x20\s]+/g, '').toLowerCase();
      if (
        cleanSrc.startsWith('javascript:') ||
        cleanSrc.startsWith('data:') ||
        cleanSrc.startsWith('vbscript:')
      ) {
        iframe.removeAttribute('src');
        iframe.remove();
        return;
      }
    }
    if (!iframe.getAttribute('src') || !iframe.getAttribute('src')?.trim()) {
      iframe.remove();
    }
  });

  doc.querySelectorAll('*').forEach((el) => {
    const attrNames = el.getAttributeNames();
    for (const attr of attrNames) {
      const lowerAttr = attr.toLowerCase();

      if (/^on/i.test(attr)) {
        el.removeAttribute(attr);
        continue;
      }

      if (lowerAttr === 'srcdoc') {
        el.removeAttribute(attr);
        continue;
      }

      const val = el.getAttribute(attr);
      if (val) {
        const cleanVal = val.replace(/[\x00-\x20\s]+/g, '').toLowerCase();
        if (
          cleanVal.startsWith('javascript:') ||
          cleanVal.startsWith('vbscript:')
        ) {
          el.removeAttribute(attr);
          continue;
        }

        if (cleanVal.startsWith('data:')) {
          const isSafeRasterImgSrc =
            lowerAttr === 'src' &&
            el.tagName.toLowerCase() === 'img' &&
            SAFE_DATA_IMAGE_REGEX.test(cleanVal);
          if (!isSafeRasterImgSrc) {
            el.removeAttribute(attr);
          }
        }
      }
    }
  });

  if (disableLinks) {
    const interactiveElements = Array.from(doc.querySelectorAll('a, button'));
    for (const el of interactiveElements) {
      const span = doc.createElement('span');
      const classAttr = el.getAttribute('class');
      const styleAttr = el.getAttribute('style');
      if (classAttr) span.setAttribute('class', classAttr);
      if (styleAttr) span.setAttribute('style', styleAttr);
      while (el.firstChild) {
        span.appendChild(el.firstChild);
      }
      el.replaceWith(span);
    }
  }

  return `${doc.head.innerHTML}${doc.body.innerHTML}`;
}

interface ShadowHtmlBlockProps {
  htmlContent: string;
  inline: boolean;
  inheritColor: boolean;
  disableLinks: boolean;
  className?: string;
}

function ShadowHtmlBlock({
  htmlContent,
  inline,
  inheritColor,
  disableLinks,
  className,
}: ShadowHtmlBlockProps) {
  const hostRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let shadow = host.shadowRoot;
    if (!shadow) {
      try {
        shadow = host.attachShadow({ mode: 'open' });
      } catch {
        shadow = host.shadowRoot;
      }
    }
    if (!shadow) return;

    if (!htmlContent.trim()) {
      shadow.innerHTML = '';
      return;
    }

    try {
      const sanitized = sanitizeHtmlContent(htmlContent, disableLinks);
      const bareCss = buildBareResetCss(inline, inheritColor);
      const rootTag = inline ? 'span' : 'div';
      shadow.innerHTML = `${bareCss}<${rootTag} class="ht-bare-root">${sanitized}</${rootTag}>`;
    } catch {
      shadow.innerHTML = '';
    }
  }, [htmlContent, inline, inheritColor, disableLinks]);

  const bareClasses = cx(
    'isolated-html-block',
    inline ? 'inline' : 'w-full',
    className
  );

  if (inline) {
    return (
      <span
        ref={(el) => {
          hostRef.current = el;
        }}
        className={bareClasses}
      />
    );
  }

  return (
    <div
      ref={(el) => {
        hostRef.current = el;
      }}
      className={bareClasses}
    />
  );
}

interface InlineMarkdownOptions {
  baseUrl?: string;
  inheritTextColor: boolean;
  disableLinks: boolean;
}

const INLINE_TOKEN_REGEX =
  /(\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|__([^_]+)__|~~([^~]+)~~|`([^`]+)`|\*([^*\n]+)\*|_([^_\n]+)_)/;

function renderInlineMarkdown(
  text: string,
  options: InlineMarkdownOptions,
  keyPrefix: string
): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let tokenIdx = 0;

  const tokenRegex = new RegExp(INLINE_TOKEN_REGEX.source, 'g');
  let match = tokenRegex.exec(text);

  while (match !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const key = `${keyPrefix}-${tokenIdx++}`;
    const [
      ,
      ,
      linkLabel,
      linkRawUrl,
      boldStar,
      boldUnder,
      strikeText,
      codeText,
      italicStar,
      italicUnder,
    ] = match;

    if (linkLabel !== undefined && linkRawUrl !== undefined) {
      const safeUrl = safeUrlTransform(linkRawUrl);
      const renderedLabel = renderInlineMarkdown(linkLabel, options, `${key}-l`);
      if (options.disableLinks || !safeUrl) {
        nodes.push(<span key={key}>{renderedLabel}</span>);
      } else {
        const { href, external } = resolveFooterHref(safeUrl, options.baseUrl);
        const linkClass = options.inheritTextColor
          ? 'text-inherit underline hover:opacity-80 font-medium'
          : 'text-[#e60049] underline hover:opacity-80 font-medium';
        if (href === '#') {
          nodes.push(
            <a
              key={key}
              href="#"
              onClick={(e) => e.preventDefault()}
              className={linkClass}
            >
              {renderedLabel}
            </a>
          );
        } else {
          nodes.push(
            <a
              key={key}
              href={href}
              target={external ? '_blank' : undefined}
              rel={external ? 'noopener noreferrer' : undefined}
              className={linkClass}
            >
              {renderedLabel}
            </a>
          );
        }
      }
    } else if (boldStar !== undefined || boldUnder !== undefined) {
      const inner = boldStar ?? boldUnder;
      nodes.push(
        <strong
          key={key}
          className={cx(
            'font-bold',
            options.inheritTextColor ? 'text-inherit' : 'text-gray-900'
          )}
        >
          {renderInlineMarkdown(inner, options, `${key}-b`)}
        </strong>
      );
    } else if (strikeText !== undefined) {
      nodes.push(
        <del key={key} className="line-through opacity-75">
          {renderInlineMarkdown(strikeText, options, `${key}-s`)}
        </del>
      );
    } else if (codeText !== undefined) {
      nodes.push(
        <code
          key={key}
          className="bg-gray-100 text-[#e60049] px-1 py-0.5 rounded-sm font-mono text-[0.9em]"
        >
          {codeText}
        </code>
      );
    } else if (italicStar !== undefined || italicUnder !== undefined) {
      const inner = italicStar ?? italicUnder;
      nodes.push(
        <em key={key} className="italic">
          {renderInlineMarkdown(inner, options, `${key}-i`)}
        </em>
      );
    }

    lastIndex = match.index + match[0].length;
    match = tokenRegex.exec(text);
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function renderLinesWithBreaks(
  lines: string[],
  options: InlineMarkdownOptions,
  keyPrefix: string
): ReactNode[] {
  const result: ReactNode[] = [];
  lines.forEach((line, idx) => {
    if (idx > 0) {
      result.push(<br key={`${keyPrefix}-br-${idx}`} />);
    }
    result.push(
      <Fragment key={`${keyPrefix}-ln-${idx}`}>
        {renderInlineMarkdown(line, options, `${keyPrefix}-${idx}`)}
      </Fragment>
    );
  });
  return result;
}

function renderBlockMarkdown(
  content: string,
  options: InlineMarkdownOptions
): ReactNode[] {
  const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.split('\n');
  const blocks: ReactNode[] = [];

  let i = 0;
  let blockIdx = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
      blocks.push(
        <hr key={`hr-${blockIdx++}`} className="border-t border-gray-200 my-2" />
      );
      i++;
      continue;
    }

    // Heading (# .. ######)
    const headingMatch = /^(#{1,6})\s+(.*)$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      const key = `h-${blockIdx++}`;
      const children = renderInlineMarkdown(text, options, key);
      if (level === 1) {
        blocks.push(
          <h1
            key={key}
            className={cx(
              'text-base sm:text-lg font-extrabold mt-2 first:mt-0',
              options.inheritTextColor ? 'text-inherit' : 'text-[#e60049]'
            )}
          >
            {children}
          </h1>
        );
      } else if (level === 2) {
        blocks.push(
          <h2
            key={key}
            className={cx(
              'text-sm sm:text-base font-extrabold mt-2 first:mt-0',
              options.inheritTextColor ? 'text-inherit' : 'text-[#e60049]'
            )}
          >
            {children}
          </h2>
        );
      } else if (level === 3) {
        blocks.push(
          <h3
            key={key}
            className={cx(
              'text-xs sm:text-sm font-bold mt-2 first:mt-0',
              options.inheritTextColor ? 'text-inherit' : 'text-gray-900'
            )}
          >
            {children}
          </h3>
        );
      } else {
        blocks.push(
          <h4
            key={key}
            className={cx(
              'text-xs font-bold mt-1.5 first:mt-0',
              options.inheritTextColor ? 'text-inherit' : 'text-gray-900'
            )}
          >
            {children}
          </h4>
        );
      }
      i++;
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      const key = `bq-${blockIdx++}`;
      blocks.push(
        <blockquote
          key={key}
          className="border-l-4 border-[#e60049] bg-pink-50/40 pl-3.5 py-2 italic text-left text-gray-700"
        >
          {renderLinesWithBreaks(quoteLines, options, key)}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^\s*[-*+]\s+/.test(line)) {
      const listItems: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        listItems.push(lines[i].replace(/^\s*[-*+]\s+/, ''));
        i++;
      }
      const key = `ul-${blockIdx++}`;
      blocks.push(
        <ul key={key} className="list-disc pl-5 space-y-1 text-left">
          {listItems.map((itemText, liIdx) => (
            <li key={`${key}-${liIdx}`} className="leading-relaxed">
              {renderInlineMarkdown(itemText, options, `${key}-${liIdx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const listItems: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        listItems.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      const key = `ol-${blockIdx++}`;
      blocks.push(
        <ol key={key} className="list-decimal pl-5 space-y-1 text-left">
          {listItems.map((itemText, liIdx) => (
            <li key={`${key}-${liIdx}`} className="leading-relaxed">
              {renderInlineMarkdown(itemText, options, `${key}-${liIdx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (consecutive plain lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(lines[i]) &&
      !/^(#{1,6})\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    const key = `p-${blockIdx++}`;
    blocks.push(
      <p key={key} className="leading-relaxed">
        {renderLinesWithBreaks(paraLines, options, key)}
      </p>
    );
  }

  return blocks;
}

export function SharedFooterText({
  content,
  format = 'plain',
  variant = 'block',
  className,
  inheritTextColor = false,
  disableLinks = false,
  baseUrl = '',
}: SharedFooterTextProps) {
  if (content === null || content === undefined || content === '') {
    return null;
  }

  if (format === 'html') {
    return (
      <ShadowHtmlBlock
        htmlContent={content}
        inline={variant === 'inline'}
        inheritColor={inheritTextColor}
        disableLinks={disableLinks}
        className={className}
      />
    );
  }

  if (format === 'markdown') {
    const options: InlineMarkdownOptions = {
      baseUrl,
      inheritTextColor,
      disableLinks,
    };

    if (variant === 'inline') {
      const normalizedLines = content
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .split('\n')
        .map((line) => line.replace(/^#{1,6}\s+/, ''));
      return (
        <span className={className}>
          {renderLinesWithBreaks(normalizedLines, options, 'im')}
        </span>
      );
    }

    return (
      <div className={cx('space-y-2', className)}>
        {renderBlockMarkdown(content, options)}
      </div>
    );
  }

  if (variant === 'inline') {
    return (
      <span className={cx('whitespace-pre-line', className)}>{content}</span>
    );
  }

  return <div className={cx('whitespace-pre-line', className)}>{content}</div>;
}
