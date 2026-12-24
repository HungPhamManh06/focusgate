import type * as React from "react";
import { cn } from "@/lib/utils";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
  compactMobile = false,
  mobileTitle,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
  className?: string;
  compactMobile?: boolean;
  mobileTitle?: string;
}) {
  return (
    <header className={cn("flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div>
        {eyebrow ? (
          <p className="label-xs inline-flex items-center gap-2 text-muted">
            <span
              aria-hidden
              className="size-1.5 rounded-full bg-accent shadow-[0_0_8px_var(--accent)]"
            />
            {eyebrow}
          </p>
        ) : null}
        <h1 className={cn("mt-2.5 font-display text-[38px] leading-[1.02] tracking-[-0.015em] sm:text-[46px]", compactMobile && "max-lg:mt-1 max-lg:text-[28px] max-lg:leading-tight")}>
          {mobileTitle ? <><span className="lg:hidden">{mobileTitle}</span><span className="hidden lg:inline">{title}</span></> : title}
        </h1>
        {description ? (
          <p className={cn("mt-3 max-w-xl text-[13.5px] leading-relaxed text-muted", compactMobile && "max-lg:hidden")}>{description}</p>
        ) : null}
      </div>
      {actions ? <div className={cn("flex shrink-0 flex-wrap items-center gap-2", compactMobile && "max-lg:hidden")}>{actions}</div> : null}
    </header>
  );
}
