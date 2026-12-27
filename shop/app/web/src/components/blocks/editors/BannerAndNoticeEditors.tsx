import React from 'react';
import {
  BottomCtaBlockConfig,
  CategoryNoticeBlockConfig,
  ComboNoticeBlockConfig,
  FlashcardContactNoticeBlockConfig,
  HomepageNoticeTextConfig,
} from '../../../types';
import { R2ImageUploader } from '../../media/R2ImageUploader';
import { RichTextBlockInput } from '../RichTextBlockInput';
import { UniversalBlockEditorProps } from './editorTypes';

export const BannerAndNoticeEditors: React.FC<UniversalBlockEditorProps> = ({
  block,
  onUpdateConfig,
}) => {
  const cfg = block.config || {};

  // ==========================================
  // 5. BANNER (Chung cho Top, Bottom, Combo, Category, Flashcard)
  // ==========================================
  if (
    block.type === 'top_banner' ||
    block.type === 'bottom_banner' ||
    block.type === 'combo_banner' ||
    block.type === 'category_banner' ||
    block.type === 'flashcard_banner'
  ) {
    const bannerUrl = cfg.image_url || cfg.banner_url || '';
    const linkUrl = cfg.link_url || '';
    const title = cfg.title || cfg.header_label || '';

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Tiêu đề / Nhãn Banner (nếu có)</label>
            <input
              type="text"
              value={title}
              onChange={(e) => onUpdateConfig({ title: e.target.value, header_label: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
              placeholder="Ưu đãi từ 15% khi mua Combo"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Đường dẫn khi click (Link URL)</label>
            <input
              type="text"
              value={linkUrl}
              onChange={(e) => onUpdateConfig({ link_url: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
              placeholder="/combo-thpt hoặc https://..."
            />
          </div>
        </div>

        <R2ImageUploader
          label="Tải ảnh Banner ngang (Cloudflare R2)"
          imageUrl={bannerUrl}
          onUrlChange={(url) => onUpdateConfig({ image_url: url, banner_url: url })}
          folder="banners"
          aspectRatioHint="Khuyến nghị tỉ lệ ngang 1200x300 hoặc 1920x450"
        />
      </div>
    );
  }

  // ==========================================
  // 8. HỘP GHI CHÚ / THÔNG BÁO (Tách riêng từng loại khối Notice)
  // ==========================================
  if (block.type === 'notice_text') {
    const noticeCfg = cfg as HomepageNoticeTextConfig;
    return (
      <div className="space-y-4">
        <RichTextBlockInput
          label="Nội dung thông báo / Ghi chú"
          value={noticeCfg.text || ''}
          format={noticeCfg.content_format}
          onChangeValue={(val) => onUpdateConfig({ text: val })}
          onChangeFormat={(fmt) => onUpdateConfig({ content_format: fmt })}
          rows={3}
          placeholder="Nội dung thông báo..."
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Chữ trên nút CTA (nếu có)</label>
            <input
              type="text"
              value={noticeCfg.cta_button_text || ''}
              onChange={(e) => onUpdateConfig({ cta_button_text: e.target.value })}
              className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049]"
              placeholder="Tham gia ngay / Đăng ký"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Link nút CTA</label>
            <input
              type="text"
              value={noticeCfg.cta_button_link || ''}
              onChange={(e) => onUpdateConfig({ cta_button_link: e.target.value })}
              className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049]"
              placeholder="/combo-thpt"
            />
          </div>
        </div>
      </div>
    );
  }

  if (block.type === 'category_notice') {
    const catNoticeCfg = cfg as CategoryNoticeBlockConfig;
    return (
      <div className="space-y-4">
        <div>
          <label className="block font-bold text-gray-700 mb-1 text-xs">
            Màu nền hộp thông báo
          </label>
          <select
            value={catNoticeCfg.bg_style || 'pink'}
            onChange={(e) =>
              onUpdateConfig({ bg_style: e.target.value as 'pink' | 'gray' | 'white' })
            }
            className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
          >
            <option value="pink">Hồng nhạt (Nổi bật chuẩn Shop)</option>
            <option value="gray">Xám nhạt (Trung tính)</option>
            <option value="white">Trắng (Viền mảnh)</option>
          </select>
        </div>

        <RichTextBlockInput
          label="Tiêu đề thông báo (tùy chọn)"
          value={catNoticeCfg.title || ''}
          format={catNoticeCfg.title_format}
          onChangeValue={(val) => onUpdateConfig({ title: val })}
          onChangeFormat={(fmt) => onUpdateConfig({ title_format: fmt })}
          rows={2}
          allowInlinePreview={true}
          placeholder="Lưu ý dành cho Quý Thầy/Cô..."
        />

        <RichTextBlockInput
          label="Nội dung thông báo / Ghi chú"
          value={catNoticeCfg.content || ''}
          format={catNoticeCfg.content_format}
          onChangeValue={(val) => onUpdateConfig({ content: val })}
          onChangeFormat={(fmt) => onUpdateConfig({ content_format: fmt })}
          rows={4}
          placeholder="Nội dung thông báo..."
        />
      </div>
    );
  }

  if (block.type === 'combo_notice') {
    const comboNoticeCfg = cfg as ComboNoticeBlockConfig;
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1 text-xs">
              Nhãn huy hiệu (Badge label)
            </label>
            <input
              type="text"
              value={comboNoticeCfg.badge_label || ''}
              onChange={(e) => onUpdateConfig({ badge_label: e.target.value })}
              className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
              placeholder="LƯU Ý / QUAN TRỌNG"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1 text-xs">
              Màu sắc chủ đề (Theme)
            </label>
            <select
              value={comboNoticeCfg.theme || 'pink'}
              onChange={(e) =>
                onUpdateConfig({
                  theme: e.target.value as 'pink' | 'amber' | 'sky' | 'emerald',
                })
              }
              className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
            >
              <option value="pink">Hồng (Pink - Mặc định)</option>
              <option value="amber">Vàng cam (Amber)</option>
              <option value="sky">Xanh dương (Sky)</option>
              <option value="emerald">Xanh ngọc (Emerald)</option>
            </select>
          </div>
        </div>

        <RichTextBlockInput
          label="Nội dung thông báo / Ghi chú"
          value={comboNoticeCfg.content || ''}
          format={comboNoticeCfg.content_format}
          onChangeValue={(val) => onUpdateConfig({ content: val })}
          onChangeFormat={(fmt) => onUpdateConfig({ content_format: fmt })}
          rows={3}
          placeholder="Nội dung thông báo..."
        />
      </div>
    );
  }

  if (block.type === 'flashcard_contact_notice') {
    const contactCfg = cfg as FlashcardContactNoticeBlockConfig;
    return (
      <div className="space-y-4">
        <RichTextBlockInput
          label="Nội dung liên hệ đặt mua số lượng lớn"
          value={contactCfg.bulk_order_text || ''}
          format={contactCfg.bulk_order_format}
          onChangeValue={(val) => onUpdateConfig({ bulk_order_text: val })}
          onChangeFormat={(fmt) => onUpdateConfig({ bulk_order_format: fmt })}
          rows={3}
          placeholder="Với giáo viên, trường học hoặc trung tâm muốn mua số lượng lớn, vui lòng liên hệ..."
        />

        <RichTextBlockInput
          label="Thông báo thời gian giao nhận / kích hoạt"
          value={contactCfg.delivery_notice_text || ''}
          format={contactCfg.delivery_notice_format}
          onChangeValue={(val) => onUpdateConfig({ delivery_notice_text: val })}
          onChangeFormat={(fmt) => onUpdateConfig({ delivery_notice_format: fmt })}
          rows={3}
          placeholder="Hệ thống tự động kích hoạt tài khoản ngay sau khi thanh toán..."
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1 text-xs">
              Email liên hệ tùy chỉnh (tùy chọn)
            </label>
            <input
              type="text"
              value={contactCfg.custom_email || ''}
              onChange={(e) => onUpdateConfig({ custom_email: e.target.value })}
              className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
              placeholder="Để trống sẽ dùng email hệ thống"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1 text-xs">
              Link Fanpage tùy chỉnh (tùy chọn)
            </label>
            <input
              type="text"
              value={contactCfg.custom_fanpage_url || ''}
              onChange={(e) => onUpdateConfig({ custom_fanpage_url: e.target.value })}
              className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
              placeholder="Để trống sẽ dùng Fanpage trong Footer"
            />
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // 10. CHUYỂN ĐỔI & CTA (bottom_cta, combo_bottom_cta)
  // ==========================================
  if (block.type === 'bottom_cta') {
    const bottomCfg = cfg as BottomCtaBlockConfig;
    return (
      <div className="space-y-4 text-xs">
        <RichTextBlockInput
          label="Dòng chữ cảm ơn chân trang (hiển thị màu đen căn trái)"
          value={
            bottomCfg.thank_you_text !== undefined
              ? bottomCfg.thank_you_text
              : 'Cảm ơn Quý Thầy/Cô và các bạn đã tham khảo tài liệu này!'
          }
          format={bottomCfg.content_format}
          onChangeValue={(val) => onUpdateConfig({ thank_you_text: val })}
          onChangeFormat={(fmt) => onUpdateConfig({ content_format: fmt })}
          rows={2}
          placeholder="Cảm ơn Quý Thầy/Cô và các bạn đã tham khảo tài liệu này!"
        />

        <RichTextBlockInput
          label="Dòng chữ phụ bên dưới lời cảm ơn (tùy chọn)"
          value={bottomCfg.sub_text || ''}
          format={bottomCfg.content_format}
          onChangeValue={(val) => onUpdateConfig({ sub_text: val })}
          onChangeFormat={(fmt) => onUpdateConfig({ content_format: fmt })}
          rows={2}
          placeholder="Thông tin bổ sung trước nút đặt hàng..."
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">
              Chữ trên nút Đặt Hàng (nút đỏ hồng)
            </label>
            <input
              type="text"
              value={bottomCfg.primary_button_text !== undefined ? bottomCfg.primary_button_text : 'Đặt hàng'}
              onChange={(e) => onUpdateConfig({ primary_button_text: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white font-bold"
              placeholder="Đặt hàng"
            />
          </div>

          <div>
            <label className="block font-bold text-gray-700 mb-1">
              Hành động nút đặt hàng
            </label>
            <select
              value={bottomCfg.primary_button_action || 'buy_now'}
              onChange={(e) => onUpdateConfig({ primary_button_action: e.target.value as any })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white font-medium"
            >
              <option value="buy_now">Mua ngay (mở modal thanh toán / chọn format)</option>
              <option value="add_to_cart">Thêm vào giỏ hàng</option>
              <option value="custom_link">Điều hướng liên kết tùy chỉnh</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">
              Chữ trên nút phụ (nút viền đen nền trắng)
            </label>
            <input
              type="text"
              value={bottomCfg.secondary_link_text !== undefined ? bottomCfg.secondary_link_text : 'Mua combo ưu đãi'}
              onChange={(e) => onUpdateConfig({ secondary_link_text: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white"
              placeholder="Mua combo ưu đãi (để trống nếu muốn ẩn)"
            />
          </div>

          <div>
            <label className="block font-bold text-gray-700 mb-1">
              Đường dẫn nút phụ (mặc định: /combo-thpt)
            </label>
            <input
              type="text"
              value={bottomCfg.secondary_link_url || '/combo-thpt'}
              onChange={(e) => onUpdateConfig({ secondary_link_url: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white"
              placeholder="/combo-thpt"
            />
          </div>
        </div>
      </div>
    );
  }

  if (block.type === 'combo_bottom_cta') {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Chữ trên nút đặt hàng</label>
            <input
              type="text"
              value={cfg.btn_title || 'ĐẶT MUA NGAY'}
              onChange={(e) => onUpdateConfig({ btn_title: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Badge giảm giá / Ưu đãi</label>
            <input
              type="text"
              value={cfg.discount_text || cfg.discount_badge || 'Giảm tới 25%'}
              onChange={(e) => onUpdateConfig({ discount_text: e.target.value, discount_badge: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
            />
          </div>
        </div>

        <RichTextBlockInput
          label="Dòng ghi chú / Cảm ơn chân trang"
          value={cfg.note_text || cfg.thank_you_text || ''}
          format={cfg.note_format}
          onChangeValue={(val) => onUpdateConfig({ note_text: val, thank_you_text: val })}
          onChangeFormat={(fmt) => onUpdateConfig({ note_format: fmt })}
          rows={2}
          placeholder="Cảm ơn Quý Thầy/Cô đã đồng hành cùng Huy Tutor."
        />
      </div>
    );
  }

  return null;
};
