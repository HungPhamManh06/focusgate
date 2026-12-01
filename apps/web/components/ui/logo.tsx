import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "flex size-9 items-center justify-center rounded-[11px] bg-gradient-to-br from-[#1E1414] via-[#121111] to-[#291111] text-[#FAF7F5] ring-1 ring-inset ring-white/10",
        className,
      )}
    >
      <svg viewBox="0 0 24 24" fill="none" className="size-[19px]" aria-hidden>
        <path
          d="M5.5 20V10.2a6.5 6.5 0 0 1 13 0V20"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path
          d="M9.4 20v-5.6a2.6 2.6 0 0 1 5.2 0V20"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path d="M5.5 20h13" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
        <circle cx="12" cy="7.6" r="1.35" fill="#EF4444" />
      </svg>
    </span>
  );
}

export function Logo({
  className,
  compact = false,
  hideTagline = false,
}: {
  className?: string;
  compact?: boolean;
  hideTagline?: boolean;
}) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <LogoMark />
      {!compact ? (
        <span className="flex flex-col leading-none">
          <span className="whitespace-nowrap text-[15px] font-semibold tracking-[-0.02em]">FocusGate</span>
          {!hideTagline ? (
            <span className="mt-1 whitespace-nowrap text-[10px] tracking-[0.08em] text-muted">
              FOCUS · EARN · UNLOCK
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
