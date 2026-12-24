import React from 'react';

export interface ComboCoverGridItem {
  imageUrl: string;
  alt: string;
}

export type ComboCoverGridSlot =
  | {
      kind: 'image';
      imageUrl: string;
      alt: string;
    }
  | {
      kind: 'overflow';
      overflowCount: number;
    };

export interface ComboCoverGridLayout {
  perRow: number;
  maxSlots: number;
  total: number;
  visibleCount: number;
  overflowCount: number;
  rows: ComboCoverGridSlot[][];
}

export function computeComboCoverGrid(
  items: ComboCoverGridItem[],
  itemsPerRow?: number,
  maxItems?: number
): ComboCoverGridLayout {
  const safeItems = Array.isArray(items) ? items : [];
  const perRow = Math.min(8, Math.max(2, Math.floor(Number(itemsPerRow) || 5)));
  const maxSlots = Math.max(0, Math.floor(Number(maxItems) || 0));
  const total = safeItems.length;

  let visibleItems: ComboCoverGridItem[];
  let overflowCount = 0;

  if (maxSlots > 0 && total > maxSlots) {
    const visibleCount = Math.max(0, maxSlots - 1);
    visibleItems = safeItems.slice(0, visibleCount);
    overflowCount = total - visibleCount;
  } else {
    visibleItems = safeItems;
  }

  const slots: ComboCoverGridSlot[] = visibleItems.map((it) => ({
    kind: 'image',
    imageUrl: it.imageUrl,
    alt: it.alt,
  }));

  if (overflowCount > 0) {
    slots.push({ kind: 'overflow', overflowCount });
  }

  const rows: ComboCoverGridSlot[][] = [];
  for (let i = 0; i < slots.length; i += perRow) {
    rows.push(slots.slice(i, i + perRow));
  }

  return {
    perRow,
    maxSlots,
    total,
    visibleCount: visibleItems.length,
    overflowCount,
    rows,
  };
}

export interface ComboCoverGridProps {
  items: ComboCoverGridItem[];
  itemsPerRow?: number;
  maxItems?: number;
  compact?: boolean;
  className?: string;
}

/**
 * Lưới ảnh bìa sản phẩm dùng chung cho thẻ gói Combo (Storefront & Live Preview trong Admin CMS).
 * - Nền trong suốt, giữ nguyên thứ tự `items` từ danh sách `product_ids`.
 * - Tự động xuống dòng theo `itemsPerRow`, hàng cuối ít hơn số cột tự căn giữa.
 * - Khi vượt quá `maxItems`, tự động gộp phần dư thành ô `+N` ở vị trí cuối.
 */
export const ComboCoverGrid: React.FC<ComboCoverGridProps> = ({
  items,
  itemsPerRow,
  maxItems,
  compact = false,
  className = '',
}) => {
  const { perRow, rows } = computeComboCoverGrid(items, itemsPerRow, maxItems);
  if (rows.length === 0) return null;

  const gapPx = compact ? 4 : 6;
  const slotWidthStyle: React.CSSProperties = {
    width: `calc((100% - ${(perRow - 1) * gapPx}px) / ${perRow})`,
  };

  return (
    <div
      className={`w-full flex flex-col ${compact ? 'gap-1' : 'gap-2'} ${className}`}
    >
      {rows.map((row, rowIdx) => (
        <div
          key={rowIdx}
          className={`w-full flex items-center justify-center ${
            compact ? 'gap-1' : 'gap-1.5'
          }`}
        >
          {row.map((slot, colIdx) => (
            <div
              key={`${rowIdx}_${colIdx}`}
              style={slotWidthStyle}
              className={`shrink-0 aspect-[2/3] ${
                compact ? 'max-h-10' : 'max-h-28 sm:max-h-32'
              } flex items-center justify-center`}
            >
              {slot.kind === 'image' ? (
                <img
                  src={slot.imageUrl}
                  alt={slot.alt}
                  title={slot.alt}
                  loading="lazy"
                  decoding="async"
                  className={`w-full h-full object-contain bg-transparent block ${
                    compact ? '' : 'drop-shadow-[0_3px_5px_rgba(15,23,42,0.14)]'
                  }`}
                />
              ) : (
                <div
                  className={`w-full h-full bg-[#fff0f3] border border-dashed border-[#e60049]/75 rounded flex flex-col items-center justify-center text-[#e60049] select-none ${
                    compact ? 'px-0.5' : 'px-1'
                  }`}
                  title={`Còn ${slot.overflowCount} tài liệu khác trong gói`}
                >
                  <span
                    className={
                      compact
                        ? 'text-[9px] font-black leading-none'
                        : 'text-sm sm:text-base font-black leading-none'
                    }
                  >
                    +{slot.overflowCount}
                  </span>
                  {!compact && perRow <= 6 && (
                    <span className="text-[9px] font-bold text-[#e60049]/85 mt-0.5 leading-none text-center">
                      tài liệu
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
};
