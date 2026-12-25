import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { apiClient } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { getClientErrorMessage } from '../utils/errorHandler';
import {
  FlashcardEntitlementSummary,
  FlashcardPricingEngineConfig,
  FlashcardQuoteResult,
  FlashcardTransactionType,
  formatVnd,
} from '../types';

type PricingTabKey = 'a1_individual' | 'a2_group_system' | 'b_word_group' | 'b2_pdf_renew';

const VALID_TABS: PricingTabKey[] = [
  'a1_individual',
  'a2_group_system',
  'b_word_group',
  'b2_pdf_renew',
];

export const FlashcardRegisterPage: React.FC = () => {
  const { user } = useAuth();
  const { openFlashcardCheckout, showToast } = useStore();
  const [searchParams] = useSearchParams();

  const initialTab = useMemo<PricingTabKey>(() => {
    const t = searchParams.get('tab') as PricingTabKey | null;
    if (t && VALID_TABS.includes(t)) return t;
    return 'a1_individual';
  }, [searchParams]);

  const initialDuration = useMemo<number>(() => {
    const d = Number(searchParams.get('duration'));
    return Number.isFinite(d) && d > 0 ? d : 12;
  }, [searchParams]);

  const initialMode = searchParams.get('mode');

  const [pricingConfig, setPricingConfig] = useState<FlashcardPricingEngineConfig | null>(null);
  const [flashcardUrl, setFlashcardUrl] = useState<string>('');
  const [entitlements, setEntitlements] = useState<FlashcardEntitlementSummary | null>(null);
  const [loadingConfig, setLoadingConfig] = useState<boolean>(true);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  // Interactive Calculator State
  const [activeTab, setActiveTab] = useState<PricingTabKey>(initialTab);
  const [selectedDuration, setSelectedDuration] = useState<number>(initialDuration);
  const [accountCount, setAccountCount] = useState<number>(10);
  const [groupActionMode, setGroupActionMode] = useState<'new' | 'renew' | 'add_slots'>(() => {
    if (initialMode === 'renew' || initialMode === 'add_slots' || initialMode === 'new') {
      return initialMode;
    }
    return 'new';
  });
  const [wordActionMode, setWordActionMode] = useState<'add_slots' | 'upgrade_b1' | 'renew_b2'>(
    () => {
      if (
        initialMode === 'upgrade_b1' ||
        initialMode === 'renew_b2' ||
        initialMode === 'add_slots'
      ) {
        return initialMode;
      }
      return 'add_slots';
    }
  );
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [targetGroupChoice, setTargetGroupChoice] = useState<'new_group' | 'add_to_existing'>(
    'new_group'
  );
  const [liveQuote, setLiveQuote] = useState<FlashcardQuoteResult | null>(null);
  const [quoteLoading, setQuoteLoading] = useState<boolean>(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  // Sync if user navigates with different query params
  useEffect(() => {
    const t = searchParams.get('tab') as PricingTabKey | null;
    if (t && VALID_TABS.includes(t)) {
      setActiveTab(t);
    }
    const d = Number(searchParams.get('duration'));
    if (Number.isFinite(d) && d > 0) {
      setSelectedDuration(d);
    }
    const m = searchParams.get('mode');
    if (t === 'a2_group_system' && (m === 'new' || m === 'renew' || m === 'add_slots')) {
      setGroupActionMode(m);
    } else if (
      t === 'b_word_group' &&
      (m === 'add_slots' || m === 'upgrade_b1' || m === 'renew_b2')
    ) {
      setWordActionMode(m);
    }
  }, [searchParams]);

  const loadData = async () => {
    setLoadingConfig(true);
    try {
      const cfgRes = await apiClient.getFlashcardPricingConfig();
      setPricingConfig(cfgRes.config);
      const envFcUrl =
        (import.meta.env.FLASHCARD_URL as string | undefined)?.replace(/\/+$/, '') || '';
      setFlashcardUrl(cfgRes.flashcardUrl || envFcUrl);
    } catch {
      // silent fallback handled by UI
    } finally {
      setLoadingConfig(false);
    }

    if (user) {
      try {
        const ent = await apiClient.getMyFlashcardEntitlements();
        setEntitlements(ent);
        if (ent.flashcardUrl) setFlashcardUrl(ent.flashcardUrl);
        if (ent.ownedGroups.length > 0 && !selectedGroupId) {
          setSelectedGroupId(ent.ownedGroups[0].id);
        }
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

  const selectedGroup = useMemo(() => {
    if (!entitlements?.ownedGroups?.length) return null;
    return (
      entitlements.ownedGroups.find((g) => g.id === selectedGroupId) ||
      entitlements.ownedGroups[0]
    );
  }, [entitlements, selectedGroupId]);

  // Determine transactionType from activeTab & sub-mode
  const currentTransactionType: FlashcardTransactionType = useMemo(() => {
    if (activeTab === 'a1_individual') return 'a1_individual_new_or_renew';
    if (activeTab === 'a2_group_system') {
      if (groupActionMode === 'renew') return 'a3_group_system_renew';
      if (groupActionMode === 'add_slots') return 'a2_group_system_add_slots';
      return 'a2_group_system_new';
    }
    if (activeTab === 'b_word_group') {
      if (wordActionMode === 'upgrade_b1') return 'b1_word_upgrade_duration';
      if (wordActionMode === 'renew_b2') return 'b2_word_renew';
      return 'b1_word_add_slots';
    }
    return 'b2_pdf_individual_renew';
  }, [activeTab, groupActionMode, wordActionMode]);

  // Sync sensible defaults when switching tabs/modes
  useEffect(() => {
    if (!pricingConfig) return;
    if (activeTab === 'a1_individual') {
      const valid = pricingConfig.a1_individual.packages.some(
        (p) => p.duration_months === selectedDuration
      );
      if (!valid && pricingConfig.a1_individual.packages.length > 0) {
        setSelectedDuration(pricingConfig.a1_individual.packages[0].duration_months);
      }
    } else if (activeTab === 'a2_group_system') {
      const valid = pricingConfig.a2_a3_group_system.duration_columns.some(
        (c) => c.duration_months === selectedDuration
      );
      if (!valid && pricingConfig.a2_a3_group_system.duration_columns.length > 0) {
        setSelectedDuration(pricingConfig.a2_a3_group_system.duration_columns[0].duration_months);
      }
      if (groupActionMode === 'add_slots' && selectedGroup) {
        setAccountCount(Math.max(2, selectedGroup.system_access_quota + 5));
      } else if (groupActionMode === 'renew' && selectedGroup) {
        setAccountCount(Math.max(2, selectedGroup.system_access_quota));
      } else if (accountCount < 2) {
        setAccountCount(10);
      }
    } else if (activeTab === 'b_word_group') {
      if (wordActionMode === 'upgrade_b1') {
        const cols = pricingConfig.b1_first_year.duration_columns.filter(
          (c) => (c.added_months ?? c.duration_months - 12) > 0
        );
        if (cols.length > 0 && !cols.some((c) => c.duration_months === selectedDuration)) {
          setSelectedDuration(cols[0].duration_months);
        }
      } else if (wordActionMode === 'renew_b2') {
        const cols = pricingConfig.b2_renewal.duration_columns;
        if (cols.length > 0 && !cols.some((c) => c.duration_months === selectedDuration)) {
          setSelectedDuration(cols[0].duration_months);
        }
      } else if (wordActionMode === 'add_slots' && selectedGroup) {
        const cur = selectedGroup.word_member_quota || pricingConfig.word_default_student_slots;
        setAccountCount(cur + 10);
      }
    } else if (activeTab === 'b2_pdf_renew') {
      const cols = pricingConfig.b2_renewal.duration_columns;
      if (cols.length > 0 && !cols.some((c) => c.duration_months === selectedDuration)) {
        setSelectedDuration(cols[0].duration_months);
      }
    }
  }, [activeTab, groupActionMode, wordActionMode, pricingConfig, selectedGroup?.id]);

  // Fetch exact quote from backend when logged in, or local preview when logged out
  useEffect(() => {
    if (!pricingConfig) return;
    setQuoteError(null);

    if (!user) {
      if (activeTab === 'a1_individual') {
        const pkg =
          pricingConfig.a1_individual.packages.find((p) => p.duration_months === selectedDuration) ||
          pricingConfig.a1_individual.packages[0];
        if (pkg) {
          setLiveQuote({
            ok: true,
            transactionType: 'a1_individual_new_or_renew',
            packageLabel: `Cá nhân Toàn hệ thống - ${pkg.label}`,
            googleFormProductName: pkg.google_form_product_name,
            durationMonths: pkg.duration_months,
            addedMonths: pkg.duration_months,
            accountCount: 1,
            deltaAccounts: 1,
            grossAmount: pkg.base_price,
            offsetAmount: 0,
            finalAmount: pkg.base_price,
            isRenewalPriceApplied: false,
            isManualQuote: Boolean(pkg.require_manual_quote),
            expectedExpiredAt: null,
            targetGroupId: null,
            targetGroupChoice: 'new_group',
            breakdown: [
              { tierLabel: pkg.label, units: 1, unitPrice: pkg.base_price, subtotal: pkg.base_price },
            ],
          });
        }
      } else if (activeTab === 'a2_group_system' && groupActionMode === 'new') {
        const sortedTiers = [...pricingConfig.a2_a3_group_system.tiers].sort(
          (a, b) => a.min_accounts - b.min_accounts
        );
        const qty = Math.max(sortedTiers[0]?.min_accounts ?? 2, accountCount);
        const tier = sortedTiers.find(
          (t) => qty >= t.min_accounts && (t.max_accounts === null || qty <= t.max_accounts)
        );
        const unitPrice = tier ? Number(tier.new_prices[String(selectedDuration)] ?? 0) : 0;
        const gross = qty * unitPrice;
        const manual =
          pricingConfig.a2_a3_group_system.require_manual_quote ||
          Boolean(tier?.require_manual_quote);
        setLiveQuote({
          ok: true,
          transactionType: 'a2_group_system_new',
          packageLabel: `Nhóm Toàn hệ thống (${qty} tài khoản) - ${selectedDuration} tháng`,
          googleFormProductName: `Flashcard Nhóm Toàn hệ thống - ${selectedDuration} tháng`,
          durationMonths: selectedDuration,
          addedMonths: selectedDuration,
          accountCount: qty,
          deltaAccounts: qty,
          grossAmount: gross,
          offsetAmount: 0,
          finalAmount: gross,
          isRenewalPriceApplied: false,
          isManualQuote: manual,
          expectedExpiredAt: null,
          targetGroupId: null,
          targetGroupChoice: 'new_group',
          breakdown: tier
            ? [{ tierLabel: tier.tier_label, units: qty, unitPrice, subtotal: gross }]
            : [],
        });
      } else {
        setLiveQuote(null);
      }
      return;
    }

    let cancelled = false;
    setQuoteLoading(true);
    apiClient
      .calculateFlashcardQuote({
        transactionType: currentTransactionType,
        durationMonths: selectedDuration,
        accountCount,
        groupId: selectedGroup?.id,
        targetGroupChoice,
      })
      .then((res) => {
        if (!cancelled) {
          setLiveQuote(res.quote);
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setLiveQuote(null);
          setQuoteError(getClientErrorMessage(err, 'Không thể tính giá cho lựa chọn này.'));
        }
      })
      .finally(() => {
        if (!cancelled) setQuoteLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    user?.id,
    pricingConfig,
    activeTab,
    currentTransactionType,
    selectedDuration,
    accountCount,
    selectedGroup?.id,
    targetGroupChoice,
  ]);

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

  const handleCheckoutCurrentSelection = () => {
    if (!liveQuote || !liveQuote.ok) {
      showToast(quoteError || 'Vui lòng đăng nhập và chọn thông số gói hợp lệ.');
      return;
    }
    openFlashcardCheckout({
      transactionType: currentTransactionType,
      durationMonths: selectedDuration,
      accountCount,
      groupId: selectedGroup?.id,
      targetGroupChoice,
      quote: liveQuote,
    });
  };

  const isIndividualRenewal = Boolean(
    entitlements?.individualSystemSub?.is_eligible_for_renewal_price
  );

  return (
    <div className="pb-12 space-y-6">
      {/* Thanh điều hướng quay lại trang giới thiệu Flashcard */}
      <section className="max-w-[1360px] mx-auto px-4 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-3">
          <div className="space-y-1">
            <Link
              to="/flashcard"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-600 hover:text-[#e60049] transition"
            >
              <span>←</span>
              <span>Quay lại trang giới thiệu Flashcard</span>
            </Link>
            <h1 className="text-lg sm:text-xl font-extrabold text-[#e60049]">
              Đăng ký &amp; Báo giá Tài khoản Flashcard
            </h1>
          </div>
          {flashcardUrl && (
            <a
              href={`${flashcardUrl}/dashboard`}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-gray-900 hover:bg-gray-800 text-white font-bold text-xs px-4 py-2 rounded-sm transition"
            >
              Vào trang học Flashcard
            </a>
          )}
        </div>
      </section>

      {/* 1. CÁCH B: THÔNG BÁO KÍCH HOẠT GÓI CHỜ RỜI NHÓM CŨ */}
      {entitlements && entitlements.pendingActivations.length > 0 && (
        <section className="max-w-[1360px] mx-auto px-4">
          <div className="bg-amber-50 border border-amber-300 rounded-sm p-4 space-y-3">
            <div className="text-xs font-extrabold text-amber-900 uppercase">
              Bạn có {entitlements.pendingActivations.length} gói Flashcard đã thanh toán đang chờ xác nhận rời nhóm cũ
            </div>
            {entitlements.pendingActivations.map((act) => (
              <div
                key={act.id}
                className="bg-white border border-amber-200 rounded-sm p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-bold text-gray-900">
                    {act.payload?.packageLabel ||
                      (act.activation_type === 'word_document_decks'
                        ? `Nhóm Flashcard Tài liệu Word (${(act.payload?.productTitles || []).join(', ')})`
                        : act.activation_type)}
                  </div>
                  <div className="text-[11px] text-gray-600 mt-0.5">
                    Hiện bạn đang là học viên trong nhóm{' '}
                    <strong>{entitlements.studentMembership?.group_name || 'của giáo viên'}</strong>.
                    Thời hạn sử dụng gói mới sẽ bắt đầu tính từ lúc bạn bấm xác nhận kích hoạt. Toàn bộ tiến độ học và bộ thẻ cá nhân tự mua được bảo toàn 100%.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={confirmingId === act.id}
                  onClick={() => handleConfirmPending(act.id)}
                  className="bg-[#e60049] hover:bg-[#cc0041] disabled:opacity-50 text-white font-bold text-xs px-4 py-2 rounded-sm transition cursor-pointer shrink-0"
                >
                  {confirmingId === act.id
                    ? 'Đang kích hoạt...'
                    : 'Xác nhận rời nhóm hiện tại & Kích hoạt ngay'}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 2. BẢNG ĐIỀU KHIỂN GÓI FLASHCARD CỦA TÔI (KHI ĐÃ ĐĂNG NHẬP) */}
      {user && entitlements && (
        <section className="max-w-[1360px] mx-auto px-4">
          <div className="bg-white border border-gray-200 rounded-sm p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-2.5">
              <div>
                <h2 className="text-xs font-black text-[#e60049] uppercase">
                  Trạng thái gói Flashcard của tài khoản ({user.email})
                </h2>
                <p className="text-[11px] text-gray-500">
                  Mọi giao dịch mua mới, mở rộng slot và gia hạn được xử lý tập trung tại đây.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              {/* Cá nhân A.I */}
              <div className="border border-gray-200 rounded-sm p-3 bg-gray-50/70 space-y-1.5">
                <div className="font-bold text-gray-800 uppercase text-[11px]">
                  Gói Cá nhân Toàn hệ thống (A.I)
                </div>
                {entitlements.individualSystemSub ? (
                  <>
                    <div className="text-[11px] text-gray-700">
                      Hạn dùng:{' '}
                      <strong>
                        {new Date(entitlements.individualSystemSub.expired_at).toLocaleDateString(
                          'vi-VN'
                        )}
                      </strong>
                    </div>
                    <div className="text-[10px]">
                      {entitlements.individualSystemSub.is_active ? (
                        <span className="px-2 py-0.5 rounded-sm bg-emerald-100 text-emerald-800 font-bold">
                          Đang hoạt động (Hưởng phí gia hạn)
                        </span>
                      ) : entitlements.individualSystemSub.is_in_grace ? (
                        <span className="px-2 py-0.5 rounded-sm bg-amber-100 text-amber-800 font-bold">
                          Trong thời gian ân hạn (Hưởng phí gia hạn)
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-sm bg-rose-100 text-rose-800 font-bold">
                          Đã hết hạn
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="text-[11px] text-gray-500">Chưa đăng ký gói Cá nhân A.I.</div>
                )}
              </div>

              {/* Nhóm đang làm chủ */}
              <div className="border border-gray-200 rounded-sm p-3 bg-gray-50/70 space-y-1.5">
                <div className="font-bold text-gray-800 uppercase text-[11px]">
                  Nhóm đang quản lý ({entitlements.ownedGroups.length})
                </div>
                {selectedGroup ? (
                  <div className="space-y-1 text-[11px] text-gray-700">
                    <div>
                      <strong>{selectedGroup.name}</strong> • Học viên:{' '}
                      <strong>
                        {selectedGroup.active_students_count +
                          selectedGroup.pending_join_requests_count}
                        /{selectedGroup.student_capacity}
                      </strong>
                    </div>
                    {selectedGroup.word_member_quota > 0 && (
                      <div>
                        Gói Tài liệu Word: <strong>{selectedGroup.word_member_quota} HV</strong>
                        {selectedGroup.word_plan_expired_at && (
                          <>
                            {' '}
                            (Hạn:{' '}
                            {new Date(selectedGroup.word_plan_expired_at).toLocaleDateString(
                              'vi-VN'
                            )}
                            )
                          </>
                        )}
                      </div>
                    )}
                    {selectedGroup.system_access_quota > 0 && (
                      <div>
                        Gói Toàn hệ thống: <strong>{selectedGroup.system_access_quota} TK</strong>
                        {selectedGroup.system_access_expired_at && (
                          <>
                            {' '}
                            (Hạn:{' '}
                            {new Date(selectedGroup.system_access_expired_at).toLocaleDateString(
                              'vi-VN'
                            )}
                            )
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-[11px] text-gray-500">
                    {entitlements.studentMembership
                      ? `Đang là học viên trong nhóm "${entitlements.studentMembership.group_name}".`
                      : 'Chưa sở hữu nhóm nào.'}
                  </div>
                )}
              </div>

              {/* Tài liệu Word / PDF đã mua */}
              <div className="border border-gray-200 rounded-sm p-3 bg-gray-50/70 space-y-1.5">
                <div className="font-bold text-gray-800 uppercase text-[11px]">
                  Tài liệu có Flashcard đã mua
                </div>
                <div className="text-[11px] text-gray-700">
                  Tài liệu Word gắn Deck:{' '}
                  <strong>{entitlements.hasWordProductWithDecks ? 'Đã sở hữu' : 'Chưa có'}</strong>
                </div>
                <div className="text-[11px] text-gray-700">
                  Bộ Flashcard PDF cá nhân: <strong>{entitlements.ownedPdfDeckCount} bộ</strong>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 3. BỘ CẤU HÌNH ĐẶT GÓI & BẢNG GIÁ ĐỘNG 100% TỪ ADMIN CMS */}
      <section className="max-w-[1360px] mx-auto px-4 space-y-6">
        {loadingConfig || !pricingConfig ? (
          <div className="bg-white border border-gray-200 rounded-sm p-6 text-center text-xs text-gray-500">
            Đang tải bảng giá Flashcard từ hệ thống...
          </div>
        ) : (
          <div className="bg-white border border-gray-200 rounded-sm p-5 space-y-5">
            <div className="border-b border-gray-200 pb-3">
              <h2 className="text-sm font-black text-[#e60049] uppercase">
                Đăng ký, Mở rộng Slot &amp; Gia hạn Gói Flashcard
              </h2>
              <p className="text-xs text-gray-600 mt-1">
                Chọn loại gói phù hợp với nhu cầu học cá nhân hoặc quản lý lớp học của Thầy/Cô.
              </p>
            </div>

            {/* 4 Tab chọn nghiệp vụ */}
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'a1_individual', label: '1. Cá nhân Toàn hệ thống (Bảng A.I)' },
                  { id: 'a2_group_system', label: '2. Nhóm Toàn hệ thống (Bảng A.II & A.III)' },
                  { id: 'b_word_group', label: '3. Mở rộng & Gia hạn Nhóm Word (Bảng B1 & B2)' },
                  { id: 'b2_pdf_renew', label: '4. Gia hạn PDF Cá nhân (Bảng B2)' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-2 text-xs font-bold rounded-sm border transition cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-[#e60049] text-white border-[#e60049]'
                      : 'bg-white text-gray-700 border-gray-300 hover:border-[#e60049]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* CỘT TRÁI: BẢNG GIÁ ĐỘNG */}
              <div className="lg:col-span-7 space-y-4">
                {activeTab === 'a1_individual' && (
                  <div className="space-y-3">
                    <div className="text-xs font-bold text-gray-800">
                      Bảng giá A.I — Sử dụng toàn bộ hệ thống (1 tài khoản cá nhân)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {pricingConfig.a1_individual.packages.map((pkg) => {
                        const isSelected = selectedDuration === pkg.duration_months;
                        const activePrice = isIndividualRenewal ? pkg.renewal_price : pkg.base_price;
                        return (
                          <div
                            key={pkg.id}
                            onClick={() => setSelectedDuration(pkg.duration_months)}
                            className={`border rounded-sm p-3.5 cursor-pointer transition ${
                              isSelected
                                ? 'border-[#e60049] bg-pink-50/40'
                                : 'border-gray-200 hover:border-gray-400'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-extrabold text-gray-900">
                                {pkg.label}
                              </span>
                              <span className="text-[10px] font-bold text-gray-500">
                                {pkg.monthly_display_text}
                              </span>
                            </div>
                            <div className="mt-2 flex items-baseline gap-2">
                              <span className="text-base font-black text-[#e60049]">
                                {formatVnd(activePrice)}
                              </span>
                              {isIndividualRenewal && pkg.renewal_price < pkg.base_price && (
                                <span className="text-[11px] text-gray-400 line-through">
                                  {formatVnd(pkg.base_price)}
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-gray-500 mt-1">
                              Giá gốc: {formatVnd(pkg.base_price)} • Phí gia hạn:{' '}
                              {formatVnd(pkg.renewal_price)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {activeTab === 'a2_group_system' && (
                  <div className="space-y-3">
                    <div className="text-xs font-bold text-gray-800">
                      Bảng giá A.II (Đăng ký mới) &amp; A.III (Gia hạn) — Nhóm Toàn hệ thống (đ/tài khoản)
                    </div>
                    <div className="overflow-x-auto border border-gray-200 rounded-sm">
                      <table className="w-full text-[11px] border-collapse">
                        <thead>
                          <tr className="bg-[#e60049] text-white font-bold">
                            <th className="p-2 text-left border border-pink-400/40">Quy mô nhóm</th>
                            {pricingConfig.a2_a3_group_system.duration_columns.map((col) => (
                              <th key={col.id} className="p-2 text-center border border-pink-400/40">
                                {col.label}
                                <div className="text-[9px] font-normal opacity-90">
                                  Mới / Gia hạn
                                </div>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {pricingConfig.a2_a3_group_system.tiers.map((tier, idx) => (
                            <tr
                              key={tier.id || idx}
                              className={idx % 2 === 0 ? 'bg-white' : 'bg-pink-50/30'}
                            >
                              <td className="p-2 border border-gray-200 font-bold text-gray-800">
                                {tier.tier_label}
                              </td>
                              {pricingConfig.a2_a3_group_system.duration_columns.map((col) => {
                                const k = String(col.duration_months);
                                return (
                                  <td
                                    key={col.id}
                                    className="p-2 border border-gray-200 text-center"
                                  >
                                    {tier.require_manual_quote ||
                                    pricingConfig.a2_a3_group_system.require_manual_quote ? (
                                      <span className="text-[10px] font-bold text-purple-700">
                                        Báo giá thủ công
                                      </span>
                                    ) : (
                                      <div>
                                        <span className="font-bold text-[#e60049]">
                                          {formatVnd(tier.new_prices[k] ?? 0)}
                                        </span>
                                        <span className="text-gray-400"> / </span>
                                        <span className="font-bold text-blue-700">
                                          {formatVnd(tier.renewal_prices[k] ?? 0)}
                                        </span>
                                      </div>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {activeTab === 'b_word_group' && (
                  <div className="space-y-4">
                    <div>
                      <div className="text-xs font-bold text-gray-800 mb-2">
                        Bảng B1 — Mở rộng slot &amp; Nâng hạn năm đầu (Tài liệu Word đã mua, đ/học viên)
                      </div>
                      <div className="overflow-x-auto border border-gray-200 rounded-sm">
                        <table className="w-full text-[11px] border-collapse">
                          <thead>
                            <tr className="bg-emerald-700 text-white font-bold">
                              <th className="p-2 text-left border border-emerald-500/40">
                                Số lượng học viên
                              </th>
                              {pricingConfig.b1_first_year.duration_columns.map((col) => (
                                <th
                                  key={col.id}
                                  className="p-2 text-center border border-emerald-500/40"
                                >
                                  {col.label}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {pricingConfig.b1_first_year.tiers.map((tier, idx) => (
                              <tr
                                key={tier.id || idx}
                                className={idx % 2 === 0 ? 'bg-white' : 'bg-emerald-50/30'}
                              >
                                <td className="p-2 border border-gray-200 font-bold text-gray-800">
                                  {tier.tier_label}
                                </td>
                                {pricingConfig.b1_first_year.duration_columns.map((col) => {
                                  const val = Number(
                                    tier.prices[String(col.duration_months)] ?? 0
                                  );
                                  return (
                                    <td
                                      key={col.id}
                                      className="p-2 border border-gray-200 text-center font-bold text-gray-800"
                                    >
                                      {tier.require_manual_quote ||
                                      pricingConfig.b1_first_year.require_manual_quote ? (
                                        <span className="text-purple-700">Báo giá thủ công</span>
                                      ) : val === 0 ? (
                                        <span className="text-emerald-700">Miễn phí</span>
                                      ) : (
                                        formatVnd(val)
                                      )}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div>
                      <div className="text-xs font-bold text-gray-800 mb-2">
                        Bảng B2 — Gia hạn chu kỳ tiếp theo (đ/học viên)
                      </div>
                      <div className="overflow-x-auto border border-gray-200 rounded-sm">
                        <table className="w-full text-[11px] border-collapse">
                          <thead>
                            <tr className="bg-amber-600 text-white font-bold">
                              <th className="p-2 text-left border border-amber-400/40">
                                Số lượng học viên
                              </th>
                              {pricingConfig.b2_renewal.duration_columns.map((col) => (
                                <th
                                  key={col.id}
                                  className="p-2 text-center border border-amber-400/40"
                                >
                                  {col.label}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {pricingConfig.b2_renewal.tiers.map((tier, idx) => (
                              <tr
                                key={tier.id || idx}
                                className={idx % 2 === 0 ? 'bg-white' : 'bg-amber-50/30'}
                              >
                                <td className="p-2 border border-gray-200 font-bold text-gray-800">
                                  {tier.tier_label}
                                </td>
                                {pricingConfig.b2_renewal.duration_columns.map((col) => {
                                  const val = Number(
                                    tier.prices[String(col.duration_months)] ?? 0
                                  );
                                  return (
                                    <td
                                      key={col.id}
                                      className="p-2 border border-gray-200 text-center font-bold text-gray-800"
                                    >
                                      {tier.require_manual_quote ||
                                      pricingConfig.b2_renewal.require_manual_quote ? (
                                        <span className="text-purple-700">Báo giá thủ công</span>
                                      ) : (
                                        formatVnd(val)
                                      )}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'b2_pdf_renew' && (
                  <div className="border border-gray-200 rounded-sm p-4 bg-gray-50 space-y-2 text-xs">
                    <div className="font-bold text-gray-900">
                      Gia hạn đồng loạt các bộ Flashcard PDF cá nhân
                    </div>
                    <p className="text-gray-600 text-[11px] leading-relaxed">
                      Áp dụng đơn giá bậc quy mô nhỏ nhất đầu tiên của Bảng B2 nhân với 1 tài khoản.
                      Một lần thanh toán sẽ gia hạn đồng loạt toàn bộ các bộ thẻ PDF cá nhân mà tài khoản của bạn đã sở hữu.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
                      {pricingConfig.b2_renewal.duration_columns.map((col) => {
                        const firstTier = [...pricingConfig.b2_renewal.tiers].sort(
                          (a, b) => a.min_accounts - b.min_accounts
                        )[0];
                        const price = firstTier
                          ? Number(firstTier.prices[String(col.duration_months)] ?? 0)
                          : 0;
                        return (
                          <button
                            key={col.id}
                            type="button"
                            onClick={() => setSelectedDuration(col.duration_months)}
                            className={`p-3 border rounded-sm text-left cursor-pointer transition ${
                              selectedDuration === col.duration_months
                                ? 'border-[#e60049] bg-pink-50'
                                : 'border-gray-200 bg-white hover:border-gray-400'
                            }`}
                          >
                            <div className="font-bold text-gray-900">{col.label}</div>
                            <div className="text-sm font-black text-[#e60049] mt-1">
                              {formatVnd(price)}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* CỘT PHẢI: TÙY CHỈNH THÔNG SỐ & ĐẶT HÀNG */}
              <div className="lg:col-span-5 border border-gray-200 rounded-sm p-4 bg-gray-50/70 space-y-3.5 text-xs">
                <div className="font-black text-gray-900 uppercase border-b border-gray-200 pb-2">
                  Cấu hình thông số gói đặt mua
                </div>

                {entitlements &&
                  entitlements.ownedGroups.length > 1 &&
                  activeTab !== 'a1_individual' &&
                  activeTab !== 'b2_pdf_renew' && (
                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">
                        Chọn nhóm áp dụng
                      </label>
                      <select
                        value={selectedGroup?.id || ''}
                        onChange={(e) => setSelectedGroupId(e.target.value)}
                        className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs bg-white"
                      >
                        {entitlements.ownedGroups.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name} ({g.student_capacity} HV)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                {activeTab === 'a2_group_system' && (
                  <>
                    {selectedGroup && selectedGroup.system_access_quota > 0 && (
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">
                          Loại thao tác Nhóm Toàn hệ thống
                        </label>
                        <select
                          value={groupActionMode}
                          onChange={(e) => setGroupActionMode(e.target.value as any)}
                          className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs bg-white"
                        >
                          <option value="new">Đăng ký Nhóm Toàn hệ thống mới (Bảng A.II)</option>
                          <option value="renew">
                            Gia hạn Nhóm hiện tại ({selectedGroup.system_access_quota} TK - Bảng A.III)
                          </option>
                          <option value="add_slots">
                            Mua thêm slot cho Nhóm hiện tại (Đang có{' '}
                            {selectedGroup.system_access_quota} TK)
                          </option>
                        </select>
                      </div>
                    )}

                    {groupActionMode === 'new' &&
                      selectedGroup &&
                      selectedGroup.system_access_quota > 0 &&
                      pricingConfig.existing_system_group_purchase_mode === 'allow_user_choice' && (
                        <div>
                          <label className="block text-[11px] font-bold text-gray-700 mb-1">
                            Khi bạn đã có Nhóm Toàn hệ thống
                          </label>
                          <select
                            value={targetGroupChoice}
                            onChange={(e) => setTargetGroupChoice(e.target.value as any)}
                            className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs bg-white"
                          >
                            <option value="new_group">Tạo 1 Group mới độc lập</option>
                            <option value="add_to_existing">Cộng dồn slot vào Group hiện có</option>
                          </select>
                        </div>
                      )}

                    {groupActionMode !== 'renew' && (
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">
                          {groupActionMode === 'add_slots'
                            ? `Tổng số tài khoản mới (lớn hơn ${selectedGroup?.system_access_quota || 0})`
                            : 'Tổng số tài khoản nhóm (gồm cả chủ nhóm + học viên)'}
                        </label>
                        <input
                          type="number"
                          min={2}
                          value={accountCount}
                          onChange={(e) => setAccountCount(Math.max(2, Number(e.target.value) || 2))}
                          className="w-full border border-gray-300 rounded-sm px-3 py-1.5 text-xs bg-white"
                        />
                      </div>
                    )}

                    {groupActionMode !== 'add_slots' && (
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">
                          Thời hạn gói
                        </label>
                        <select
                          value={selectedDuration}
                          onChange={(e) => setSelectedDuration(Number(e.target.value))}
                          className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs bg-white"
                        >
                          {pricingConfig.a2_a3_group_system.duration_columns.map((col) => (
                            <option key={col.id} value={col.duration_months}>
                              {col.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </>
                )}

                {activeTab === 'b_word_group' && (
                  <>
                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">
                        Thao tác gói Tài liệu Word
                      </label>
                      <select
                        value={wordActionMode}
                        onChange={(e) => setWordActionMode(e.target.value as any)}
                        className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs bg-white"
                      >
                        <option value="add_slots">Mở rộng thêm học viên (Bảng B1)</option>
                        <option value="upgrade_b1">Nâng thời hạn ngay từ năm đầu (Bảng B1)</option>
                        <option value="renew_b2">Gia hạn chu kỳ tiếp theo (Bảng B2)</option>
                      </select>
                    </div>

                    {wordActionMode === 'add_slots' && (
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">
                          Tổng số học viên mới (Không tính chủ nhóm)
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={accountCount}
                          onChange={(e) => setAccountCount(Math.max(1, Number(e.target.value) || 1))}
                          className="w-full border border-gray-300 rounded-sm px-3 py-1.5 text-xs bg-white"
                        />
                      </div>
                    )}

                    {wordActionMode === 'upgrade_b1' && (
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">
                          Chọn gói nâng hạn năm đầu (Bảng B1)
                        </label>
                        <select
                          value={selectedDuration}
                          onChange={(e) => setSelectedDuration(Number(e.target.value))}
                          className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs bg-white"
                        >
                          {pricingConfig.b1_first_year.duration_columns
                            .filter((c) => (c.added_months ?? c.duration_months - 12) > 0)
                            .map((col) => (
                              <option key={col.id} value={col.duration_months}>
                                {col.label}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}

                    {wordActionMode === 'renew_b2' && (
                      <div>
                        <label className="block text-[11px] font-bold text-gray-700 mb-1">
                          Chọn thời hạn gia hạn (Bảng B2)
                        </label>
                        <select
                          value={selectedDuration}
                          onChange={(e) => setSelectedDuration(Number(e.target.value))}
                          className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 text-xs bg-white"
                        >
                          {pricingConfig.b2_renewal.duration_columns.map((col) => (
                            <option key={col.id} value={col.duration_months}>
                              {col.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </>
                )}

                {/* Kết quả tính giá */}
                <div className="border-t border-gray-200 pt-3 space-y-2">
                  {quoteLoading ? (
                    <div className="text-[11px] text-gray-500">Đang tính giá chính xác...</div>
                  ) : quoteError ? (
                    <div className="p-2.5 bg-red-50 border border-red-200 text-[#e60049] rounded-sm text-[11px] font-semibold">
                      {quoteError}
                    </div>
                  ) : liveQuote ? (
                    <div className="space-y-1.5 text-xs">
                      <div className="font-bold text-gray-900">{liveQuote.packageLabel}</div>
                      <div className="flex justify-between text-gray-600">
                        <span>Giá gốc:</span>
                        <span>{formatVnd(liveQuote.grossAmount)}</span>
                      </div>
                      {liveQuote.offsetAmount > 0 && (
                        <div className="flex justify-between text-emerald-700 font-bold">
                          <span>Khấu trừ gói A.I đang còn hạn:</span>
                          <span>-{formatVnd(liveQuote.offsetAmount)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-sm font-black text-[#e60049] pt-1 border-t border-gray-200">
                        <span>Thành tiền:</span>
                        <span>
                          {liveQuote.isManualQuote
                            ? 'Báo giá thủ công (Hướng 2)'
                            : formatVnd(liveQuote.finalAmount)}
                        </span>
                      </div>
                      {liveQuote.isManualQuote && (
                        <div className="p-2 bg-purple-50 border border-purple-200 rounded-sm text-[11px] text-purple-800">
                          Gói quy mô lớn: Vui lòng gửi yêu cầu để Admin kiểm tra và áp giá trực tiếp.
                        </div>
                      )}
                    </div>
                  ) : !user ? (
                    <div className="text-[11px] text-gray-600">
                      Vui lòng đăng nhập tài khoản để xem chi tiết khấu trừ, mở rộng slot hoặc gia hạn nhóm của bạn.
                    </div>
                  ) : null}
                </div>

                <button
                  type="button"
                  disabled={quoteLoading || (!liveQuote && Boolean(user))}
                  onClick={handleCheckoutCurrentSelection}
                  className="w-full bg-[#e60049] hover:bg-[#cc0041] disabled:opacity-50 text-white font-bold text-xs py-2.5 rounded-sm transition cursor-pointer"
                >
                  {!user
                    ? 'Đăng nhập để Đăng ký / Gia hạn ngay'
                    : liveQuote?.isManualQuote
                    ? 'Gửi yêu cầu báo giá thủ công'
                    : 'Đăng ký / Thanh toán ngay'}
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
