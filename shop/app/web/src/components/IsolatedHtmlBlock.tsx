import React, { useEffect, useRef } from 'react';

export interface IsolatedHtmlBlockProps {
  htmlContent?: string;
  containerMode?: 'boxed' | 'full_width';
  noPadding?: boolean;
  bare?: boolean;
  inline?: boolean;
  inheritColor?: boolean;
  disableLinks?: boolean;
  className?: string;
}

const BASE_RESET_CSS = `
<style>
  :host {
    display: block;
    font-family: inherit;
    line-height: 1.5;
    color: inherit;
  }
  *, *::before, *::after {
    box-sizing: border-box;
  }
  img, video, iframe {
    max-width: 100%;
    height: auto;
    display: block;
  }
  a {
    color: #e60049;
    text-decoration: underline;
  }
  table {
    border-collapse: collapse;
    width: 100%;
  }
</style>
`;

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

/**
 * Khử mã độc XSS an toàn bằng DOMParser phía Client:
 * 1. Loại bỏ toàn bộ thẻ <script>, <object>, <embed>, <applet>, <base>, <meta>
 * 2. Làm sạch thẻ <iframe>: gỡ bỏ hoàn toàn 'srcdoc' và chặn scheme javascript:/data:/vbscript:
 * 3. Gỡ bỏ mọi inline event handlers (thuộc tính bắt đầu bằng 'on') và thuộc tính 'srcdoc'
 * 4. Gỡ bỏ các liên kết có scheme 'javascript:', 'data:text/html', 'vbscript:'
 * 5. Khi disableLinks = true: chuyển <a> và <button> thành <span> an toàn (chỉ giữ class/style)
 * 6. Bảo toàn thẻ <style> nội bộ (từ doc.head) và các thẻ HTML an toàn
 */
function sanitizeHtmlContent(rawHtml: string, disableLinks = false): string {
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    let fallbackHtml = rawHtml
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<iframe\b[^>]*\bsrcdoc\b[^>]*>.*?<\/iframe>/gi, '')
      .replace(/\bsrcdoc\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\bon\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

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

  // 1. Loại bỏ các thẻ thực thi mã nguồn nguy hiểm & can thiệp cấu trúc trang
  const dangerousTags = ['script', 'object', 'embed', 'applet', 'base', 'meta'];
  for (const tag of dangerousTags) {
    const elements = doc.querySelectorAll(tag);
    elements.forEach((el) => el.remove());
  }

  // 2. Kiểm tra và làm sạch riêng thẻ <iframe> (triệt tiêu lỗ hổng srcdoc & scheme nguy hiểm)
  const iframes = doc.querySelectorAll('iframe');
  iframes.forEach((iframe) => {
    // Gỡ bỏ srcdoc tuyệt đối trên mọi iframe
    if (iframe.hasAttribute('srcdoc')) {
      iframe.removeAttribute('srcdoc');
    }
    const src = iframe.getAttribute('src');
    if (src) {
      const cleanSrc = src.replace(/[\x00-\x20\s]+/g, '').toLowerCase();
      if (cleanSrc.startsWith('javascript:') || cleanSrc.startsWith('data:') || cleanSrc.startsWith('vbscript:')) {
        iframe.removeAttribute('src');
        iframe.remove(); // Xóa bỏ hoàn toàn iframe độc hại
        return;
      }
    }
    // Nếu iframe không còn src hợp lệ, xóa bỏ để tránh tạo khung trắng rác
    if (!iframe.getAttribute('src') || !iframe.getAttribute('src')?.trim()) {
      iframe.remove();
    }
  });

  // 3. Gỡ bỏ inline event handlers, srcdoc & javascript:/data:text/html URLs trên mọi phần tử
  const allElements = doc.querySelectorAll('*');
  allElements.forEach((el) => {
    const attrNames = el.getAttributeNames();
    for (const attr of attrNames) {
      const lowerAttr = attr.toLowerCase();

      // Chặn inline event handlers (onload, onerror, onclick...)
      if (/^on/i.test(attr)) {
        el.removeAttribute(attr);
        continue;
      }

      // Chặn thuộc tính srcdoc trên mọi element
      if (lowerAttr === 'srcdoc') {
        el.removeAttribute(attr);
        continue;
      }

      // Kiểm tra scheme URL sau khi đã chuẩn hóa loại bỏ khoảng trắng & ký tự điều khiển
      const val = el.getAttribute(attr);
      if (val) {
        const cleanVal = val.replace(/[\x00-\x20\s]+/g, '').toLowerCase();
        if (
          cleanVal.startsWith('javascript:') ||
          cleanVal.startsWith('data:text/html') ||
          cleanVal.startsWith('vbscript:')
        ) {
          el.removeAttribute(attr);
        }
      }
    }
  });

  // 4. Khi nhúng trong thẻ <a> hoặc <button> cha, chuyển các thẻ tương tác lồng nhau thành <span> an toàn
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

  // Nối nội dung <style> từ doc.head và markup từ doc.body
  return `${doc.head.innerHTML}${doc.body.innerHTML}`;
}

export const IsolatedHtmlBlock: React.FC<IsolatedHtmlBlockProps> = ({
  htmlContent,
  containerMode = 'full_width',
  noPadding = false,
  bare = false,
  inline = false,
  inheritColor = false,
  disableLinks = false,
  className = '',
}) => {
  const hostRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!hostRef.current) return;

    let shadow = hostRef.current.shadowRoot;
    if (!shadow) {
      try {
        shadow = hostRef.current.attachShadow({ mode: 'open' });
      } catch (err) {
        console.warn('[IsolatedHtmlBlock] Shadow DOM attach warning:', err);
        shadow = hostRef.current.shadowRoot;
      }
    }

    if (!shadow) return;

    if (!htmlContent || !htmlContent.trim()) {
      shadow.innerHTML = '';
      return;
    }

    try {
      const sanitized = sanitizeHtmlContent(htmlContent, disableLinks);
      if (bare) {
        const bareCss = buildBareResetCss(inline, inheritColor);
        const rootTag = inline ? 'span' : 'div';
        shadow.innerHTML = `${bareCss}<${rootTag} class="ht-bare-root">${sanitized}</${rootTag}>`;
      } else {
        shadow.innerHTML = `${BASE_RESET_CSS}${sanitized}`;
      }
    } catch (err) {
      console.error('[IsolatedHtmlBlock] Sanitization or render error:', err);
      shadow.innerHTML = `
        <div style="padding: 12px; font-size: 13px; color: #b91c1c; background-color: #fef2f2; border: 1px solid #fecaca; border-radius: 2px;">
          Không thể hiển thị khối HTML tùy biến do lỗi định dạng mã nguồn.
        </div>
      `;
    }
  }, [htmlContent, bare, inline, inheritColor, disableLinks]);

  // Nếu rỗng, không chiếm diện tích trên trang
  if (!htmlContent || !htmlContent.trim()) {
    return null;
  }

  if (bare) {
    const bareClasses = [
      'isolated-html-block',
      inline ? 'inline' : 'w-full',
      className,
    ]
      .filter(Boolean)
      .join(' ');

    if (inline) {
      return (
        <span
          ref={hostRef as React.RefObject<HTMLSpanElement>}
          className={bareClasses}
        />
      );
    }

    return (
      <div
        ref={hostRef as React.RefObject<HTMLDivElement>}
        className={bareClasses}
      />
    );
  }

  const containerClasses = [
    containerMode === 'boxed' ? 'max-w-[1360px] mx-auto px-4' : 'w-full',
    noPadding ? 'py-0' : containerMode === 'boxed' ? 'py-6' : 'py-6 px-4',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      ref={hostRef as React.RefObject<HTMLDivElement>}
      className={`isolated-html-block ${containerClasses}`}
    />
  );
};

export default IsolatedHtmlBlock;
