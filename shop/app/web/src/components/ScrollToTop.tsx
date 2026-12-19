import React, { useEffect, useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';

export function scrollWindowToTopInstant(): void {
  if (typeof window === 'undefined') return;
  window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  if (document.documentElement) document.documentElement.scrollTop = 0;
  if (document.body) document.body.scrollTop = 0;
}

export const ScrollToTop: React.FC = () => {
  const { pathname, search, hash, key } = useLocation();

  useEffect(() => {
    if (typeof window === 'undefined' || !('scrollRestoration' in window.history)) {
      return;
    }
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => {
      window.history.scrollRestoration = previousRestoration;
    };
  }, []);

  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;

    let rafId: number | null = null;

    if (hash && hash.length > 1) {
      const rawId = hash.slice(1);
      let decodedId = rawId;
      try {
        decodedId = decodeURIComponent(rawId);
      } catch {
        decodedId = rawId;
      }

      const targetEl = document.getElementById(decodedId);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }

      rafId = window.requestAnimationFrame(() => {
        const deferredTarget = document.getElementById(decodedId);
        if (deferredTarget) {
          deferredTarget.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
          scrollWindowToTopInstant();
        }
      });

      return () => {
        if (rafId !== null) window.cancelAnimationFrame(rafId);
      };
    }

    scrollWindowToTopInstant();
    rafId = window.requestAnimationFrame(() => {
      scrollWindowToTopInstant();
    });

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [pathname, search, hash, key]);

  return null;
};
