import {readRoadmap} from "@/lib/actions/roadmap"
import {RoadmapProvider} from "@/components/shell/roadmap"
import { IslandContext } from "@/components/shell/island-context";
import { getTaskPriority } from "@/lib/data/task-priority";
import { RewardIsland } from "@/components/shell/reward-island";
import { ControlCenter } from "@/components/shell/control-center";
import Link from "next/link";
import { WorkspaceBackground } from "@/components/shell/workspace-background";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getTodayPlan } from "@/lib/data/planner";
import { getRankEquippedIdentity } from "@/lib/data/rank-achievements";
import { getWalletSummary } from "@/lib/data/rewards";
import { getV2Settings } from "@/lib/data/v2-settings";
import { getWorkspace } from "@/lib/data/workspace";
import { getSupabaseContext } from "@/lib/supabase/data-client";
import { Logo } from "@/components/ui/logo";
import { ToastProvider } from "@/components/ui/toast";
import { LanguageProvider } from "@/components/i18n/language-provider";
import { AvatarWithRankFrame } from "@/components/domain/rank/avatar-with-rank-frame";
import { MoodRecoveryHub } from "@/components/domain/mood-recovery-hub";
import { MobileCommandTrigger } from "@/components/shell/mobile-command-trigger";
import { MobileNav } from "@/components/shell/mobile-nav";
import { Sidebar } from "@/components/shell/sidebar";
import { CommandPalette } from "@/components/shell/command-palette";
import { AmbientVisualShell } from "@/components/shell/ambient-visual-shell";
import { AiAssistantDrawer } from "@/components/shell/ai-assistant-drawer";
import { BrainDumpDrawer } from "@/components/shell/brain-dump-drawer";
import { GateBotRest } from "@/components/shell/gatebot-rest";
import { FocusAlarm } from "@/components/shell/focus-alarm";
import { FloatingFocusPill } from "@/components/shell/floating-focus-pill";
import { FocusHeaderRibbon } from "@/components/shell/focus-header-ribbon";
import { KeyboardShortcuts } from "@/components/shell/keyboard-shortcuts";
import { LiveSyncHeartbeat } from "@/components/shell/live-sync-heartbeat";
import { NavigationProgress } from "@/components/shell/navigation-progress";
import { NetworkStatusBanner } from "@/components/shell/network-status-banner";
import { RoomMusicProvider } from "@/components/shell/room-music-provider";
import { StickyScrollHeader } from "@/components/shell/sticky-scroll-header";
import { TopProgressBar } from "@/components/shell/top-progress-bar";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [workspaceResult, walletSummaryResult, authUser, v2Settings, todayPlan, rankIdentity, pin, roadmap] =
    await Promise.all([
    getWorkspace()
      .then((data) => ({ ok: true as const, data }))
      .catch((error: unknown) => ({
        ok: false as const,
        message: error instanceof Error ? error.message : String(error),
      })),
    getWalletSummary()
      .then((minutes) => ({ minutes, error: false }))
      .catch(() => ({ minutes: null, error: true })),
    // One auth round trip per navigation: the cached Supabase context already
    // resolved the user, so do not call auth.getUser() a second time here.
    getSupabaseContext()
      .then((ctx) => ctx?.user ?? null)
      .catch(() => null),
      getV2Settings().catch(() => null),
      getTodayPlan().catch(() => null),
      getRankEquippedIdentity().catch(() => null),
      getTaskPriority().catch(() => null),
      readRoadmap().catch(() => null),
    ]);

  const openTasks = (todayPlan?.tasks ?? [])
    .filter(t => !t.completedAt && t.status !== "completed" && t.status !== "cancelled")
    .map(({ id, taskId, title, focusDone, requiredFocusMinutes, kind }) => ({
      id, taskId, title, focusDone, requiredFocusMinutes, kind,
    }));
  const planTotal = todayPlan?.tasks.length ?? 0;
  const planDone = (todayPlan?.tasks ?? []).filter((t) => Boolean(t.completedAt)).length;
  const topProgressPct = planTotal > 0 ? Math.round((planDone / planTotal) * 100) : 0;
  const mustDoRemaining = (todayPlan?.tasks ?? []).filter(
    (t) => t.kind === "must_do" && !t.completedAt,
  ).length;
  const gateUnlocked = Boolean(todayPlan && (todayPlan.status === "completed" || mustDoRemaining === 0));

  if (!workspaceResult.ok) {
    if (workspaceResult.message.toLowerCase().includes("unauthorized")) {
      redirect("/login");
    }
    throw new Error(workspaceResult.message);
  }
  const workspace = workspaceResult.data;

  const effectiveDisplayName =
    (typeof authUser?.user_metadata?.display_name === "string" &&
      authUser.user_metadata.display_name.trim()) ||
    authUser?.email?.split("@")[0] ||
    workspace.profile.displayName;

  const language = v2Settings?.language ?? "en";
  const isVi = language === "vi";
  // Equipped LIFE RANK cosmetics are optional decoration: a missing identity
  // (no optics yet, or a failed read) never blocks the shell.
  const equippedTitle = rankIdentity?.title
    ? isVi && rankIdentity.title.titleVi
      ? rankIdentity.title.titleVi
      : rankIdentity.title.title
    : null;
  const equippedBadge = rankIdentity?.badge
    ? {
        icon: rankIdentity.badge.icon,
        color: rankIdentity.badge.color,
        title: isVi && rankIdentity.badge.titleVi ? rankIdentity.badge.titleVi : rankIdentity.badge.title,
      }
    : null;

  return (
    <LanguageProvider language={language}>
      <ToastProvider>
      <RoomMusicProvider>
      <RoadmapProvider initial={roadmap} plan={(todayPlan?.tasks??[]).map(({taskId,focusDone,requiredFocusMinutes,completedAt})=>({taskId,focusDone,requiredFocusMinutes,completedAt}))} key={workspace.profile.id} owner={workspace.profile.id} zone={workspace.profile.timezone}>
      <WorkspaceBackground key={workspace.profile.id} owner={workspace.profile.id} vi={isVi}>
      <AmbientVisualShell gateUnlocked={gateUnlocked} />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-xl focus:border focus:border-accent focus:bg-surface focus:px-4 focus:py-2 focus:text-[12.5px] focus:font-medium focus:text-ink focus:shadow-lift"
      >
        {isVi ? "Chuyển tới nội dung chính" : "Skip to main content"}
      </a>

      <div className="relative z-10 min-h-screen lg:grid lg:grid-cols-[var(--sidebar-w,250px)_minmax(0,1fr)]">
        <Sidebar
          displayName={effectiveDisplayName}
          availableMinutes={walletSummaryResult.minutes}
          walletError={walletSummaryResult.error}
          authEmail={authUser?.email ?? null}
          language={v2Settings?.language ?? "en"}
          gateUnlocked={gateUnlocked}
          mustDoRemaining={mustDoRemaining}
          equippedTitle={equippedTitle}
          equippedBadge={equippedBadge}
          avatarUrl={workspace.profile.avatarUrl}
          equippedFrame={rankIdentity?.frame ?? null}
        />

        <div className="flex min-h-screen min-w-0 flex-col">
          <NetworkStatusBanner />
          <StickyScrollHeader />
          <header className="fg-glass fg-mobile-head sticky top-0 z-30 flex h-16 items-center justify-between border-b border-line bg-canvas/85 px-4 backdrop-blur-md lg:hidden">
            <Link
              href="/"
              aria-label={isVi ? "FocusGate — Trang chủ" : "FocusGate home"}
              className="-ml-1 flex min-h-11 items-center rounded-xl px-1"
            >
              <Logo hideTagline />
            </Link>
            <div className="flex items-center gap-1">
              <ControlCenter />
              <MobileCommandTrigger isVi={isVi} />
              <Link
                href="/rank"
                title={`${effectiveDisplayName} · ${isVi ? "Xếp hạng & Khung Rank" : "Rank & Frame"}`}
                aria-label={`${effectiveDisplayName} · ${isVi ? "Xếp hạng & Khung Rank" : "Rank & Frame"}`}
                className="flex size-11 shrink-0 items-center justify-center rounded-full transition-transform active:scale-95"
              >
                <AvatarWithRankFrame
                  displayName={effectiveDisplayName}
                  avatarUrl={workspace.profile.avatarUrl}
                  frameTier={rankIdentity?.frame?.tier ?? null}
                  seasonNumber={rankIdentity?.frame?.seasonNumber ?? null}
                  size="sm"
                />
              </Link>
            </div>
          </header>

          <main id="main-content" tabIndex={-1} className="flex-1 pb-[calc(env(safe-area-inset-bottom)+136px)] focus:outline-none lg:pb-8">
            {children}
          </main>
          <FocusHeaderRibbon />
          <Suspense fallback={null}>
            <NavigationProgress />
          </Suspense>
          <TopProgressBar percent={topProgressPct} />
          <CommandPalette />
          <BrainDumpDrawer />
          <AiAssistantDrawer key={workspace.profile.id} tasks={openTasks} pin={pin?.taskId ?? null} />
          <RewardIsland owner={workspace.profile.id} />
          <IslandContext
            owner={workspace.profile.id}
            tasks={openTasks}
            pin={pin?.taskId ?? null}
          >
            <FloatingFocusPill />
          </IslandContext>
          <LiveSyncHeartbeat />
          <GateBotRest key={'rest'+workspace.profile.id} vi={isVi} owner={workspace.profile.id} />
          <FocusAlarm key={workspace.profile.id} vi={isVi} />
          <KeyboardShortcuts />
          <MoodRecoveryHub />

          <MobileNav language={language} />
        </div>
      </div>
      </WorkspaceBackground>
      </RoadmapProvider>
      </RoomMusicProvider>
      </ToastProvider>
    </LanguageProvider>
  );
}
