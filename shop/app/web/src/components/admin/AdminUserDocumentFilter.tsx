import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Product } from '../../types';

export type UserDocMatchMode = 'ALL' | 'ANY' | 'NOT_OWNED';

interface AdminUserDocumentFilterProps {
  products: Product[];
  selectedIds: string[];
  onChangeSelectedIds: (ids: string[]) => void;
  matchMode: UserDocMatchMode;
  onChangeMatchMode: (mode: UserDocMatchMode) => void;
  ownerCountByProductId: Record<string, number>;
}

const MATCH_MODE_OPTIONS: Array<{ value: UserDocMatchMode; label: string }> = [
  { value: 'ALL', label: 'Tất cả (AND)' },
  { value: 'ANY', label: 'Bất kỳ (OR)' },
  { value: 'NOT_OWNED', label: 'Chưa mua' },
];

export const AdminUserDocumentFilter: React.FC<AdminUserDocumentFilterProps> = ({
  products,
  selectedIds,
  onChangeSelectedIds,
  matchMode,
  onChangeMatchMode,
  ownerCountByProductId,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleMouseDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        (p.title || '').toLowerCase().includes(q) ||
        (p.slug || '').toLowerCase().includes(q)
    );
  }, [products, searchQuery]);

  const toggleProduct = (prodId: string) => {
    if (selectedIds.includes(prodId)) {
      onChangeSelectedIds(selectedIds.filter((id) => id !== prodId));
    } else {
      onChangeSelectedIds([...selectedIds, prodId]);
    }
  };

  const count = selectedIds.length;
  const isHighlighted = count > 0 || isOpen;

  return (
    <div ref={wrapRef} className="min-w-0 relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 bg-white border rounded px-2.5 py-1.5 text-xs text-left transition cursor-pointer ${
          isHighlighted
            ? 'border-[#e60049]'
            : 'border-gray-300 hover:border-[#e60049]'
        }`}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
      >
        <span
          className={`truncate ${
            count > 0 ? 'font-semibold text-gray-900' : 'text-gray-600'
          }`}
        >
          {count === 0 ? 'Tất cả tài liệu' : `Đã chọn ${count} tài liệu`}
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {count > 0 && (
            <span className="bg-[#e60049] text-white text-[10px] font-extrabold px-1.5 py-0.2 rounded-full leading-tight">
              {count}
            </span>
          )}
          <svg
            className={`w-3.5 h-3.5 text-gray-500 transition-transform duration-150 ${
              isOpen ? 'rotate-180' : ''
            }`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M19 9l-7 7-7-7"
            />
          </svg>
        </span>
      </button>

      {isOpen && (
        <div
          className="absolute right-0 mt-1.5 w-[390px] max-w-[92vw] bg-white border border-gray-300 rounded-md shadow-xl z-30 p-3 space-y-2.5"
          role="dialog"
          aria-label="Chọn tài liệu đã mua"
        >
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm tên tài liệu trong DB..."
            className="w-full border border-gray-300 rounded px-2.5 py-1.5 text-xs focus:outline-none focus:border-[#e60049]"
            autoFocus
          />

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="inline-flex rounded border border-gray-300 overflow-hidden text-[11px] font-bold">
              {MATCH_MODE_OPTIONS.map((opt, idx) => {
                const active = matchMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChangeMatchMode(opt.value)}
                    className={`px-2 py-1 cursor-pointer transition ${
                      idx > 0 ? 'border-l border-gray-300' : ''
                    } ${
                      active
                        ? 'bg-[#e60049] text-white'
                        : 'bg-white text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {count > 0 && (
              <button
                type="button"
                onClick={() => onChangeSelectedIds([])}
                className="text-[11px] font-bold text-[#e60049] hover:underline cursor-pointer"
              >
                Bỏ chọn
              </button>
            )}
          </div>

          <div className="divide-y divide-gray-100 max-h-60 overflow-y-auto border border-gray-200 rounded">
            {filteredProducts.length === 0 ? (
              <div className="px-3 py-5 text-center text-xs text-gray-500">
                Không tìm thấy tài liệu nào.
              </div>
            ) : (
              filteredProducts.map((prod) => {
                const checked = selectedIds.includes(prod.id);
                const ownerCount = ownerCountByProductId[prod.id] || 0;
                return (
                  <label
                    key={prod.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 hover:bg-pink-50/40 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleProduct(prod.id)}
                        className="accent-[#e60049] w-3.5 h-3.5 shrink-0 cursor-pointer"
                      />
                      <span
                        className={`text-xs text-gray-800 leading-snug ${
                          checked ? 'font-bold' : ''
                        }`}
                      >
                        {prod.title}
                        {prod.is_active === false && (
                          <span className="ml-1 text-[10px] bg-gray-200 text-gray-600 px-1.5 py-0.2 rounded font-semibold">
                            (Đang ẩn)
                          </span>
                        )}
                      </span>
                    </span>
                    <span className="text-[10px] font-bold bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded shrink-0">
                      {ownerCount} TV
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
