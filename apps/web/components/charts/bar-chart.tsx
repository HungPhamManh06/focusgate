"use client";

import { useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { formatMinutes } from "@/lib/data/format";
import { cn } from "@/lib/utils";

export interface BarPoint {
  label: string;
  value: number;
}

export type BarChartUnit = "minutes" | "steps" | "kcal" | "kg10";

function formatByUnit(value: number, unit: BarChartUnit, isVi: boolean): string {
  switch (unit) {
    case "steps":
      return `${value.toLocaleString()} ${isVi ? "bước" : "steps"}`;
    case "kcal":
      return `${value} kcal`;
    case "kg10":
      return `${(value / 10).toFixed(1)} kg`;
    default:
      return formatMinutes(value);
  }
}

export function BarChart({
  data,
  tone = "accent",
  unit = "minutes",
  formatValue,
  emptyLabel,
  height = 176,
}: {
  data: BarPoint[];
  tone?: "accent" | "ink";
  unit?: BarChartUnit;
  formatValue?: (value: number) => string;
  emptyLabel?: string;
  height?: number;
}) {
  const isVi = useLocale() === "vi";
  const resolvedEmptyLabel =
    emptyLabel ?? (isVi ? "Chưa có dữ liệu trong kỳ này." : "No data in this period yet.");
  const renderValue = formatValue ?? ((value: number) => formatByUnit(value, unit, isVi));
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const max = Math.max(...data.map((point) => point.value), 1);
  const nonZero = data.filter((point) => point.value > 0);
  const avg =
    nonZero.length > 0
      ? Math.round(nonZero.reduce((sum, p) => sum + p.value, 0) / nonZero.length)
      : 0;
  const hasData = nonZero.length > 0;
  const step = data.length > 45 ? 10 : data.length > 14 ? 5 : 1;
  const scrollable = data.length > 30;
  const activePoint = activeIndex !== null ? data[activeIndex] : null;

  if (!hasData) {
    return (
      <div
        className="flex items-center justify-center rounded-xl border border-dashed border-line text-[12px] text-muted"
        style={{ height }}
      >
        {resolvedEmptyLabel}
      </div>
    );
  }

  return (
    <figure className="m-0">
      <div className="flex items-center justify-between pb-3">
        <p className="text-[10.5px] text-muted tabular-nums">
          {activePoint ? (
            <span className="font-medium text-ink">
              {activePoint.label}: {renderValue(activePoint.value)}
            </span>
          ) : (
            <>
              {isVi ? "Đỉnh" : "Peak"} {renderValue(max)} · {isVi ? "TB" : "Avg"} {renderValue(avg)}
            </>
          )}
        </p>
        <p className="text-[10.5px] text-muted">
          {scrollable ? (isVi ? "Cuộn ngang · 0" : "Scroll horizontally · 0") : "0"}
        </p>
      </div>

      <div className={cn(scrollable && "-mx-1 overflow-x-auto px-1 pb-1")}>
        <div style={scrollable ? { minWidth: `${Math.max(540, data.length * 8)}px` } : undefined}>
          <div className="relative" style={{ height }}>
            <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
              {[0, 1, 2, 3].map((line) => (
                <span key={line} className="h-px w-full bg-line/60" />
              ))}
            </div>
            <div
              className="relative flex h-full items-end gap-[2px]"
              onMouseLeave={() => setActiveIndex(null)}
            >
              {data.map((point, index) => {
                const isActive = activeIndex === index;
                return (
                  <button
                    key={`${point.label}-${index}`}
                    type="button"
                    onMouseEnter={() => setActiveIndex(index)}
                    onFocus={() => setActiveIndex(index)}
                    onBlur={() => setActiveIndex(null)}
                    onClick={() => setActiveIndex(isActive ? null : index)}
                    aria-label={`${point.label}: ${renderValue(point.value)}`}
                    className="group relative flex h-full flex-1 items-end focus:outline-none"
                  >
                    <div
                      className={cn(
                        "mx-auto w-full max-w-[48px] rounded-t-[3px] transition-colors",
                        point.value > 0
                          ? tone === "accent"
                            ? isActive
                              ? "bg-accent-strong"
                              : "bg-accent group-hover:bg-accent-strong"
                            : isActive
                              ? "bg-ink"
                              : "bg-ink/60 group-hover:bg-ink"
                          : isActive
                            ? "bg-ink/30"
                            : "bg-line/50",
                      )}
                      style={{
                        height:
                          point.value > 0 ? `${Math.max(4, (point.value / max) * 100)}%` : 2,
                      }}
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-2 flex gap-[2px]">
            {data.map((point, index) => (
              <div key={`${point.label}-label-${index}`} className="flex-1 overflow-visible">
                {index % step === 0 ? (
                  <p className="whitespace-nowrap text-center text-[9.5px] text-muted tabular-nums">
                    {point.label}
                  </p>
                ) : (
                  <p className="text-center text-[9.5px] text-transparent">·</p>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <details className="mt-3 rounded-xl border border-line bg-surface-2/40 px-3 py-2 text-[12px]">
        <summary className="cursor-pointer select-none font-medium text-ink-soft">
          {isVi ? "Xem dữ liệu dạng bảng" : "View data as a table"}
        </summary>
        <div className="mt-2 max-h-64 overflow-y-auto">
          <table className="w-full text-left text-[11.5px]">
            <caption className="pb-1.5 text-left text-[11px] text-muted">
              {isVi ? "Số liệu từng mốc trong biểu đồ" : "Values for each point in the chart"}
            </caption>
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className="py-1.5 pr-2 font-semibold text-ink-soft">
                  {isVi ? "Mốc" : "Point"}
                </th>
                <th scope="col" className="py-1.5 text-right font-semibold text-ink-soft">
                  {isVi ? "Giá trị" : "Value"}
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((point, index) => (
                <tr key={`${point.label}-row-${index}`} className="border-b border-line/50 last:border-0">
                  <th scope="row" className="py-1.5 pr-2 font-normal text-muted">
                    {point.label}
                  </th>
                  <td className="py-1.5 text-right font-medium text-ink tabular-nums">
                    {renderValue(point.value)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
