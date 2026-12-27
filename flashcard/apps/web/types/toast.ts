import type * as React from "react";
import type * as ToastPrimitive from "@radix-ui/react-toast";

export type ToastVariant = "default" | "destructive" | "success";

export type ToastProps = React.ComponentPropsWithoutRef<typeof ToastPrimitive.Root> & {
  variant?: ToastVariant;
};

export type ToastActionElement = React.ReactElement<
  React.ComponentPropsWithoutRef<typeof ToastPrimitive.Action>
>;
