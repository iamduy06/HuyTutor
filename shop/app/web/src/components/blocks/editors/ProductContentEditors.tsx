import React from 'react';
import { apiClient } from '../../../api/client';
import {
  ProductIntroBlockConfig,
  SampleGroupsBlockConfig,
  SamplePreviewGroup,
  TopicAccordionBlockConfig,
  TopicAccordionBox,
} from '../../../types';
import { R2ImageUploader } from '../../media/R2ImageUploader';
import { R2MultiImageUploader } from '../../media/R2MultiImageUploader';
import { FormatModeSwitcher, RichTextBlockInput } from '../RichTextBlockInput';
import { UniversalBlockEditorProps } from './editorTypes';

export const ProductContentEditors: React.FC<UniversalBlockEditorProps> = ({
  block,
  onUpdateConfig,
  allProducts = [],
}) => {
  const cfg = block.config || {};

  // ==========================================
  // 9. NỘI DUNG & ĐỌC THỬ (product_intro, topic_accordion, sample_groups)
  // ==========================================
  if (block.type === 'product_intro') {
    const introCfg = cfg as ProductIntroBlockConfig;
    const currentBullets = Array.isArray(introCfg.bullets) ? introCfg.bullets : [];
    return (
      <div className="space-y-4">
        <RichTextBlockInput
          label="Đoạn văn giới thiệu tổng quan"
          value={(introCfg.paragraphs || []).join('\n\n')}
          format={introCfg.content_format}
          onChangeValue={(val) =>
            onUpdateConfig({
              paragraphs: val.length > 0 ? [val] : [],
            })
          }
          onChangeFormat={(fmt) => onUpdateConfig({ content_format: fmt })}
          rows={4}
          placeholder="Tài liệu được biên soạn kỹ lưỡng..."
        />

        <div>
          <label className="block font-bold text-gray-700 mb-1">Tiêu đề danh sách điểm nổi bật</label>
          <input
            type="text"
            value={introCfg.bullets_title || ''}
            onChange={(e) => onUpdateConfig({ bullets_title: e.target.value })}
            className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049]"
            placeholder="ĐIỂM NỔI BẬT CỦA TÀI LIỆU:"
          />
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label className="font-bold text-gray-700">Các gạch đầu dòng (mỗi dòng một ý)</label>
            <FormatModeSwitcher
              value={introCfg.bullets_format}
              onChange={(fmt) => onUpdateConfig({ bullets_format: fmt })}
            />
          </div>
          <textarea
            rows={4}
            value={currentBullets.map((b) => b.text).join('\n')}
            onChange={(e) =>
              onUpdateConfig({
                bullets: e.target.value.split('\n').map((t, idx) => ({
                  id: currentBullets[idx]?.id || `b_${idx}`,
                  text: t,
                  is_highlight: currentBullets[idx]?.is_highlight ?? idx === 0,
                })),
              })
            }
            className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] focus:outline-none text-xs"
            placeholder="Đáp án chi tiết, dịch nghĩa toàn bộ...&#10;File Word chuẩn font..."
          />
        </div>
      </div>
    );
  }

  if (block.type === 'topic_accordion') {
    const accCfg = cfg as TopicAccordionBlockConfig;
    const currentAcc = accCfg.accordions?.[0] || {
      id: 'acc_0',
      title: accCfg.section_heading || 'Danh sách chủ đề',
      default_open: true,
      items: [],
    };
    const isDefaultOpen = currentAcc.default_open !== false;
    const currentTitle = currentAcc.title || accCfg.section_heading || 'Danh sách chủ đề';

    const updateAccordion = (patch: Partial<TopicAccordionBox>) => {
      onUpdateConfig({
        section_heading: patch.title !== undefined ? patch.title : accCfg.section_heading,
        accordions: [
          {
            ...currentAcc,
            ...patch,
          },
        ],
      });
    };

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">
              Tiêu đề thanh chủ đề (Hộp Accordion)
            </label>
            <input
              type="text"
              value={currentTitle}
              onChange={(e) => {
                const val = e.target.value;
                onUpdateConfig({
                  section_heading: val,
                  accordions: [
                    {
                      ...currentAcc,
                      title: val,
                    },
                  ],
                });
              }}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white font-bold text-gray-800"
              placeholder="Danh sách chủ đề / Danh sách 30 đề thi"
            />
            <p className="text-[11px] text-gray-400 mt-1">
              Tiêu đề này sẽ hiển thị trực tiếp trên thanh đóng/mở Accordion (chuẩn mẫu giao diện).
            </p>
          </div>

          <div>
            <label className="block font-bold text-gray-700 mb-1">Trạng thái mặc định khi vào trang</label>
            <div className="flex items-center gap-4 pt-1.5">
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-gray-800">
                <input
                  type="radio"
                  name={`accordion_default_state_${block.id}`}
                  checked={isDefaultOpen}
                  onChange={() => updateAccordion({ default_open: true })}
                  className="accent-[#e60049] cursor-pointer"
                />
                <span>Mặc định MỞ RỘNG (Expand)</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer text-xs font-semibold text-gray-800">
                <input
                  type="radio"
                  name={`accordion_default_state_${block.id}`}
                  checked={!isDefaultOpen}
                  onChange={() => updateAccordion({ default_open: false })}
                  className="accent-[#e60049] cursor-pointer"
                />
                <span>Mặc định THU GỌN (Collapse)</span>
              </label>
            </div>
            <p className="text-[11px] text-gray-400 mt-1">
              {isDefaultOpen
                ? 'Nội dung sẽ mở sẵn toàn bộ ngay khi khách vào trang.'
                : 'Nội dung sẽ thu gọn lại, người xem bấm vào thanh tiêu đề mới xổ danh sách ra.'}
            </p>
          </div>
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label className="font-bold text-gray-700">Các đề / chủ đề liệt kê (mỗi dòng một mục)</label>
            <FormatModeSwitcher
              value={accCfg.items_format}
              onChange={(fmt) => onUpdateConfig({ items_format: fmt })}
            />
          </div>
          <textarea
            rows={6}
            value={(currentAcc.items || []).join('\n')}
            onChange={(e) => {
              const items = e.target.value.split('\n');
              updateAccordion({ items });
            }}
            className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] focus:outline-none bg-white text-xs leading-relaxed"
            placeholder="Đề 01: Khởi động cơ bản&#10;Đề 02: Tăng tốc nâng cao&#10;Đề 03: Về đích điểm 10..."
          />
        </div>
      </div>
    );
  }

  if (block.type === 'sample_groups') {
    const sampleCfg = cfg as SampleGroupsBlockConfig;
    const isMasterDefaultOpen = sampleCfg.default_open !== false;
    const groups: SamplePreviewGroup[] =
      Array.isArray(sampleCfg.groups) && sampleCfg.groups.length > 0
        ? sampleCfg.groups
        : [
            {
              id: 'sgrp_1',
              title: 'Demo đề thi',
              description: '',
              media_type: 'images',
              images: [],
              watermark_enabled: true,
              watermark_text: 'TÀI LIỆU ĐỌC THỬ HUY TUTOR - HUYTUTOR.EDU.VN',
              default_open: true,
              is_active: true,
              sort_order: 1,
            },
          ];

    const handleUpdateGroup = (idx: number, patch: Partial<SamplePreviewGroup>) => {
      const next = [...groups];
      next[idx] = { ...next[idx], ...patch };
      onUpdateConfig({ groups: next });
    };

    const handleAddGroup = () => {
      const newGroup: SamplePreviewGroup = {
        id: `sgrp_${Date.now()}`,
        title: `Nhóm Đọc Thử ${groups.length + 1}`,
        description: '',
        media_type: 'images',
        images: [],
        watermark_enabled: true,
        watermark_text: 'TÀI LIỆU ĐỌC THỬ HUY TUTOR - HUYTUTOR.EDU.VN',
        default_open: true,
        is_active: true,
        sort_order: groups.length + 1,
      };
      onUpdateConfig({ groups: [...groups, newGroup] });
    };

    const handleRemoveGroup = (idx: number) => {
      const groupToRemove = groups[idx];
      if (
        !window.confirm(
          `Bạn có chắc chắn muốn xóa "${groupToRemove.title || `Nhóm ${idx + 1}`}" và toàn bộ ảnh đi kèm?`
        )
      ) {
        return;
      }
      (groupToRemove.images || []).forEach((u) => {
        if (u) apiClient.deleteR2File(u).catch(() => {});
      });
      const next = groups.filter((_, i) => i !== idx).map((g, i) => ({ ...g, sort_order: i + 1 }));
      onUpdateConfig({ groups: next });
    };

    const handleMoveGroup = (idx: number, dir: -1 | 1) => {
      const target = idx + dir;
      if (target < 0 || target >= groups.length) return;
      const next = [...groups];
      const temp = next[idx];
      next[idx] = next[target];
      next[target] = temp;
      onUpdateConfig({ groups: next.map((g, i) => ({ ...g, sort_order: i + 1 })) });
    };

    return (
      <div className="space-y-6">
        {/* CẤU HÌNH ĐÓNG/MỞ KHỐI LỚN (MASTER COLLAPSE / EXPAND) */}
        <div className="p-4 bg-pink-50/50 border border-pink-200 rounded-md space-y-3">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#e60049]" />
            <h4 className="text-xs font-black uppercase text-[#e60049] tracking-wider">
              Cấu hình đóng / mở (Collapse / Expand) khối đọc thử
            </h4>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-gray-700 mb-1">
                Trạng thái mặc định của cả khối lớn (Master)
              </label>
              <div className="flex items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-gray-800">
                  <input
                    type="radio"
                    name={`sample_master_default_state_${block.id}`}
                    checked={isMasterDefaultOpen}
                    onChange={() => onUpdateConfig({ default_open: true })}
                    className="accent-[#e60049] cursor-pointer"
                  />
                  <span>Mặc định MỞ RỘNG cả khối (Expand)</span>
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-gray-800">
                  <input
                    type="radio"
                    name={`sample_master_default_state_${block.id}`}
                    checked={!isMasterDefaultOpen}
                    onChange={() => onUpdateConfig({ default_open: false })}
                    className="accent-[#e60049] cursor-pointer"
                  />
                  <span>Mặc định THU GỌN cả khối (Collapse)</span>
                </label>
              </div>
              <p className="text-[11px] text-gray-400 mt-1">
                {isMasterDefaultOpen
                  ? 'Toàn bộ khu vực đọc thử sẽ hiển thị sẵn khi vào trang.'
                  : 'Toàn bộ khu vực đọc thử sẽ thu gọn lại, người xem bấm vào tiêu đề mới mở ra.'}
              </p>
            </div>

            <div>
              <label className="block font-bold text-gray-700 mb-1">
                Tiêu đề chung cho cả khối (tùy chọn)
              </label>
              <input
                type="text"
                value={sampleCfg.section_heading || ''}
                onChange={(e) => onUpdateConfig({ section_heading: e.target.value })}
                className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
                placeholder="VD: Bản đọc thử / Demo tài liệu (Để trống nếu chỉ hiện tiêu đề từng nhóm)"
              />
              <label className="inline-flex items-center gap-2 pt-2 cursor-pointer font-semibold text-gray-800">
                <input
                  type="checkbox"
                  checked={sampleCfg.show_collapse_all_buttons !== false}
                  onChange={(e) => onUpdateConfig({ show_collapse_all_buttons: e.target.checked })}
                  className="accent-[#e60049] cursor-pointer"
                />
                <span>Hiển thị nút 'Mở rộng tất cả / Thu gọn tất cả' cho người xem</span>
              </label>

              <label className="inline-flex items-center gap-2 pt-1 cursor-pointer font-semibold text-gray-800">
                <input
                  type="checkbox"
                  checked={sampleCfg.show_quick_anchor_nav !== false}
                  onChange={(e) => onUpdateConfig({ show_quick_anchor_nav: e.target.checked })}
                  className="accent-[#e60049] cursor-pointer"
                />
                <span>Hiển thị thanh nút nhảy nhanh (Demo đề thi, Demo đáp án...)</span>
              </label>
            </div>
          </div>
        </div>

        {/* LẶP TỪNG NHÓM ĐỌC THỬ (CON) */}
        {groups.map((group, groupIdx) => (
          <div
            key={group.id || groupIdx}
            className="border border-gray-200 rounded-md p-4 bg-gray-50/50 space-y-4"
          >
            {/* Header nhóm */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 pb-2.5">
              <div className="flex items-center gap-2">
                <span className="bg-[#e60049] text-white text-[10px] font-black px-2 py-0.5 rounded-xs uppercase tracking-wider">
                  Nhóm {groupIdx + 1}
                </span>
                <span className="font-extrabold text-gray-800 text-xs">
                  {group.title || `Nhóm đọc thử ${groupIdx + 1}`}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  title="Di chuyển nhóm lên trên"
                  disabled={groupIdx === 0}
                  onClick={() => handleMoveGroup(groupIdx, -1)}
                  className="px-2 py-0.5 bg-white border border-gray-300 hover:border-gray-400 disabled:opacity-30 rounded-2xs text-[11px] font-bold text-gray-700"
                >
                  ↑ Lên
                </button>
                <button
                  type="button"
                  title="Di chuyển nhóm xuống dưới"
                  disabled={groupIdx === groups.length - 1}
                  onClick={() => handleMoveGroup(groupIdx, 1)}
                  className="px-2 py-0.5 bg-white border border-gray-300 hover:border-gray-400 disabled:opacity-30 rounded-2xs text-[11px] font-bold text-gray-700"
                >
                  ↓ Xuống
                </button>
                {groups.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveGroup(groupIdx)}
                    className="px-2 py-0.5 text-red-600 hover:bg-red-50 border border-red-200 rounded-2xs text-[11px] font-bold"
                  >
                    ✕ Xóa nhóm
                  </button>
                )}
              </div>
            </div>

            {/* Các trường cấu hình nhóm */}
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Tiêu đề nhóm đọc thử</label>
                <input
                  type="text"
                  value={group.title || ''}
                  onChange={(e) => handleUpdateGroup(groupIdx, { title: e.target.value })}
                  className="w-full border border-gray-300 rounded-sm px-2.5 py-1.5 focus:border-[#e60049] bg-white font-bold"
                  placeholder="Demo Đề thi / Demo Đáp án chi tiết"
                />
              </div>
              <RichTextBlockInput
                label="Mô tả ngắn (tùy chọn)"
                value={group.description || ''}
                format={group.description_format}
                onChangeValue={(val) => handleUpdateGroup(groupIdx, { description: val })}
                onChangeFormat={(fmt) => handleUpdateGroup(groupIdx, { description_format: fmt })}
                rows={2}
                allowInlinePreview={true}
                placeholder="Bao gồm 5 câu trắc nghiệm đầu tiên..."
              />
            </div>

            {/* Trạng thái mở rộng / thu gọn riêng cho nhóm này */}
            <div className="bg-white border border-gray-200 rounded p-2.5 text-xs">
              <label className="block font-bold text-gray-700 mb-1">
                Trạng thái mặc định của nhóm "{group.title || `Nhóm ${groupIdx + 1}`}"
              </label>
              <div className="flex items-center gap-4 pt-0.5">
                <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-gray-800">
                  <input
                    type="radio"
                    name={`group_default_state_${block.id}_${groupIdx}`}
                    checked={group.default_open !== false}
                    onChange={() => handleUpdateGroup(groupIdx, { default_open: true })}
                    className="accent-[#e60049] cursor-pointer"
                  />
                  <span>Mặc định MỞ RỘNG (Expand)</span>
                </label>

                <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-gray-800">
                  <input
                    type="radio"
                    name={`group_default_state_${block.id}_${groupIdx}`}
                    checked={group.default_open === false}
                    onChange={() => handleUpdateGroup(groupIdx, { default_open: false })}
                    className="accent-[#e60049] cursor-pointer"
                  />
                  <span>Mặc định THU GỌN (Collapse)</span>
                </label>
              </div>
              <p className="text-[11px] text-gray-400 mt-1">
                Cho phép nhóm này mở sẵn hoặc thu gọn riêng biệt khi người dùng truy cập.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs items-center">
              <div>
                <label className="block font-bold text-gray-700 mb-1">Loại nội dung đọc thử</label>
                <select
                  value={group.media_type || 'images'}
                  onChange={(e) =>
                    handleUpdateGroup(groupIdx, { media_type: e.target.value as 'images' | 'pdf' })
                  }
                  className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white"
                >
                  <option value="images">Bộ các trang ảnh A4 (Tải lên nhiều ảnh cùng lúc)</option>
                  <option value="pdf">File PDF nhúng (iframe)</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">Chữ Watermark bảo vệ bản quyền</label>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id={`wm_toggle_${block.id}_${groupIdx}`}
                    checked={group.watermark_enabled !== false}
                    onChange={(e) =>
                      handleUpdateGroup(groupIdx, { watermark_enabled: e.target.checked })
                    }
                    className="accent-[#e60049] rounded cursor-pointer"
                  />
                  <input
                    type="text"
                    value={group.watermark_text || 'TÀI LIỆU ĐỌC THỬ HUY TUTOR - HUYTUTOR.EDU.VN'}
                    onChange={(e) =>
                      handleUpdateGroup(groupIdx, { watermark_text: e.target.value })
                    }
                    disabled={group.watermark_enabled === false}
                    className="flex-1 border border-gray-300 rounded px-2.5 py-1 focus:border-[#e60049] bg-white disabled:bg-gray-100 disabled:text-gray-400"
                  />
                </div>
              </div>
            </div>

            {/* Nếu là PDF */}
            {group.media_type === 'pdf' ? (
              <div className="space-y-1">
                <label className="block font-bold text-gray-700">Đường dẫn File PDF mẫu (Google Drive / Cloudflare R2)</label>
                <input
                  type="text"
                  value={group.pdf_url || ''}
                  onChange={(e) => handleUpdateGroup(groupIdx, { pdf_url: e.target.value })}
                  placeholder="https://drive.google.com/file/d/.../preview hoặc URL đọc thử R2..."
                  className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white"
                />
              </div>
            ) : (
              /* Bộ tải nhiều ảnh cùng lúc R2MultiImageUploader */
              <R2MultiImageUploader
                label={`Tải lên các trang ảnh A4 đọc thử (${group.images?.length || 0} trang)`}
                helperText="Chọn hoặc kéo thả nhiều file ảnh A4 cùng lúc để tự động tải lên Cloudflare R2."
                images={group.images || []}
                onImagesChange={(newImgs) => handleUpdateGroup(groupIdx, { images: newImgs })}
                folder="samples/pages"
                aspectRatioHint="Khổ A4 dọc tỉ lệ 1:1.414"
              />
            )}
          </div>
        ))}

        {/* Nút thêm nhóm đọc thử mới */}
        <div className="pt-1 text-center">
          <button
            type="button"
            onClick={handleAddGroup}
            className="inline-flex items-center gap-1.5 bg-white hover:bg-pink-50 text-[#e60049] border-2 border-dashed border-[#e60049] px-4 py-2 rounded font-bold text-xs transition cursor-pointer shadow-2xs"
          >
            <span>+ Thêm Nhóm Đọc Thử Mới (Demo Đáp án / Demo Từ vựng...)</span>
          </button>
        </div>
      </div>
    );
  }

  // ==========================================
  // KHỐI KHUNG ẢNH & CHIẾN DỊCH (CAMPAIGN FRAME)
  // ==========================================
  if (block.type === 'campaign_frame') {
    const frameType = cfg.frame_type || 'preset';
    const presetName = cfg.preset_name || 'sale';
    const scope = cfg.scope || 'global';
    const appliedIds: string[] = Array.isArray(cfg.applied_product_ids) ? cfg.applied_product_ids : [];

    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Tiêu đề chiến dịch</label>
            <input
              type="text"
              value={cfg.title || ''}
              onChange={(e) => onUpdateConfig({ title: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
              placeholder="CHIẾN DỊCH KHUYẾN MÃI ĐẶC BIỆT"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Mô tả phụ</label>
            <input
              type="text"
              value={cfg.subtitle || ''}
              onChange={(e) => onUpdateConfig({ subtitle: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
              placeholder="Khung ảnh ưu đãi giới hạn áp dụng độc quyền"
            />
          </div>
        </div>

        {/* Chế độ Khung Đè: Preset vs Custom R2 */}
        <div className="p-3 bg-gray-50 border border-gray-200 rounded-md space-y-3">
          <label className="block font-black text-xs text-gray-800 uppercase">
            Loại Khung Đè Chiến Dịch:
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onUpdateConfig({ frame_type: 'preset' })}
              className={`flex-1 py-1.5 px-3 rounded text-xs font-bold transition border ${
                frameType === 'preset'
                  ? 'bg-[#e60049] text-white border-[#e60049]'
                  : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100'
              }`}
            >
              Preset Có Sẵn (Vector Hi-Res)
            </button>
            <button
              type="button"
              onClick={() => onUpdateConfig({ frame_type: 'custom' })}
              className={`flex-1 py-1.5 px-3 rounded text-xs font-bold transition border ${
                frameType === 'custom'
                  ? 'bg-[#e60049] text-white border-[#e60049]'
                  : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-100'
              }`}
            >
              Tải PNG Trong Suốt Lên R2
            </button>
          </div>

          {frameType === 'preset' ? (
            <div>
              <label className="block font-bold text-gray-700 mb-1.5">Chọn mẫu Preset:</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { key: 'tet', label: 'Tết Mừng Xuân' },
                  { key: 'sale', label: 'Siêu Sale Giảm Sốc' },
                  { key: 'exam', label: 'Mùa Thi Quyết Thắng' },
                  { key: 'christmas', label: 'Giáng Sinh Rực Rỡ' },
                ].map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => onUpdateConfig({ preset_name: p.key })}
                    className={`py-1.5 px-2 rounded text-xs font-bold border transition ${
                      presetName === p.key
                        ? 'border-[#e60049] bg-pink-50 text-[#e60049]'
                        : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <R2ImageUploader
              label="Tải lên khung đè PNG trong suốt (Cloudflare R2)"
              imageUrl={cfg.custom_frame_url}
              onUrlChange={(url: string) => onUpdateConfig({ custom_frame_url: url })}
              folder="campaign"
            />
          )}
        </div>

        {/* Phạm vi áp dụng & Tùy chọn */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Phạm vi áp dụng khung</label>
            <select
              value={scope}
              onChange={(e) => onUpdateConfig({ scope: e.target.value as 'global' | 'specific' })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
            >
              <option value="global">Toàn bộ sản phẩm trên trang (Global)</option>
              <option value="specific">Chỉ áp dụng cho các sản phẩm được tick chọn</option>
            </select>
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Tỷ lệ khung ảnh (Aspect Ratio)</label>
            <select
              value={cfg.aspect_ratio || '3:4'}
              onChange={(e) => onUpdateConfig({ aspect_ratio: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049] bg-white text-xs"
            >
              <option value="3:4">3:4 (Chuẩn dọc bìa sách)</option>
              <option value="1:1">1:1 (Vuông)</option>
              <option value="4:3">4:3 (Ngang tiêu chuẩn)</option>
              <option value="16:9">16:9 (Rộng)</option>
              <option value="A4">A4 (Tài liệu học tập)</option>
            </select>
          </div>
        </div>

        {/* Nếu chọn specific: Danh sách sản phẩm */}
        {scope === 'specific' && (
          <div className="border border-gray-200 rounded-md p-3 bg-gray-50 max-h-48 overflow-y-auto space-y-1.5">
            <span className="block font-bold text-xs text-gray-700 mb-2">
              Chọn các sản phẩm áp dụng khung chiến dịch:
            </span>
            {allProducts.map((p) => {
              const isChecked = appliedIds.includes(p.id);
              return (
                <label key={p.id} className="flex items-center gap-2 cursor-pointer hover:bg-white p-1 rounded">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={(e) => {
                      if (e.target.checked) {
                        onUpdateConfig({ applied_product_ids: [...appliedIds, p.id] });
                      } else {
                        onUpdateConfig({ applied_product_ids: appliedIds.filter((id) => id !== p.id) });
                      }
                    }}
                    className="accent-[#e60049]"
                  />
                  <span className="text-xs text-gray-800">{p.title}</span>
                </label>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-bold text-gray-700 mb-1">Nút bấm chuyển đổi (CTA)</label>
            <input
              type="text"
              value={cfg.cta_label || 'Khám phá ngay'}
              onChange={(e) => onUpdateConfig({ cta_label: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
            />
          </div>
          <div>
            <label className="block font-bold text-gray-700 mb-1">Đường dẫn liên kết (CTA URL)</label>
            <input
              type="text"
              value={cfg.cta_url || ''}
              onChange={(e) => onUpdateConfig({ cta_url: e.target.value })}
              className="w-full border border-gray-300 rounded px-2.5 py-1.5 focus:border-[#e60049]"
              placeholder="/combo-thpt hoặc /catalog"
            />
          </div>
        </div>
      </div>
    );
  }

  return null;
};
