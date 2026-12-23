import type { ReactNode } from 'react';

export type TextContentFormat = 'plain' | 'markdown' | 'html';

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

export interface FooterPolicyLink {
  id: string;
  label: string;
  url: string;
  order_index?: number;
  is_active: boolean;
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

export interface SharedFooterConfig {
  footer_brand?: FooterBrandConfig | null;
  footer_info_sections?: FooterBlockSection[] | null;
  footer_policy_links?: FooterPolicyLink[] | null;
  footer_social_links?: FooterSocialLink[] | null;
}

export interface SharedFooterLinkRenderProps {
  rawUrl: string;
  href: string;
  external: boolean;
  className?: string;
  ariaLabel?: string;
  title?: string;
  children: ReactNode;
}

export interface SharedFooterFormattedTextProps {
  content?: string | null;
  format?: TextContentFormat;
  variant?: 'block' | 'inline';
  className?: string;
  inheritTextColor?: boolean;
  disableLinks?: boolean;
}
