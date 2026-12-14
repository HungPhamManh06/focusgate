import { cn } from "@/lib/utils";

export function Progress({
  value,
  className,
  tone = "accent",
  label = "Progress",
  indicatorStyle,
}: {
  value: number;
  className?: string;
  tone?: "accent" | "success" | "warning" | "ink";
  label?: string;
  /** Inline fill override (e.g. a rank tier colour); the value stays the same. */
  indicatorStyle?: React.CSSProperties;
}) {
  const safe = Math.min(100, Math.max(0, value));
  const complete = safe >= 100;
  const tones = {
    accent: complete
      ? "bg-success shadow-[0_0_12px_rgba(16,185,129,0.65)]"
      : "bg-accent shadow-[0_0_8px_var(--accent)]",
    success: complete
      ? "bg-success shadow-[0_0_12px_rgba(16,185,129,0.7)]"
      : "bg-success shadow-[0_0_8px_rgba(16,185,129,0.55)]",
    warning: "bg-warning shadow-[0_0_8px_rgba(217,119,6,0.45)]",
    ink: "bg-ink",
  } as const;

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(safe)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-line/80", className)}
    >
      <div
        className={cn("h-full rounded-full transition-[width] duration-500 ease-out", tones[tone])}
        style={{ width: `${safe}%`, ...indicatorStyle }}
      />
    </div>
  );
}

export function ProgressRing({
  value,
  size = 132,
  stroke = 7,
  className,
  label = "Completion progress",
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  className?: string;
  label?: string;
  children?: React.ReactNode;
}) {
  const safe = Math.min(100, Math.max(0, value));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (safe / 100) * circumference;

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(safe)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn("relative inline-flex items-center justify-center", className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--line)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={safe >= 100 ? "var(--success)" : "var(--accent)"}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={cn(
            "transition-[stroke-dashoffset,stroke] duration-700 ease-out",
            safe >= 100
              ? "drop-shadow-[0_0_8px_var(--success)]"
              : "drop-shadow-[0_0_4px_var(--accent)]",
          )}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}
