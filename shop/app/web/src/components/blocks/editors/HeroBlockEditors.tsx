import React from 'react';
import {
  CategoryHeroBlockConfig,
  ComboHeroBlockConfig,
  FlashcardHeroBlockConfig,
  GiftAnchorItem,
  GiftHeroAnchorsConfig,
  HomepageHeroConfig,
  ProductHeroBlockConfig,
  ProductSpec,
} from '../../../types';
import { R2ImageUploader } from '../../media/R2ImageUploader';
import { FormatModeSwitcher, RichTextBlockInput } from '../RichTextBlockInput';
import { UniversalBlockEditorProps } from './editorTypes';

export const HeroBlockEditors: React.FC<UniversalBlockEditorProps> = ({
  block,
  onUpdateConfig,
  context,
}) => {
  const cfg = block.config || {};

  // ==========================================
  // 1. HERO TRANG CHỦ
  // ==========================================
  if (block.type === 'hero') {
    const heroCfg = cfg as HomepageHeroConfig;
    return (
      <div className="space-y-4">
        <div>
          <label className="block font-bold text-gray-700 mb-1 text-xs">
            Bố cục hiển thị (Hướng Chữ / Hình)
          </label>
          <select
            value={heroCfg.layout_direction || 'text_left_image_right'}
            onChange={(e) =>
              onUpdateConfig({
                layout_direction: e.target.value as 'text_left_image_right' | 'image_left_text_right',
              })
            }
            className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs font-medium"
          >
            <option value="text_left_image_right">Chữ bên trái — Hình bên phải (Mặc định)</option>
            <option value="image_left_text_right">Hình bên trái — Chữ bên phải</option>
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">
              Tiêu đề phụ / Dòng trên (font nhỏ, chữ đỏ)
            </label>
            <input
              type="text"
              value={heroCfg.subtitle || ''}
              onChange={(e) => onUpdateConfig({ subtitle: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
              placeholder="Thầy Huy biên soạn: Sách tài liệu tiếng Anh"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">
              Tiêu đề chính (Đỏ đậm, font lớn)
            </label>
            <input
              type="text"
              value={heroCfg.title || ''}
              onChange={(e) => onUpdateConfig({ title: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
              placeholder="Dạy & học tiếng Anh với tài nguyên"
            />
          </div>
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label className="font-bold text-gray-700">Các gạch đầu dòng cam kết (mỗi dòng một ý)</label>
            <FormatModeSwitcher
              value={heroCfg.bullets_format}
              onChange={(fmt) => onUpdateConfig({ bullets_format: fmt })}
            />
          </div>
          <textarea
            rows={4}
            value={(heroCfg.bullets || []).join('\n')}
            onChange={(e) =>
              onUpdateConfig({
                bullets: e.target.value.split('\n'),
              })
            }
            className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] focus:outline-none text-xs"
            placeholder="150+ đề thi thử, 9+ tài liệu bổ sung&#10;Hệ thống flashcard trực tuyến..."
          />
        </div>

        <R2ImageUploader
          label="Ảnh tác giả / Thầy giáo (Cloudflare R2)"
          imageUrl={heroCfg.image_url}
          onUrlChange={(url) => onUpdateConfig({ image_url: url })}
          folder="homepage/hero"
          aspectRatioHint="Khuyến nghị ảnh chân dung PNG trong suốt hoặc tỉ lệ 1:1. Nếu để trống, hệ thống tự động hiển thị ảnh Thầy Huy mặc định."
        />
      </div>
    );
  }

  // ==========================================
  // KHỐI HERO CHI TIẾT SẢN PHẨM: product_hero
  // ==========================================
  if (block.type === 'product_hero') {
    const heroCfg = cfg as ProductHeroBlockConfig;
    const specs: ProductSpec[] = Array.isArray(heroCfg.specs) ? heroCfg.specs : [];

    const handleUpdateSpec = (idx: number, patch: Partial<ProductSpec>) => {
      const next = [...specs];
      next[idx] = { ...next[idx], ...patch };
      onUpdateConfig({ specs: next });
    };

    const handleAddSpec = () => {
      onUpdateConfig({
        specs: [...specs, { label: '', val: '' }],
      });
    };

    const handleRemoveSpec = (idx: number) => {
      onUpdateConfig({
        specs: specs.filter((_, i) => i !== idx),
      });
    };

    return (
      <div className="space-y-5">
        {/* Hàng 1: Tiêu đề & Chế độ hiển thị ảnh */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">
              Tiêu đề sản phẩm (để trống sẽ dùng tiêu đề sản phẩm thực tế)
            </label>
            <input
              type="text"
              value={heroCfg.title || ''}
              onChange={(e) => onUpdateConfig({ title: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs font-semibold"
              placeholder="Đột phá đề thi THPTQG môn Tiếng Anh (B2-C2)..."
            />
          </div>

          <div>
            <label className="block font-bold text-gray-700 mb-1">
              Kiểu hiển thị ảnh bên trái
            </label>
            <select
              value={heroCfg.image_mode || 'card_box'}
              onChange={(e) => onUpdateConfig({ image_mode: e.target.value as 'card_box' | 'standalone' })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
            >
              <option value="card_box">Khung thẻ Card Box bìa sách 3D kèm Tag chữ (Khuyên dùng)</option>
              <option value="standalone">Khung ảnh bìa độc lập (ProductImageFrame)</option>
            </select>
          </div>
        </div>

        {/* Hàng 2: Tải ảnh bìa R2 & Huy hiệu */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
          <div className="sm:col-span-8">
            <R2ImageUploader
              label="Ảnh bìa / Bìa sách 3D (Cloudflare R2)"
              imageUrl={heroCfg.image_url || context?.product?.thumbnail_url || ''}
              onUrlChange={(url) => onUpdateConfig({ image_url: url })}
              folder="thumbnails"
              aspectRatioHint="Khuyến nghị ảnh mockup sách 3D trong suốt"
              successUploadToast="Đã tải ảnh bìa thành công"
              successDeleteToast="Đã xoá ảnh bìa thành công"
            />
            <p className="text-[11px] text-gray-500 mt-1">
              Ảnh bìa này được đồng bộ trực tiếp với Ảnh bìa Thumbnail (Khối 2) của sản phẩm.
            </p>
          </div>

          <div className="sm:col-span-4 space-y-3">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Huy hiệu góc ảnh</label>
              <input
                type="text"
                value={heroCfg.badge_text || ''}
                onChange={(e) => onUpdateConfig({ badge_text: e.target.value })}
                className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
                placeholder="Mới / Bestseller / Hot"
              />
            </div>

            <div>
              <label className="block font-bold text-gray-700 mb-1">
                Chữ ghi đè giá bán (tùy chọn)
              </label>
              <input
                type="text"
                value={heroCfg.price_override_text || ''}
                onChange={(e) => onUpdateConfig({ price_override_text: e.target.value })}
                className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
                placeholder="VD: Chỉ từ 130.000đ hoặc Miễn phí 100%"
              />
              <span className="text-[10px] text-gray-400 block mt-0.5">
                Để trống để hệ thống tự động hiển thị giá theo định dạng đang chọn.
              </span>
            </div>
          </div>
        </div>

        {/* Chữ mô tả trên thẻ Card Box */}
        {heroCfg.image_mode !== 'standalone' && (
          <div>
            <label className="block font-bold text-gray-700 mb-1">
              Chữ in trên thẻ Card Box (mỗi dòng một câu, dòng cuối sẽ in đậm kèm vạch đỏ)
            </label>
            <textarea
              rows={3}
              value={heroCfg.cover_tag || ''}
              onChange={(e) => onUpdateConfig({ cover_tag: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
              placeholder="Dành cho&#10;Kỳ thi THPTQG&#10;từ năm 2027"
            />
          </div>
        )}

        {/* Danh sách thông số gạch đầu dòng (specs) */}
        <div className="border border-gray-200 rounded-md p-3.5 bg-gray-50/50 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-800">
              Danh sách thông số gạch đầu dòng ({specs.length} thông số):
            </span>
            <button
              type="button"
              onClick={handleAddSpec}
              className="text-[11px] font-bold text-[#e60049] bg-white hover:bg-pink-50 border border-pink-200 px-2 py-0.5 rounded cursor-pointer"
            >
              + Thêm thông số
            </button>
          </div>

          {specs.length > 0 ? (
            <div className="space-y-2">
              {specs.map((sp, sIdx) => (
                <div key={sIdx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={sp.label || ''}
                    onChange={(e) => handleUpdateSpec(sIdx, { label: e.target.value })}
                    placeholder="Tên thông số (VD: Số trang / Định dạng / Cập nhật)"
                    className="w-1/3 border border-gray-300 rounded px-2 py-1 text-xs bg-white font-medium"
                  />
                  <input
                    type="text"
                    value={sp.val || ''}
                    onChange={(e) => handleUpdateSpec(sIdx, { val: e.target.value })}
                    placeholder="Giá trị (VD: 350 trang / File Word & PDF / Mới nhất 2026)"
                    className="flex-1 border border-gray-300 rounded px-2 py-1 text-xs bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveSpec(sIdx)}
                    className="w-6 h-6 text-red-600 hover:bg-red-50 rounded flex items-center justify-center font-bold text-xs"
                    title="Xóa thông số này"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-gray-400 italic">
              Chưa có thông số gạch đầu dòng nào. Bấm "+ Thêm thông số" để bổ sung thông số hiển thị bên dưới giá.
            </p>
          )}
        </div>

        {/* Cấu hình Nút Mua Hàng & Giỏ Hàng */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-gray-100 pt-3">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Chữ trên nút Đặt hàng chính</label>
            <input
              type="text"
              value={heroCfg.primary_cta_text || 'Đặt hàng'}
              onChange={(e) => onUpdateConfig({ primary_cta_text: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
            />
          </div>

          <div>
            <label className="block font-bold text-gray-700 mb-1">Hành động khi bấm nút chính</label>
            <select
              value={heroCfg.primary_cta_action || 'buy_now'}
              onChange={(e) =>
                onUpdateConfig({
                  primary_cta_action: e.target.value as 'buy_now' | 'add_to_cart' | 'custom_link',
                })
              }
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
            >
              <option value="buy_now">Mở phân loại / Tiến hành thanh toán (Mua ngay)</option>
              <option value="add_to_cart">Mở phân loại / Thêm vào giỏ hàng</option>
              <option value="custom_link">Chuyển hướng tới đường link liên kết tùy chỉnh</option>
            </select>
          </div>
        </div>

        {heroCfg.primary_cta_action === 'custom_link' && (
          <div>
            <label className="block font-bold text-gray-700 mb-1">Đường dẫn liên kết tùy chỉnh</label>
            <input
              type="text"
              value={heroCfg.primary_cta_link || ''}
              onChange={(e) => onUpdateConfig({ primary_cta_link: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
              placeholder="https://... hoặc /combo-thpt"
            />
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Nút Thêm vào giỏ hàng</label>
            <label className="inline-flex items-center gap-2 pt-1 cursor-pointer text-xs font-semibold text-gray-800">
              <input
                type="checkbox"
                checked={heroCfg.show_add_to_cart_button !== false}
                onChange={(e) => onUpdateConfig({ show_add_to_cart_button: e.target.checked })}
                className="accent-[#e60049] cursor-pointer"
              />
              <span>Hiển thị nút "Thêm vào giỏ hàng" bên cạnh nút chính</span>
            </label>
          </div>

          <div>
            <label className="block font-bold text-gray-700 mb-1">Bộ chọn định dạng</label>
            <label className="inline-flex items-center gap-2 pt-1 cursor-pointer text-xs font-semibold text-gray-800">
              <input
                type="checkbox"
                checked={heroCfg.show_format_selector !== false}
                onChange={(e) => onUpdateConfig({ show_format_selector: e.target.checked })}
                className="accent-[#e60049] cursor-pointer"
              />
              <span>Hiển thị các nút định dạng (Word, PDF...) cạnh giá</span>
            </label>
          </div>
        </div>

        {/* Đường link phụ bên dưới nút */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-gray-100 pt-3">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Chữ link phụ bên dưới nút</label>
            <input
              type="text"
              value={heroCfg.secondary_cta_text || ''}
              onChange={(e) => onUpdateConfig({ secondary_cta_text: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
              placeholder="VD: Mua combo ưu đãi"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Đường dẫn link phụ</label>
            <input
              type="text"
              value={heroCfg.secondary_cta_link || ''}
              onChange={(e) => onUpdateConfig({ secondary_cta_link: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
              placeholder="/combo-thpt"
            />
          </div>
        </div>
      </div>
    );
  }

  if (block.type === 'combo_hero') {
    const comboHeroCfg = cfg as ComboHeroBlockConfig;
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Slogan trên</label>
            <input
              type="text"
              value={comboHeroCfg.top_slogan || ''}
              onChange={(e) => onUpdateConfig({ top_slogan: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
              placeholder="Mua nhiều. Giảm sâu. Tích điểm cao*."
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Slogan dưới</label>
            <input
              type="text"
              value={comboHeroCfg.bottom_slogan || ''}
              onChange={(e) => onUpdateConfig({ bottom_slogan: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
              placeholder="Giảm giá lên đến 25%."
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Tiêu đề lớn</label>
            <input
              type="text"
              value={comboHeroCfg.headline || ''}
              onChange={(e) => onUpdateConfig({ headline: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
              placeholder="Combo 90 ĐỀ THI THỬ"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Phụ đề</label>
            <input
              type="text"
              value={comboHeroCfg.sub_headline || ''}
              onChange={(e) => onUpdateConfig({ sub_headline: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
              placeholder="THI THPT MÔN TIẾNG ANH"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Badge huy hiệu</label>
            <input
              type="text"
              value={comboHeroCfg.badge_text || ''}
              onChange={(e) => onUpdateConfig({ badge_text: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
              placeholder="CƠ BẢN + NÂNG CAO"
            />
          </div>
        </div>

        <R2ImageUploader
          label="Banner lớn tùy chọn (Cloudflare R2)"
          imageUrl={comboHeroCfg.banner_image_url}
          onUrlChange={(url) => onUpdateConfig({ banner_image_url: url })}
          folder="combos/hero"
        />
      </div>
    );
  }

  // ==========================================
  // 3. FLASHCARD HERO
  // ==========================================
  if (block.type === 'flashcard_hero') {
    const fcHeroCfg = cfg as FlashcardHeroBlockConfig;
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Tiêu đề lớn</label>
            <input
              type="text"
              value={fcHeroCfg.title || ''}
              onChange={(e) => onUpdateConfig({ title: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
              placeholder="Học từ vựng thông minh cùng Flashcard"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Link Video YouTube giới thiệu</label>
            <input
              type="text"
              value={fcHeroCfg.youtube_url_or_id || ''}
              onChange={(e) => onUpdateConfig({ youtube_url_or_id: e.target.value, video_type: 'youtube' })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
              placeholder="https://www.youtube.com/watch?v=..."
            />
          </div>
        </div>

        <RichTextBlockInput
          label="Mô tả phụ"
          value={fcHeroCfg.subtitle || ''}
          format={fcHeroCfg.subtitle_format}
          onChangeValue={(val) => onUpdateConfig({ subtitle: val })}
          onChangeFormat={(fmt) => onUpdateConfig({ subtitle_format: fmt })}
          rows={2}
          placeholder="Phương pháp lặp lại ngắt quãng khoa học..."
        />
      </div>
    );
  }

  // ==========================================
  // 4. CATEGORY HERO
  // ==========================================
  if (block.type === 'category_hero') {
    const catHeroCfg = cfg as CategoryHeroBlockConfig;
    return (
      <div className="space-y-4">
        <div>
          <label className="block font-bold text-gray-700 mb-1">Tiêu đề danh mục (Đỏ đậm)</label>
          <input
            type="text"
            value={catHeroCfg.title || ''}
            onChange={(e) => onUpdateConfig({ title: e.target.value })}
            className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049]"
            placeholder="Tài liệu Tiếng Anh Chuẩn Mực"
          />
        </div>

        <RichTextBlockInput
          label="Mô tả phụ"
          value={catHeroCfg.subtitle || ''}
          format={catHeroCfg.subtitle_format}
          onChangeValue={(val) => onUpdateConfig({ subtitle: val })}
          onChangeFormat={(fmt) => onUpdateConfig({ subtitle_format: fmt })}
          rows={2}
          placeholder="Tuyển tập tài liệu chất lượng cao..."
        />

        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            id={`chk_pink_glow_${block.id}`}
            checked={catHeroCfg.show_pink_glow ?? true}
            onChange={(e) => onUpdateConfig({ show_pink_glow: e.target.checked })}
            className="rounded text-[#e60049] focus:ring-[#e60049]"
          />
          <label htmlFor={`chk_pink_glow_${block.id}`} className="font-bold text-gray-700">
            Hiệu ứng ánh hồng phớt nền dịu nhẹ (Pink Glow Background)
          </label>
        </div>
      </div>
    );
  }

  // ==========================================
  // KHỐI THANH NHẢY NHANH: gift_hero_anchors
  // ==========================================
  if (block.type === 'gift_hero_anchors') {
    const ancCfg = cfg as GiftHeroAnchorsConfig;
    const anchors: GiftAnchorItem[] = Array.isArray(ancCfg.anchors) ? ancCfg.anchors : [];

    const handleUpdateAnchor = (idx: number, patch: Partial<GiftAnchorItem>) => {
      const next = [...anchors];
      next[idx] = { ...next[idx], ...patch };
      onUpdateConfig({ anchors: next });
    };

    const handleAddAnchor = () => {
      onUpdateConfig({
        anchors: [
          ...anchors,
          { id: `anc_${Date.now()}`, label: 'Mục mới', target_url: '#target' },
        ],
      });
    };

    const handleRemoveAnchor = (idx: number) => {
      onUpdateConfig({
        anchors: anchors.filter((_, i) => i !== idx),
      });
    };

    return (
      <div className="space-y-4">
        <div>
          <label className="block font-bold text-gray-700 mb-1">Tiêu đề chính</label>
          <input
            type="text"
            value={ancCfg.title || ''}
            onChange={(e) => onUpdateConfig({ title: e.target.value })}
            className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
            placeholder="Tài liệu & Quà tặng miễn phí"
          />
        </div>

        <RichTextBlockInput
          label="Mô tả phụ"
          value={ancCfg.subtitle || ''}
          format={ancCfg.content_format}
          onChangeValue={(val) => onUpdateConfig({ subtitle: val })}
          onChangeFormat={(fmt) => onUpdateConfig({ content_format: fmt })}
          rows={2}
          placeholder="Chọn mục tài liệu bạn muốn nhận..."
        />

        <div className="border border-gray-200 rounded-md p-3 bg-gray-50 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-800">
              Danh sách nút nhảy nhanh ({anchors.length} nút):
            </span>
            <button
              type="button"
              onClick={handleAddAnchor}
              className="text-[11px] font-bold text-[#e60049] bg-white hover:bg-pink-50 border border-pink-200 px-2 py-0.5 rounded cursor-pointer"
            >
              + Thêm nút nhảy
            </button>
          </div>
          {anchors.map((anc, aIdx) => (
            <div key={anc.id || aIdx} className="flex items-center gap-2">
              <input
                type="text"
                value={anc.label}
                onChange={(e) => handleUpdateAnchor(aIdx, { label: e.target.value })}
                placeholder="Nhãn nút (VD: Đề thi thử)"
                className="w-1/2 border border-gray-300 rounded px-2 py-1 text-xs bg-white"
              />
              <input
                type="text"
                value={anc.target_url}
                onChange={(e) => handleUpdateAnchor(aIdx, { target_url: e.target.value })}
                placeholder="Link / Anchor (VD: #de-thi)"
                className="flex-1 border border-gray-300 rounded px-2 py-1 text-xs bg-white"
              />
              <button
                type="button"
                onClick={() => handleRemoveAnchor(aIdx)}
                className="text-red-600 hover:bg-red-50 w-6 h-6 flex items-center justify-center font-bold text-xs"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return null;
};
