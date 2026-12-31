import Link from "next/link";
import { redirect } from "next/navigation";
import { Bot, Flame, Medal, Wallet } from "lucide-react";
import { EveningWrapupTrigger } from "@/components/domain/evening-wrapup-modal";
import { MobileMissionStrip } from "@/components/domain/mobile-mission-strip";
import { OnboardingTourModal } from "@/components/domain/onboarding-tour-modal";
import { rankTierLabel } from "@/components/domain/rank/rank-labels";
import { ZenViewToggle } from "@/components/shell/zen-view-toggle";
import { RetryButton } from "@/components/ui/retry-button";
import { getActiveSession, getTodayFocusSummary } from "@/lib/data/focus";
import { formatMinutes } from "@/lib/data/format";
import { getGuardOverview } from "@/lib/data/guard-integrity";
import { getTodayPlan } from "@/lib/data/planner";
import { getRankOverview } from "@/lib/data/rank";
import { getWallet } from "@/lib/data/rewards";
import { listTasks } from "@/lib/data/tasks";
import { getV2Settings } from "@/lib/data/v2-settings";
import { getWorkspace } from "@/lib/data/workspace";
import { selectNextMoveFromTasks } from "@/lib/domain/dashboard-state";
import { buildLoadDiagnosticEntry, classifyLoadError } from "@/lib/domain/load-error";
import { TaskFormDialog } from "./tasks/task-form-dialog";

export const dynamic = "force-dynamic";

async function load<T>(step: string, request: Promise<T>) {
  try {
    return await request;
  } catch (error) {
    if (classifyLoadError(error).category === "authentication") throw error;
    console.error(JSON.stringify(buildLoadDiagnosticEntry({ tag: "focusgate.dashboard.error", route: "/", step, error })));
    return undefined;
  }
}

export default async function DashboardPage({ searchParams }: {
  searchParams: Promise<{ view?: string }>;
}) {
  if ((await searchParams).view === "room") redirect("/discover/room");
  const [workspace, plan, focus, settings, session, tasks, wallet, rank, guard] = await Promise.all([
    load("workspace", getWorkspace()),
    load("plan", getTodayPlan()),
    load("focus", getTodayFocusSummary()),
    load("settings", getV2Settings()),
    load("session", getActiveSession()),
    load("tasks", listTasks({ view: "open" })),
    load("wallet", getWallet()),
    load("rank", getRankOverview()),
    load("guard", getGuardOverview()),
  ]);
  const locale = settings?.language ?? "en";
  const vi = locale === "vi";
  const duration = (minutes: number) => vi ? `${Math.round(minutes)} phút` : formatMinutes(minutes);
  const planned = plan?.tasks ?? [];
  const completed = planned.filter((task) => task.completedAt || task.status === "completed");
  const remaining = planned.filter((task) => !completed.includes(task));
  const suggestion = selectNextMoveFromTasks(tasks ?? [], plan ?? null);
  const total = planned.length;
  const incomplete = [workspace, plan, focus, settings, session, tasks, wallet, rank, guard].includes(undefined);
  const links = [
    { Icon: Bot, href: "/discover/room", label: "GateBuddy" },
    { Icon: Medal, href: "/rank", label: (vi ? "Hạng " : "Rank ") + (rank ? rankTierLabel(rank.rank.tier, vi) : "—") },
    { Icon: Flame, href: "/discover/details", label: (vi ? "Chuỗi bảo vệ " : "Guard streak ") + (guard?.currentStreak ?? "—") + (vi ? " ngày" : " days") },
    { Icon: Wallet, href: "/wallet", label: (vi ? "Ví " : "Wallet ") + (wallet ? duration(wallet.availableMinutes) : "—") },
  ];

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-4 sm:px-8 sm:py-6">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <div>
          <h1 className="text-2xl font-bold text-ink">{vi ? "Hôm nay" : "Today"}</h1>
          <p className="mt-1 text-sm text-ink-soft text-balance">
            {total > 0 && (vi ? `Đã xong ${completed.length}/${total} việc · ` : `${completed.length}/${total} done · `)}
            {vi ? "Tập trung " : "Focus "}{focus ? duration(focus.minutes) : "—"}
          </p>
        </div>
        <TaskFormDialog className="min-h-11 px-3" />
      </header>
      {incomplete && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-ink">
          {vi ? "Một số dữ liệu chưa đồng bộ." : "Some data hasn't synced."}
          <RetryButton label={vi ? "Thử lại" : "Retry"} />
        </div>
      )}
      <MobileMissionStrip
        plan={plan ?? null}
        tasks={tasks ?? []}
        suggestion={suggestion}
        minValidMinutes={workspace?.settings.minValidFocusMinutes ?? 5}
        locale={locale}
        canStartNewSession={!!workspace && plan !== undefined && session === null && !!tasks}
        activeSession={session}
        motivation={
          <aside key="motivation" data-zen-hide="true" className="grid grid-cols-2 gap-2 rounded-2xl border border-line bg-surface p-3">
            {links.map(({ Icon, href, label }) => (
              <Link key={href} href={href} prefetch={false} className="flex min-h-11 items-center gap-2 rounded-xl bg-surface-2 p-2 text-sm font-medium text-ink hover:bg-accent-soft">
                <Icon className="size-4 shrink-0 text-accent" aria-hidden />{label}
              </Link>
            ))}
          </aside>
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/planner" className="inline-flex min-h-11 items-center font-medium text-accent">{vi ? "Xem kế hoạch" : "View plan"}</Link>
        <Link href="/discover/details" prefetch={false} data-zen-hide="true" className="inline-flex min-h-11 items-center font-medium text-accent">{vi ? "Khám phá và tùy chỉnh" : "Explore and customize"}</Link>
        {focus && plan !== undefined && <EveningWrapupTrigger focusMinutes={focus.minutes} completedCount={completed.length} earnedMinutes={wallet?.availableMinutes ?? null} remainingTasks={remaining} />}
        <ZenViewToggle />
      </div>
      <OnboardingTourModal initiallyOpen={!!settings && !settings.onboardingCompleted} />
    </div>
  );
}
