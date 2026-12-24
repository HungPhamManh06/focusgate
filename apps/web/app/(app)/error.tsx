"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "@/components/i18n/language-provider";
import { RetryButton } from "@/components/ui/retry-button";
import { getAppErrorCopy } from "@/lib/domain/app-error-copy";
import { createDiagnosticReference } from "@/lib/domain/load-error";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const reference = createDiagnosticReference(error);

  useEffect(() => {
    // Server-side logging is handled by instrumentation.ts (onRequestError).
    // Keep only a redacted, secret-free client diagnostic here.
    console.error(
      JSON.stringify({
        tag: "focusgate.app.error",
        reference,
        name: error?.name ?? "Error",
      }),
    );
  }, [error, reference]);

  const copy = getAppErrorCopy(locale, reference);

  function handleRetry() {
    if (pending) return;
    startTransition(() => {
      reset();
      router.refresh();
    });
  }

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-8 sm:py-8">
      <div role="alert" className="rounded-2xl border border-danger/30 bg-danger-soft px-5 py-6">
        <h1 className="text-[16px] font-semibold text-danger">{copy.title}</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">{copy.description}</p>
        {copy.digest ? (
          <p className="mt-1 text-[11.5px] text-muted">
            {copy.referenceLabel} {copy.digest}
          </p>
        ) : null}
        <div className="mt-4 flex gap-3">
          <button
            type="button"
            onClick={handleRetry}
            disabled={pending}
            aria-busy={pending}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-accent px-4 py-2 text-[12.5px] font-medium text-white disabled:opacity-60"
          >
            {pending ? (locale === "vi" ? "Đang thử lại…" : "Retrying…") : copy.retryLabel}
          </button>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line px-4 py-2 text-[12.5px] font-medium text-ink"
          >
            {copy.dashboardLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
