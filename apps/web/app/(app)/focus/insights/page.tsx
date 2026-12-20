import Link from "next/link";
import { Timer } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { getWorkspace } from "@/lib/data/workspace";
import { isAuthenticationError } from "@/lib/domain/load-error";
import { getV2Settings } from "@/lib/data/v2-settings";
import { getAdaptiveFocusHistory } from "@/lib/data/focus";
import { getEnergyHistory } from "@/lib/data/energy";
import {
  computeFocusRhythm,
  computeSessionEffectiveness,
  computeEnergyRelationship,
  computeMomentumInsights,
  computeWeeklyReflection,
} from "@/lib/domain/adaptive-focus/insights";
import { formatMinutes } from "@/lib/data/format";

export const dynamic = "force-dynamic";

export default async function FocusInsightsPage() {
  const [workspace, v2Settings] = await Promise.all([
    getWorkspace(),
    getV2Settings().catch(() => null),
  ]);
  const isVi = (v2Settings?.language ?? "en") === "vi";
  const timezone = workspace.profile.timezone ?? "UTC";

  let focusHistoryStatus: "ok" | "empty" | "error" = "ok";
  let history: Awaited<ReturnType<typeof getAdaptiveFocusHistory>> = [];
  try {
    history = await getAdaptiveFocusHistory({ days: 30 });
    focusHistoryStatus = history.length === 0 ? "empty" : "ok";
  } catch (error) {
    if (isAuthenticationError(error)) throw error;
    focusHistoryStatus = "error";
    history = [];
  }

  let energyHistoryStatus: "ok" | "empty" | "error" = "ok";
  let energyHistory: Array<{ localDate: string; energyLevel: "high" | "medium" | "low" }> = [];
  try {
    energyHistory = await getEnergyHistory(30);
    energyHistoryStatus = energyHistory.length === 0 ? "empty" : "ok";
  } catch (error) {
    if (isAuthenticationError(error)) throw error;
    energyHistoryStatus = "error";
    energyHistory = [];
  }

  const energyByDate: Record<string, "high" | "medium" | "low"> = {};
  for (const e of energyHistory) energyByDate[e.localDate] = e.energyLevel;

  const rhythm = computeFocusRhythm(history.map((h) => ({
    sessionId: h.sessionId,
    status: h.status as "completed" | "running" | "paused" | "cancelled",
    sessionType: h.sessionType,
    startedAt: h.startedAt,
    plannedMinutes: h.plannedMinutes,
    actualMinutes: h.actualMinutes,
    activeSeconds: h.activeSeconds,
    pausedSeconds: h.pausedSeconds,
    interruptionCount: h.interruptionCount,
    isValid: h.isValid,
  })), timezone);

  const effectiveness = computeSessionEffectiveness(history.map((h) => ({
    sessionId: h.sessionId,
    status: h.status as "completed" | "running" | "paused" | "cancelled",
    sessionType: h.sessionType,
    startedAt: h.startedAt,
    plannedMinutes: h.plannedMinutes,
    actualMinutes: h.actualMinutes,
    activeSeconds: h.activeSeconds,
    pausedSeconds: h.pausedSeconds,
    interruptionCount: h.interruptionCount,
    isValid: h.isValid,
  })));

  const energyRel = computeEnergyRelationship(
    history.map((h) => ({
      sessionId: h.sessionId,
      status: h.status as "completed" | "running" | "paused" | "cancelled",
      sessionType: h.sessionType,
      startedAt: h.startedAt,
      plannedMinutes: h.plannedMinutes,
      actualMinutes: h.actualMinutes,
      activeSeconds: h.activeSeconds,
      pausedSeconds: h.pausedSeconds,
      interruptionCount: h.interruptionCount,
      isValid: h.isValid,
    })),
    energyByDate,
    timezone,
    isVi ? "vi" : "en",
  );

  const momentum = computeMomentumInsights(history.map((h) => ({
    sessionId: h.sessionId,
    status: h.status as "completed" | "running" | "paused" | "cancelled",
    sessionType: h.sessionType,
    startedAt: h.startedAt,
    plannedMinutes: h.plannedMinutes,
    actualMinutes: h.actualMinutes,
    activeSeconds: h.activeSeconds,
    pausedSeconds: h.pausedSeconds,
    interruptionCount: h.interruptionCount,
    isValid: h.isValid,
  })), isVi ? "vi" : "en");

  function mondayOfDateStr(dateStr: string): string {
    const d = new Date(dateStr + "T00:00:00Z");
    const diff = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - diff);
    return d.toISOString().slice(0, 10);
  }
  const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());
  const currentMonday = mondayOfDateStr(todayStr);
  const prevMondayDate = new Date(todayStr + "T00:00:00Z");
  prevMondayDate.setUTCDate(prevMondayDate.getUTCDate() - 7);
  const previousMonday = mondayOfDateStr(prevMondayDate.toISOString().slice(0, 10));

  let thisWeekMinutes = 0;
  let lastWeekMinutes = 0;
  for (const h of history) {
    if (h.status !== "completed") continue;
    const tracked = h.sessionType === "standard_focus" ? h.isValid : h.activeSeconds > 0;
    if (!tracked) continue;
    const sessionDay = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date(h.startedAt));
    const sessionMonday = mondayOfDateStr(sessionDay);
    const mins = h.activeSeconds > 0 ? h.activeSeconds / 60 : h.actualMinutes;
    if (sessionMonday === currentMonday) thisWeekMinutes += mins;
    else if (sessionMonday === previousMonday) lastWeekMinutes += mins;
  }
  const weekly = computeWeeklyReflection(thisWeekMinutes, lastWeekMinutes, isVi ? "vi" : "en");

  if (energyHistoryStatus === "error") {
    energyRel.summary = isVi
      ? "Dữ liệu năng lượng tạm thời không khả dụng."
      : "Energy data is temporarily unavailable.";
  }

  const trackedCount = effectiveness.trackedCount ?? effectiveness.completedCount;
  const creditEligibleCount = effectiveness.creditEligibleCount ?? 0;

  return (
    <div className="mx-auto w-full max-w-[1280px] px-5 py-8 sm:px-8 sm:py-10">
      <PageHeader
        eyebrow={isVi ? "Focus Insights" : "Focus Insights"}
        title={isVi ? "Những gì dữ liệu của bạn cho thấy." : "What your data shows."}
        description={
          isVi
            ? "Những hiểu biết dựa trên các phiên tập trung đã xác thực."
            : "Insights based on your verified focus sessions."
        }
        actions={
          <Link href="/focus" className="text-[12px] font-medium text-accent hover:underline">
            {isVi ? "Quay lại Focus" : "Back to Focus"}
          </Link>
        }
      />

      {focusHistoryStatus === "error" ? (
        <div className="mt-6 rounded-2xl border border-danger/30 bg-danger-soft px-5 py-6">
          <p className="text-[13px] font-medium text-danger">
            {isVi ? "Hiểu biết tập trung tạm thời không khả dụng." : "Focus insights are temporarily unavailable."}
          </p>
        </div>
      ) : trackedCount === 0 || focusHistoryStatus === "empty" ? (
        <div className="mt-6">
          <EmptyState
            icon={Timer}
            title={isVi ? "Chưa có dữ liệu" : "No data yet"}
            description={
              isVi
                ? "Hoàn thành một số phiên tập trung để xem hiểu biết cá nhân."
                : "Complete some focus sessions to see personal insights."
            }
          />
        </div>
      ) : (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>{isVi ? "Nhịp độ tập trung" : "Focus rhythm"}</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <p className="text-[12px] text-ink-soft">
                {isVi ? "Giờ tập trung nhiều nhất:" : "Most focus recorded at:"}{" "}
                <strong>{rhythm.bestHour !== null ? `${rhythm.bestHour}:00` : "—"}</strong>
              </p>
              <p className="mt-1 text-[11px] text-muted">
                {isVi ? "Độ tin cậy:" : "Confidence:"} {rhythm.confidence}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{isVi ? "Hiệu quả phiên" : "Session effectiveness"}</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <p className="text-[12px] text-ink-soft">
                {isVi ? "Phiên được theo dõi:" : "Tracked sessions:"} {trackedCount}
              </p>
              {creditEligibleCount !== trackedCount ? (
                <p className="text-[12px] text-ink-soft">
                  {isVi ? "Phiên đủ điều kiện Focus credit:" : "Credit-eligible sessions:"}{" "}
                  {creditEligibleCount}
                </p>
              ) : null}
              <p className="text-[12px] text-ink-soft">
                {isVi ? "Trung vị thời gian:" : "Median active:"}{" "}
                {effectiveness.medianActiveMinutes !== null
                  ? formatMinutes(Math.round(effectiveness.medianActiveMinutes))
                  : "—"}
              </p>
              <p className="text-[12px] text-ink-soft">
                {isVi ? "Tỉ lệ tạm dừng:" : "Pause rate:"}{" "}
                {effectiveness.pauseRate !== null
                  ? `${Math.round(effectiveness.pauseRate * 100)}%`
                  : "—"}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{isVi ? "Năng lượng và tập trung" : "Energy and focus"}</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <p className="text-[12px] text-ink-soft">{energyRel.summary}</p>
              <p className="mt-1 text-[11px] text-muted">
                {energyHistoryStatus === "error"
                  ? isVi
                    ? "Dữ liệu năng lượng tạm thời không khả dụng."
                    : "Energy data is temporarily unavailable."
                  : `${isVi ? "Mẫu:" : "Samples:"} ${energyRel.samples}`}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{isVi ? "Momentum" : "Momentum"}</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <p className="text-[12px] text-ink-soft">
                {isVi ? "Micro Focus:" : "Micro Focus:"} {momentum.microFocusCount}
              </p>
              <p className="text-[12px] text-ink-soft">
                {isVi ? "Quick Focus:" : "Quick Focus:"} {momentum.quickFocusCount}
              </p>
              <p className="text-[12px] text-ink-soft">
                {isVi ? "Tiêu chuẩn:" : "Standard:"} {momentum.standardCount}
              </p>
              <p className="mt-1 text-[11px] text-muted">{momentum.progressionNote}</p>
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>{isVi ? "Tổng kết tuần" : "Weekly reflection"}</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <p className="text-[12px] text-ink-soft">{weekly.summary}</p>
              <p className="mt-1 text-[11px] text-muted">
                {isVi ? "Tuần này:" : "This week:"} {formatMinutes(Math.round(weekly.thisWeekMinutes))} ·{" "}
                {isVi ? "Tuần trước:" : "Last week:"} {formatMinutes(Math.round(weekly.lastWeekMinutes))}
              </p>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}