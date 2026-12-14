import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "default",
  className,
}: {
  label: string;
  value: string;
  hint?: string;
  icon?: LucideIcon;
  tone?: "default" | "accent" | "success" | "warning";
  className?: string;
}) {
  const toneClasses = {
    default: "bg-surface-2 text-ink-soft",
    accent: "bg-accent-soft text-accent",
    success: "bg-success-soft text-success",
    warning: "bg-warning-soft text-warning",
  } as const;

  const toneGlow = {
    default: "radial-gradient(240px circle at 100% 0%, color-mix(in srgb, var(--ink) 5%, transparent), transparent 68%)",
    accent: "radial-gradient(240px circle at 100% 0%, color-mix(in srgb, var(--accent) 12%, transparent), transparent 68%)",
    success: "radial-gradient(240px circle at 100% 0%, color-mix(in srgb, var(--success) 12%, transparent), transparent 68%)",
    warning: "radial-gradient(240px circle at 100% 0%, color-mix(in srgb, var(--warning) 12%, transparent), transparent 68%)",
  } as const;

  return (
    <div
      style={{ backgroundImage: toneGlow[tone] }}
      className={cn(
        "surface-card relative overflow-hidden p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/30 hover:shadow-lift",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="label-xs text-muted">{label}</p>
        {Icon ? (
          <span
            className={cn(
              "flex size-7 items-center justify-center rounded-lg shadow-xs",
              toneClasses[tone],
            )}
          >
            <Icon className="size-3.5" strokeWidth={1.9} />
          </span>
        ) : null}
      </div>
      <p className="mt-4 font-display text-[34px] leading-none tracking-[-0.02em] tabular-nums">
        {value}
      </p>
      {hint ? <p className="mt-2 text-[12.5px] leading-relaxed text-ink-soft">{hint}</p> : null}
    </div>
  );
}
