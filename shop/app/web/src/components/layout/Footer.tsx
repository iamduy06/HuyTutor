import React from 'react';
import { SharedFooter } from '@shared/footer';
import type {
  SharedFooterFormattedTextProps,
  SharedFooterLinkRenderProps,
} from '@shared/footer';
import { useStore } from '../../context/StoreContext';
import { SmartLink } from './SmartLink';
import { FormattedTextRenderer } from '../blocks/FormattedTextRenderer';

const renderShopLink = ({
  rawUrl,
  className,
  ariaLabel,
  title,
  children,
}: SharedFooterLinkRenderProps) => (
  <SmartLink
    to={rawUrl}
    className={className}
    aria-label={ariaLabel}
    title={title}
  >
    {children}
  </SmartLink>
);

const renderShopFormattedText = (props: SharedFooterFormattedTextProps) => (
  <FormattedTextRenderer
    content={props.content}
    format={props.format}
    variant={props.variant}
    className={props.className}
    inheritTextColor={props.inheritTextColor}
    disableLinks={props.disableLinks}
  />
);

export const Footer: React.FC = () => {
  const { siteConfigs } = useStore();

  return (
    <SharedFooter
      config={siteConfigs}
      className="mt-14"
      containerClassName="max-w-[1360px]"
      renderLink={renderShopLink}
      renderFormattedText={renderShopFormattedText}
    />
  );
};
