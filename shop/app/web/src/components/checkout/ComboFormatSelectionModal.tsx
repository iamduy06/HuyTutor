import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useStore } from '../../context/StoreContext';
import { formatVnd, Product, UiFormatCode } from '../../types';
import { comboPricingEngine } from '../../domain/pricing/comboPricingEngine';
import { ComboCoverGrid, ComboCoverGridItem } from '../product/ComboCoverGrid';
import { seoService } from '../../seo/seoService';

export const ComboFormatSelectionModal: React.FC = () => {
  const { user } = useAuth();
  const {
    comboModalPackage,
    comboModalAction,
    comboModalInitialFormat,
    closeComboFormatModal,
    addComboToCart,
    checkOwnershipStatus,
    products,
  } = useStore();

  const [selectedFormat, setSelectedFormat] = useState<UiFormatCode>('Word');
  const [selectedOptionalIds, setSelectedOptionalIds] = useState<string[]>([]);

  // Lọc danh sách các định dạng đang bật và có giá combo hợp lệ
  const availableFormats = useMemo(() => {
    if (!comboModalPackage) return [];
    return comboPricingEngine.ensurePackageFormatPricings(comboModalPackage).filter(
      (fp) => fp.is_enabled && typeof fp.combo_price === 'number' && fp.combo_price > 0
    );
  }, [comboModalPackage]);

  const selectionCfg = useMemo(() => {
    if (!comboModalPackage) {
      return {
        fixedIds: [] as string[],
        optionalIds: [] as string[],
        pickCount: 0,
        hasOptionalSelection: false,
        effectiveProductCount: 0,
      };
    }
    return comboPricingEngine.getComboSelectionConfig(comboModalPackage);
  }, [comboModalPackage]);

  const fixedProducts = useMemo(() => {
    return selectionCfg.fixedIds
      .map((id) => products.find((p) => p.id === id || p.slug === id))
      .filter(Boolean) as Product[];
  }, [selectionCfg.fixedIds, products]);

  const optionalProducts = useMemo(() => {
    return selectionCfg.optionalIds
      .map((id) => products.find((p) => p.id === id || p.slug === id))
      .filter(Boolean) as Product[];
  }, [selectionCfg.optionalIds, products]);

  // Thiết lập định dạng ban đầu khi mở modal
  useEffect(() => {
    if (comboModalPackage) {
      if (
        comboModalInitialFormat &&
        availableFormats.some((f) => f.format_code === comboModalInitialFormat)
      ) {
        setSelectedFormat(comboModalInitialFormat);
      } else if (availableFormats.length > 0) {
        setSelectedFormat(availableFormats[0].format_code);
      } else {
        setSelectedFormat('Word');
      }
    }
  }, [comboModalPackage, comboModalInitialFormat, availableFormats]);

  // Tự động pre-select đủ K cuốn tự chọn (ưu tiên cuốn chưa sở hữu cùng định dạng)
  useEffect(() => {
    if (!comboModalPackage || !selectionCfg.hasOptionalSelection) {
      setSelectedOptionalIds([]);
      return;
    }

    const unownedFirst = optionalProducts.filter(
      (p) => checkOwnershipStatus(p.slug, selectedFormat).canPurchase
    );
    const ownedFallback = optionalProducts.filter(
      (p) => !checkOwnershipStatus(p.slug, selectedFormat).canPurchase
    );
    const orderedCandidates = [...unownedFirst, ...ownedFallback];
    setSelectedOptionalIds(
      orderedCandidates.slice(0, selectionCfg.pickCount).map((p) => p.id)
    );
  }, [comboModalPackage?.id, selectedFormat, selectionCfg.hasOptionalSelection, selectionCfg.pickCount]);

  if (!comboModalPackage) return null;

  const { hasOptionalSelection, pickCount, effectiveProductCount } = selectionCfg;
  const allOrderedProducts = (comboModalPackage.product_ids || [])
    .map((id) => products.find((p) => p.id === id || p.slug === id))
    .filter(Boolean) as Product[];

  const coverItems: ComboCoverGridItem[] =
    comboModalPackage.custom_cover_urls && comboModalPackage.custom_cover_urls.length > 0
      ? comboModalPackage.custom_cover_urls
          .filter((url) => Boolean(url?.trim()))
          .map((url, idx) => {
            const matchedProd = allOrderedProducts[idx];
            return {
              imageUrl: url.trim(),
              alt: seoService.buildProductImageAlt({
                title: matchedProd?.title || comboModalPackage.title,
                tagText: matchedProd?.cover_tag,
                categoryName: matchedProd?.category_name,
              }),
            };
          })
      : allOrderedProducts
          .filter((p) => Boolean(p.thumbnail_url?.trim()))
          .map((p) => ({
            imageUrl: p.thumbnail_url.trim(),
            alt: seoService.buildProductImageAlt({
              title: p.title,
              tagText: p.cover_tag,
              categoryName: p.category_name,
            }),
          }));

  const currentFormatObj =
    availableFormats.find((f) => f.format_code === selectedFormat) ||
    availableFormats[0] || {
      format_code: selectedFormat,
      combo_price: 0,
    };

  const comboPrice = Number(currentFormatObj.combo_price || 0);
  const selectedOptionalProducts = optionalProducts.filter((p) =>
    selectedOptionalIds.includes(p.id)
  );
  const isSelectionComplete = !hasOptionalSelection || selectedOptionalIds.length === pickCount;

  const handleToggleOptional = (prodId: string) => {
    setSelectedOptionalIds((prev) => {
      if (prev.includes(prodId)) {
        return prev.filter((id) => id !== prodId);
      }
      if (prev.length >= pickCount) {
        return prev;
      }
      return [...prev, prodId];
    });
  };

  const handleConfirm = () => {
    if (!isSelectionComplete) return;

    const actionType = comboModalAction === 'buy_now' ? 'open_checkout' : 'add_to_cart';
    const selectionPayload = hasOptionalSelection
      ? {
          selectedProductIds: [...fixedProducts.map((p) => p.id), ...selectedOptionalIds],
          keptOwnedOptionalIds: selectedOptionalProducts
            .filter((p) => !checkOwnershipStatus(p.slug, selectedFormat).canPurchase)
            .map((p) => p.id),
        }
      : undefined;

    if (comboModalAction === 'buy_now' && !user) {
      addComboToCart(comboModalPackage, selectedFormat, 'open_checkout', selectionPayload);
      closeComboFormatModal();
      return;
    }

    addComboToCart(comboModalPackage, selectedFormat, actionType, selectionPayload);
    closeComboFormatModal();
  };

  const renderFormatSelector = () => (
    <div className="space-y-2">
      <label className="block text-xs font-bold text-gray-700">
        Chọn định dạng bạn muốn sở hữu:
      </label>
      <div className="space-y-2">
        {availableFormats.map((fmt) => {
          const isSelected = selectedFormat === fmt.format_code;
          const fmtComboPrice = Number(fmt.combo_price || 0);
          let fmtOrigPrice = 0;
          if (hasOptionalSelection && selectedOptionalProducts.length === pickCount) {
            fmtOrigPrice = [...fixedProducts, ...selectedOptionalProducts].reduce(
              (sum, p) => sum + comboPricingEngine.getProductRetailPrice(p, fmt.format_code),
              0
            );
          } else {
            fmtOrigPrice = comboPricingEngine.getComboMaxReferenceOriginalPrice(
              comboModalPackage,
              fmt.format_code,
              products
            ).maxOriginalPrice;
          }
          const fmtDiscount =
            fmtOrigPrice > fmtComboPrice && fmtComboPrice > 0
              ? Math.round(((fmtOrigPrice - fmtComboPrice) / fmtOrigPrice) * 100)
              : 0;

          return (
            <button
              key={fmt.format_code}
              type="button"
              onClick={() => setSelectedFormat(fmt.format_code)}
              className={`w-full text-left p-3 rounded-xs border transition cursor-pointer flex items-center justify-between ${
                isSelected
                  ? 'border-[#e60049] bg-pink-50/50 shadow-xs'
                  : 'border-gray-200 hover:border-gray-300 bg-white'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                    isSelected ? 'border-[#e60049] bg-[#e60049]' : 'border-gray-300 bg-white'
                  }`}
                >
                  {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                </div>
                <div>
                  <div className="text-xs font-bold text-gray-900 flex items-center gap-1.5 flex-wrap">
                    <span>Định dạng {fmt.format_code}</span>
                    {fmtDiscount > 0 && (
                      <span className="bg-[#b30038] text-white text-[9px] font-black px-1.5 py-0.2 rounded-xs">
                        TIẾT KIỆM {fmtDiscount}%
                      </span>
                    )}
                  </div>
                  {fmtOrigPrice > fmtComboPrice && (
                    <div className="text-[10px] text-gray-400 line-through">
                      Giá gốc: {formatVnd(fmtOrigPrice)}
                    </div>
                  )}
                </div>
              </div>

              <div className="text-right shrink-0 pl-2">
                <div className="text-sm font-black text-[#e60049]">
                  {formatVnd(fmtComboPrice)}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );

  const renderThumbnail = (prod: Product) => {
    const thumb = prod.thumbnail_url?.trim();
    const imgAlt = seoService.buildProductImageAlt({
      title: prod.title,
      tagText: prod.cover_tag,
      categoryName: prod.category_name,
    });
    if (thumb) {
      return (
        <img
          src={thumb}
          alt={imgAlt}
          loading="lazy"
          decoding="async"
          className="w-9 h-12 object-contain bg-transparent shrink-0 block"
        />
      );
    }
    return (
      <div className="w-9 h-12 bg-gray-100 border border-dashed border-gray-300 rounded-xs shrink-0 flex items-center justify-center text-[8px] font-bold text-gray-400">
        Bìa
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className={`bg-white border border-gray-200 rounded-md shadow-2xl w-full overflow-hidden flex flex-col max-h-[90vh] ${
          hasOptionalSelection ? 'max-w-4xl' : 'max-w-md'
        }`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="combo-format-modal-title"
      >
        {/* Header Modal */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-gray-50 border-b border-gray-200 shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#e60049]" />
            <h3
              id="combo-format-modal-title"
              className="text-xs font-black uppercase tracking-wider text-gray-900"
            >
              {hasOptionalSelection
                ? 'Chọn Định Dạng & Tài Liệu Gói Combo'
                : 'Chọn Định Dạng Gói Combo'}
            </h3>
          </div>
          <button
            type="button"
            onClick={closeComboFormatModal}
            className="text-gray-400 hover:text-gray-700 p-1 rounded-xs transition cursor-pointer"
            aria-label="Đóng"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Nội dung Modal */}
        {!hasOptionalSelection ? (
          <div className="p-5 overflow-y-auto space-y-4">
            {comboModalPackage.thumbnail_url?.trim() ? (
              <div className="overflow-hidden rounded-md flex items-center justify-center">
                <img
                  src={comboModalPackage.thumbnail_url.trim()}
                  alt={comboModalPackage.title}
                  className="w-full h-auto max-h-44 object-contain rounded-md"
                />
              </div>
            ) : coverItems.length > 0 ? (
              <ComboCoverGrid
                items={coverItems}
                itemsPerRow={comboModalPackage.cover_items_per_row}
                maxItems={comboModalPackage.cover_max_items}
              />
            ) : null}

            <div className="space-y-1">
              <h4 className="text-sm font-extrabold text-gray-900 leading-snug">
                {comboModalPackage.title}
              </h4>
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <span className="bg-pink-50 text-[#e60049] border border-pink-200 font-bold px-1.5 py-0.5 rounded-xs text-[10px]">
                  Gói Combo THPT
                </span>
                <span>Gồm {allOrderedProducts.length} tài liệu thành phần</span>
              </div>
            </div>

            {renderFormatSelector()}

            <div className="bg-amber-50/80 border border-amber-200 rounded-xs p-2.5 text-[11px] text-amber-900 leading-relaxed">
              <span className="font-bold">Lưu ý:</span> Nếu bạn đã sở hữu một số tài liệu trong gói combo này ở Tủ sách cá nhân, hệ thống sẽ tự động khấu trừ đúng số tiền tài liệu đó khi tiến hành thanh toán.
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden flex flex-col lg:flex-row">
            {/* Cột trái: Ảnh gói, tiêu đề, chọn định dạng */}
            <div className="w-full lg:w-5/12 lg:shrink-0 p-5 space-y-4 lg:border-r lg:border-gray-200 lg:overflow-y-auto lg:min-h-0">
              {comboModalPackage.thumbnail_url?.trim() ? (
                <div className="overflow-hidden rounded-md flex items-center justify-center">
                  <img
                    src={comboModalPackage.thumbnail_url.trim()}
                    alt={comboModalPackage.title}
                    className="w-full h-auto max-h-44 object-contain rounded-md"
                  />
                </div>
              ) : coverItems.length > 0 ? (
                <ComboCoverGrid
                  items={coverItems}
                  itemsPerRow={comboModalPackage.cover_items_per_row}
                  maxItems={comboModalPackage.cover_max_items}
                />
              ) : null}

              <div className="space-y-1">
                <h4 className="text-sm font-extrabold text-gray-900 leading-snug">
                  {comboModalPackage.title}
                </h4>
                <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
                  <span className="bg-pink-50 text-[#e60049] border border-pink-200 font-bold px-1.5 py-0.5 rounded-xs text-[10px]">
                    Gói Combo THPT
                  </span>
                  <span>
                    Gồm {effectiveProductCount} tài liệu ({fixedProducts.length} cố định + chọn {pickCount}/{optionalProducts.length})
                  </span>
                </div>
              </div>

              {renderFormatSelector()}

              <div className="bg-amber-50/80 border border-amber-200 rounded-xs p-2.5 text-[11px] text-amber-900 leading-relaxed">
                <span className="font-bold">Lưu ý:</span> Nếu bạn giữ tài liệu đã sở hữu cùng định dạng, hệ thống sẽ tự động khấu trừ khi thanh toán — hoặc bạn có thể bỏ tick để đổi sang tài liệu khác chưa sở hữu.
              </div>
            </div>

            {/* Cột phải: Danh sách tài liệu cố định & tick chọn tài liệu tự chọn */}
            <div className="w-full lg:w-7/12 p-5 space-y-5 bg-white lg:overflow-y-auto lg:min-h-0">
              {/* Nhóm 1: Tài liệu cố định */}
              {fixedProducts.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h5 className="text-xs font-extrabold text-gray-900">
                      Tài liệu cố định trong gói ({fixedProducts.length} tài liệu)
                    </h5>
                    <span className="text-[10px] font-bold bg-gray-100 text-gray-600 border border-gray-200 px-2 py-0.5 rounded-xs">
                      Bắt buộc
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {fixedProducts.map((prod) => {
                      const ownership = checkOwnershipStatus(prod.slug, selectedFormat);
                      const isOwnedSame = !ownership.canPurchase;
                      const isPdfUpgrade = ownership.isUpgrade;
                      const retailPrice = comboPricingEngine.getProductRetailPrice(prod, selectedFormat);

                      return (
                        <div
                          key={prod.id}
                          className="flex items-center gap-2.5 p-2 rounded-xs border border-gray-200 bg-gray-50/80"
                        >
                          <input
                            type="checkbox"
                            checked
                            disabled
                            readOnly
                            className="w-4 h-4 accent-[#e60049] shrink-0 opacity-75"
                          />
                          {renderThumbnail(prod)}
                          <div className="flex-1 min-w-0">
                            <div className="text-xs font-bold text-gray-900 leading-snug line-clamp-2">
                              {prod.title}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              {isOwnedSame && (
                                <span className="text-[9px] font-bold bg-amber-100 text-amber-800 border border-amber-200 px-1.5 py-0.2 rounded-xs">
                                  Đã sở hữu ({selectedFormat})
                                </span>
                              )}
                              {isPdfUpgrade && (
                                <span className="text-[9px] font-bold bg-sky-50 text-sky-700 border border-sky-200 px-1.5 py-0.2 rounded-xs">
                                  Nâng cấp từ PDF
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="text-xs font-bold text-gray-700 shrink-0 pl-1">
                            {formatVnd(retailPrice)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Nhóm 2: Tài liệu tự chọn */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h5 className="text-xs font-extrabold text-gray-900">
                    Tài liệu tự chọn (chọn {pickCount} trong {optionalProducts.length})
                  </h5>
                  <span
                    className={`text-[10px] font-extrabold px-2 py-0.5 rounded-xs border ${
                      isSelectionComplete
                        ? 'bg-[#fff0f3] text-[#e60049] border-pink-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    }`}
                  >
                    Đã chọn: {selectedOptionalIds.length} / {pickCount}
                  </span>
                </div>

                {selectedOptionalIds.length >= pickCount && (
                  <p className="text-[10px] text-gray-500">
                    Đã chọn đủ {pickCount}/{pickCount} tài liệu — bỏ tick 1 tài liệu bất kỳ để đổi sang tài liệu khác.
                  </p>
                )}

                <div className="space-y-1.5">
                  {optionalProducts.map((prod) => {
                    const isChecked = selectedOptionalIds.includes(prod.id);
                    const isDisabled = !isChecked && selectedOptionalIds.length >= pickCount;
                    const ownership = checkOwnershipStatus(prod.slug, selectedFormat);
                    const isOwnedSame = !ownership.canPurchase;
                    const isPdfUpgrade = ownership.isUpgrade;
                    const retailPrice = comboPricingEngine.getProductRetailPrice(prod, selectedFormat);

                    return (
                      <label
                        key={prod.id}
                        className={`flex items-center gap-2.5 p-2 rounded-xs border transition ${
                          isChecked && isOwnedSame
                            ? 'border-amber-300 bg-amber-50/70 cursor-pointer'
                            : isChecked
                              ? 'border-[#e60049] bg-pink-50/40 cursor-pointer'
                              : isDisabled
                                ? 'border-gray-200 bg-gray-50/60 opacity-60 cursor-not-allowed'
                                : 'border-gray-200 bg-white hover:border-gray-300 cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={isDisabled}
                          onChange={() => handleToggleOptional(prod.id)}
                          className="w-4 h-4 accent-[#e60049] shrink-0 cursor-pointer disabled:cursor-not-allowed"
                        />
                        {renderThumbnail(prod)}
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-gray-900 leading-snug">
                              {prod.title}
                            </span>
                            {isOwnedSame && (
                              <span className="text-[9px] font-bold bg-amber-100 text-amber-800 border border-amber-200 px-1.5 py-0.2 rounded-xs shrink-0">
                                Đã sở hữu ({selectedFormat})
                              </span>
                            )}
                            {isPdfUpgrade && (
                              <span className="text-[9px] font-bold bg-sky-50 text-sky-700 border border-sky-200 px-1.5 py-0.2 rounded-xs shrink-0">
                                Nâng cấp từ PDF
                              </span>
                            )}
                          </div>
                          {isChecked && isOwnedSame && (
                            <p className="text-[10px] text-amber-800 mt-0.5 leading-snug">
                              Bạn đã sở hữu bản {selectedFormat} — giữ lại sẽ tự động khấu trừ, hoặc bỏ tick để đổi sang tài liệu khác.
                            </p>
                          )}
                        </div>
                        <div className="text-xs font-bold text-gray-700 shrink-0 pl-1">
                          {formatVnd(retailPrice)}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Footer Modal CTA */}
        <div className="p-4 bg-gray-50 border-t border-gray-200 shrink-0">
          <button
            type="button"
            disabled={!isSelectionComplete}
            onClick={handleConfirm}
            className="w-full bg-[#e60049] hover:bg-[#cc0041] disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-extrabold text-xs py-3 px-4 rounded-xs transition shadow-sm cursor-pointer flex items-center justify-center gap-1.5"
          >
            {!isSelectionComplete ? (
              <span>
                Vui lòng chọn đủ {selectedOptionalIds.length}/{pickCount} tài liệu tự chọn
              </span>
            ) : comboModalAction === 'buy_now' ? (
              <>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
                <span>Tiến hành thanh toán ngay ({formatVnd(comboPrice)})</span>
              </>
            ) : (
              <>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
                <span>Thêm gói combo vào giỏ ({formatVnd(comboPrice)})</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
