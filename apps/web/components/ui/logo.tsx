import Image from "next/image";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <Image
      src="/open-gate.svg"
      alt=""
      width={36}
      height={36}
      unoptimized
      className={cn("size-9 shrink-0", className)}
    />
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
            <span className="mt-1 whitespace-nowrap text-[11px] tracking-[0.08em] text-muted">
              FOCUS · EARN · UNLOCK
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
