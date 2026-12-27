import React, { useState } from 'react';
import { useStore } from '../../../context/StoreContext';
import { FormattedTextRenderer } from '../FormattedTextRenderer';
import {
  FlashcardBannerBlockConfig,
  FlashcardContactNoticeBlockConfig,
  FlashcardFeaturesBlockConfig,
  FlashcardFreeTierBlockConfig,
  FlashcardGroupPricingBlockConfig,
  FlashcardHeroBlockConfig,
  FlashcardIndividualPackageItem,
  FlashcardPageBlockItem,
  FlashcardPricingBlockConfig,
  FlashcardPricingEngineConfig,
  formatVnd,
} from '../../../types';

export function extractYoutubeId(urlOrId?: string): string {
  if (!urlOrId) return '';
  const trimmed = urlOrId.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }
  const match = trimmed.match(
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/
  );
  return match ? match[1] : '';
}

export function buildInitialFlashcardBlocks(
  existingBlocks?: FlashcardPageBlockItem[]
): FlashcardPageBlockItem[] {
  if (Array.isArray(existingBlocks) && existingBlocks.length > 0) {
    return [...existingBlocks].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
  }

  return [
    {
      id: 'fc-block-hero',
      type: 'flashcard_hero',
      title_label: 'Tiêu đề & Video giới thiệu',
      is_active: true,
      sort_order: 1,
      config: {
        title: 'Flashcard Huy Tutor',
        subtitle: 'Chủ động - Mọi lúc - Mọi nơi',
        badge_text: '',
        video_type: 'cover_only',
        youtube_url_or_id: '',
        r2_video_url: '',
        cover_image_url: '',
        video_title: 'Học từ vựng hiệu quả cùng flashcard của Huy Tutor',
      } as FlashcardHeroBlockConfig,
    },
    {
      id: 'fc-block-features',
      type: 'flashcard_features',
      title_label: 'Banner Giới thiệu Tính năng',
      is_active: true,
      sort_order: 2,
      config: {
        bg_color: '#ed0046',
        demo_card: {
          unit_title: 'Đề 1',
          word: 'groundbreaking',
          phonetic: '/ˌɡraʊndˈbreɪkɪŋ/',
          meaning: 'mang tính đột phá, tiên phong (adj)',
          image_url: '',
        },
        cta_button: {
          text: 'Trải nghiệm ngay',
          action_type: 'flashcard_app',
          target_path: '',
        },
        features: [],
      } as FlashcardFeaturesBlockConfig,
    },
    {
      id: 'fc-block-free-tier',
      type: 'flashcard_free_tier',
      title_label: 'Chính sách Gói Miễn phí',
      is_active: true,
      sort_order: 3,
      config: {
        title: '1. Gói miễn phí',
        description: '',
        rules_title: 'Số lượng tài khoản:',
        rules: [],
      } as FlashcardFreeTierBlockConfig,
    },
    {
      id: 'fc-block-pricing',
      type: 'flashcard_pricing_packages',
      title_label: 'Bốn Gói Trả phí Cá nhân',
      is_active: true,
      sort_order: 4,
      config: {
        title: '2. Gói trả phí',
        benefit_text: '',
        sync_from_pricing_engine: true,
        packages: [],
      } as FlashcardPricingBlockConfig,
    },
    {
      id: 'fc-block-group-pricing',
      type: 'flashcard_group_pricing',
      title_label: 'Bảng giá Quy mô Nhóm & CTA',
      is_active: true,
      sort_order: 5,
      config: {
        columns: [],
        tiers: [],
        sync_from_pricing_engine: true,
        show_word_table: true,
        cta_button_text: 'Đăng ký ngay tài khoản',
        cta_target_url: '/flashcard/dang-ky',
        default_price: 0,
        default_title: '',
      } as FlashcardGroupPricingBlockConfig,
    },
    {
      id: 'fc-block-contact',
      type: 'flashcard_contact_notice',
      title_label: 'Hướng dẫn & Kênh Hỗ trợ',
      is_active: true,
      sort_order: 6,
      config: {
        bulk_order_text: '',
        delivery_notice_text: '',
      } as FlashcardContactNoticeBlockConfig,
    },
  ];
}

// 1. HERO BLOCK COMPONENT
export const FlashcardHeroBlock: React.FC<{
  config: FlashcardHeroBlockConfig;
}> = ({ config }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  if (!config) return null;

  const ytId = extractYoutubeId(config.youtube_url_or_id);
  const hasTitle = Boolean(config.title?.trim());
  const hasSubtitle = Boolean(config.subtitle?.trim());
  const hasYoutube = config.video_type === 'youtube' && Boolean(ytId);
  const hasR2Video = config.video_type === 'r2_video' && Boolean(config.r2_video_url?.trim());
  const hasCoverImage = Boolean(config.cover_image_url?.trim());
  const hasMedia = hasYoutube || hasR2Video || hasCoverImage;

  if (!hasTitle && !hasSubtitle && !hasMedia) {
    return null;
  }

  return (
    <section className="w-full bg-gradient-to-b from-[#ffeef2] via-[#fff7f9] to-white pt-10 pb-12 sm:pt-12 sm:pb-14 px-4 text-center">
      <div className="max-w-[1040px] mx-auto">
        {hasTitle && (
          <h1 className="text-2xl sm:text-4xl font-extrabold text-[#ed0046] tracking-tight mb-2">
            {config.title}
          </h1>
        )}
        {hasSubtitle && (
          <FormattedTextRenderer
            content={config.subtitle}
            format={config.subtitle_format}
            align="center"
            className="text-sm sm:text-base text-[#1c1c1c] font-medium mb-7"
          />
        )}

        {hasMedia && (
          <div className="aspect-video w-full max-w-[680px] mx-auto rounded-sm overflow-hidden bg-gradient-to-br from-[#3b0014] via-[#7a0028] to-[#b3003b] relative flex flex-col items-center justify-center text-white shadow-lg border border-pink-100">
            {hasYoutube && (isPlaying || !hasCoverImage) ? (
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${ytId}?rel=0${isPlaying ? '&autoplay=1' : ''}`}
                title={config.video_title || config.title || ''}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            ) : hasR2Video && (isPlaying || !hasCoverImage) ? (
              <video
                src={config.r2_video_url}
                controls
                autoPlay={isPlaying}
                className="w-full h-full object-cover"
              />
            ) : hasCoverImage ? (
              <div
                className="relative w-full h-full cursor-pointer group"
                onClick={() => {
                  if (hasYoutube || hasR2Video) {
                    setIsPlaying(true);
                  }
                }}
              >
                <img
                  src={config.cover_image_url}
                  alt={config.title || ''}
                  className="w-full h-full object-contain bg-black/5"
                />
                {(hasYoutube || hasR2Video) && (
                  <div className="absolute inset-0 bg-black/25 group-hover:bg-black/15 transition flex items-center justify-center">
                    <div className="w-16 h-11 bg-[#ff0000] rounded-md flex items-center justify-center text-white text-xl font-bold shadow-lg group-hover:scale-105 transition">
                      ▶
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
};

// Mock app preview card matching reference screenshot when no R2 screenshot is uploaded
const DemoFlashcardAppPreview: React.FC<{
  demoCard: FlashcardFeaturesBlockConfig['demo_card'];
}> = ({ demoCard }) => {
  const unitItems = ['Đề 1', 'Đề 2', 'Đề 3', 'Đề 4', 'Đề 5', 'Đề 6'];
  const wordItems = [
    'implement',
    'implementation',
    'premium',
    'extensive',
    demoCard.word || 'groundbreaking',
    'multilateral',
    'ratification',
  ];
  const activeWord = demoCard.word || 'groundbreaking';

  return (
    <div className="bg-white rounded-sm shadow-lg overflow-hidden border border-white/30 text-[#1c1c1c] select-none">
      <div className="grid grid-cols-12 min-h-[210px] sm:min-h-[235px]">
        {/* Left Unit Sidebar */}
        <div className="col-span-3 border-r border-gray-100 bg-[#fdfdfd] p-2 space-y-1 text-[8px] sm:text-[9px]">
          <div className="font-bold text-[#ed0046] truncate pb-1 border-b border-pink-100">
            Danh sách Unit
          </div>
          {unitItems.map((u, i) => (
            <div
              key={u}
              className={`px-1.5 py-0.5 rounded-sm truncate flex items-center gap-1 ${
                i === 0 ? 'bg-[#ffe8ef] text-[#ed0046] font-bold' : 'text-gray-500'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  i === 0 ? 'bg-[#ed0046]' : 'bg-gray-300'
                }`}
              />
              <span>{u}</span>
            </div>
          ))}
        </div>

        {/* Center Main Flashcard */}
        <div className="col-span-6 p-2.5 sm:p-3 flex flex-col justify-between items-center text-center bg-white">
          <div className="w-full">
            <div className="text-[10px] sm:text-xs font-extrabold text-[#ed0046]">
              {demoCard.unit_title || 'Đề 1'}
            </div>
            <div className="text-[7px] sm:text-[8px] text-gray-400">
              Sáng tỏ từ vựng, nắm chắc chuẩn mực &amp; chi tiết
            </div>
          </div>

          <div className="w-full border border-pink-100 rounded-sm py-4 px-2 my-1.5 bg-gradient-to-b from-white to-[#fff9fb] shadow-sm">
            <div className="text-sm sm:text-base font-extrabold text-[#ed0046] break-words leading-tight">
              {activeWord}
            </div>
            {demoCard.phonetic?.trim() && (
              <div className="text-[8px] sm:text-[9px] text-gray-500 mt-0.5">
                {demoCard.phonetic}
              </div>
            )}
            <div className="inline-block mt-1 px-1.5 py-0.2 bg-pink-50 text-[#ed0046] font-bold text-[7px] sm:text-[8px] rounded-sm border border-pink-100">
              C1
            </div>
            {demoCard.meaning?.trim() && (
              <div className="text-[7px] sm:text-[8px] text-gray-500 mt-1 line-clamp-1">
                {demoCard.meaning}
              </div>
            )}
          </div>

          <div className="w-full space-y-1">
            <div className="flex items-center justify-center gap-1.5 text-[7px] sm:text-[8px] font-bold">
              <span className="px-2 py-0.5 bg-[#ed0046] text-white rounded-sm">← Trước</span>
              <span className="px-2 py-0.5 bg-[#ed0046] text-white rounded-sm">Tiếp →</span>
            </div>
            <div className="text-[7px] text-gray-400">Thẻ 5 / 88 • Đi đến thẻ</div>
          </div>
        </div>

        {/* Right Word List */}
        <div className="col-span-3 border-l border-gray-100 bg-[#fdfdfd] p-2 space-y-1 text-[8px] sm:text-[9px]">
          <div className="font-bold text-[#ed0046] truncate pb-1 border-b border-pink-100">
            Danh sách từ
          </div>
          {wordItems.map((w, i) => {
            const isActive = w === activeWord;
            return (
              <div
                key={`${w}-${i}`}
                className={`px-1 py-0.5 rounded-sm truncate ${
                  isActive
                    ? 'bg-[#ed0046] text-white font-bold'
                    : 'text-gray-600'
                }`}
              >
                {i + 1}. {w}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

// 2. FEATURES BLOCK COMPONENT (Full-width crimson band matching reference)
export const FlashcardFeaturesBlock: React.FC<{
  config: FlashcardFeaturesBlockConfig;
  onCtaClick?: (cta: FlashcardFeaturesBlockConfig['cta_button']) => void;
}> = ({ config, onCtaClick }) => {
  if (!config) return null;

  const demo_card = config.demo_card || {
    unit_title: '',
    word: '',
    phonetic: '',
    meaning: '',
    image_url: '',
  };
  const cta_button = config.cta_button || {
    text: '',
    action_type: 'flashcard_app' as const,
  };
  const validFeatures = (config.features || []).filter((f) => f && f.trim().length > 0);

  const hasDemoImage = Boolean(demo_card.image_url?.trim());
  const hasDemoWord = Boolean(
    demo_card.unit_title?.trim() ||
      demo_card.word?.trim() ||
      demo_card.phonetic?.trim() ||
      demo_card.meaning?.trim()
  );
  const hasCta = Boolean(cta_button.text?.trim());
  const hasLeftCol = hasDemoImage || hasDemoWord || hasCta;

  if (!hasLeftCol && validFeatures.length === 0) {
    return null;
  }

  return (
    <section
      style={{ backgroundColor: config.bg_color || '#ed0046' }}
      className="w-full text-white py-10 sm:py-12 px-4"
    >
      <div className="max-w-[1040px] mx-auto grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
        {hasLeftCol && (
          <div
            className={
              validFeatures.length > 0
                ? 'md:col-span-5 space-y-3'
                : 'md:col-span-12 max-w-md mx-auto w-full space-y-3'
            }
          >
            {hasDemoImage ? (
              <div className="rounded-sm overflow-hidden shadow-lg border border-white/25 bg-white">
                <img
                  src={demo_card.image_url}
                  alt={demo_card.unit_title || 'Giao diện Flashcard Huy Tutor'}
                  className="w-full h-auto object-contain"
                />
              </div>
            ) : hasDemoWord ? (
              <DemoFlashcardAppPreview demoCard={demo_card} />
            ) : null}

            {hasCta && (
              <button
                type="button"
                onClick={() => onCtaClick && onCtaClick(cta_button)}
                className="block w-full bg-white hover:bg-gray-100 text-[#1c1c1c] font-bold text-sm py-2.5 px-4 rounded-sm text-center transition shadow-sm cursor-pointer"
              >
                {cta_button.text}
              </button>
            )}
          </div>
        )}

        {validFeatures.length > 0 && (
          <div className={hasLeftCol ? 'md:col-span-7' : 'md:col-span-12'}>
            <ul className="space-y-2.5 text-sm sm:text-[15px] leading-relaxed font-medium text-white/95">
              {validFeatures.map((feat, idx) => (
                <li key={idx} className="flex items-start gap-3">
                  <span className="w-1.5 h-1.5 bg-white mt-2 shrink-0 inline-block" />
                  <FormattedTextRenderer
                    content={feat}
                    format={config.features_format}
                    variant="inline"
                    inheritTextColor
                  />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
};

// 3. FREE TIER BLOCK COMPONENT
export const FlashcardFreeTierBlock: React.FC<{
  config: FlashcardFreeTierBlockConfig;
}> = ({ config }) => {
  if (!config) return null;
  const validRules = (config.rules || []).filter((r) => r && r.trim().length > 0);
  if (
    !config.title?.trim() &&
    !config.description?.trim() &&
    !config.rules_title?.trim() &&
    validRules.length === 0
  ) {
    return null;
  }

  return (
    <section className="max-w-[1040px] mx-auto px-4 pt-10 pb-4 space-y-3">
      {config.title?.trim() && (
        <h2 className="text-[#ed0046] font-extrabold text-xl sm:text-2xl">{config.title}</h2>
      )}
      <div className="text-sm sm:text-[15px] text-[#1c1c1c] leading-relaxed space-y-2.5">
        {config.description?.trim() && (
          <FormattedTextRenderer
            content={config.description}
            format={config.content_format}
            className="text-[#1c1c1c]"
          />
        )}
        {config.rules_title?.trim() && (
          <p className="font-semibold text-[#1c1c1c] pt-1">{config.rules_title}</p>
        )}
        {validRules.length > 0 && (
          <ul className="space-y-2 pl-2 sm:pl-4">
            {validRules.map((rule, idx) => (
              <li key={idx} className="flex items-start gap-3">
                <span className="w-1.5 h-1.5 bg-[#1c1c1c] mt-2 shrink-0 inline-block" />
                <FormattedTextRenderer
                  content={rule}
                  format={config.rules_format}
                  variant="inline"
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};

// 4. PRICING PACKAGES BLOCK COMPONENT (Auto-syncs with Pricing Engine if enabled)
export const FlashcardPricingBlock: React.FC<{
  config: FlashcardPricingBlockConfig;
  pricingConfig?: FlashcardPricingEngineConfig | null;
  onSelectPackage?: (pkg: FlashcardIndividualPackageItem) => void;
}> = ({ config, pricingConfig, onSelectPackage }) => {
  if (!config) return null;

  const shouldSync = config.sync_from_pricing_engine !== false;
  const displayPackages: FlashcardIndividualPackageItem[] =
    shouldSync && pricingConfig?.a1_individual?.packages?.length
      ? pricingConfig.a1_individual.packages.map((ep) => {
          const matchedCms = (config.packages || []).find(
            (cp) =>
              cp.duration_months === ep.duration_months ||
              cp.id === ep.id ||
              cp.label.toLowerCase().includes(ep.label.toLowerCase())
          );
          return {
            id: ep.id,
            label: matchedCms?.label?.trim() || `GÓI ${ep.label.toUpperCase()}`,
            price: ep.base_price,
            price_text: formatVnd(ep.base_price),
            badge_text: matchedCms?.badge_text?.trim() || '1 tài khoản cá nhân',
            cover_image: matchedCms?.cover_image || '',
            duration_months: ep.duration_months,
          };
        })
      : config.packages || [];

  if (
    !config.title?.trim() &&
    !config.benefit_text?.trim() &&
    displayPackages.length === 0
  ) {
    return null;
  }

  return (
    <section className="max-w-[1040px] mx-auto px-4 pt-8 pb-4">
      {config.title?.trim() && (
        <h2 className="text-[#ed0046] font-extrabold text-xl sm:text-2xl mb-3">
          {config.title}
        </h2>
      )}
      {config.benefit_text?.trim() && (
        <FormattedTextRenderer
          content={config.benefit_text}
          format={config.benefit_format}
          className="text-sm sm:text-[15px] text-[#1c1c1c] leading-relaxed mb-7"
        />
      )}

      {displayPackages.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-5">
          {displayPackages.map((pkg) => (
            <button
              type="button"
              key={pkg.id || pkg.label}
              onClick={() => onSelectPackage && onSelectPackage(pkg)}
              className="text-center cursor-pointer group focus:outline-none"
            >
              <div className="aspect-square bg-[#ed0046] p-3 rounded-sm shadow-sm group-hover:shadow-md group-hover:-translate-y-0.5 transition">
                <div className="bg-white rounded-sm w-full h-full flex flex-col justify-between items-center overflow-hidden p-2.5 relative">
                  <div className="text-[8px] sm:text-[9px] font-black tracking-wide text-[#ed0046] uppercase">
                    HUY TUTOR
                  </div>

                  {pkg.cover_image ? (
                    <img
                      src={pkg.cover_image}
                      alt={pkg.label}
                      className="w-full max-h-[55%] object-contain my-auto"
                    />
                  ) : (
                    <div className="relative w-[78%] h-[44%] my-auto flex items-center justify-center">
                      <div className="absolute inset-0 bg-pink-50 border border-pink-200 rounded-sm rotate-[-6deg] translate-x-1 shadow-xs" />
                      <div className="relative w-full h-full bg-[#ed0046] rounded-sm rotate-[6deg] shadow-md flex flex-col items-center justify-center px-2 text-white">
                        <span className="text-[7px] uppercase tracking-wider opacity-90">
                          Flashcard
                        </span>
                        <span className="text-[9px] sm:text-[10px] font-extrabold leading-tight">
                          {pkg.label}
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="w-full bg-[#ed0046] text-white py-1.5 px-2 rounded-sm flex items-center justify-between gap-1 text-left">
                    <span className="text-[9px] sm:text-[10px] font-extrabold uppercase truncate">
                      {pkg.label}
                    </span>
                    {pkg.badge_text && (
                      <span className="text-[7px] sm:text-[8px] leading-tight opacity-95 text-right shrink-0">
                        {pkg.badge_text}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="text-base sm:text-xl font-extrabold text-[#ed0046] mt-2.5 group-hover:underline">
                {pkg.price_text || formatVnd(pkg.price)}
              </div>
            </button>
          ))}
        </div>
      )}
    </section>
  );
};

// 5. GROUP PRICING BLOCK COMPONENT (Syncs live tables from Pricing Engine when enabled)
export const FlashcardGroupPricingBlock: React.FC<{
  config: FlashcardGroupPricingBlockConfig;
  pricingConfig?: FlashcardPricingEngineConfig | null;
  onRegisterGroup?: (tab?: string, duration?: number, targetUrl?: string) => void;
}> = ({ config, pricingConfig, onRegisterGroup }) => {
  if (!config) return null;

  const shouldSync = config.sync_from_pricing_engine !== false;
  const ctaText = config.cta_button_text?.trim() || 'Đăng ký ngay tài khoản';
  const targetUrl = config.cta_target_url?.trim() || '/flashcard/dang-ky';

  if (shouldSync && pricingConfig) {
    const aCols = pricingConfig.a2_a3_group_system.duration_columns;
    const aTiers = [...pricingConfig.a2_a3_group_system.tiers].sort(
      (a, b) => a.min_accounts - b.min_accounts
    );
    const a1Packages = pricingConfig.a1_individual.packages;
    const bCols = pricingConfig.b1_first_year.duration_columns;
    const bTiers = [...pricingConfig.b1_first_year.tiers].sort(
      (a, b) => a.min_accounts - b.min_accounts
    );
    const showWordTable = config.show_word_table !== false && bTiers.length > 0 && bCols.length > 0;

    return (
      <section className="max-w-[1040px] mx-auto px-4 pt-6 pb-6 space-y-6">
        {/* Bảng A: Sử dụng toàn bộ hệ thống (Đồng bộ trực tiếp từ Admin CMS) */}
        <div className="max-w-[760px] mx-auto space-y-2">
          <div className="text-xs sm:text-sm font-extrabold text-[#ed0046] uppercase">
            A. Bảng báo giá sử dụng toàn bộ hệ thống
          </div>
          <div className="overflow-x-auto border border-[#ed0046]/50 rounded-sm bg-white shadow-xs">
            <table className="w-full text-xs sm:text-[13px] text-center border-collapse">
              <thead>
                <tr className="bg-[#ed0046] text-white font-bold">
                  <th className="border border-[#ed0046]/40 py-2 px-3 text-left">Quy mô nhóm</th>
                  {aCols.map((col) => (
                    <th key={col.id} className="border border-[#ed0046]/40 py-2 px-3 whitespace-nowrap">
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="text-[#1c1c1c]">
                {/* Dòng Cá nhân đồng bộ từ Bảng A.I */}
                <tr className="bg-white">
                  <td className="border border-pink-200 py-2 px-3 text-left font-bold">
                    Cá nhân (1 TK)
                  </td>
                  {aCols.map((col) => {
                    const matchedA1 = a1Packages.find(
                      (p) => p.duration_months === col.duration_months
                    );
                    return (
                      <td key={col.id} className="border border-pink-200 py-2 px-3 whitespace-nowrap">
                        {matchedA1 ? (
                          <div>
                            <div className="font-bold text-[#1c1c1c]">
                              {matchedA1.require_manual_quote
                                ? 'Báo giá thủ công'
                                : formatVnd(matchedA1.base_price)}
                            </div>
                            {!matchedA1.require_manual_quote && (
                              <div className="text-[10px] text-gray-500">
                                Gia hạn: {formatVnd(matchedA1.renewal_price)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
                {/* Các bậc nhóm động từ Bảng A.II & A.III */}
                {aTiers.map((tier, rIdx) => {
                  const isManual =
                    pricingConfig.a2_a3_group_system.require_manual_quote ||
                    Boolean(tier.require_manual_quote);
                  return (
                    <tr
                      key={tier.id || rIdx}
                      className={rIdx % 2 === 0 ? 'bg-pink-50/35' : 'bg-white'}
                    >
                      <td className="border border-pink-200 py-2 px-3 text-left font-semibold whitespace-nowrap">
                        {tier.tier_label}
                      </td>
                      {aCols.map((col) => {
                        const k = String(col.duration_months);
                        const newPrice = Number(tier.new_prices[k] ?? 0);
                        const renewPrice = Number(tier.renewal_prices[k] ?? 0);
                        return (
                          <td key={col.id} className="border border-pink-200 py-2 px-3 whitespace-nowrap">
                            {isManual ? (
                              <span className="text-[11px] font-bold text-purple-700">
                                Báo giá thủ công
                              </span>
                            ) : (
                              <div>
                                <div className="font-semibold text-[#1c1c1c]">
                                  {formatVnd(newPrice)}/tk
                                </div>
                                <div className="text-[10px] text-gray-500">
                                  Gia hạn: {formatVnd(renewPrice)}/tk
                                </div>
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Bảng B: Sử dụng tương ứng tài liệu đã mua */}
        {showWordTable && (
          <div className="max-w-[760px] mx-auto space-y-2">
            <div className="text-xs sm:text-sm font-extrabold text-[#ed0046] uppercase">
              B. Sử dụng tương ứng tài liệu đã mua (Tài liệu Word)
            </div>
            <div className="overflow-x-auto border border-[#ed0046]/50 rounded-sm bg-white shadow-xs">
              <table className="w-full text-xs sm:text-[13px] text-center border-collapse">
                <thead>
                  <tr className="bg-[#ed0046] text-white font-bold">
                    <th className="border border-[#ed0046]/40 py-2 px-3 text-left">
                      Quy mô nhóm (Học viên)
                    </th>
                    {bCols.map((col) => (
                      <th key={col.id} className="border border-[#ed0046]/40 py-2 px-3 whitespace-nowrap">
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="text-[#1c1c1c]">
                  {bTiers.map((tier, rIdx) => {
                    const isManual =
                      pricingConfig.b1_first_year.require_manual_quote ||
                      Boolean(tier.require_manual_quote);
                    return (
                      <tr
                        key={tier.id || rIdx}
                        className={rIdx % 2 === 0 ? 'bg-white' : 'bg-pink-50/35'}
                      >
                        <td className="border border-pink-200 py-2 px-3 text-left font-semibold whitespace-nowrap">
                          {tier.tier_label}
                        </td>
                        {bCols.map((col) => {
                          const val = Number(tier.prices[String(col.duration_months)] ?? 0);
                          return (
                            <td key={col.id} className="border border-pink-200 py-2 px-3 whitespace-nowrap">
                              {isManual ? (
                                <span className="text-[11px] font-bold text-purple-700">
                                  Báo giá thủ công
                                </span>
                              ) : val === 0 ? (
                                <span className="font-bold text-emerald-700">Miễn phí</span>
                              ) : (
                                <span className="font-semibold">{formatVnd(val)}/tk</span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="text-center pt-2">
          <button
            type="button"
            onClick={() => onRegisterGroup && onRegisterGroup(undefined, undefined, targetUrl)}
            className="inline-block bg-[#ed0047] hover:bg-[#cc0041] text-white font-bold text-sm px-10 py-3 rounded-sm transition shadow-sm cursor-pointer"
          >
            {ctaText}
          </button>
        </div>
      </section>
    );
  }

  // Static fallback when sync_from_pricing_engine is explicitly disabled
  const columns = (config.columns || []).filter((c) => c && c.trim().length > 0);
  const tiers = (config.tiers || []).filter((t) => t && t.tier_name?.trim());

  if (columns.length === 0 && tiers.length === 0 && !config.cta_button_text?.trim()) {
    return null;
  }

  return (
    <section className="max-w-[1040px] mx-auto px-4 pt-6 pb-6">
      {(columns.length > 0 || tiers.length > 0) && (
        <div className="max-w-[700px] mx-auto overflow-x-auto mb-6 border border-[#ed0046]/50 rounded-sm">
          <table className="w-full text-xs sm:text-[13px] text-center border-collapse">
            {columns.length > 0 && (
              <thead>
                <tr className="bg-[#ed0046] text-white font-bold">
                  <th className="border border-[#ed0046]/40 py-2 px-3 text-left">Quy mô nhóm</th>
                  {columns.map((col, idx) => (
                    <th key={idx} className="border border-[#ed0046]/40 py-2 px-3">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
            )}
            <tbody className="text-[#1c1c1c]">
              {tiers.map((tier, rIdx) => (
                <tr
                  key={rIdx}
                  className={rIdx % 2 === 0 ? 'bg-white' : 'bg-pink-50/35'}
                >
                  <td className="border border-pink-200 py-2 px-3 text-left font-medium">
                    {tier.tier_name}
                  </td>
                  {(tier.prices || []).map((pVal, cIdx) => (
                    <td key={cIdx} className="border border-pink-200 py-2 px-3">
                      {pVal}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="text-center">
        <button
          type="button"
          onClick={() => onRegisterGroup && onRegisterGroup(undefined, undefined, targetUrl)}
          className="inline-block bg-[#ed0047] hover:bg-[#cc0041] text-white font-bold text-sm px-10 py-3 rounded-sm transition shadow-sm cursor-pointer"
        >
          {ctaText}
        </button>
      </div>
    </section>
  );
};

// 6. CONTACT & NOTICE BLOCK COMPONENT
export const FlashcardContactNoticeBlock: React.FC<{
  config: FlashcardContactNoticeBlockConfig;
}> = ({ config }) => {
  const { siteConfigs } = useStore();
  if (!config || (!config.bulk_order_text?.trim() && !config.delivery_notice_text?.trim())) {
    return null;
  }

  const fanpage =
    siteConfigs?.footer_social_links?.find(
      (s) => s.platform.toLowerCase().includes('facebook') || s.label.toLowerCase().includes('facebook')
    )?.url || config.custom_fanpage_url || '';

  const email =
    config.custom_email ||
    siteConfigs?.business_info?.email ||
    '';

  return (
    <section className="max-w-[1040px] mx-auto px-4 pt-4 pb-8 text-sm sm:text-[15px] text-[#1c1c1c] leading-relaxed space-y-6">
      {config.bulk_order_text?.trim() && (
        <div>
          <FormattedTextRenderer
            content={config.bulk_order_text}
            format={config.bulk_order_format}
            variant={!config.bulk_order_format || config.bulk_order_format === 'plain' ? 'inline' : 'block'}
          />
          {fanpage && (
            <>
              {' '}
              <a
                href={fanpage}
                target="_blank"
                rel="noreferrer"
                className="underline font-medium hover:text-[#ed0046] text-[#1c1c1c]"
              >
                Fanpage Huy Tutor
              </a>
            </>
          )}
          {email && (
            <>
              {' '}
              (
              <a href={`mailto:${email}`} className="underline hover:text-[#ed0046]">
                {email}
              </a>
              )
            </>
          )}
        </div>
      )}
      {config.bulk_order_text?.trim() && config.delivery_notice_text?.trim() && (
        <hr className="border-t-2 border-black/15" />
      )}
      {config.delivery_notice_text?.trim() && (
        <FormattedTextRenderer
          content={config.delivery_notice_text}
          format={config.delivery_notice_format}
        />
      )}
    </section>
  );
};

// 7. BANNER BLOCK COMPONENT
export const FlashcardBannerBlock: React.FC<{
  config: FlashcardBannerBlockConfig;
}> = ({ config }) => {
  if (!config.banner_url) return null;

  const content = (
    <div className="w-full rounded-sm overflow-hidden shadow-sm">
      <img
        src={config.banner_url}
        alt={config.alt_text || 'Flashcard Banner'}
        className="w-full h-auto object-contain"
      />
    </div>
  );

  if (config.link_url) {
    return (
      <a href={config.link_url} className="block transition hover:opacity-95">
        {content}
      </a>
    );
  }

  return content;
};
