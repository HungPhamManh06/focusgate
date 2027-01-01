"use client";

import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "audio[controls]",
  "video[controls]",
  "[contenteditable]:not([contenteditable='false'])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

function isFocusable(element: HTMLElement): boolean {
  if (element.getAttribute("aria-hidden") === "true") return false;
  if (element.matches(":disabled")) return false;
  if (element.closest("[inert]")) return false;
  if (element.getClientRects().length === 0) return false;
  const style = window.getComputedStyle(element);
  return style.display !== "none" && style.visibility !== "hidden";
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) => isFocusable(element),
  );
}

let bodyScrollLockCount = 0;
let previousBodyOverflow: string | null = null;

function lockBodyScroll(): () => void {
  if (typeof document === "undefined") return () => {};
  if (bodyScrollLockCount === 0) {
    previousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  bodyScrollLockCount += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    bodyScrollLockCount = Math.max(0, bodyScrollLockCount - 1);
    if (bodyScrollLockCount === 0) {
      document.body.style.overflow = previousBodyOverflow ?? "";
      previousBodyOverflow = null;
    }
  };
}

export interface UseDialogA11yOptions {
  open: boolean;
  onClose: () => void;
  initialFocusRef?: RefObject<HTMLElement | null>;
  restoreFocus?: boolean;
  lockScroll?: boolean;
  closeOnEscape?: boolean;
  trapFocus?: boolean;
}

/**
 * Shared accessible-dialog behavior for custom overlay shells.
 * Attach the returned ref to the dialog panel (give it tabIndex={-1} so it can
 * receive focus when there are no focusable children).
 */
export function useDialogA11y<T extends HTMLElement = HTMLDivElement>({
  open,
  onClose,
  initialFocusRef,
  restoreFocus = true,
  lockScroll = true,
  closeOnEscape = true,
  trapFocus = true,
}: UseDialogA11yOptions): RefObject<T | null> {
  const dialogRef = useRef<T | null>(null);
  const onCloseRef = useRef(onClose);
  const initialFocusRefRef = useRef(initialFocusRef);
  onCloseRef.current = onClose;
  initialFocusRefRef.current = initialFocusRef;

  useEffect(() => {
    if (!open || typeof document === "undefined") return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const releaseScroll = lockScroll ? lockBodyScroll() : null;

    const focusInitial = () => {
      const root = dialogRef.current;
      if (!root) return;
      const preferred = initialFocusRefRef.current?.current;
      if (preferred && root.contains(preferred) && isFocusable(preferred)) {
        preferred.focus();
        return;
      }
      const focusable = getFocusableElements(root);
      const first = focusable[0];
      if (first) {
        first.focus();
        return;
      }
      root.focus();
    };
    focusInitial();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && closeOnEscape) {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !trapFocus) return;
      const root = dialogRef.current;
      if (!root) return;
      const focusable = getFocusableElements(root);
      if (focusable.length === 0) {
        event.preventDefault();
        root.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || active === root || !root.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || active === root || !root.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      releaseScroll?.();
      if (
        restoreFocus &&
        previouslyFocused &&
        previouslyFocused.isConnected &&
        previouslyFocused !== document.body
      ) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [open, lockScroll, closeOnEscape, trapFocus, restoreFocus]);

  return dialogRef;
}

export interface DialogShellProps {
  open?: boolean;
  onClose: () => void;
  children: ReactNode;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  role?: "dialog" | "alertdialog";
  className?: string;
  overlayClassName?: string;
  overlayChildren?: ReactNode;
  initialFocusRef?: RefObject<HTMLElement | null>;
  closeOnBackdropClick?: boolean;
  closeOnEscape?: boolean;
  lockScroll?: boolean;
  restoreFocus?: boolean;
}

/**
 * Reusable accessible modal primitive: portals to document.body, manages
 * dialog semantics, Escape/backdrop dismissal, focus trap/restore and scroll
 * lock while keeping the caller's visual classes intact.
 */
export function DialogShell({
  open = true,
  onClose,
  children,
  ariaLabel,
  ariaLabelledBy,
  role = "dialog",
  className,
  overlayClassName,
  overlayChildren,
  initialFocusRef,
  closeOnBackdropClick = true,
  closeOnEscape = true,
  lockScroll = true,
  restoreFocus = true,
}: DialogShellProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isOpen = mounted && open;
  const dialogRef = useDialogA11y<HTMLDivElement>({
    open: isOpen,
    onClose,
    initialFocusRef,
    closeOnEscape,
    lockScroll,
    restoreFocus,
  });

  if (!isOpen) return null;

  return createPortal(
    <div
      className={cn("fixed inset-0 z-50", overlayClassName)}
      onClick={(event) => {
        if (closeOnBackdropClick && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      {overlayChildren}
      <div
        ref={dialogRef}
        role={role}
        aria-modal="true"
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        tabIndex={-1}
        className={cn("fg-dialog outline-none", className)}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
