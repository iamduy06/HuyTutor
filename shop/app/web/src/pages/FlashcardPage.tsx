import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../api/client';
import { buildInitialFlashcardBlocks } from '../components/blocks/dynamic/DynamicFlashcardBlocks';
import { UniversalBlockRenderer } from '../components/blocks/UniversalBlockRenderer';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { getClientErrorMessage } from '../utils/errorHandler';
import {
  FlashcardEntitlementSummary,
  FlashcardFeaturesBlockConfig,
  FlashcardIndividualPackageItem,
  FlashcardPricingEngineConfig,
} from '../types';

function inferDurationMonths(pkg: FlashcardIndividualPackageItem): number {
  if (typeof pkg.duration_months === 'number' && pkg.duration_months > 0) {
    return pkg.duration_months;
  }
  const text = `${pkg.id || ''} ${pkg.label || ''}`.toLowerCase();
  const monthMatch = text.match(/(\d+)\s*tháng|(\d+)m\b/);
  if (monthMatch) {
    const val = Number(monthMatch[1] || monthMatch[2]);
    if (val > 0) return val;
  }
  const yearMatch = text.match(/(\d+)\s*năm|(\d+)y\b/);
  if (yearMatch) {
    const val = Number(yearMatch[1] || yearMatch[2]);
    if (val > 0) return val * 12;
  }
  return 12;
}

export const FlashcardPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { products, siteConfigs, showToast } = useStore();

  const [pricingConfig, setPricingConfig] = useState<FlashcardPricingEngineConfig | null>(null);
  const [flashcardUrl, setFlashcardUrl] = useState<string>('');
  const [entitlements, setEntitlements] = useState<FlashcardEntitlementSummary | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const blocks = useMemo(() => {
    return buildInitialFlashcardBlocks(siteConfigs?.flashcard_page_blocks);
  }, [siteConfigs?.flashcard_page_blocks]);

  const existingFlashcardProd = useMemo(() => {
    return products.find(
      (p) =>
        p.slug.includes('flashcard') ||
        p.formats?.some((f) => f.format_code === 'Flashcard' && f.is_active)
    );
  }, [products]);

  const loadData = async () => {
    try {
      const cfgRes = await apiClient.getFlashcardPricingConfig();
      setPricingConfig(cfgRes.config);
      const envFcUrl =
        (import.meta.env.FLASHCARD_URL as string | undefined)?.replace(/\/+$/, '') || '';
      setFlashcardUrl((cfgRes.flashcardUrl || envFcUrl).replace(/\/+$/, ''));
    } catch {
      const envFcUrl =
        (import.meta.env.FLASHCARD_URL as string | undefined)?.replace(/\/+$/, '') || '';
      setFlashcardUrl(envFcUrl);
    }

    if (user) {
      try {
        const ent = await apiClient.getMyFlashcardEntitlements();
        setEntitlements(ent);
        if (ent.flashcardUrl) setFlashcardUrl(ent.flashcardUrl.replace(/\/+$/, ''));
      } catch {
        setEntitlements(null);
      }
    } else {
      setEntitlements(null);
    }
  };

  useEffect(() => {
    loadData();
  }, [user?.id]);

  const handleConfirmPending = async (id: string) => {
    setConfirmingId(id);
    try {
      const res = await apiClient.confirmFlashcardPendingActivation(id);
      showToast(res.message);
      await loadData();
    } catch (err: any) {
      showToast(getClientErrorMessage(err, 'Không thể kích hoạt gói. Vui lòng thử lại.'));
    } finally {
      setConfirmingId(null);
    }
  };

  const handleSelectPackage = (pkg: FlashcardIndividualPackageItem) => {
    const duration = inferDurationMonths(pkg);
    navigate(`/flashcard/dang-ky?tab=a1_individual&duration=${duration}`);
  };

  const handleRegisterGroup = (tab?: string, duration?: number, targetUrl?: string) => {
    if (targetUrl && targetUrl.trim()) {
      const trimmed = targetUrl.trim();
      if (/^https?:\/\//i.test(trimmed)) {
        window.open(trimmed, '_blank', 'noopener,noreferrer');
        return;
      }
      navigate(trimmed);
      return;
    }
    const params = new URLSearchParams();
    if (tab) params.set('tab', tab);
    if (duration && duration > 0) params.set('duration', String(duration));
    const qs = params.toString();
    navigate(qs ? `/flashcard/dang-ky?${qs}` : '/flashcard/dang-ky');
  };

  const handleFeatureCtaClick = (cta: FlashcardFeaturesBlockConfig['cta_button']) => {
    if (!cta) return;
    if (cta.action_type === 'flashcard_app') {
      const relPath = cta.target_path ? (cta.target_path.startsWith('/') ? cta.target_path : `/${cta.target_path}`) : '';
      if (flashcardUrl) {
        window.open(`${flashcardUrl}${relPath}`, '_blank', 'noopener,noreferrer');
        return;
      }
      navigate('/flashcard/dang-ky');
      return;
    }
    if (cta.action_type === 'register_page') {
      navigate('/flashcard/dang-ky');
      return;
    }
    if (cta.action_type === 'link' && cta.target_url?.trim()) {
      const trimmed = cta.target_url.trim();
      if (/^https?:\/\//i.test(trimmed)) {
        window.open(trimmed, '_blank', 'noopener,noreferrer');
        return;
      }
      navigate(trimmed);
      return;
    }
    navigate('/flashcard/dang-ky?tab=a1_individual');
  };

  return (
    <div className="pb-16">
      {/* Thông báo Cách B gọn khi học viên có gói chờ xác nhận rời nhóm cũ */}
      {entitlements && entitlements.pendingActivations.length > 0 && (
        <section className="max-w-[1040px] mx-auto px-4 pt-4">
          <div className="bg-amber-50 border border-amber-300 rounded-sm p-3.5 space-y-2.5">
            <div className="text-xs font-extrabold text-amber-900 uppercase">
              Bạn có {entitlements.pendingActivations.length} gói Flashcard đã thanh toán đang chờ xác nhận rời nhóm cũ
            </div>
            {entitlements.pendingActivations.map((act) => (
              <div
                key={act.id}
                className="bg-white border border-amber-200 rounded-sm p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="font-bold text-gray-900">
                  {act.payload?.packageLabel ||
                    (act.activation_type === 'word_document_decks'
                      ? `Nhóm Flashcard Tài liệu Word (${(act.payload?.productTitles || []).join(', ')})`
                      : act.activation_type)}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigate('/flashcard/dang-ky')}
                    className="border border-gray-300 bg-white hover:border-[#ed0046] text-gray-700 font-bold text-xs px-3 py-1.5 rounded-sm transition cursor-pointer"
                  >
                    Xem chi tiết
                  </button>
                  <button
                    type="button"
                    disabled={confirmingId === act.id}
                    onClick={() => handleConfirmPending(act.id)}
                    className="bg-[#ed0046] hover:bg-[#cc0041] disabled:opacity-50 text-white font-bold text-xs px-3.5 py-1.5 rounded-sm transition cursor-pointer"
                  >
                    {confirmingId === act.id ? 'Đang kích hoạt...' : 'Xác nhận & Kích hoạt'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Toàn bộ các khối hiển thị động cấu hình từ Admin CMS (flashcard_page_blocks) */}
      <UniversalBlockRenderer
        blocks={blocks}
        context={{
          pageType: 'flashcard',
          product: existingFlashcardProd,
          allProducts: products,
          siteConfigs,
        }}
        flashcardPricingConfig={pricingConfig}
        onSelectFlashcardPackage={handleSelectPackage}
        onRegisterFlashcardGroup={handleRegisterGroup}
        onFeatureCtaClick={handleFeatureCtaClick}
      />
    </div>
  );
};
