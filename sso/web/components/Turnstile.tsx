'use client';

import React, { useEffect, useRef, useImperativeHandle, forwardRef, useState } from 'react';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement | string,
        params: {
          sitekey: string;
          callback: (token: string) => void;
          'error-callback'?: (errorCode?: any) => void;
          'expired-callback'?: () => void;
          theme?: 'light' | 'dark' | 'auto';
          size?: 'normal' | 'compact' | 'flexible';
          action?: string;
        }
      ) => string;
      reset: (widgetId: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

export interface TurnstileRef {
  reset: () => void;
}

interface TurnstileProps {
  onSuccess: (token: string) => void;
  onError?: (error?: any) => void;
  onExpire?: () => void;
  action?: string;
  className?: string;
}

const TURNSTILE_SCRIPT_ID = 'cf-turnstile-script';
const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let sharedTurnstileLoadPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window unavailable'));
  }

  if (window.turnstile) {
    return Promise.resolve();
  }

  if (sharedTurnstileLoadPromise) {
    return sharedTurnstileLoadPromise;
  }

  sharedTurnstileLoadPromise = new Promise<void>((resolve, reject) => {
    let settled = false;
    let pollId: ReturnType<typeof setInterval> | null = null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (pollId) clearInterval(pollId);
      if (timeoutId) clearTimeout(timeoutId);
    };

    const finishSuccess = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };

    const finishError = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      sharedTurnstileLoadPromise = null;
      reject(err);
    };

    let script = document.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = TURNSTILE_SCRIPT_ID;
      script.src = TURNSTILE_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    const onLoad = () => {
      if (window.turnstile) {
        finishSuccess();
      }
    };

    const onError = (e: Event | string) => {
      finishError(e);
    };

    script.addEventListener('load', onLoad, { once: true });
    script.addEventListener('error', onError, { once: true });

    // Poll briefly in case existing script finished loading before listener attached
    pollId = setInterval(() => {
      if (window.turnstile) {
        finishSuccess();
      }
    }, 50);

    timeoutId = setTimeout(() => {
      if (window.turnstile) {
        finishSuccess();
      } else {
        finishError(new Error('Turnstile script load timeout'));
      }
    }, 10000);
  });

  return sharedTurnstileLoadPromise;
}

export const Turnstile = forwardRef<TurnstileRef, TurnstileProps>(
  ({ onSuccess, onError, onExpire, action = 'sso_auth', className = '' }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const widgetIdRef = useRef<string | null>(null);
    const [scriptLoaded, setScriptLoaded] = useState(false);
    const [loadError, setLoadError] = useState(false);

    // Lưu các callback vào ref để tránh re-render / re-mount vô tận widget khi state cha thay đổi
    const onSuccessRef = useRef(onSuccess);
    onSuccessRef.current = onSuccess;

    const onErrorRef = useRef(onError);
    onErrorRef.current = onError;

    const onExpireRef = useRef(onExpire);
    onExpireRef.current = onExpire;

    // Lấy Site Key chuẩn hóa từ biến môi trường (Next.js nạp qua next.config.js env)
    const siteKey = process.env.TURNSTILE_SITE_KEY?.trim();

    useImperativeHandle(ref, () => ({
      reset: () => {
        if (typeof window !== 'undefined' && window.turnstile && widgetIdRef.current) {
          try {
            window.turnstile.reset(widgetIdRef.current);
          } catch (e) {
            console.warn('[TURNSTILE_RESET_WARN]', e);
          }
        }
      },
    }));

    // 1. Tải script Cloudflare Turnstile an toàn khi có siteKey (tránh race khi nhiều component mount hoặc script đã tồn tại)
    useEffect(() => {
      if (typeof window === 'undefined' || !siteKey) return;

      let active = true;
      setLoadError(false);

      loadTurnstileScript()
        .then(() => {
          if (active) {
            setScriptLoaded(true);
          }
        })
        .catch((err) => {
          console.error('[TURNSTILE_SCRIPT_ERROR] Failed loading Cloudflare Turnstile script', err);
          if (active) {
            setLoadError(true);
            onErrorRef.current?.(err);
          }
        });

      return () => {
        active = false;
      };
    }, [siteKey]);

    // 2. Render Widget khi script và container đã sẵn sàng (chỉ render 1 lần, không re-mount khi gõ phím hoặc có token)
    useEffect(() => {
      if (!siteKey || !scriptLoaded || !containerRef.current || typeof window === 'undefined' || !window.turnstile) {
        return;
      }

      // Xóa widget cũ nếu đã tồn tại
      if (widgetIdRef.current) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore
        }
        widgetIdRef.current = null;
      }

      try {
        const id = window.turnstile.render(containerRef.current, {
          sitekey: siteKey,
          theme: 'light',
          size: 'normal',
          action,
          callback: (token: string) => {
            onSuccessRef.current?.(token);
          },
          'error-callback': (err?: any) => {
            console.warn('[TURNSTILE_ERROR]', err);
            onErrorRef.current?.(err);
          },
          'expired-callback': () => {
            onExpireRef.current?.();
          },
        });
        widgetIdRef.current = id;
      } catch (err) {
        console.error('[TURNSTILE_RENDER_ERROR]', err);
        setLoadError(true);
        onErrorRef.current?.(err);
      }

      return () => {
        if (typeof window !== 'undefined' && window.turnstile && widgetIdRef.current) {
          try {
            window.turnstile.remove(widgetIdRef.current);
          } catch {
            // ignore
          }
          widgetIdRef.current = null;
        }
      };
    }, [scriptLoaded, siteKey, action]);

    if (!siteKey) {
      return (
        <div
          role="alert"
          className={`my-2 p-2.5 rounded-xs bg-red-50 border border-red-200 text-xs text-red-700 text-center ${className}`}
        >
          Hệ thống xác thực bảo mật chưa được cấu hình (thiếu Turnstile Site Key). Vui lòng liên hệ quản trị viên.
        </div>
      );
    }

    if (loadError) {
      return (
        <div
          role="alert"
          className={`my-2 p-2.5 rounded-xs bg-red-50 border border-red-200 text-xs text-red-700 text-center ${className}`}
        >
          Không thể tải tiện ích xác thực bảo mật. Vui lòng tải lại trang hoặc kiểm tra trình chặn quảng cáo.
        </div>
      );
    }

    return (
      <div className={`flex justify-center my-2 min-h-[65px] ${className}`}>
        <div ref={containerRef} />
      </div>
    );
  }
);

Turnstile.displayName = 'Turnstile';
