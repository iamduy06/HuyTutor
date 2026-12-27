import type { UiFormatCode } from '../constants/formatMapping';
import type { SiteConfigs } from '../config/seedData';

export type CustomPageTextFormat = 'plain' | 'markdown' | 'html';

export type CustomBlockType =
  | 'rich_text'
  | 'banner_hero'
  | 'accordion_faq'
  | 'cards_grid'
  | 'cta_box'
  | 'image_only'
  | 'custom_html';

export interface CustomPageBlockItem {
  id: string;
  title: string;
  desc?: string;
  desc_format?: CustomPageTextFormat;
  icon?: string;
  link?: string;
  image_url?: string;
}

export interface CustomPageBlock {
  id: string;
  type: CustomBlockType;
  title?: string;
  subtitle?: string;
  subtitle_format?: CustomPageTextFormat;
  content?: string;
  content_format?: CustomPageTextFormat;
  image_url?: string;
  link_url?: string;
  caption?: string;
  caption_format?: CustomPageTextFormat;
  items?: CustomPageBlockItem[];
  is_active?: boolean;
  html_content?: string;
  container_mode?: 'boxed' | 'full_width';
  no_padding?: boolean;
  admin_label?: string;
}

export interface CustomPageRecord {
  id: string;
  slug: string;
  aliases: string[];
  title: string;
  meta_description: string;
  is_active: boolean;
  blocks: CustomPageBlock[];
  sort_order: number;
  legacy_key?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SeedMenuItem {
  id: string;
  label: string;
  url: string;
  order_index: number;
  is_highlight?: boolean;
  is_active?: boolean;
}

export interface SeedMenu {
  id: string;
  title: string;
  slug: string;
  parent_id: string | null;
  sort_order: number;
  is_active: boolean;
  children?: SeedMenuItem[];
}

export interface SeedCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  description_format?: 'plain' | 'markdown' | 'html';
  sort_order: number;
  is_active: boolean;
  blocks?: any[];
}

export interface SeedComboRule {
  id: string;
  name: string;
  min_quantity: number;
  discount_percent: number;
  is_active: boolean;
}

export interface SeedProductFormat {
  format_code: UiFormatCode;
  price: number;
  is_active: boolean;
  drive_url?: string;
}

export interface SeedProduct {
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
  specs: Array<{ label: string; val: string }>;
  topics: string[];
  features: string[];
  is_featured: boolean;
  is_combo_eligible: boolean;
  is_active: boolean;
  formats: SeedProductFormat[];
  detail_blocks?: any[];
  linked_deck_ids?: string[];
}

export interface SeedOrderItem {
  product_id: string;
  product_title: string;
  google_form_product_name: string;
  format_code: UiFormatCode;
  unit_price: number;
  quantity: number;
  subtotal: number;
}

export type SeedCustomerGroup =
  | 'Giáo viên công lập'
  | 'Giáo viên ngoài công lập'
  | 'Gia sư'
  | 'Học sinh'
  | 'Phụ huynh'
  | 'Chủ trung tâm'
  | 'Giáo viên'
  | 'Khác';

export interface SeedOrder {
  id: string;
  user_id?: string | null;
  order_code: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  customer_note?: string;
  customer_group: SeedCustomerGroup;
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
  items: SeedOrderItem[];
}

export interface SeedUser {
  id: string;
  email: string;
  password_hash: string; // SHA3-256 hex (64 chars)
  full_name: string;
  phone: string;
  role: 'user' | 'admin' | 'USER' | 'ADMIN';
  customer_group: SeedCustomerGroup;
  school_or_org: string;
  default_tax_cccd: string;
  default_invoice_address: string;
  reset_password_token: string | null;
  reset_password_expires_at: string | null;
  email_verified: boolean;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SeedUserSession {
  id: string;
  user_id: string;
  session_token: string;
  user_agent: string;
  ip_address: string;
  is_revoked: boolean;
  expires_at: string;
  last_active_at: string;
  created_at: string;
}

export interface SeedUserLibraryItem {
  id: string;
  user_id: string;
  order_id: string;
  order_code: string;
  product_slug: string;
  product_title: string;
  format_code: UiFormatCode;
  access_drive_url: string;
  watermarked_pdf_url: string;
  download_count: number;
  last_downloaded_at?: string;
  is_active: boolean;
  granted_at: string;
  paid_amount?: number;
}

export interface CompactCartItem {
  productId: string;
  formatCode: UiFormatCode;
  quantity: number;
  selected?: boolean;
  comboPackageId?: string | null;
  isUpgrade?: boolean;
}

export interface SeedUserCart {
  user_id: string;
  items: CompactCartItem[];
  cart_hash: string;
  updated_at: string;
}

export interface DbState {
  menus: SeedMenu[];
  categories: SeedCategory[];
  combo_rules: SeedComboRule[];
  products: SeedProduct[];
  orders: SeedOrder[];
  users: SeedUser[];
  user_sessions: SeedUserSession[];
  user_library: SeedUserLibraryItem[];
  site_configs: SiteConfigs;
  user_carts?: SeedUserCart[];
  custom_pages?: CustomPageRecord[];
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

export class CustomPageValidationError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'CustomPageValidationError';
    this.statusCode = statusCode;
  }
}

export interface MediaUsage {
  key: string;
  location: string;
  details: string;
}

export type MediaUsageResolver = (keys: string[]) => Promise<MediaUsage[]>;
