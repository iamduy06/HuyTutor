import React, { useState } from 'react';
import { apiClient } from '../../../api/client';
import { useStore } from '../../../context/StoreContext';
import { NumericInput } from '../../common/NumericInput';
import {
  buildInitialFlashcardBlocks,
  extractYoutubeId,
} from '../../blocks/dynamic/DynamicFlashcardBlocks';
import {
  FlashcardBannerBlockConfig,
  FlashcardBlockType,
  FlashcardContactNoticeBlockConfig,
  FlashcardFeaturesBlockConfig,
  FlashcardFreeTierBlockConfig,
  FlashcardGroupPricingBlockConfig,
  FlashcardGroupTierRow,
  FlashcardHeroBlockConfig,
  FlashcardIndividualPackageItem,
  FlashcardPageBlockItem,
  FlashcardPricingBlockConfig,
  formatVnd,
} from '../../../types';

import { R2ImageUploader } from '../../media/R2ImageUploader';
import { FormatModeSwitcher, RichTextBlockInput } from '../../blocks/RichTextBlockInput';
import { UniversalBlockCardRepeater } from '../../blocks/UniversalBlockCardRepeater';
import { UniversalBlockRenderer } from '../../blocks/UniversalBlockRenderer';
import { AdminFlashcardPricingEditor } from '../AdminFlashcardPricingEditor';

const FLASHCARD_BLOCK_META: Record<
  FlashcardBlockType,
  { label: string; desc: string; badgeColor: string }
> = {
  flashcard_hero: {
    label: 'Video Giới thiệu & Slogan Đầu Trang',
    desc: 'Tiêu đề, phụ đề và nhúng video YouTube hoặc ảnh bìa giới thiệu phương pháp học Flashcard thông minh.',
    badgeColor: 'bg-[#e60049] text-white',
  },
  flashcard_features: {
    label: 'Tính Năng & Điểm Nổi Bật',
    desc: 'Danh sách các tính năng nổi bật (Âm thanh bản xứ, thuật toán lặp lại ngắt quãng, theo dõi tiến độ).',
    badgeColor: 'bg-blue-600 text-white',
  },
  flashcard_free_tier: {
    label: 'Gói Trải Nghiệm Học Thử Miễn Phí',
    desc: 'Khu vực cho phép học sinh hoặc giáo viên trải nghiệm flashcard miễn phí mà không cần thanh toán.',
    badgeColor: 'bg-emerald-600 text-white',
  },
  flashcard_pricing_packages: {
    label: 'Gói Trả Phí Cá Nhân',
    desc: 'Cấu hình các gói tài khoản cá nhân (1 năm, 2 năm, 3 năm) kèm giá niêm yết và quyền lợi chi tiết.',
    badgeColor: 'bg-amber-600 text-white',
  },
  flashcard_group_pricing: {
    label: 'Bảng Giá Quy Mô Nhóm & Nút Đăng Ký',
    desc: 'Ma trận giá chiết khấu theo số lượng tài khoản (Nhóm 2-10, 11-50, >50) và nút bấm thanh toán nhanh.',
    badgeColor: 'bg-purple-600 text-white',
  },
  flashcard_contact_notice: {
    label: 'Hướng Dẫn & Kênh Hỗ Trợ Đăng Ký Lớn',
    desc: 'Ghi chú gửi quyền qua email và thông tin liên hệ báo giá trường học cho số lượng lớn học sinh.',
    badgeColor: 'bg-zinc-700 text-white',
  },
  flashcard_banner: {
    label: 'Banner Quảng Cáo / Sự Kiện',
    desc: 'Banner hình ảnh full-width chèn vào giữa các phần trên trang Flashcard.',
    badgeColor: 'bg-sky-600 text-white',
  },
  custom_html: {
    label: 'Mã HTML tùy biến',
    desc: 'Nhúng mã HTML, CSS và nội dung tùy chỉnh an toàn trong Shadow DOM',
    badgeColor: '#ec4899',
  },
};

export const AdminFlashcardCms: React.FC = () => {
  const { siteConfigs, updateSiteConfig, showToast } = useStore();

  const [blocks, setBlocks] = useState<FlashcardPageBlockItem[]>(() => {
    return buildInitialFlashcardBlocks(siteConfigs?.flashcard_page_blocks);
  });

  const [saving, setSaving] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [cmsSubTab, setCmsSubTab] = useState<'pricing' | 'blocks'>('pricing');

  // Sắp xếp khối lên / xuống
  const handleMoveBlock = (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= blocks.length) return;

    const next = [...blocks];
    const temp = next[index];
    next[index] = next[targetIndex];
    next[targetIndex] = temp;

    // Cập nhật lại sort_order
    next.forEach((b, idx) => {
      b.sort_order = idx + 1;
    });

    setBlocks(next);
  };

  // Ẩn / hiện khối
  const handleToggleActive = (id: string) => {
    setBlocks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, is_active: !b.is_active } : b))
    );
  };

  // Xóa khối
  const handleDeleteBlock = (id: string) => {
    if (confirm('Bạn có chắc chắn muốn xóa khối này khỏi Trang Flashcard?')) {
      setBlocks((prev) => prev.filter((b) => b.id !== id));
      if (activeBlockId === id) setActiveBlockId(null);
    }
  };

  // Cập nhật cấu hình của 1 khối
  const handleUpdateBlockConfig = (id: string, newConfig: any) => {
    setBlocks((prev) =>
      prev.map((b) => (b.id === id ? { ...b, config: { ...newConfig } } : b))
    );
  };

  // Thêm khối mới
  const handleAddBlock = (type: FlashcardBlockType) => {
    const id = `fc-block-${Date.now()}`;
    let newBlock: FlashcardPageBlockItem;

    switch (type) {
      case 'flashcard_hero':
        newBlock = {
          id,
          type,
          title_label: 'Tiêu đề & Video giới thiệu',
          is_active: true,
          sort_order: blocks.length + 1,
          config: {
            title: 'Flashcard Huy Tutor',
            subtitle: 'Chủ động - Mọi lúc - Mọi nơi',
            video_type: 'cover_only',
            video_title: 'Học từ vựng hiệu quả cùng flashcard của Huy Tutor',
          } as FlashcardHeroBlockConfig,
        };
        break;

      case 'flashcard_features':
        newBlock = {
          id,
          type,
          title_label: 'Banner Giới thiệu Tính năng',
          is_active: true,
          sort_order: blocks.length + 1,
          config: {
            bg_color: '#e60049',
            demo_card: {
              unit_title: 'Đề 1',
              word: 'groundbreaking',
              phonetic: '/ˈɡraʊndbreɪkɪŋ/',
              meaning: 'mang tính đột phá, tiên phong (adj)',
            },
            cta_button: {
              text: 'Trải nghiệm ngay',
              action_type: 'buy_package',
              package_price: 100000,
              package_title: 'Flashcard Huy Tutor - Gói 1 Năm',
            },
            features: [
              'Giao diện hiện đại',
              'Phân loại B1/B2/C1/C2 rõ ràng',
              '4 chế độ luyện tập từ vựng',
            ],
          } as FlashcardFeaturesBlockConfig,
        };
        break;

      case 'flashcard_free_tier':
        newBlock = {
          id,
          type,
          title_label: 'Chính sách Gói Miễn phí',
          is_active: true,
          sort_order: blocks.length + 1,
          config: {
            title: '1. Gói miễn phí',
            description:
              'Chỉ áp dụng cho quý Thầy/Cô và các bạn đã mua tài liệu của Huy Tutor.',
            rules_title: 'Số lượng tài khoản:',
            rules: [
              '1 tài khoản Gmail chính - không giới hạn thời gian truy cập.',
              'Đối với Thầy/Cô mua file Word: tặng tối đa 20 tài khoản học sinh.',
            ],
          } as FlashcardFreeTierBlockConfig,
        };
        break;

      case 'flashcard_pricing_packages':
        newBlock = {
          id,
          type,
          title_label: 'Gói Trả phí Cá nhân',
          is_active: true,
          sort_order: blocks.length + 1,
          config: {
            title: '2. Gói trả phí',
            benefit_text:
              'Quyền lợi: Truy cập trọn bộ flashcard của các chủ đề từ vựng.',
            packages: [
              {
                id: 'pkg-1y',
                label: 'GÓI 1 NĂM',
                price: 100000,
                price_text: '100.000đ',
                badge_text: '1 tài khoản cá nhân',
              },
            ],
          } as FlashcardPricingBlockConfig,
        };
        break;

      case 'flashcard_group_pricing':
        newBlock = {
          id,
          type,
          title_label: 'Bảng giá Quy mô Nhóm & CTA',
          is_active: true,
          sort_order: blocks.length + 1,
          config: {
            columns: ['Gói 1 năm', 'Gói 2 năm', 'Gói 3 năm'],
            tiers: [
              { tier_name: 'Cá nhân', prices: ['100.000 đ', '150.000 đ', '200.000 đ'] },
              { tier_name: 'Nhóm 2-10', prices: ['72.000 đ/tk', '104.000 đ/tk', '140.000 đ/tk'] },
            ],
            cta_button_text: 'Đăng ký ngay 1 tài khoản',
            default_price: 100000,
          } as FlashcardGroupPricingBlockConfig,
        };
        break;

      case 'flashcard_contact_notice':
        newBlock = {
          id,
          type,
          title_label: 'Hướng dẫn & Kênh Hỗ trợ',
          is_active: true,
          sort_order: blocks.length + 1,
          config: {
            bulk_order_text:
              'Thầy/Cô cần đăng ký trọn bộ hệ thống cho số lượng lớn học sinh vui lòng liên hệ fanpage hoặc email để nhận báo giá cụ thể.',
            delivery_notice_text:
              'Sau khi đăng ký, Huy Tutor sẽ cấp quyền truy cập và thông báo qua email. Vui lòng kiểm tra cả thư mục Spam.',
          } as FlashcardContactNoticeBlockConfig,
        };
        break;

      case 'flashcard_banner':
        newBlock = {
          id,
          type,
          title_label: 'Banner Quảng cáo / Sự kiện',
          is_active: true,
          sort_order: blocks.length + 1,
          config: {
            banner_url: '',
            link_url: '',
            alt_text: 'Flashcard Banner',
          } as FlashcardBannerBlockConfig,
        };
        break;

      default:
        return;
    }

    setBlocks([...blocks, newBlock]);
    setActiveBlockId(id);
    setShowAddModal(false);
  };

  // Khôi phục mặc định
  const handleResetToDefault = () => {
    if (confirm('Khôi phục cấu hình mặc định (6 khối gốc)? Mọi thay đổi chưa lưu sẽ bị xóa.')) {
      const initial = buildInitialFlashcardBlocks();
      setBlocks(initial);
      showToast('Đã khôi phục danh sách khối chuẩn.');
    }
  };


  // Lưu toàn bộ cấu hình trang Flashcard vào site_configs
  const handleSaveBlocks = async () => {
    setSaving(true);
    try {
      await updateSiteConfig('flashcard_page_blocks', blocks);
      showToast('Đã lưu cấu hình Trang Flashcard thành công!');
    } catch (err: any) {
      showToast(err?.message || 'Lỗi khi lưu cấu hình.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-tab switcher: 5 Khối Bảng giá động vs Khối giao diện trang /flashcard */}
      <div className="bg-white border border-gray-200 rounded-sm p-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setCmsSubTab('pricing')}
          className={`px-4 py-2 text-xs font-bold rounded-sm transition cursor-pointer ${
            cmsSubTab === 'pricing'
              ? 'bg-[#e60049] text-white'
              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}
        >
          1. Bảng giá &amp; Quy tắc Flashcard động (5 Khối)
        </button>
        <button
          type="button"
          onClick={() => setCmsSubTab('blocks')}
          className={`px-4 py-2 text-xs font-bold rounded-sm transition cursor-pointer ${
            cmsSubTab === 'blocks'
              ? 'bg-[#e60049] text-white'
              : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}
        >
          2. Bố cục Khối Giao diện Trang /flashcard ({blocks.length} khối)
        </button>
      </div>

      {cmsSubTab === 'pricing' ? (
        <AdminFlashcardPricingEditor />
      ) : (
        <>
      {/* Top Header Controls */}
      <div className="bg-white border border-gray-200 rounded-sm p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-extrabold text-[#e60049] uppercase flex items-center gap-2">
            <span>[CẤU HÌNH FLASHCARD] - QUẢN LÝ KHỐI ĐỘNG TRANG FLASHCARD (/flashcard)</span>
            <span className="text-[10px] bg-pink-100 text-[#e60049] font-black px-2 py-0.5 rounded-sm">
              {blocks.length} KHỐI
            </span>
          </h2>
          <p className="text-xs text-gray-600 mt-1">
            Tự do thêm bớt, đổi thứ tự, cấu hình các gói tài khoản, video giới thiệu và bảng giá nhóm mà không cần sửa code.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleResetToDefault}
            className="border border-gray-300 bg-white hover:bg-gray-50 text-gray-700 font-bold text-xs px-3.5 py-2 rounded-sm transition cursor-pointer"
          >
            Khôi phục mặc định
          </button>
          <button
            type="button"
            onClick={() => setShowPreview(!showPreview)}
            className="border border-gray-300 bg-white hover:border-[#e60049] text-gray-700 font-bold text-xs px-3.5 py-2 rounded-sm transition cursor-pointer"
          >
            {showPreview ? 'Ẩn Xem trước' : 'Xem trước Trang Flashcard'}
          </button>
          <button
            type="button"
            onClick={handleSaveBlocks}
            disabled={saving}
            className="bg-[#e60049] hover:bg-[#cc0041] disabled:opacity-50 text-white font-bold text-xs px-5 py-2 rounded-sm transition shadow-sm cursor-pointer"
          >
            {saving ? 'Đang lưu...' : 'Lưu Cấu Hình Khối'}
          </button>
        </div>
      </div>

      {/* Xem trước Live Preview */}
      {showPreview && (
        <div className="bg-gray-100 border-2 border-dashed border-pink-300 rounded-md p-4">
          <div className="text-xs font-bold text-[#e60049] uppercase mb-3 flex items-center justify-between">
            <span>Live Preview: Giao diện Trang Flashcard thực tế</span>
            <span className="text-[10px] text-gray-500 font-normal">Cập nhật tức thời theo cấu hình bên dưới</span>
          </div>
          <div className="bg-white rounded border border-gray-200 p-4 max-h-[600px] overflow-y-auto">
            <UniversalBlockRenderer
              blocks={blocks}
              context={{
                pageType: 'flashcard',
                siteConfigs,
              }}
            />
          </div>
        </div>
      )}

      {/* Block Repeater & Universal Picker */}
      <UniversalBlockCardRepeater
        pageTitle="Trang Flashcard"
        pageRouteLabel="/flashcard"
        blocks={blocks}
        onBlocksChange={(newBlocks) => setBlocks(newBlocks)}
        context={{
          pageType: 'flashcard',
          siteConfigs,
        }}
        quickAddTypes={[
          { type: 'flashcard_hero', label: 'Video Hero' },
          { type: 'flashcard_features', label: 'Tính Năng' },
          { type: 'flashcard_free_tier', label: 'Gói Miễn Phí' },
          { type: 'flashcard_pricing_packages', label: 'Gói Cá Nhân' },
          { type: 'flashcard_group_pricing', label: 'Bảng Giá Nhóm' },
          { type: 'flashcard_contact_notice', label: 'Kênh Hỗ Trợ' },
          { type: 'flashcard_banner', label: 'Banner' },
          { type: 'custom_html', label: 'Mã HTML' },
        ]}
        renderCustomEditor={(block, onUpdate) => {
          if (block.type === 'flashcard_hero') {
            return (
              <HeroBlockEditor
                config={block.config as FlashcardHeroBlockConfig}
                onUpdate={onUpdate}
              />
            );
          }
          if (block.type === 'flashcard_features') {
            return (
              <FeaturesBlockEditor
                config={block.config as FlashcardFeaturesBlockConfig}
                onUpdate={onUpdate}
              />
            );
          }
          if (block.type === 'flashcard_free_tier') {
            return (
              <FreeTierBlockEditor
                config={block.config as FlashcardFreeTierBlockConfig}
                onUpdate={onUpdate}
              />
            );
          }
          if (block.type === 'flashcard_pricing_packages') {
            return (
              <PricingBlockEditor
                config={block.config as FlashcardPricingBlockConfig}
                onUpdate={onUpdate}
              />
            );
          }
          if (block.type === 'flashcard_group_pricing') {
            return (
              <GroupPricingBlockEditor
                config={block.config as FlashcardGroupPricingBlockConfig}
                onUpdate={onUpdate}
              />
            );
          }
          if (block.type === 'flashcard_contact_notice') {
            return (
              <ContactNoticeBlockEditor
                config={block.config as FlashcardContactNoticeBlockConfig}
                onUpdate={onUpdate}
              />
            );
          }
          if (block.type === 'flashcard_banner') {
            return (
              <BannerBlockEditor
                config={block.config as FlashcardBannerBlockConfig}
                onUpdate={onUpdate}
              />
            );
          }
          return null;
        }}
      />
        </>
      )}
    </div>
  );
};

// ============================================================================
// CÁC SUB-COMPONENT SOẠN THẢO RIÊNG BIỆT CHO TỪNG LOẠI KHỐI
// ============================================================================

// 1. SOẠN THẢO KHỐI HERO
const HeroBlockEditor: React.FC<{
  config: FlashcardHeroBlockConfig;
  onUpdate: (cfg: FlashcardHeroBlockConfig) => void;
}> = ({ config, onUpdate }) => {
  const ytId = extractYoutubeId(config.youtube_url_or_id);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-[11px] font-bold text-gray-700 mb-1">
          Tiêu đề chính
        </label>
        <input
          type="text"
          value={config.title}
          onChange={(e) => onUpdate({ ...config, title: e.target.value })}
          className="w-full text-xs border border-gray-200 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] outline-none"
          placeholder="Flashcard Huy Tutor"
        />
      </div>

      <RichTextBlockInput
        label="Slogan / Phụ đề"
        value={config.subtitle || ''}
        format={config.subtitle_format}
        onChangeValue={(val) => onUpdate({ ...config, subtitle: val })}
        onChangeFormat={(fmt) => onUpdate({ ...config, subtitle_format: fmt })}
        rows={2}
        placeholder="Chủ động - Mọi lúc - Mọi nơi"
      />

      <div>
        <label className="block text-[11px] font-bold text-gray-700 mb-1">
          Loại Video hiển thị
        </label>
        <div className="grid grid-cols-3 gap-2">
          {[
            { id: 'cover_only', label: 'Bìa minh họa (Mẫu gốc)' },
            { id: 'youtube', label: 'Video YouTube (Embed)' },
            { id: 'r2_video', label: 'Video MP4 R2' },
          ].map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => onUpdate({ ...config, video_type: mode.id as any })}
              className={`py-2 px-2.5 text-xs font-bold rounded-sm border text-center transition ${
                config.video_type === mode.id
                  ? 'border-[#e60049] bg-pink-50 text-[#e60049]'
                  : 'border-gray-200 hover:bg-gray-50 text-gray-700'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {config.video_type === 'youtube' && (
        <div className="p-3 bg-gray-50 border border-gray-200 rounded space-y-2">
          <label className="block text-[11px] font-bold text-gray-700">
            Đường dẫn YouTube hoặc Video ID
          </label>
          <input
            type="text"
            value={config.youtube_url_or_id || ''}
            onChange={(e) => onUpdate({ ...config, youtube_url_or_id: e.target.value })}
            className="w-full text-xs border border-gray-200 rounded px-2.5 py-1.5 focus:border-[#e60049] outline-none"
            placeholder="Ví dụ: https://www.youtube.com/watch?v=... hoặc dQw4w9WgXcQ"
          />
          {ytId && (
            <div className="text-[10px] text-emerald-600 font-medium">
              ✔ Đã nhận diện YouTube Video ID: <code>{ytId}</code>
            </div>
          )}
        </div>
      )}

      {config.video_type === 'r2_video' && (
        <div className="p-3 bg-gray-50 border border-gray-200 rounded space-y-2">
          <label className="block text-[11px] font-bold text-gray-700">
            URL Video MP4 (Cloudflare R2)
          </label>
          <input
            type="text"
            value={config.r2_video_url || ''}
            onChange={(e) => onUpdate({ ...config, r2_video_url: e.target.value })}
            className="w-full text-xs border border-gray-200 rounded px-2.5 py-1.5 focus:border-[#e60049] outline-none"
            placeholder="https://pub-....r2.dev/flashcard-intro.mp4"
          />
        </div>
      )}

      <div>
        <R2ImageUploader
          label="Ảnh bìa Video tùy chỉnh (Cloudflare R2)"
          helperText="Ảnh bìa xem trước cho video intro flashcard (tỉ lệ 16:9 khuyên dùng)."
          imageUrl={config.cover_image_url || ''}
          onUrlChange={(url) => onUpdate({ ...config, cover_image_url: url })}
          folder="flashcards"
          pageLevel1="landing"
          pageLevel2="hero"
          fitMode="contain"
          maxPreviewHeight="max-h-32"
          aspectRatioHint="16:9"
        />
      </div>
    </div>
  );
};

// 2. SOẠN THẢO KHỐI TÍNH NĂNG (FEATURES)
const FeaturesBlockEditor: React.FC<{
  config: FlashcardFeaturesBlockConfig;
  onUpdate: (cfg: FlashcardFeaturesBlockConfig) => void;
}> = ({ config, onUpdate }) => {
  const { demo_card, cta_button, features } = config;
  const [newFeatureText, setNewFeatureText] = useState('');

  const handleAddFeature = () => {
    if (!newFeatureText.trim()) return;
    onUpdate({
      ...config,
      features: [...(features || []), newFeatureText.trim()],
    });
    setNewFeatureText('');
  };

  const handleRemoveFeature = (idx: number) => {
    onUpdate({
      ...config,
      features: (features || []).filter((_, i) => i !== idx),
    });
  };

  return (
    <div className="space-y-4">
      {/* CỘT TRÁI: DEMO CARD */}
      <div className="p-3 bg-gray-50 border border-gray-200 rounded-md space-y-3">
        <span className="text-xs font-bold text-gray-800 block">
          1. Thẻ từ vựng Demo (Cột trái)
        </span>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] text-gray-500 font-bold block mb-0.5">Tiêu đề bài</label>
            <input
              type="text"
              value={demo_card.unit_title}
              onChange={(e) =>
                onUpdate({
                  ...config,
                  demo_card: { ...demo_card, unit_title: e.target.value },
                })
              }
              className="w-full text-xs border border-gray-200 rounded px-2 py-1 outline-none"
              placeholder="Đề 1"
            />
          </div>

          <div>
            <label className="text-[10px] text-gray-500 font-bold block mb-0.5">Từ vựng</label>
            <input
              type="text"
              value={demo_card.word}
              onChange={(e) =>
                onUpdate({
                  ...config,
                  demo_card: { ...demo_card, word: e.target.value },
                })
              }
              className="w-full text-xs border border-gray-200 rounded px-2 py-1 outline-none"
              placeholder="groundbreaking"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] text-gray-500 font-bold block mb-0.5">Phiên âm</label>
            <input
              type="text"
              value={demo_card.phonetic}
              onChange={(e) =>
                onUpdate({
                  ...config,
                  demo_card: { ...demo_card, phonetic: e.target.value },
                })
              }
              className="w-full text-xs border border-gray-200 rounded px-2 py-1 outline-none"
              placeholder="/ˈɡraʊndbreɪkɪŋ/"
            />
          </div>

          <div>
            <label className="text-[10px] text-gray-500 font-bold block mb-0.5">Định nghĩa</label>
            <input
              type="text"
              value={demo_card.meaning}
              onChange={(e) =>
                onUpdate({
                  ...config,
                  demo_card: { ...demo_card, meaning: e.target.value },
                })
              }
              className="w-full text-xs border border-gray-200 rounded px-2 py-1 outline-none"
              placeholder="mang tính đột phá, tiên phong (adj)"
            />
          </div>
        </div>

        <div>
          <R2ImageUploader
            label="Ảnh chụp màn hình App Flashcard thay thế (Cloudflare R2)"
            helperText="Ảnh chụp minh họa giao diện hoặc tính năng học flashcard."
            imageUrl={demo_card.image_url || ''}
            onUrlChange={(url) =>
              onUpdate({
                ...config,
                demo_card: { ...demo_card, image_url: url },
              })
            }
            folder="flashcards"
            pageLevel1="landing"
            pageLevel2="features"
            fitMode="contain"
            maxPreviewHeight="max-h-32"
          />
        </div>
      </div>

      {/* NÚT CTA */}
      <div className="p-3 bg-gray-50 border border-gray-200 rounded-md space-y-2.5">
        <span className="text-xs font-bold text-gray-800 block">2. Nút Hành động (CTA Button)</span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label className="text-[10px] text-gray-500 font-bold block mb-0.5">Nhãn nút</label>
            <input
              type="text"
              value={cta_button.text}
              onChange={(e) =>
                onUpdate({
                  ...config,
                  cta_button: { ...cta_button, text: e.target.value },
                })
              }
              className="w-full text-xs border border-gray-200 rounded px-2 py-1 outline-none bg-white"
              placeholder="Trải nghiệm ngay"
            />
          </div>
          <div>
            <label className="text-[10px] text-gray-500 font-bold block mb-0.5">Hành động khi bấm</label>
            <select
              value={cta_button.action_type || 'flashcard_app'}
              onChange={(e) =>
                onUpdate({
                  ...config,
                  cta_button: {
                    ...cta_button,
                    action_type: e.target.value as FlashcardFeaturesBlockConfig['cta_button']['action_type'],
                  },
                })
              }
              className="w-full text-xs border border-gray-200 rounded px-2 py-1 outline-none bg-white"
            >
              <option value="flashcard_app">Mở ứng dụng Flashcard (FLASHCARD_URL + đường dẫn)</option>
              <option value="register_page">Chuyển đến /flashcard/dang-ky</option>
              <option value="link">Liên kết tùy chỉnh</option>
              <option value="buy_package">Chuyển đến trang đăng ký gói cá nhân</option>
            </select>
          </div>
        </div>
        {cta_button.action_type === 'flashcard_app' && (
          <div>
            <label className="text-[10px] text-gray-500 font-bold block mb-0.5">
              Đường dẫn tương đối trên ứng dụng Flashcard (tự nối sau biến môi trường FLASHCARD_URL)
            </label>
            <input
              type="text"
              value={cta_button.target_path || ''}
              onChange={(e) =>
                onUpdate({
                  ...config,
                  cta_button: { ...cta_button, target_path: e.target.value },
                })
              }
              className="w-full text-xs border border-gray-200 rounded px-2 py-1 outline-none bg-white"
              placeholder="/decks/<deck-id>"
            />
          </div>
        )}
        {cta_button.action_type === 'link' && (
          <div>
            <label className="text-[10px] text-gray-500 font-bold block mb-0.5">
              Đường dẫn đích (ưu tiên đường dẫn nội bộ)
            </label>
            <input
              type="text"
              value={cta_button.target_url || ''}
              onChange={(e) =>
                onUpdate({
                  ...config,
                  cta_button: { ...cta_button, target_url: e.target.value },
                })
              }
              className="w-full text-xs border border-gray-200 rounded px-2 py-1 outline-none bg-white"
              placeholder="/flashcard/dang-ky"
            />
          </div>
        )}
        {cta_button.action_type === 'buy_package' && (
          <div>
            <label className="text-[10px] text-gray-500 font-bold block mb-0.5">Giá gói tham chiếu</label>
            <NumericInput
              min={0}
              value={cta_button.package_price ?? 0}
              fallbackValue={0}
              onValueChange={(val) =>
                onUpdate({
                  ...config,
                  cta_button: { ...cta_button, package_price: val },
                })
              }
              className="w-full text-xs border border-gray-200 rounded px-2 py-1 outline-none bg-white"
            />
          </div>
        )}
      </div>

      {/* DANH SÁCH TÍNH NĂNG NỔI BẬT */}
      <div className="p-3 bg-gray-50 border border-gray-200 rounded-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold text-gray-800">
            3. Danh sách gạch đầu dòng tính năng ({features?.length || 0})
          </span>
          <FormatModeSwitcher
            value={config.features_format}
            onChange={(fmt) => onUpdate({ ...config, features_format: fmt })}
          />
        </div>

        <div className="space-y-1.5">
          {(features || []).map((feat, idx) => (
            <div key={idx} className="flex items-center gap-2 bg-white p-1.5 border border-gray-200 rounded-sm">
              <span className="text-[10px] font-bold text-gray-400 w-4 text-center">{idx + 1}</span>
              <input
                type="text"
                value={feat}
                onChange={(e) => {
                  const val = e.target.value;
                  const next = [...(features || [])];
                  next[idx] = val;
                  onUpdate({ ...config, features: next });
                }}
                className="flex-1 text-xs border-0 outline-none text-gray-800"
              />
              <button
                type="button"
                onClick={() => handleRemoveFeature(idx)}
                className="text-gray-400 hover:text-red-600 text-xs px-1"
                title="Xóa"
              >
                ✕
              </button>
            </div>
          ))}
        </div>

        <div className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={newFeatureText}
            onChange={(e) => setNewFeatureText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddFeature();
              }
            }}
            className="flex-1 text-xs border border-gray-200 rounded-sm px-2.5 py-1.5 outline-none focus:border-[#e60049]"
            placeholder="Nhập tính năng mới rồi nhấn Thêm..."
          />
          <button
            type="button"
            onClick={handleAddFeature}
            className="px-3 py-1.5 bg-gray-800 hover:bg-black text-white text-xs font-bold rounded"
          >
            + Thêm
          </button>
        </div>
      </div>
    </div>
  );
};

// 3. SOẠN THẢO KHỐI GÓI MIỄN PHÍ
const FreeTierBlockEditor: React.FC<{
  config: FlashcardFreeTierBlockConfig;
  onUpdate: (cfg: FlashcardFreeTierBlockConfig) => void;
}> = ({ config, onUpdate }) => {
  const [newRule, setNewRule] = useState('');

  const handleAddRule = () => {
    if (!newRule.trim()) return;
    onUpdate({
      ...config,
      rules: [...(config.rules || []), newRule.trim()],
    });
    setNewRule('');
  };

  const handleRemoveRule = (idx: number) => {
    onUpdate({
      ...config,
      rules: (config.rules || []).filter((_, i) => i !== idx),
    });
  };

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-[11px] font-bold text-gray-700 mb-1">
          Tiêu đề phần
        </label>
        <input
          type="text"
          value={config.title}
          onChange={(e) => onUpdate({ ...config, title: e.target.value })}
          className="w-full text-xs border border-gray-200 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] outline-none"
        />
      </div>

      <RichTextBlockInput
        label="Mô tả điều kiện áp dụng"
        value={config.description || ''}
        format={config.content_format}
        onChangeValue={(val) => onUpdate({ ...config, description: val })}
        onChangeFormat={(fmt) => onUpdate({ ...config, content_format: fmt })}
        rows={3}
      />

      <div>
        <label className="block text-[11px] font-bold text-gray-700 mb-1">
          Tiêu đề danh sách điều kiện
        </label>
        <input
          type="text"
          value={config.rules_title || ''}
          onChange={(e) => onUpdate({ ...config, rules_title: e.target.value })}
          className="w-full text-xs border border-gray-200 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] outline-none"
        />
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="block text-[11px] font-bold text-gray-700">
            Các điều khoản quy định số lượng tài khoản:
          </label>
          <FormatModeSwitcher
            value={config.rules_format}
            onChange={(fmt) => onUpdate({ ...config, rules_format: fmt })}
          />
        </div>
        {(config.rules || []).map((rule, idx) => (
          <div key={idx} className="flex items-start gap-2 bg-gray-50 p-2 border border-gray-200 rounded-sm">
            <textarea
              rows={2}
              value={rule}
              onChange={(e) => {
                const next = [...(config.rules || [])];
                next[idx] = e.target.value;
                onUpdate({ ...config, rules: next });
              }}
              className="flex-1 text-xs border border-gray-200 rounded-sm p-1 outline-none bg-white"
            />
            <button
              type="button"
              onClick={() => handleRemoveRule(idx)}
              className="text-gray-400 hover:text-red-600 text-xs px-1"
            >
              ✕
            </button>
          </div>
        ))}

        <div className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={newRule}
            onChange={(e) => setNewRule(e.target.value)}
            className="flex-1 text-xs border border-gray-200 rounded px-2 py-1.5 outline-none focus:border-[#e60049]"
            placeholder="Thêm điều khoản mới..."
          />
          <button
            type="button"
            onClick={handleAddRule}
            className="px-3 py-1.5 bg-gray-800 hover:bg-black text-white text-xs font-bold rounded"
          >
            + Thêm
          </button>
        </div>
      </div>
    </div>
  );
};

// 4. SOẠN THẢO KHỐI BỐN GÓI CÁ NHÂN (PRICING)
const PricingBlockEditor: React.FC<{
  config: FlashcardPricingBlockConfig;
  onUpdate: (cfg: FlashcardPricingBlockConfig) => void;
}> = ({ config, onUpdate }) => {
  const handleAddPackage = () => {
    const newPkg: FlashcardIndividualPackageItem = {
      id: `pkg-${Date.now()}`,
      label: 'GÓI MỚI',
      price: 100000,
      price_text: '100.000đ',
      badge_text: '1 tài khoản cá nhân',
    };
    onUpdate({
      ...config,
      packages: [...(config.packages || []), newPkg],
    });
  };

  const handleRemovePackage = (id: string) => {
    onUpdate({
      ...config,
      packages: config.packages.filter((p) => p.id !== id),
    });
  };

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-[11px] font-bold text-gray-700 mb-1">
          Tiêu đề phần
        </label>
        <input
          type="text"
          value={config.title}
          onChange={(e) => onUpdate({ ...config, title: e.target.value })}
          className="w-full text-xs border border-gray-200 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] outline-none"
        />
      </div>

      <RichTextBlockInput
        label="Mô tả quyền lợi"
        value={config.benefit_text || ''}
        format={config.benefit_format}
        onChangeValue={(val) => onUpdate({ ...config, benefit_text: val })}
        onChangeFormat={(fmt) => onUpdate({ ...config, benefit_format: fmt })}
        rows={2}
      />

      <label className="flex items-center gap-2 text-xs font-bold text-gray-800 bg-pink-50 border border-pink-200 rounded-sm px-3 py-2 cursor-pointer">
        <input
          type="checkbox"
          checked={config.sync_from_pricing_engine !== false}
          onChange={(e) => onUpdate({ ...config, sync_from_pricing_engine: e.target.checked })}
          className="accent-[#e60049]"
        />
        <span>Tự động đồng bộ danh sách &amp; giá từ Bảng giá A.I (tab 1)</span>
      </label>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-gray-800">
            Danh sách các gói cá nhân ({config.packages?.length || 0})
          </span>
          <button
            type="button"
            onClick={handleAddPackage}
            className="text-[11px] px-2.5 py-1 bg-[#e60049] text-white font-bold rounded"
          >
            + Thêm gói
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(config.packages || []).map((pkg, idx) => (
            <div key={pkg.id || idx} className="p-3 border border-gray-200 bg-gray-50 rounded space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#e60049]">Gói #{idx + 1}</span>
                <button
                  type="button"
                  onClick={() => handleRemovePackage(pkg.id)}
                  className="text-gray-400 hover:text-red-600 text-xs"
                >
                  ✕ Xóa
                </button>
              </div>

              <div>
                <label className="text-[10px] text-gray-500 font-bold block">Tên gói</label>
                <input
                  type="text"
                  value={pkg.label}
                  onChange={(e) => {
                    const next = [...config.packages];
                    next[idx] = { ...pkg, label: e.target.value };
                    onUpdate({ ...config, packages: next });
                  }}
                  className="w-full text-xs border border-gray-200 rounded px-2 py-1 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-gray-500 font-bold block">Giá (VNĐ)</label>
                  <NumericInput
                    min={0}
                    value={pkg.price}
                    fallbackValue={0}
                    onValueChange={(val) => {
                      const next = [...config.packages];
                      next[idx] = {
                        ...pkg,
                        price: val,
                        price_text: formatVnd(val),
                      };
                      onUpdate({ ...config, packages: next });
                    }}
                    className="w-full text-xs border border-gray-200 rounded px-2 py-1 outline-none"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-gray-500 font-bold block">Badge phụ</label>
                  <input
                    type="text"
                    value={pkg.badge_text || ''}
                    onChange={(e) => {
                      const next = [...config.packages];
                      next[idx] = { ...pkg, badge_text: e.target.value };
                      onUpdate({ ...config, packages: next });
                    }}
                    className="w-full text-xs border border-gray-200 rounded px-2 py-1 outline-none"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

// 5. SOẠN THẢO BẢNG GIÁ QUY MÔ NHÓM (GROUP PRICING)
const GroupPricingBlockEditor: React.FC<{
  config: FlashcardGroupPricingBlockConfig;
  onUpdate: (cfg: FlashcardGroupPricingBlockConfig) => void;
}> = ({ config, onUpdate }) => {
  const { columns, tiers, cta_button_text } = config;

  const handleAddTier = () => {
    const newTier: FlashcardGroupTierRow = {
      tier_name: 'Nhóm mới',
      prices: (columns || []).map(() => '0 đ'),
    };
    onUpdate({
      ...config,
      tiers: [...(tiers || []), newTier],
    });
  };

  const handleRemoveTier = (idx: number) => {
    onUpdate({
      ...config,
      tiers: tiers.filter((_, i) => i !== idx),
    });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="flex items-center gap-2 text-xs font-bold text-gray-800 bg-pink-50 border border-pink-200 rounded-sm px-3 py-2 cursor-pointer">
          <input
            type="checkbox"
            checked={config.sync_from_pricing_engine !== false}
            onChange={(e) => onUpdate({ ...config, sync_from_pricing_engine: e.target.checked })}
            className="accent-[#e60049]"
          />
          <span>Đồng bộ bảng báo giá động từ CMS (tab 1)</span>
        </label>
        <label className="flex items-center gap-2 text-xs font-bold text-gray-800 bg-gray-50 border border-gray-200 rounded-sm px-3 py-2 cursor-pointer">
          <input
            type="checkbox"
            checked={config.show_word_table !== false}
            onChange={(e) => onUpdate({ ...config, show_word_table: e.target.checked })}
            className="accent-[#e60049]"
          />
          <span>Hiển thị kèm Bảng B (Tài liệu Word đã mua)</span>
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className="block text-[11px] font-bold text-gray-700 mb-1">
            Nhãn nút Đăng ký cuối bảng
          </label>
          <input
            type="text"
            value={cta_button_text || ''}
            onChange={(e) => onUpdate({ ...config, cta_button_text: e.target.value })}
            className="w-full text-xs border border-gray-200 rounded px-2.5 py-1.5 focus:border-[#e60049] outline-none"
            placeholder="Đăng ký ngay tài khoản"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold text-gray-700 mb-1">
            Đường dẫn đích khi bấm nút
          </label>
          <input
            type="text"
            value={config.cta_target_url || ''}
            onChange={(e) => onUpdate({ ...config, cta_target_url: e.target.value })}
            className="w-full text-xs border border-gray-200 rounded px-2.5 py-1.5 focus:border-[#e60049] outline-none"
            placeholder="/flashcard/dang-ky"
          />
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-gray-800">
            Ma trận bảng giá theo quy mô nhóm
          </span>
          <button
            type="button"
            onClick={handleAddTier}
            className="text-[11px] px-2.5 py-1 bg-gray-900 text-white font-bold rounded"
          >
            + Thêm dòng nhóm
          </button>
        </div>

        <div className="overflow-x-auto border border-gray-200 rounded">
          <table className="w-full text-xs text-left">
            <thead className="bg-gray-100 text-gray-700 font-bold border-b border-gray-200">
              <tr>
                <th className="p-2 w-32">Quy mô nhóm</th>
                {(columns || []).map((col, idx) => (
                  <th key={idx} className="p-2">
                    <input
                      type="text"
                      value={col}
                      onChange={(e) => {
                        const nextCols = [...columns];
                        nextCols[idx] = e.target.value;
                        onUpdate({ ...config, columns: nextCols });
                      }}
                      className="w-full font-bold bg-transparent border-0 outline-none"
                    />
                  </th>
                ))}
                <th className="p-2 w-8"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {(tiers || []).map((tier, rIdx) => (
                <tr key={rIdx} className="hover:bg-gray-50">
                  <td className="p-1.5">
                    <input
                      type="text"
                      value={tier.tier_name}
                      onChange={(e) => {
                        const nextTiers = [...tiers];
                        nextTiers[rIdx] = { ...tier, tier_name: e.target.value };
                        onUpdate({ ...config, tiers: nextTiers });
                      }}
                      className="w-full border border-gray-200 rounded px-1.5 py-1 text-xs outline-none"
                    />
                  </td>
                  {(tier.prices || []).map((pVal, cIdx) => (
                    <td key={cIdx} className="p-1.5">
                      <input
                        type="text"
                        value={pVal}
                        onChange={(e) => {
                          const nextTiers = [...tiers];
                          const nextPrices = [...(tier.prices || [])];
                          nextPrices[cIdx] = e.target.value;
                          nextTiers[rIdx] = { ...tier, prices: nextPrices };
                          onUpdate({ ...config, tiers: nextTiers });
                        }}
                        className="w-full border border-gray-200 rounded px-1.5 py-1 text-xs outline-none"
                      />
                    </td>
                  ))}
                  <td className="p-1.5 text-center">
                    <button
                      type="button"
                      onClick={() => handleRemoveTier(rIdx)}
                      className="text-gray-400 hover:text-red-600 text-xs"
                      title="Xóa dòng"
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// 6. SOẠN THẢO KHỐI HƯỚNG DẪN & LIÊN HỆ
const ContactNoticeBlockEditor: React.FC<{
  config: FlashcardContactNoticeBlockConfig;
  onUpdate: (cfg: FlashcardContactNoticeBlockConfig) => void;
}> = ({ config, onUpdate }) => {
  return (
    <div className="space-y-4">
      <RichTextBlockInput
        label="Hướng dẫn đặt số lượng lớn (Dành cho Thầy/Cô)"
        value={config.bulk_order_text || ''}
        format={config.bulk_order_format}
        onChangeValue={(val) => onUpdate({ ...config, bulk_order_text: val })}
        onChangeFormat={(fmt) => onUpdate({ ...config, bulk_order_format: fmt })}
        rows={3}
      />

      <RichTextBlockInput
        label="Thông báo sau khi đăng ký & kiểm tra hộp thư"
        value={config.delivery_notice_text || ''}
        format={config.delivery_notice_format}
        onChangeValue={(val) => onUpdate({ ...config, delivery_notice_text: val })}
        onChangeFormat={(fmt) => onUpdate({ ...config, delivery_notice_format: fmt })}
        rows={3}
      />

      <div className="p-3 bg-pink-50 border border-pink-100 rounded-sm text-[11px] text-pink-800 space-y-1">
        <div className="font-bold">Lưu ý tuân thủ quy chuẩn bảo mật:</div>
        <div>
          Đường link Fanpage và Email hỗ trợ được tự động kế thừa từ mục <strong>Cài đặt hệ thống (SiteConfigs)</strong>. Bạn không cần nhập cứng link hoặc email để tránh lộ hoặc sai lệch thông tin.
        </div>
      </div>
    </div>
  );
};

// 7. SOẠN THẢO BANNER
const BannerBlockEditor: React.FC<{
  config: FlashcardBannerBlockConfig;
  onUpdate: (cfg: FlashcardBannerBlockConfig) => void;
}> = ({ config, onUpdate }) => {
  return (
    <div className="space-y-4">
      <div>
        <R2ImageUploader
          label="Ảnh Banner Flashcard (Cloudflare R2)"
          helperText="Banner quảng bá phân hệ flashcard (khuyên dùng tỉ lệ ngang 1200x300 hoặc 1920x450 px)."
          imageUrl={config.banner_url || ''}
          onUrlChange={(url) => onUpdate({ ...config, banner_url: url })}
          folder="flashcards"
          pageLevel1="landing"
          pageLevel2="banner"
          fitMode="contain"
          maxPreviewHeight="max-h-32"
          aspectRatioHint="1200x300 hoặc 1920x450 px"
        />
      </div>

      <div>
        <label className="block text-[11px] font-bold text-gray-700 mb-1">
          Đường dẫn khi click (Tùy chọn)
        </label>
        <input
          type="text"
          value={config.link_url || ''}
          onChange={(e) => onUpdate({ ...config, link_url: e.target.value })}
          className="w-full text-xs border border-gray-200 rounded px-2.5 py-1.5 focus:border-[#e60049] outline-none"
          placeholder="/combo-thpt hoặc liên kết ngoài"
        />
      </div>
    </div>
  );
};

