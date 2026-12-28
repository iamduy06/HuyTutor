export type TextContentFormat = 'plain' | 'markdown' | 'html';

export type UiFormatCode = 'Word' | 'PDF' | 'Flashcard' | 'Trang tính' | 'Thiết kế';

export type GoogleFormNoteValue =
  | 'Word dài'
  | 'PDF dài'
  | 'Flashcard'
  | 'Trang tính'
  | 'Thiết kế';

export const UI_FORMATS: UiFormatCode[] = [
  'Word',
  'PDF',
  'Flashcard',
  'Trang tính',
  'Thiết kế',
];

export const FORMAT_TO_GOOGLE_FORM_MAP: Record<UiFormatCode, GoogleFormNoteValue> = {
  Word: 'Word dài',
  PDF: 'PDF dài',
  Flashcard: 'Flashcard',
  'Trang tính': 'Trang tính',
  'Thiết kế': 'Thiết kế',
};

export const CUSTOMER_GROUP_OPTIONS = [
  'Giáo viên công lập',
  'Giáo viên ngoài công lập',
  'Gia sư',
  'Học sinh',
  'Phụ huynh',
  'Chủ trung tâm',
] as const;

export type CustomerGroupType = (typeof CUSTOMER_GROUP_OPTIONS)[number];

export interface CheckoutConfig {
  enable_vat_invoice: boolean;
}

export interface MenuItemChild {
  id: string;
  label: string;
  url: string;
  order_index?: number;
  is_highlight?: boolean;
  is_active?: boolean;
}

export interface MenuItem {
  id: string;
  title: string;
  slug: string;
  parent_id: string | null;
  sort_order: number;
  is_active: boolean;
  children?: MenuItemChild[];
}

export interface FooterSocialLink {
  id: string;
  platform: string;
  label: string;
  url: string;
  icon: string;
  icon_url?: string;
  is_active: boolean;
}

export interface FooterPolicyLink {
  id: string;
  label: string;
  url: string;
  order_index: number;
  is_active: boolean;
}

export interface HomepageHeroConfig {
  mode: 'custom_html' | 'custom_image' | 'structured';
  custom_html?: string;
  custom_image_url?: string;
  subtitle?: string;
  title?: string;
  bullets?: string[];
  bullets_format?: TextContentFormat;
  image_url?: string;
  layout_direction?: 'text_left_image_right' | 'image_left_text_right';
  is_active?: boolean;
}

export interface HomepageTopBannerBook {
  title: string;
  badge: string;
  gradient: string;
}

export interface HomepageTopBannerConfig {
  mode: 'custom_html' | 'custom_image' | 'image_text' | 'structured';
  custom_html?: string;
  custom_image_url?: string;
  image_url?: string;
  tag?: string;
  title?: string;
  subtitle?: string;
  cta_badge?: string;
  link_url?: string;
  header_label?: string;
  books?: HomepageTopBannerBook[];
  is_active?: boolean;
}

export interface HomepageCategoryTile {
  id: string;
  category_slug: string;
  label: string;
  icon_code: string;
  image_url: string;
  to: string;
  is_active: boolean;
}

export interface HomepageCategoriesGridConfig {
  title: string;
  items: HomepageCategoryTile[];
  is_active?: boolean;
}

export interface HomepageSectionItem {
  id: string;
  display_title: string;
  image_url: string;
  image_alt?: string;
  target_url: string;
  badge_text?: string;
  tag_text?: string;
  price_text?: string;
  is_active: boolean;
  sort_order: number;
}

export interface HomepageSectionGroup {
  id: string;
  category_slug?: string;
  title: string;
  is_active: boolean;
  sort_order: number;
  items: HomepageSectionItem[];
}

export interface HomepageSectionGroupsConfig {
  sections: HomepageSectionGroup[];
  is_active?: boolean;
}

export interface HomepageNoticeTextConfig {
  text: string;
  content_format?: TextContentFormat;
  cta_button_text?: string;
  cta_button_link?: string;
  is_active?: boolean;
}

export interface HomepageBottomBannerBook {
  title: string;
  year: string;
  gradient: string;
}

export interface HomepageBottomBannerConfig {
  mode: 'custom_html' | 'custom_image' | 'structured';
  custom_html?: string;
  custom_image_url?: string;
  image_url?: string;
  link_url?: string;
  tag?: string;
  title?: string;
  badge_text?: string;
  books?: HomepageBottomBannerBook[];
  is_active?: boolean;
}

export type HomepageBlockType =
  | 'hero'
  | 'top_banner'
  | 'categories_grid'
  | 'section_groups'
  | 'notice_text'
  | 'bottom_banner'
  | 'blog_preview'
  | 'custom_html';

export interface HomepageBlockItem {
  id: string;
  type: HomepageBlockType;
  title_label?: string;
  is_active: boolean;
  sort_order: number;
  config: any;
}

/**
 * ============================================================================
 * CẤU HÌNH KHUNG HÌNH (IMAGE FRAME) & KHUNG ĐÈ CHIẾN DỊCH (CAMPAIGN OVERLAY)
 * ============================================================================
 */
export type AspectRatioMode = 'preset' | 'custom' | 'auto';
export type PresetAspectRatio = '3:4' | '4:3' | '1:1' | '16:9' | '3:1' | '1:1.414';

export interface ImageFrameConfig {
  ratio_mode?: AspectRatioMode;
  preset_ratio?: PresetAspectRatio;
  custom_ratio_w?: number;
  custom_ratio_h?: number;
  max_width_px?: number;
  object_fit?: 'cover' | 'contain';
  border_rounded?: 'none' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | 'full';
  show_border?: boolean;
  show_shadow?: boolean;
}

export type CampaignFramePreset = 'tet' | 'sale' | 'exam' | 'christmas';
export type CampaignFrameScope = 'global' | 'specific' | 'specific_slugs' | 'specific_products';
export type CampaignSlugMatchMode = 'exact' | 'include_children';

export interface CampaignFrameBlockConfig {
  title?: string;
  subtitle?: string;
  is_active?: boolean;
  frame_type: 'preset' | 'custom';
  preset_name?: CampaignFramePreset;
  custom_frame_url?: string;
  scope: CampaignFrameScope;
  applied_product_ids?: string[];
  applied_slugs?: string[];
  slug_match_mode?: CampaignSlugMatchMode;
  banner_text?: string;
  cta_label?: string;
  cta_url?: string;
  show_sample_products?: boolean;
  aspect_ratio?: PresetAspectRatio;
}

export interface CampaignFrameConfig {
  is_enabled: boolean;
  frame_type: 'preset' | 'custom';
  preset_name?: CampaignFramePreset;
  custom_frame_url?: string;
  scope: CampaignFrameScope;
  applied_product_ids?: string[];
  applied_slugs?: string[];
  slug_match_mode?: CampaignSlugMatchMode;
}

export interface FooterContentItem {
  id: string;
  text: string;
  text_format?: TextContentFormat;
  url?: string;
}

export interface FooterBlockSection {
  id: string;
  header: string;
  header_url?: string;
  items: FooterContentItem[];
}

export interface FooterBrandConfig {
  logo_url?: string;
  logo_alt?: string;
  slogan?: string;
  slogan_format?: TextContentFormat;
  home_url?: string;
}

export interface CustomRouteTitleItem {
  id: string;
  path: string;
  title: string;
}

export interface PageTitlesConfig {
  brand_name?: string;
  home?: string;
  blog?: string;
  flashcard_register?: string;
  my_library?: string;
  admin?: string;
  reset_password?: string;
  not_found?: string;
  custom_routes?: CustomRouteTitleItem[];
}

export interface SiteConfigs {
  footer_brand?: FooterBrandConfig;
  footer_info_sections?: FooterBlockSection[];
  footer_social_links: FooterSocialLink[];
  footer_policy_links: FooterPolicyLink[];
  homepage_hero?: HomepageHeroConfig;
  homepage_top_banner?: HomepageTopBannerConfig;
  homepage_categories_grid?: HomepageCategoriesGridConfig;
  homepage_section_groups?: HomepageSectionGroupsConfig;
  homepage_notice_text?: HomepageNoticeTextConfig;
  homepage_bottom_banner?: HomepageBottomBannerConfig;
  homepage_blocks?: HomepageBlockItem[];
  combo_page_blocks?: ComboPageBlockItem[];
  flashcard_page_blocks?: FlashcardPageBlockItem[];
  gift_page_blocks?: CategoryBlockItem[];
  campaign_frame?: CampaignFrameConfig;
  checkout_config?: CheckoutConfig;
  telegram_notifications?: TelegramNotificationConfig;
  google_analytics?: GoogleAnalyticsConfig;
  page_titles?: PageTitlesConfig;
  flashcard_pricing_engine_config?: FlashcardPricingEngineConfig;
  [key: string]: any;
}

export interface TelegramNotificationConfig {
  is_active: boolean;
  notify_on_order_created: boolean;
  notify_on_order_paid: boolean;
  notify_on_order_rejected?: boolean;
  chat_id: string;
  message_thread_id?: number | null;
  bot_token: string;
  has_bot_token?: boolean;
  bot_token_preview?: string;
}

export interface GoogleAnalyticsConfig {
  is_active: boolean;
  measurement_id: string;
  gtm_id?: string;
  track_pageviews?: boolean;
  track_ecommerce?: boolean;
}

export interface CategoryItem {
  id: string;
  name: string;
  slug: string;
  description: string;
  description_format?: TextContentFormat;
  sort_order: number;
  is_active: boolean;
  blocks?: CategoryBlockItem[];
}

/**
 * ============================================================================
 * CẤU HÌNH CÁC KHỐI ĐỘNG CHO TRANG CẤP 1 (CATEGORY HUB PAGE BUILDER)
 * ============================================================================
 */

export type CategoryBlockType =
  | 'category_hero'
  | 'category_section'
  | 'category_banner'
  | 'category_notice'
  | 'gift_hero_anchors'
  | 'gift_form_embed'
  | 'gift_donate_cta'
  | 'custom_html';

export interface CategoryBlockItem {
  id: string;
  type: CategoryBlockType;
  title_label?: string;
  is_active: boolean;
  sort_order: number;
  config: any;
}

export interface CategoryHeroAnchorLink {
  id: string;
  label: string;
  target_url: string;
}

export interface CategoryHeroBlockConfig {
  title?: string;
  subtitle?: string;
  subtitle_format?: TextContentFormat;
  show_pink_glow?: boolean;
  anchor_mode?: 'auto_from_sections' | 'manual' | 'none';
  custom_anchors?: CategoryHeroAnchorLink[];
  is_active?: boolean;
}

export interface CategorySectionCardItem {
  id: string;
  display_title: string;
  image_url: string;
  image_alt?: string;
  image_mode?: 'standalone' | 'card_box';
  badge_text?: string;
  tag_text?: string;
  button_text?: string;
  target_url: string;
  is_active: boolean;
}

export interface CategorySectionBlockConfig {
  title: string;
  anchor_id?: string;
  mode?: 'manual' | 'auto_sub_section';
  sub_section_filter?: string;
  items?: CategorySectionCardItem[];
  is_active?: boolean;
}

export interface CategoryBannerBlockConfig {
  header_label?: string;
  image_url: string;
  alt_text?: string;
  link_url?: string;
  is_active?: boolean;
}

export interface CategoryNoticeBlockConfig {
  title?: string;
  title_format?: TextContentFormat;
  content: string;
  content_format?: TextContentFormat;
  bg_style?: 'pink' | 'gray' | 'white';
  is_active?: boolean;
}

export interface ComboRule {
  id: string;
  name: string;
  min_quantity: number;
  discount_percent: number;
  is_active: boolean;
}

export interface ProductFormat {
  format_code: UiFormatCode;
  price: number | '';
  is_active: boolean;
  drive_url?: string;
}

export interface CascadeDeleteProductReport {
  deletedProduct: {
    id: string;
    slug: string;
    title: string;
    category_slug: string;
  };
  autoDeleted: {
    database: string[];
    cmsCleaned: string[];
    r2FilesDeleted: string[];
    r2TotalFiles: number;
  };
  manualAttention: {
    ordersCount: number;
    ordersNotice: string;
    libraryCount: number;
    libraryNotice: string;
    marketingNotice: string;
  };
}

export interface ProductSpec {
  label: string;
  val: string;
}

/**
 * ============================================================================
 * CẤU HÌNH 6 LOẠI KHỐI ĐỘNG CHO TRANG CẤP 2 (PRODUCT DETAIL PAGE BUILDER)
 * ============================================================================
 */

// Phần 1: Khối Đầu trang & Mua hàng (product_hero)
export interface ProductHeroBlockConfig {
  image_mode?: 'standalone' | 'card_box';
  image_url?: string;
  ratio_mode?: AspectRatioMode;
  preset_ratio?: PresetAspectRatio;
  custom_ratio_w?: number;
  custom_ratio_h?: number;
  max_width_px?: number;
  object_fit?: 'cover' | 'contain';
  badge_text?: string;
  cover_tag?: string;
  title?: string;
  price_override_text?: string;
  show_format_selector?: boolean;
  specs?: ProductSpec[];
  primary_cta_text?: string;
  primary_cta_action?: 'buy_now' | 'add_to_cart' | 'custom_link';
  primary_cta_link?: string;
  show_add_to_cart_button?: boolean;
  secondary_cta_text?: string;
  secondary_cta_link?: string;
  is_active?: boolean;
}

// Phần 2: Khối Giới thiệu & Điểm nổi bật (product_intro)
export interface ProductIntroBulletItem {
  id: string;
  text: string;
  is_highlight?: boolean;
}

export interface ProductIntroBlockConfig {
  bg_style?: 'gray' | 'white';
  paragraphs?: string[];
  content_format?: TextContentFormat;
  bullets_title?: string;
  bullets?: ProductIntroBulletItem[];
  bullets_format?: TextContentFormat;
  is_active?: boolean;
}

// Phần 3: Khối Tiêu đề Xem thử, Thanh nhảy nhanh & Danh sách chủ đề thu gọn (topic_accordion)
export interface TopicAccordionBox {
  id: string;
  title: string;
  default_open?: boolean;
  items: string[];
}

export interface TopicAccordionBlockConfig {
  section_heading?: string;
  show_quick_anchor_nav?: boolean;
  accordions?: TopicAccordionBox[];
  items_format?: TextContentFormat;
  is_active?: boolean;
}

// Phần 4: Khối Các Nhóm Đọc Thử Đa Phân Mục (sample_groups)
export interface SamplePreviewGroup {
  id: string;
  title: string;
  description?: string;
  description_format?: TextContentFormat;
  media_type: 'images' | 'pdf';
  images: string[];
  pdf_url?: string;
  watermark_enabled?: boolean;
  watermark_text?: string;
  default_open?: boolean; // Mặc định mở rộng (true) hay thu gọn (false) nhóm này
  is_active: boolean;
  sort_order: number;
}

export interface SampleGroupsBlockConfig {
  section_heading?: string; // Tiêu đề lớn của cả khối (tùy chọn)
  default_open?: boolean; // Mặc định mở rộng (true) hay thu gọn (false) cả khối lớn
  show_collapse_all_buttons?: boolean; // Hiển thị nút bấm Thu gọn / Mở rộng tất cả
  show_quick_anchor_nav?: boolean; // Hiển thị thanh nút nhảy nhanh giữa các nhóm demo (Demo đề thi, Demo đáp án...)
  groups: SamplePreviewGroup[];
  is_active?: boolean;
}

// Phần 5: Khối Lời cảm ơn & Đặt hàng cuối trang (bottom_cta)
export interface BottomCtaBlockConfig {
  thank_you_text?: string;
  sub_text?: string;
  content_format?: TextContentFormat;
  primary_button_text?: string;
  primary_button_action?: 'buy_now' | 'add_to_cart' | 'custom_link';
  primary_button_link?: string;
  secondary_link_text?: string;
  secondary_link_url?: string;
  is_active?: boolean;
}

// Phần 6: Khối Sản phẩm gợi ý / Nhiều Thầy/Cô cũng chọn (related_products)
export interface RelatedProductCustomCard {
  id: string;
  display_title: string;
  image_url: string;
  image_alt?: string;
  badge_text?: string;
  tag_text?: string;
  button_text?: string;
  target_url: string;
  is_active: boolean;
}

export interface RelatedProductsBlockConfig {
  title?: string;
  mode: 'auto' | 'manual';
  max_items?: number;
  items?: RelatedProductCustomCard[];
  is_active?: boolean;
}

export type ProductDetailBlockType =
  | 'product_hero'
  | 'product_intro'
  | 'topic_accordion'
  | 'sample_groups'
  | 'bottom_cta'
  | 'related_products'
  | 'gift_preview_download'
  | 'gift_cross_sell'
  | 'gift_donate_cta'
  | 'custom_html';

export interface ProductDetailBlockItem {
  id: string;
  type: ProductDetailBlockType;
  title_label?: string;
  is_active: boolean;
  sort_order: number;
  config: any;
}

/**
 * ============================================================================
 * CẤU HÌNH CÁC KHỐI ĐỘNG CHO TRANG COMBO THPT (COMBO PAGE BUILDER)
 * ============================================================================
 */

export type ComboBlockType =
  | 'combo_hero'
  | 'combo_packages'
  | 'combo_sections'
  | 'combo_bottom_cta'
  | 'combo_banner'
  | 'combo_notice'
  | 'custom_html';

export interface ComboHeroBlockConfig {
  top_slogan: string;
  bottom_slogan: string;
  mode: 'image_banner' | 'custom_builder';
  banner_image_url?: string;
  headline?: string;
  sub_headline?: string;
  badge_text?: string;
  book_cover_urls?: string[];
  gradient_theme?: 'amber' | 'rose' | 'indigo' | 'emerald';
}

export interface ComboFormatPricing {
  format_code: UiFormatCode;
  is_enabled: boolean;
  combo_price: number | '';
}

export interface ComboPackageItem {
  id: string;
  title: string;
  discount_badge: string;
  format_badge: string;
  tag_text: string;
  product_ids: string[];
  optional_product_ids?: string[];
  optional_pick_count?: number;
  thumbnail_url?: string;
  format_pricings?: ComboFormatPricing[];
  custom_cover_urls?: string[];
  cover_items_per_row?: number;
  cover_max_items?: number;
  action_type: 'open_checkout' | 'add_to_cart';
}

export interface ComboPackagesBlockConfig {
  section_title: string;
  sub_text: string;
  packages: ComboPackageItem[];
}

export interface ComboSectionGroupItem {
  id: string;
  title: string;
  description?: string;
  product_ids: string[];
}

export interface ComboSectionsBlockConfig {
  group_header?: string;
  groups: ComboSectionGroupItem[];
}

export interface ComboBottomCtaBlockConfig {
  btn_title: string;
  discount_text: string;
  note_text: string;
  note_format?: TextContentFormat;
  target_package_id?: string;
}

export interface ComboBannerBlockConfig {
  banner_url: string;
  link_url?: string;
  alt_text?: string;
}

export interface ComboNoticeBlockConfig {
  content: string;
  content_format?: TextContentFormat;
  badge_label?: string;
  theme?: 'pink' | 'amber' | 'sky' | 'emerald';
}

export interface ComboPageBlockItem {
  id: string;
  type: ComboBlockType;
  title_label: string;
  is_active: boolean;
  sort_order: number;
  config:
    | ComboHeroBlockConfig
    | ComboPackagesBlockConfig
    | ComboSectionsBlockConfig
    | ComboBottomCtaBlockConfig
    | ComboBannerBlockConfig
    | ComboNoticeBlockConfig;
}


/**
 * ============================================================================
 * CẤU HÌNH CÁC KHỐI ĐỘNG CHO TRANG FLASHCARD (FLASHCARD PAGE BUILDER)
 * ============================================================================
 */

export type FlashcardBlockType =
  | 'flashcard_hero'
  | 'flashcard_features'
  | 'flashcard_free_tier'
  | 'flashcard_pricing_packages'
  | 'flashcard_group_pricing'
  | 'flashcard_contact_notice'
  | 'flashcard_banner'
  | 'custom_html';

export interface FlashcardHeroBlockConfig {
  title: string;
  subtitle?: string;
  subtitle_format?: TextContentFormat;
  badge_text?: string;
  video_type: 'youtube' | 'r2_video' | 'cover_only';
  youtube_url_or_id?: string;
  r2_video_url?: string;
  cover_image_url?: string;
  video_title?: string;
}

export interface FlashcardFeaturesBlockConfig {
  bg_color?: string;
  demo_card: {
    unit_title: string;
    word: string;
    phonetic: string;
    meaning: string;
    image_url?: string;
  };
  cta_button: {
    text: string;
    action_type: 'link' | 'buy_package' | 'flashcard_app' | 'register_page';
    target_url?: string;
    target_path?: string;
    package_price?: number;
    package_title?: string;
  };
  features: string[];
  features_format?: TextContentFormat;
}

export interface FlashcardFreeTierBlockConfig {
  title: string;
  description: string;
  content_format?: TextContentFormat;
  rules_title?: string;
  rules: string[];
  rules_format?: TextContentFormat;
}

export interface FlashcardIndividualPackageItem {
  id: string;
  label: string;
  price: number;
  price_text?: string;
  badge_text?: string;
  cover_image?: string;
  is_popular?: boolean;
  duration_months?: number;
}

export interface FlashcardPricingBlockConfig {
  title: string;
  benefit_text: string;
  benefit_format?: TextContentFormat;
  sync_from_pricing_engine?: boolean;
  packages: FlashcardIndividualPackageItem[];
}

export interface FlashcardGroupTierRow {
  tier_name: string;
  prices: string[];
}

export interface FlashcardGroupPricingBlockConfig {
  columns: string[];
  tiers: FlashcardGroupTierRow[];
  cta_button_text?: string;
  cta_target_url?: string;
  sync_from_pricing_engine?: boolean;
  show_word_table?: boolean;
  default_price?: number;
  default_title?: string;
}

export interface FlashcardContactNoticeBlockConfig {
  bulk_order_text: string;
  bulk_order_format?: TextContentFormat;
  delivery_notice_text: string;
  delivery_notice_format?: TextContentFormat;
  custom_email?: string;
  custom_fanpage_url?: string;
}

export interface FlashcardBannerBlockConfig {
  banner_url: string;
  link_url?: string;
  alt_text?: string;
}

export interface FlashcardPageBlockItem {
  id: string;
  type: FlashcardBlockType;
  title_label: string;
  is_active: boolean;
  sort_order: number;
  config:
    | FlashcardHeroBlockConfig
    | FlashcardFeaturesBlockConfig
    | FlashcardFreeTierBlockConfig
    | FlashcardPricingBlockConfig
    | FlashcardGroupPricingBlockConfig
    | FlashcardContactNoticeBlockConfig
    | FlashcardBannerBlockConfig;
}


/**
 * ============================================================================
 * CẤU HÌNH CÁC KHỐI DÒNG TRANG TẶNG QUÀ (GIFTS BUILDER)
 * ============================================================================
 */

export interface GiftAnchorItem {
  id: string;
  label: string;
  target_url: string;
}

export interface GiftHeroAnchorsConfig {
  title: string;
  subtitle?: string;
  content_format?: TextContentFormat;
  anchors: GiftAnchorItem[];
}

export interface GiftFormEmbedConfig {
  form_title?: string;
  form_url: string;
  iframe_height?: number;
}

export interface GiftDonateCtaConfig {
  prompt_text: string;
  content_format?: TextContentFormat;
  button_text: string;
  target_url: string;
  is_active: boolean;
}

export interface GiftCrossSellConfig {
  heading: string;
  product_ids: string[];
}

/**
 * ============================================================================
 * CẤU HÌNH TRANG TIỆN ÍCH & TÙY BIẾN THỐNG NHẤT THEO KHỐI (CUSTOM PAGES)
 * ============================================================================
 */

export type CustomBlockType =
  | 'rich_text'
  | 'banner_hero'
  | 'accordion_faq'
  | 'cards_grid'
  | 'cta_box'
  | 'image_only'
  | 'custom_html';

export interface CustomHtmlBlockConfig {
  html_content?: string;
  container_mode?: 'boxed' | 'full_width';
  no_padding?: boolean;
  admin_label?: string;
}

export interface CustomPageBlockItem {
  id: string;
  title: string;
  desc?: string;
  desc_format?: TextContentFormat;
  icon?: string;
  link?: string;
  image_url?: string;
}

export interface CustomPageBlock {
  id: string;
  type: CustomBlockType;
  title?: string;
  subtitle?: string;
  subtitle_format?: TextContentFormat;
  content?: string;
  content_format?: TextContentFormat;
  image_url?: string;
  link_url?: string;
  caption?: string;
  caption_format?: TextContentFormat;
  items?: CustomPageBlockItem[];
  is_active?: boolean;
  html_content?: string;
  container_mode?: 'boxed' | 'full_width';
  no_padding?: boolean;
  admin_label?: string;
}

export interface CustomPageItem {
  id: string;
  title: string;
  slug: string;
  aliases?: string[];
  meta_description?: string;
  is_active: boolean;
  blocks: CustomPageBlock[];
  sort_order?: number;
  legacy_key?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface Product {
  id: string;
  category_id: string;
  category_slug: string;
  category_name: string;
  sub_section: string;
  code: string;
  title: string;
  slug: string;
  google_form_product_name: string;
  badge_text: string;
  short_desc: string;
  cover_tag: string;
  thumbnail_url: string;
  preview_type: 'pdf' | 'images' | 'none';
  sample_pdf_source: 'drive' | 'r2';
  sample_pdf_url: string;
  watermark_enabled: boolean;
  watermark_text: string;
  preview_images: string[];
  specs: ProductSpec[];
  topics: string[];
  features: string[];
  is_featured: boolean;
  is_combo_eligible: boolean;
  is_active: boolean;
  is_free?: boolean;
  download_url?: string;
  cross_sell_product_ids?: string[];
  formats: ProductFormat[];
  detail_blocks?: ProductDetailBlockItem[];
  image_frame_config?: ImageFrameConfig;
  custom_campaign_frame_url?: string;
  disable_campaign_frame?: boolean;
  linked_deck_ids?: string[];
}

export interface FlashcardDeckOption {
  id: string;
  title: string;
  description?: string;
  level?: string;
  created_at?: string;
}

export interface CompactCartItem {
  productId: string;
  formatCode: UiFormatCode;
  quantity: number;
  selected: boolean;
  comboPackageId?: string | null;
  isUpgrade?: boolean;
}

export interface UserCartData {
  items: CompactCartItem[];
  cartHash: string;
  updatedAt: string | null;
}

export interface CartItem {
  cartItemId: string;
  productId: string;
  slug: string;
  categorySlug: string;
  code: string;
  title: string;
  googleFormProductName: string;
  formatCode: UiFormatCode;
  unitPrice: number;
  quantity: number;
  selected: boolean;
  isComboEligible: boolean;
  isUpgrade?: boolean;
  upgradeFromFormat?: UiFormatCode;
  upgradeOffset?: number;
  originalPrice?: number;
  comboPackageId?: string;
  comboPackageTitle?: string;
  isInactive?: boolean;
  inactiveReason?: string;
}

export interface OrderItemRecord {
  product_id: string;
  product_title: string;
  google_form_product_name: string;
  format_code: UiFormatCode;
  unit_price: number;
  quantity: number;
  subtotal: number;
}

export interface OrderRecord {
  id: string;
  user_id?: string | null;
  order_code: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  customer_note?: string;
  customer_group: CustomerGroupType | 'Giáo viên' | 'Khác';
  selected_format: UiFormatCode;
  flashcard_quantity: number | null;
  need_invoice: boolean;
  invoice_tax_or_cccd: string;
  invoice_address: string;
  subtotal_amount: number;
  discount_percent: number;
  discount_amount: number;
  total_amount: number;
  final_amount?: number;
  payment_method: 'sepay';
  payment_status: 'pending' | 'paid' | 'failed' | 'rejected' | 'awaiting_quote';
  status?: string;
  order_type?: 'document' | 'flashcard_package';
  flashcard_order_meta?: Record<string, any> | null;
  quoted_by?: string | null;
  quoted_at?: string | null;
  quote_note?: string;
  payment_ref_id?: string;
  paid_at?: string;
  rejected_reason?: string;
  rejected_at?: string;
  rejected_by?: string;
  view_token?: string;
  google_form_submitted: boolean;
  consent_order_processing?: boolean;
  consent_marketing_emails?: boolean;
  consent_timestamp?: string;
  consent_policy_version?: string;
  client_ip?: string;
  client_user_agent?: string;
  created_at: string;
  items: OrderItemRecord[];
}

export type Order = OrderRecord;

/**
 * ============================================================================
 * GOOGLE FORM SYNC & MANUAL PAYMENT APPROVAL TYPES
 * ============================================================================
 */
export interface GoogleFormSyncSubmission {
  productName: string;
  mappedFormatNote: string;
  httpStatus: number;
  isSuccess: boolean;
  payload: Record<string, string>;
  errorMessage?: string;
}

export interface GoogleFormSyncResult {
  orderCode: string;
  allSuccess: boolean;
  submissions: GoogleFormSyncSubmission[];
}

export interface ManualPaymentPayload {
  paidAt?: string;
  paymentRefId?: string;
  notes?: string;
}

export interface ManualPaymentResponse {
  ok: boolean;
  message: string;
  order: OrderRecord;
  googleFormSync?: GoogleFormSyncResult;
  syncResult?: GoogleFormSyncResult;
}

export interface RejectOrderPayload {
  reason: string;
}

export interface RejectOrderResponse {
  ok: boolean;
  message: string;
  order: OrderRecord;
}

export interface ReopenOrderResponse {
  ok: boolean;
  message: string;
  order: OrderRecord;
}

/**
 * ============================================================================
 * ORDERS EXPANDED STATISTICS & TIME FILTER (ADMIN ORDERS DASHBOARD)
 * ============================================================================
 */
export type OrderStatsTimeFilter = 'all' | 'today' | '7days' | 'month';

export interface PaymentMethodStat {
  count: number;
  revenue: number;
}

export interface PaymentMethodBreakdown {
  vietqr: PaymentMethodStat;
  [key: string]: PaymentMethodStat | undefined;
}

export interface FormatStat {
  count: number;
  revenue: number;
}

export interface FormatBreakdown {
  word: FormatStat;
  pdf: FormatStat;
  flashcard: FormatStat;
  sheet?: FormatStat;
  design?: FormatStat;
  [key: string]: FormatStat | undefined;
}

export interface CustomerGroupStat {
  count: number;
  percent: number;
  revenue?: number;
}

export type CustomerGroupBreakdown = Record<string, CustomerGroupStat>;

export interface VatBreakdown {
  requested: number;
  notRequested: number;
}

export interface OrderStatsBreakdown {
  paidRevenue: number;
  pendingRevenue: number;
  rejectedRevenue: number;
  totalOrdersCount: number;
  paidOrdersCount: number;
  pendingOrdersCount: number;
  rejectedOrdersCount: number;
  conversionRate: number;
  syncedFormCount: number;
  formDeliveryRate: number;
  paymentMethodBreakdown: PaymentMethodBreakdown;
  formatBreakdown: FormatBreakdown;
  customerGroupBreakdown: CustomerGroupBreakdown;
  vatBreakdown: VatBreakdown;
}

export interface AdminOverviewStats {
  totalProducts: number;
  activeProducts: number;
  totalOrders: number;
  paidOrders: number;
  totalRevenue: number;
  syncedFormCount: number;

  // Expanded fields (Tier 1 & Tier 2)
  paidRevenue?: number;
  pendingRevenue?: number;
  rejectedRevenue?: number;
  paidOrdersCount?: number;
  pendingOrdersCount?: number;
  rejectedOrdersCount?: number;
  conversionRate?: number;
  formDeliveryRate?: number;
  paymentMethodBreakdown?: PaymentMethodBreakdown;
  formatBreakdown?: FormatBreakdown;
  customerGroupBreakdown?: CustomerGroupBreakdown;
  vatBreakdown?: VatBreakdown;
}

export interface AdminOverviewResponse {
  ok: boolean;
  stats: AdminOverviewStats;
  products: Product[];
  categories: CategoryItem[];
  menus: MenuItem[];
  comboRules: ComboRule[];
  orders: OrderRecord[];
}

/**
 * Tính toán số liệu thống kê đơn hàng mở rộng (Tầng 1 & Tầng 2)
 * Hỗ trợ bộ lọc thời gian: 'all' | 'today' | '7days' | 'month'
 */
export function computeOrderStats(
  orders: OrderRecord[],
  timeFilter: OrderStatsTimeFilter = 'all'
): OrderStatsBreakdown {
  const now = new Date();

  const filteredOrders = orders.filter((o) => {
    if (timeFilter === 'all') return true;
    if (!o.created_at) return true;

    const createdAt = new Date(o.created_at);
    if (isNaN(createdAt.getTime())) return true;

    if (timeFilter === 'today') {
      return (
        createdAt.getDate() === now.getDate() &&
        createdAt.getMonth() === now.getMonth() &&
        createdAt.getFullYear() === now.getFullYear()
      );
    }

    if (timeFilter === '7days') {
      const diffMs = now.getTime() - createdAt.getTime();
      return diffMs >= 0 && diffMs <= 7 * 24 * 60 * 60 * 1000;
    }

    if (timeFilter === 'month') {
      return (
        createdAt.getMonth() === now.getMonth() &&
        createdAt.getFullYear() === now.getFullYear()
      );
    }

    return true;
  });

  const paidOrders = filteredOrders.filter((o) => o.payment_status === 'paid');
  const pendingOrders = filteredOrders.filter((o) => o.payment_status === 'pending');
  const rejectedOrders = filteredOrders.filter((o) => o.payment_status === 'rejected');

  const paidRevenue = paidOrders.reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);
  const pendingRevenue = pendingOrders.reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);
  const rejectedRevenue = rejectedOrders.reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);

  const totalOrdersCount = filteredOrders.length;
  const paidOrdersCount = paidOrders.length;
  const pendingOrdersCount = pendingOrders.length;
  const rejectedOrdersCount = rejectedOrders.length;

  const conversionRate =
    totalOrdersCount > 0 ? Math.round((paidOrdersCount / totalOrdersCount) * 1000) / 10 : 0;

  const syncedOrders = paidOrders.filter((o) => o.google_form_submitted);
  const syncedFormCount = syncedOrders.length;
  const formDeliveryRate =
    paidOrdersCount > 0 ? Math.round((syncedFormCount / paidOrdersCount) * 1000) / 10 : 100;

  // Phân bổ Cổng thanh toán
  const vietqrOrders = filteredOrders.filter((o) => o.payment_method === 'sepay');

  const paymentMethodBreakdown: PaymentMethodBreakdown = {
    vietqr: {
      count: vietqrOrders.length,
      revenue: vietqrOrders
        .filter((o) => o.payment_status === 'paid')
        .reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0),
    },
  };

  // Phân bổ Định dạng tài liệu
  const formatBreakdown: FormatBreakdown = {
    word: { count: 0, revenue: 0 },
    pdf: { count: 0, revenue: 0 },
    flashcard: { count: 0, revenue: 0 },
    sheet: { count: 0, revenue: 0 },
    design: { count: 0, revenue: 0 },
  };

  for (const ord of filteredOrders) {
    const fmt = ord.selected_format;
    const isPaid = ord.payment_status === 'paid';
    const amount = Number(ord.total_amount) || 0;

    if (fmt === 'Word') {
      formatBreakdown.word.count++;
      if (isPaid) formatBreakdown.word.revenue += amount;
    } else if (fmt === 'PDF') {
      formatBreakdown.pdf.count++;
      if (isPaid) formatBreakdown.pdf.revenue += amount;
    } else if (fmt === 'Flashcard') {
      formatBreakdown.flashcard.count++;
      if (isPaid) formatBreakdown.flashcard.revenue += amount;
    } else if (fmt === 'Trang tính') {
      if (formatBreakdown.sheet) {
        formatBreakdown.sheet.count++;
        if (isPaid) formatBreakdown.sheet.revenue += amount;
      }
    } else if (fmt === 'Thiết kế') {
      if (formatBreakdown.design) {
        formatBreakdown.design.count++;
        if (isPaid) formatBreakdown.design.revenue += amount;
      }
    }
  }

  // Phân bổ Nhóm khách hàng
  const customerGroupBreakdown: CustomerGroupBreakdown = {};
  for (const ord of filteredOrders) {
    const group = ord.customer_group || 'Khác';
    if (!customerGroupBreakdown[group]) {
      customerGroupBreakdown[group] = { count: 0, percent: 0, revenue: 0 };
    }
    customerGroupBreakdown[group].count++;
    if (ord.payment_status === 'paid') {
      customerGroupBreakdown[group].revenue =
        (customerGroupBreakdown[group].revenue || 0) + (Number(ord.total_amount) || 0);
    }
  }
  for (const key of Object.keys(customerGroupBreakdown)) {
    customerGroupBreakdown[key].percent =
      totalOrdersCount > 0
        ? Math.round((customerGroupBreakdown[key].count / totalOrdersCount) * 1000) / 10
        : 0;
  }

  // Phân bổ Hóa đơn VAT
  const vatRequestedOrders = filteredOrders.filter((o) => o.need_invoice);
  const vatBreakdown: VatBreakdown = {
    requested: vatRequestedOrders.length,
    notRequested: filteredOrders.length - vatRequestedOrders.length,
  };

  return {
    paidRevenue,
    pendingRevenue,
    rejectedRevenue,
    totalOrdersCount,
    paidOrdersCount,
    pendingOrdersCount,
    rejectedOrdersCount,
    conversionRate,
    syncedFormCount,
    formDeliveryRate,
    paymentMethodBreakdown,
    formatBreakdown,
    customerGroupBreakdown,
    vatBreakdown,
  };
}

export interface UpgradeQuote {
  eligible: boolean;
  code?: 'ELIGIBLE' | 'ALREADY_OWNS_WORD' | 'NO_PDF_OWNED' | 'INVALID_FORMAT';
  message?: string;
  formatFrom?: UiFormatCode;
  formatTo?: UiFormatCode;
  paidAmount?: number;
  wordPrice?: number;
  offsetAmount?: number;
  amountToPay?: number;
}

export interface PaymentInstruction {
  method: 'sepay';
  orderCode: string;
  amountVnd: number;
  sepay?: {
    bankName: string;
    accountNumber: string;
    accountHolder: string;
    transferContent: string;
    qrImageUrl: string;
  };
}

export function formatVnd(amount: number | string | undefined | null): string {
  const num = typeof amount === 'number' ? amount : Number(amount) || 0;
  return `${Math.round(num).toLocaleString('vi-VN')}đ`;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: 'user' | 'admin' | 'subadmin';
  customerGroup: CustomerGroupType | 'Giáo viên' | 'Khác';
  schoolOrOrg: string;
  defaultTaxCccd: string;
  defaultInvoiceAddress: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface UserSessionItem {
  id: string;
  userAgent: string;
  ipAddress: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface UserLibraryItem {
  id: string;
  user_id: string;
  order_id: string;
  order_code: string;
  product_slug: string;
  product_title: string;
  title?: string;
  format_code: UiFormatCode;
  format?: string;
  access_drive_url: string;
  watermarked_pdf_url: string;
  download_count: number;
  last_downloaded_at?: string;
  is_active: boolean;
  granted_at: string;
  activated_at?: string;
  paid_amount?: number;
  final_price?: number;
  thumbnail_url?: string;
  cover_tag?: string;
  code?: string;
  sample_pdf_url?: string;
  preview_images?: string[];
}

export interface AdminUserPurchasedDoc {
  productId: string;
  productSlug: string;
  productTitle: string;
  formatCode: string;
}

export interface AdminUserRecord extends UserProfile {
  activeSessions: number;
  purchasedDocumentsCount?: number;
  purchasedDocuments?: AdminUserPurchasedDoc[];
}

export interface AdminUserLibrarySummary {
  totalDocuments: number;
  totalSpent: number;
  totalOrders: number;
}

export interface AdminUserLibraryData {
  items: UserLibraryItem[];
  summary: AdminUserLibrarySummary;
}

export interface AdminUserLibraryResponse {
  ok?: boolean;
  success?: boolean;
  data?: AdminUserLibraryData;
  items?: UserLibraryItem[];
  summary?: AdminUserLibrarySummary;
  error?: string;
  detail?: string;
}

/**
 * ============================================================================
 * UNIVERSAL BLOCK BUILDER (CROSS-PAGE BLOCK SHARING SYSTEM)
 * ============================================================================
 */
export type UniversalBlockCategory =
  | 'hero_banner'
  | 'products'
  | 'content'
  | 'pricing'
  | 'cta';

export interface UniversalBlockMeta {
  type: string;
  category: UniversalBlockCategory;
  categoryLabel: string;
  label: string;
  badgeColor: string;
  desc: string;
  originPage: string;
}

export interface UniversalBlockItem {
  id: string;
  type: string;
  title_label?: string;
  is_active: boolean;
  sort_order: number;
  config: Record<string, any>;
}

export interface UniversalPageContext {
  pageType: 'homepage' | 'category' | 'product_detail' | 'combo' | 'flashcard' | 'utility' | 'gift';
  product?: Product;
  category?: CategoryItem;
  allProducts?: Product[];
  allCategories?: CategoryItem[];
  siteConfigs?: any;
}

// ==========================================
// Media Management Types & API Interfaces (Milestone 2)
// ==========================================

export interface MediaItem {
  key: string;
  name: string;
  folder: string;
  size: number;
  uploadedAt: string;
  modifiedAt: string;
  uploadTimeSource: 'filename' | 'r2_fallback';
  publicUrl: string;
  fileType: 'image' | 'pdf' | 'other';
}

export interface MediaPagination {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface MediaFolder {
  name: string;
  count: number;
}

export interface ListMediaParams {
  folder?: string;
  fileType?: 'all' | 'image' | 'pdf' | 'other';
  search?: string;
  sortBy?: 'name' | 'uploadedAt' | 'modifiedAt' | 'size';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export interface ListMediaResult {
  ok: boolean;
  items: MediaItem[];
  pagination: MediaPagination;
  folders: MediaFolder[];
  error?: string;
  details?: string;
}

export interface MediaUsage {
  key: string;
  location: string;
  details: string;
}

export interface CheckMediaUsageResult {
  ok: boolean;
  inUse: boolean;
  usages: MediaUsage[];
  error?: string;
  details?: string;
}

export interface MediaDeleteError {
  key: string;
  error: string;
}

export interface CleanupReport {
  totalCleaned: number;
  details: Record<string, number>;
}

export interface DeleteMediaResult {
  ok: boolean;
  deletedKeys: string[];
  errors: MediaDeleteError[];
  cleanupReport?: CleanupReport;
  message?: string;
  error?: string;
  details?: string;
}

export interface DeleteR2FileResult {
  ok: boolean;
  result?: any;
  cleanupReport?: CleanupReport;
  error?: string;
  details?: string;
}

export interface UploadMediaResult {
  ok: boolean;
  uploaded: MediaItem[];
  message?: string;
  error?: string;
  details?: string;
}

export interface StoreContextType {
  deselectAllCartItems: () => void;
  bulkChangeSelectedFormats: (targetFormat: 'Word' | 'PDF') => void;
}

// ==========================================
// Blog Editorial & Dynamic Block Types
// ==========================================

export type BlogPostStatus = 'draft' | 'published';

export interface BlogCategoryItem {
  id: string;
  slug: string;
  name: string;
  description: string;
  sort_order: number;
  is_active: boolean;
  post_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface BlogPostSummary {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  cover_image: string;
  cover_caption: string;
  category_slug: string;
  category_name: string;
  tags: string[];
  author_name: string;
  status: BlogPostStatus;
  is_featured: boolean;
  reading_time_minutes: number;
  view_count: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface BlogPostDetail extends BlogPostSummary {
  content_json: Record<string, any>;
  content_html: string;
  meta_title: string;
  meta_description: string;
}

export interface BlogListParams {
  category?: string;
  tag?: string;
  search?: string;
  featured?: boolean;
  status?: BlogPostStatus | 'all';
  ids?: string[];
  page?: number;
  limit?: number;
}

export interface BlogListResponse {
  ok: boolean;
  posts: BlogPostSummary[];
  pagination: {
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
  };
}

export interface BlogPostPayload {
  title: string;
  slug?: string;
  excerpt?: string;
  cover_image?: string;
  cover_caption?: string;
  category_slug?: string;
  category_name?: string;
  tags?: string[];
  author_name?: string;
  content_json?: Record<string, any>;
  content_html?: string;
  status?: BlogPostStatus;
  is_featured?: boolean;
  meta_title?: string;
  meta_description?: string;
  published_at?: string | null;
}

export interface BlogPreviewBlockConfig {
  title?: string;
  subtitle?: string;
  layout?: 'featured_plus_grid' | 'grid_3col' | 'list_compact';
  source_mode?: 'latest' | 'featured_only' | 'manual';
  category_slug?: string;
  limit?: number;
  manual_post_ids?: string[];
  show_excerpt?: boolean;
  show_date?: boolean;
  show_category_badge?: boolean;
  cta_text?: string;
  cta_link?: string;
  is_active?: boolean;
}

// ==========================================
// Flashcard Dynamic Pricing Engine & Entitlements
// ==========================================

export type TierCalculationMode = 'flat_tier' | 'progressive';
export type AddSlotTierBasis = 'new_total' | 'added_quantity';
export type AddSlotDurationPricingMode = 'covering_milestone' | 'prorated';
export type ExistingSystemGroupPurchaseMode = 'force_new_group' | 'allow_user_choice';

export interface FlashcardIndividualPricingItem {
  id: string;
  label: string;
  duration_months: number;
  base_price: number;
  renewal_price: number;
  monthly_display_text: string;
  google_form_product_name: string;
  require_manual_quote?: boolean;
}

export interface FlashcardDurationColumn {
  id: string;
  label: string;
  duration_months: number;
  added_months?: number;
  google_form_product_name?: string;
}

export interface FlashcardGroupSystemTier {
  id: string;
  tier_label: string;
  min_accounts: number;
  max_accounts: number | null;
  new_prices: Record<string, number>;
  renewal_prices: Record<string, number>;
  require_manual_quote?: boolean;
}

export interface FlashcardWordTier {
  id: string;
  tier_label: string;
  min_accounts: number;
  max_accounts: number | null;
  prices: Record<string, number>;
  require_manual_quote?: boolean;
}

export interface FlashcardPricingEngineConfig {
  word_default_student_slots: number;
  sync_word_default_slots_with_b1_first_tier: boolean;
  word_default_duration_months: number;
  pdf_default_duration_months: number;
  default_group_max_devices: number;
  default_allow_custom_branding: boolean;
  word_new_deck_sync_threshold_percent: number;
  renewal_grace_days: number;
  tier_calculation_mode: TierCalculationMode;
  add_slot_tier_basis: AddSlotTierBasis;
  add_slot_duration_pricing_mode: AddSlotDurationPricingMode;
  existing_system_group_purchase_mode: ExistingSystemGroupPurchaseMode;
  individual_to_group_offset_ratios: Record<string, number>;
  a1_individual: {
    is_active: boolean;
    packages: FlashcardIndividualPricingItem[];
  };
  a2_a3_group_system: {
    require_manual_quote: boolean;
    duration_columns: FlashcardDurationColumn[];
    tiers: FlashcardGroupSystemTier[];
  };
  b1_first_year: {
    require_manual_quote: boolean;
    duration_columns: FlashcardDurationColumn[];
    tiers: FlashcardWordTier[];
  };
  b2_renewal: {
    require_manual_quote: boolean;
    duration_columns: FlashcardDurationColumn[];
    tiers: FlashcardWordTier[];
  };
}

export type FlashcardTransactionType =
  | 'a1_individual_new_or_renew'
  | 'a2_group_system_new'
  | 'a3_group_system_renew'
  | 'a2_group_system_add_slots'
  | 'b1_word_add_slots'
  | 'b1_word_upgrade_duration'
  | 'b2_word_renew'
  | 'b2_pdf_individual_renew';

export interface FlashcardQuoteResult {
  ok: boolean;
  error?: string;
  transactionType: FlashcardTransactionType;
  packageLabel: string;
  googleFormProductName: string;
  durationMonths: number;
  addedMonths: number;
  accountCount: number;
  deltaAccounts: number;
  grossAmount: number;
  offsetAmount: number;
  finalAmount: number;
  isRenewalPriceApplied: boolean;
  isManualQuote: boolean;
  expectedExpiredAt: string | null;
  targetGroupId: string | null;
  targetGroupChoice: 'new_group' | 'add_to_existing';
  breakdown: Array<{ tierLabel: string; units: number; unitPrice: number; subtotal: number }>;
  offsetDetails?: string;
}

export interface FlashcardPendingActivation {
  id: string;
  order_id: string;
  user_id: string;
  current_group_id: string | null;
  activation_type: string;
  payload: Record<string, any>;
  status: 'pending_confirm' | 'activated' | 'cancelled';
  paid_at: string;
  activated_at: string | null;
}

export interface FlashcardEntitlementSummary {
  ok?: boolean;
  config: FlashcardPricingEngineConfig;
  flashcardUrl: string;
  individualSystemSub: {
    last_duration_months: number;
    expired_at: string;
    is_active: boolean;
    is_in_grace: boolean;
    is_eligible_for_renewal_price: boolean;
  } | null;
  ownedGroups: Array<{
    id: string;
    name: string;
    student_capacity: number;
    word_member_quota: number;
    word_tier_upgraded: boolean;
    word_plan_expired_at: string | null;
    system_access_quota: number;
    system_access_expired_at: string | null;
    active_students_count: number;
    pending_join_requests_count: number;
    active_system_students_count: number;
    system_student_slots_max: number;
    system_is_active: boolean;
    system_is_in_grace: boolean;
    system_renewal_eligible: boolean;
    decks: Array<{
      deck_id: string;
      title: string;
      max_users: number;
      expired_at: string | null;
    }>;
  }>;
  studentMembership: {
    group_id: string;
    group_name: string;
    joined_at: string | null;
  } | null;
  hasWordProductWithDecks: boolean;
  ownedPdfDeckCount: number;
  pendingActivations: FlashcardPendingActivation[];
}

export interface FlashcardPurchaseRequest {
  transactionType: FlashcardTransactionType;
  durationMonths?: number;
  accountCount?: number;
  groupId?: string;
  targetGroupChoice?: 'new_group' | 'add_to_existing';
  quote: FlashcardQuoteResult;
}

