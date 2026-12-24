"use client";

import React, { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";

export interface NumericInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    "type" | "value" | "defaultValue" | "onChange" | "min" | "max"
  > {
  value: number | "" | null | undefined;
  onValueChange: (val: number) => void;
  min?: number;
  max?: number;
  fallbackValue?: number;
  integer?: boolean;
  unstyled?: boolean;
}

function formatNumericValue(value: number | "" | null | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "number" && Number.isNaN(value)) return "";
  return String(value);
}

function clampNumericValue(num: number, min?: number, max?: number): number {
  let next = num;
  if (min !== undefined && next < min) next = min;
  if (max !== undefined && next > max) next = max;
  return next;
}

/**
 * Ô nhập số thân thiện UX:
 * - Cho phép xóa trắng hoàn toàn hoặc gõ số trung gian nhỏ hơn min khi đang nhập.
 * - Phát sự kiện onValueChange ngay khi giá trị hợp lệ nằm trong [min, max].
 * - Tự động chuẩn hóa/clamp hoặc khôi phục fallbackValue khi rời ô (onBlur) hoặc nhấn Enter.
 */
export function NumericInput({
  value,
  onValueChange,
  min,
  max,
  fallbackValue,
  integer = true,
  unstyled = false,
  onFocus,
  onBlur,
  onKeyDown,
  ...rest
}: NumericInputProps) {
  const [draft, setDraft] = useState<string>(() => formatNumericValue(value));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft(formatNumericValue(value));
    }
  }, [value, isFocused]);

  const commitDraft = (rawText: string) => {
    const trimmed = rawText.trim();
    const parsed = integer ? parseInt(trimmed, 10) : Number(trimmed);
    if (trimmed === "" || Number.isNaN(parsed)) {
      const fb = clampNumericValue(fallbackValue ?? min ?? 0, min, max);
      setDraft(String(fb));
      onValueChange(fb);
      return;
    }
    const normalized = clampNumericValue(
      integer ? Math.trunc(parsed) : parsed,
      min,
      max
    );
    setDraft(String(normalized));
    onValueChange(normalized);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);
    const trimmed = raw.trim();
    if (trimmed === "") return;

    const parsed = integer ? parseInt(trimmed, 10) : Number(trimmed);
    if (
      !Number.isNaN(parsed) &&
      (min === undefined || parsed >= min) &&
      (max === undefined || parsed <= max)
    ) {
      onValueChange(integer ? Math.trunc(parsed) : parsed);
    }
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(true);
    onFocus?.(e);
  };

  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(false);
    commitDraft(e.target.value);
    onBlur?.(e);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      commitDraft(e.currentTarget.value);
    }
    onKeyDown?.(e);
  };

  const sharedProps = {
    type: "number" as const,
    min,
    max,
    value: draft,
    onChange: handleChange,
    onFocus: handleFocus,
    onBlur: handleBlur,
    onKeyDown: handleKeyDown,
    ...rest,
  };

  if (unstyled) {
    return <input {...sharedProps} />;
  }

  return <Input {...sharedProps} />;
}
