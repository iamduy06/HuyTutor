import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { apiClient, SESSION_STORAGE_KEY } from '../api/client';
import { UserProfile, UserLibraryItem, UiFormatCode } from '../types';

export type AuthModalTab = 'login' | 'register' | 'forgot';

interface AuthContextValue {
  user: UserProfile | null;
  sessionToken: string | null;
  isLoading: boolean;
  isAdmin: boolean;
  isAuthModalOpen: boolean;
  authModalTab: AuthModalTab;
  openAuthModal: (tab?: AuthModalTab) => void;
  closeAuthModal: () => void;
  login: (email: string, password: string) => Promise<UserProfile>;
  register: (payload: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    customerGroup?: 'Giáo viên' | 'Học sinh' | 'Phụ huynh' | 'Khác';
    schoolOrOrg?: string;
  }) => Promise<UserProfile>;
  logout: () => Promise<void>;
  logoutAllDevices: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUserState: (user: UserProfile | null) => void;
  userLibrary: UserLibraryItem[];
  isLibraryLoaded: boolean;
  refreshLibrary: () => Promise<void>;
  isItemInLibrary: (slugOrId: string, formatCode: UiFormatCode) => boolean;
}

function isSameUserProfile(a: UserProfile | null, b: UserProfile | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.email === b.email &&
    a.fullName === b.fullName &&
    a.phone === b.phone &&
    a.role === b.role &&
    a.customerGroup === b.customerGroup &&
    a.schoolOrOrg === b.schoolOrOrg &&
    a.defaultTaxCccd === b.defaultTaxCccd &&
    a.defaultInvoiceAddress === b.defaultInvoiceAddress &&
    a.isActive === b.isActive &&
    a.lastLoginAt === b.lastLoginAt &&
    a.createdAt === b.createdAt
  );
}

function deriveCookieDomainsFromHost(hostname: string): string[] {
  const cleanHost = (hostname || '').trim().toLowerCase();
  const candidates = new Set<string>(['']);
  if (!cleanHost) return Array.from(candidates);
  candidates.add(cleanHost);
  const isIpOrLocal =
    cleanHost === 'localhost' ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(cleanHost) ||
    cleanHost.includes(':');
  if (!isIpOrLocal) {
    candidates.add(`.${cleanHost}`);
    const parts = cleanHost.split('.').filter(Boolean);
    for (let i = 1; i <= parts.length - 2; i++) {
      const parent = parts.slice(i).join('.');
      candidates.add(parent);
      candidates.add(`.${parent}`);
    }
  }
  return Array.from(candidates);
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function getSsoUrl(): string {
  const envUrl = import.meta.env.SSO_URL;
  if (envUrl) {
    return (envUrl as string).replace(/\/+$/, '');
  }
  return '';
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(() =>
    typeof window !== 'undefined' ? localStorage.getItem(SESSION_STORAGE_KEY) : null
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>('login');
  const [userLibrary, setUserLibrary] = useState<UserLibraryItem[]>([]);
  const [isLibraryLoaded, setIsLibraryLoaded] = useState<boolean>(false);
  const inFlightRefreshRef = useRef<Promise<void> | null>(null);
  const lastRefreshCompletedRef = useRef<number>(0);

  const refreshLibrary = async () => {
    try {
      const res = await apiClient.getUserLibrary();
      if (res && Array.isArray(res.items)) {
        setUserLibrary(res.items);
      }
    } catch {
      setUserLibrary([]);
    } finally {
      setIsLibraryLoaded(true);
    }
  };

  const isItemInLibrary = (slugOrId: string, formatCode: UiFormatCode): boolean => {
    if (!userLibrary || userLibrary.length === 0) return false;
    const clean = String(slugOrId || '').toLowerCase().trim();
    return userLibrary.some(
      (it) =>
        ((it.product_slug || (it as any).productSlug || '').toLowerCase().trim() === clean || it.id === clean) &&
        ((it.format_code || (it as any).formatCode) === formatCode)
    );
  };

  useEffect(() => {
    if (user?.id) {
      setIsLibraryLoaded(false);
      refreshLibrary();
    } else {
      setUserLibrary([]);
      setIsLibraryLoaded(true);
    }
  }, [user?.id]);

  const refreshUser = async () => {
    if (inFlightRefreshRef.current) {
      return inFlightRefreshRef.current;
    }

    const run = (async () => {
      // 0. Extract sso_token or token from URL if redirected from SSO login
      if (typeof window !== 'undefined') {
        try {
          const urlParams = new URLSearchParams(window.location.search);
          const urlToken = urlParams.get('sso_token') || urlParams.get('token');
          if (urlToken) {
            localStorage.setItem(SESSION_STORAGE_KEY, urlToken);
            setSessionToken(urlToken);
            urlParams.delete('sso_token');
            urlParams.delete('token');
            const newSearch = urlParams.toString();
            const newUrl = window.location.pathname + (newSearch ? `?${newSearch}` : '') + window.location.hash;
            window.history.replaceState({}, '', newUrl);
          }
        } catch {
          // ignore url parsing issues
        }
      }

      // 1. First check if logged in via SSO Master Cookie
      const ssoBase = getSsoUrl();
      if (typeof window !== 'undefined' && ssoBase) {
        try {
          const ssoRes = await fetch(`${ssoBase}/api/auth/me`, {
            credentials: 'include',
          });
          if (ssoRes.ok) {
            const ssoData = await ssoRes.json();
            if (ssoData.success && ssoData.user) {
              if (ssoData.token) {
                localStorage.setItem(SESSION_STORAGE_KEY, ssoData.token);
                setSessionToken(ssoData.token);
              }
              const nextUser: UserProfile = {
                id: ssoData.user.id,
                email: ssoData.user.email,
                fullName: ssoData.user.full_name ? ssoData.user.full_name : '',
                phone: ssoData.user.phone ? ssoData.user.phone : '',
                role: String(ssoData.user.role || '').toLowerCase() === 'admin' ? 'admin' : 'user',
                customerGroup: ssoData.user.customer_group ? ssoData.user.customer_group : 'Học sinh',
                schoolOrOrg: ssoData.user.school_or_org ? ssoData.user.school_or_org : '',
                defaultTaxCccd: ssoData.user.default_tax_cccd ? ssoData.user.default_tax_cccd : '',
                defaultInvoiceAddress: ssoData.user.default_invoice_address ? ssoData.user.default_invoice_address : '',
                isActive: ssoData.user.is_active,
                lastLoginAt: ssoData.user.last_login_at,
                createdAt: ssoData.user.created_at,
              };
              setUser((prev) => (isSameUserProfile(prev, nextUser) ? prev : nextUser));
              setIsLoading(false);
              return;
            }
          } else if (ssoRes.status === 401 || ssoRes.status === 403) {
            // Phiên SSO đã bị thu hồi hoặc đã đăng xuất từ Flashcard/SSO portal
            if (typeof window !== 'undefined') {
              localStorage.removeItem(SESSION_STORAGE_KEY);
            }
            setUser(null);
            setSessionToken(null);
            setIsLoading(false);
            return;
          }
        } catch {
          // Fallback to local storage / shop api if SSO check fails (e.g. offline)
        }
      }

      try {
        const res = await apiClient.getCurrentUser();
        if (res && res.user) {
          const nextUser: UserProfile = {
            ...res.user,
            role: String(res.user.role || '').toLowerCase() === 'admin' ? 'admin' : 'user',
          };
          setUser((prev) => (isSameUserProfile(prev, nextUser) ? prev : nextUser));
          const saved = typeof window !== 'undefined' ? localStorage.getItem(SESSION_STORAGE_KEY) : null;
          if (saved) setSessionToken(saved);
          setIsLoading(false);
          return;
        }
      } catch {
        // User is not logged in via cookie or token
      }

      if (typeof window !== 'undefined') {
        localStorage.removeItem(SESSION_STORAGE_KEY);
      }
      setUser(null);
      setSessionToken(null);
      setIsLoading(false);
    })();

    inFlightRefreshRef.current = run;
    try {
      await run;
    } finally {
      inFlightRefreshRef.current = null;
      lastRefreshCompletedRef.current = Date.now();
    }
  };

  useEffect(() => {
    refreshUser();

    // Tự động kiểm tra và đồng bộ trạng thái đăng xuất khi chuyển tab về Shop
    const handleSyncOnTabFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        if (Date.now() - lastRefreshCompletedRef.current < 2000) return;
        refreshUser();
      }
    };

    window.addEventListener('focus', handleSyncOnTabFocus);
    document.addEventListener('visibilitychange', handleSyncOnTabFocus);

    return () => {
      window.removeEventListener('focus', handleSyncOnTabFocus);
      document.removeEventListener('visibilitychange', handleSyncOnTabFocus);
    };
  }, []);

  const openAuthModal = (tab: AuthModalTab = 'login') => {
    const ssoBase = getSsoUrl();
    if (typeof window !== 'undefined' && ssoBase) {
      const path = tab === 'register' ? '/register' : tab === 'forgot' ? '/forgot-password' : '/login';
      const ssoUrl = `${ssoBase}${path}?app=shop&redirect=${encodeURIComponent(window.location.href)}`;
      window.location.href = ssoUrl;
      return;
    }
    setAuthModalTab(tab);
    setIsAuthModalOpen(true);
  };

  const closeAuthModal = () => {
    setIsAuthModalOpen(false);
  };

  const login = async (email: string, password: string): Promise<UserProfile> => {
    const res = await apiClient.login(email, password);
    localStorage.setItem(SESSION_STORAGE_KEY, res.token);
    setSessionToken(res.token);
    setUser(res.user);
    setIsAuthModalOpen(false);
    return res.user;
  };

  const register = async (payload: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    customerGroup?: 'Giáo viên' | 'Học sinh' | 'Phụ huynh' | 'Khác';
    schoolOrOrg?: string;
  }): Promise<UserProfile> => {
    const res = await apiClient.register(payload);
    localStorage.setItem(SESSION_STORAGE_KEY, res.token);
    setSessionToken(res.token);
    setUser(res.user);
    setIsAuthModalOpen(false);
    return res.user;
  };

  const logout = async () => {
    // 1. Optimistic Client State Cleanup: Cập nhật giao diện đăng xuất NGAY LẬP TỨC (tức thì)
    setUser(null);
    setSessionToken(null);
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(SESSION_STORAGE_KEY);
        localStorage.removeItem('ht_cart');
        localStorage.removeItem('huytutor_cart_v1');
        sessionStorage.clear();
        window.dispatchEvent(new CustomEvent('ht_cart_reset'));

        const past = 'Thu, 01 Jan 1970 00:00:00 GMT';
        const domains = deriveCookieDomainsFromHost(window.location.hostname);
        const cookieNames = ['ht_sso_token', 'ht_session_token', 'session_token'];
        for (const name of cookieNames) {
          for (const dom of domains) {
            const domStr = dom ? `; domain=${dom}` : '';
            document.cookie = `${name}=; path=/${domStr}; expires=${past}; max-age=0`;
          }
        }
      } catch {
        // ignore
      }
    }

    // 2. Thu hồi phiên trên SSO Portal và Shop API song song trong nền (timeout 2s)
    try {
      const ssoBase = getSsoUrl();
      const revokePromises: Promise<any>[] = [];

      if (typeof window !== 'undefined' && ssoBase) {
        revokePromises.push(
          fetch(`${ssoBase}/api/auth/logout`, {
            method: 'POST',
            credentials: 'include',
            mode: 'cors',
            signal: AbortSignal.timeout(2000),
          }).catch(() => {})
        );
      }

      revokePromises.push(apiClient.logout().catch(() => {}));

      await Promise.allSettled(revokePromises);
    } catch {
      // ignore background network error
    }
  };

  const logoutAllDevices = async () => {
    try {
      const ssoBase = getSsoUrl();
      if (typeof window !== 'undefined' && ssoBase) {
        try {
          await fetch(`${ssoBase}/api/auth/sessions`, {
            method: 'DELETE',
            credentials: 'include',
            mode: 'cors',
          });
        } catch {
          // ignore
        }
      }
      try {
        await apiClient.logoutAll();
      } catch {
        // ignore
      }
    } catch {
      // ignore network error
    } finally {
      if (typeof window !== 'undefined') {
        localStorage.removeItem(SESSION_STORAGE_KEY);
        localStorage.removeItem('ht_cart');
        localStorage.removeItem('huytutor_cart_v1');
        sessionStorage.clear();
        window.dispatchEvent(new CustomEvent('ht_cart_reset'));
      }
      setSessionToken(null);
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        sessionToken,
        isLoading,
        isAdmin: user?.role === 'admin',
        isAuthModalOpen,
        authModalTab,
        openAuthModal,
        closeAuthModal,
        login,
        register,
        logout,
        logoutAllDevices,
        refreshUser,
        setUserState: setUser,
        userLibrary,
        isLibraryLoaded,
        refreshLibrary,
        isItemInLibrary,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextValue => {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
};
