import React from 'react';
import { BannerAndNoticeEditors } from './blocks/editors/BannerAndNoticeEditors';
import { BlogAndGiftEditors } from './blocks/editors/BlogAndGiftEditors';
import { CatalogAndComboEditors } from './blocks/editors/CatalogAndComboEditors';
import { UniversalBlockEditorProps } from './blocks/editors/editorTypes';
import { FlashcardBlockEditors } from './blocks/editors/FlashcardBlockEditors';
import { HeroBlockEditors } from './blocks/editors/HeroBlockEditors';
import { ProductContentEditors } from './blocks/editors/ProductContentEditors';

const HERO_BLOCK_TYPES = new Set([
  'hero',
  'product_hero',
  'combo_hero',
  'flashcard_hero',
  'category_hero',
  'gift_hero_anchors',
]);

const BANNER_AND_NOTICE_BLOCK_TYPES = new Set([
  'top_banner',
  'bottom_banner',
  'combo_banner',
  'category_banner',
  'flashcard_banner',
  'notice_text',
  'category_notice',
  'combo_notice',
  'flashcard_contact_notice',
  'bottom_cta',
  'combo_bottom_cta',
]);

const CATALOG_AND_COMBO_BLOCK_TYPES = new Set([
  'categories_grid',
  'section_groups',
  'category_section',
  'combo_sections',
  'combo_packages',
  'related_products',
]);

const PRODUCT_CONTENT_BLOCK_TYPES = new Set([
  'product_intro',
  'topic_accordion',
  'sample_groups',
  'campaign_frame',
]);

const FLASHCARD_BLOCK_TYPES = new Set([
  'flashcard_pricing_packages',
  'flashcard_group_pricing',
  'flashcard_features',
  'flashcard_free_tier',
]);

const BLOG_AND_GIFT_BLOCK_TYPES = new Set([
  'blog_preview',
  'custom_html',
  'gift_preview_download',
  'gift_cross_sell',
  'gift_donate_cta',
  'gift_form_embed',
]);

export const UniversalBlockItemEditor: React.FC<UniversalBlockEditorProps> = ({
  block,
  onUpdateConfig,
  allProducts = [],
  allCategories = [],
  context,
}) => {
  const sharedProps: UniversalBlockEditorProps = {
    block,
    onUpdateConfig,
    allProducts,
    allCategories,
    context,
  };

  if (HERO_BLOCK_TYPES.has(block.type)) {
    return <HeroBlockEditors {...sharedProps} />;
  }

  if (BANNER_AND_NOTICE_BLOCK_TYPES.has(block.type)) {
    return <BannerAndNoticeEditors {...sharedProps} />;
  }

  if (CATALOG_AND_COMBO_BLOCK_TYPES.has(block.type)) {
    return <CatalogAndComboEditors {...sharedProps} />;
  }

  if (PRODUCT_CONTENT_BLOCK_TYPES.has(block.type)) {
    return <ProductContentEditors {...sharedProps} />;
  }

  if (FLASHCARD_BLOCK_TYPES.has(block.type)) {
    return <FlashcardBlockEditors {...sharedProps} />;
  }

  if (BLOG_AND_GIFT_BLOCK_TYPES.has(block.type)) {
    return <BlogAndGiftEditors {...sharedProps} />;
  }

  const cfg = block.config || {};

  // Fallback editor cho các block khác
  return (
    <div className="space-y-3">
      <div className="text-xs text-gray-600 font-medium">
        Khối này đang sử dụng cấu hình mặc định. Bạn có thể tùy biến các trường JSON trực tiếp:
      </div>
      <textarea
        rows={6}
        value={JSON.stringify(cfg, null, 2)}
        onChange={(e) => {
          try {
            const parsed = JSON.parse(e.target.value);
            onUpdateConfig(parsed);
          } catch {
            // Cho phép nhập dở
          }
        }}
        className="w-full font-mono text-xs border border-gray-300 rounded p-2 focus:border-[#e60049]"
      />
    </div>
  );
};
