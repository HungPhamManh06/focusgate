"use client";

export function TopProgressBar({ percent }: { percent: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  if (clamped <= 0) return null;
  const complete = clamped >= 100;

  return (
    <div
      aria-hidden
      data-plan-progress=""
      className="pointer-events-none fixed inset-x-0 top-0 z-[70] h-[2.5px] bg-transparent"
    >
      <div
        className={
          complete
            ? "h-full bg-success shadow-[0_0_10px_rgba(16,185,129,0.75)] transition-all duration-500 ease-out"
            : "h-full bg-gradient-to-r from-accent via-accent to-success transition-all duration-500 ease-out"
        }
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
