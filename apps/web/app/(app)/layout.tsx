import Link from "next/link";
import { Compass } from "lucide-react";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { formatMinutes } from "@/lib/data/format";
import { getTodayPlan } from "@/lib/data/planner";
import { getRankEquippedIdentity } from "@/lib/data/rank-achievements";
import { getWalletSummary } from "@/lib/data/rewards";
import { getV2Settings } from "@/lib/data/v2-settings";
import { getWorkspace } from "@/lib/data/workspace";
import { getAuthenticatedUser } from "@/lib/supabase/server";
import { Logo } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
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
  const [workspaceResult, walletSummaryResult, authUser, v2Settings, todayPlan, rankIdentity] =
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
    getAuthenticatedUser().catch(() => null),
      getV2Settings().catch(() => null),
      getTodayPlan().catch(() => null),
      getRankEquippedIdentity().catch(() => null),
    ]);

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
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-line bg-canvas/85 px-4 backdrop-blur-md lg:hidden">
            <Link href="/" aria-label="FocusGate home" className="shrink-0">
              <Logo hideTagline />
            </Link>
            <div className="flex items-center gap-1.5">
              <Link
                href="/discover"
                title={isVi ? "Khám phá" : "Discover"}
                aria-label={isVi ? "Khám phá" : "Discover"}
                className="flex size-10 items-center justify-center rounded-full border border-line bg-surface text-ink-soft transition-colors hover:border-accent/35 hover:text-ink"
              >
                <Compass className="size-4" aria-hidden="true" />
              </Link>
              <MobileCommandTrigger isVi={isVi} />
              <Link
                href="/wallet"
                className="inline-flex min-h-10 items-center whitespace-nowrap rounded-full border border-line bg-surface px-3 text-[11.5px] font-medium text-ink-soft transition-colors hover:border-accent/35 hover:text-ink"
              >
                {walletSummaryResult.minutes !== null
                  ? formatMinutes(walletSummaryResult.minutes)
                  : isVi ? "Ví thưởng" : "Wallet"}
              </Link>
              <Link
                href="/rank"
                title={`${effectiveDisplayName} · ${isVi ? "Xếp hạng & Khung Rank" : "Rank & Frame"}`}
                aria-label={`${effectiveDisplayName} · ${isVi ? "Xếp hạng & Khung Rank" : "Rank & Frame"}`}
                className="shrink-0 rounded-full transition-transform active:scale-95"
              >
                <AvatarWithRankFrame
                  displayName={effectiveDisplayName}
                  avatarUrl={workspace.profile.avatarUrl}
                  frameTier={rankIdentity?.frame?.tier ?? null}
                  seasonNumber={rankIdentity?.frame?.seasonNumber ?? null}
                  size="sm"
                />
              </Link>
              <ThemeToggle language={language} className="size-10 lg:size-9" />
            </div>
          </header>

          <main id="main-content" tabIndex={-1} className="flex-1 pb-32 focus:outline-none lg:pb-8">
            {children}
          </main>
          <FocusHeaderRibbon />
          <Suspense fallback={null}>
            <NavigationProgress />
          </Suspense>
          <TopProgressBar percent={topProgressPct} />
          <CommandPalette />
          <BrainDumpDrawer />
          <AiAssistantDrawer />
          <FloatingFocusPill />
          <LiveSyncHeartbeat />
          <KeyboardShortcuts />
          <MoodRecoveryHub />

          <MobileNav language={language} />
        </div>
      </div>
      </RoomMusicProvider>
      </ToastProvider>
    </LanguageProvider>
  );
}
