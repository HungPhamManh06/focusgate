"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cn } from "@/lib/utils";

export function RetryButton({
  label = "Retry",
  pendingLabel = "Retrying...",
  className,
  minIntervalMs = 1000,
}: {
  label?: string;
  pendingLabel?: string;
  className?: string;
  minIntervalMs?: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [lastClick, setLastClick] = useState(0);

  function handleClick() {
    const now = Date.now();
    if (pending || now - lastClick < minIntervalMs) return;
    setLastClick(now);
    startTransition(() => {
      router.refresh();
    });
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      aria-busy={pending}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2 text-[12.5px] font-medium text-white disabled:opacity-60",
        className,
      )}
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : null}
      {pending ? pendingLabel : label}
    </button>
  );
}
