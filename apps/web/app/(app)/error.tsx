"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Keep diagnostics on the server side only; do not log secrets.
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-8 sm:py-8">
      <div className="rounded-2xl border border-danger/30 bg-danger-soft px-5 py-6">
        <h1 className="text-[16px] font-semibold text-danger">
          Something went wrong
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-soft">
          An unexpected error occurred. Please try again.
        </p>
        {error?.digest ? (
          <p className="mt-1 text-[11.5px] text-muted">Reference: {error.digest}</p>
        ) : null}
        <div className="mt-4 flex gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center justify-center rounded-xl bg-accent px-4 py-2 text-[12.5px] font-medium text-white"
          >
            Retry
          </button>
          <Link
            href="/"
            className="inline-flex items-center justify-center rounded-xl border border-line px-4 py-2 text-[12.5px] font-medium text-ink"
          >
            Home
          </Link>
        </div>
      </div>
    </div>
  );
}
