"use client";

import {
  BookOpen,
  Bot,
  Brain,
  Building2,
  Check,
  Crown,
  Dices,
  Dumbbell,
  Gem,
  Gift,
  Globe,
  Home,
  Lamp,
  Lock,
  Package,
  ScrollText,
  Sparkles,
  Swords,
  Sunrise,
  Trophy,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  getHunterTitle,
  getStatLevel,
  LOOT_EXCLUSIVE_RELICS,
  saveGameLoopState,
  SKILL_TREE_NODES,
  toggleRelicEquipped,
  unlockSkillNode,
  type GameLoopState,
  type RpgStatKey,
  type SkillBranchId,
  type SkillNodeSpec,
  type UnopenedLootCrate,
} from "@/lib/domain/game-loop-engine";
import { playLevelUpSfx, playTabSwitchSfx } from "@/lib/domain/gate-sfx";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

const STAT_META: Record<RpgStatKey, { label: string; nameVi: string; nameEn: string; color: string }> = {
  int: { label: "INT", nameVi: "Trí tuệ", nameEn: "Intellect", color: "#38bdf8" },
  str: { label: "STR", nameVi: "Thể chất", nameEn: "Strength", color: "#f97316" },
  wis: { label: "WIS", nameVi: "Kỷ luật", nameEn: "Discipline", color: "#34d399" },
  cre: { label: "CRE", nameVi: "Sáng tạo", nameEn: "Creativity", color: "#c084fc" },
};

const SKILL_NODE_ICONS: Record<SkillNodeSpec["id"], LucideIcon> = {
  crit_mastery: Zap,
  lucky_hands: Dices,
  boss_slayer: Swords,
  morning_rush: Sunrise,
  deep_mind: Brain,
  bounty_hunter: ScrollText,
  theme_cyberpunk: Building2,
  theme_kyoto: Lamp,
  drone_ally: Bot,
};

const RELIC_ICONS: Record<string, LucideIcon> = {
  holo_globe: Globe,
  katana_stand: Swords,
  floating_crystal: Gem,
  gold_dumbbell: Dumbbell,
};

export function SoloLevelingStatsPanel({
  state,
  isVi,
}: {
  state: GameLoopState;
  isVi: boolean;
}) {
  const hunter = getHunterTitle(state.stats, state.totalActions);
  const keys: RpgStatKey[] = ["int", "str", "wis", "cre"];
  const maxStat = Math.max(20, state.stats.int, state.stats.str, state.stats.wis, state.stats.cre);

  // 4-axis SVG Radar geometry (center 90,90; radius 64)
  const cx = 90;
  const cy = 90;
  const maxR = 64;
  const axes: Array<{ key: RpgStatKey; angle: number; lx: number; ly: number }> = [
    { key: "int", angle: -Math.PI / 2, lx: 90, ly: 14 },
    { key: "str", angle: 0, lx: 168, ly: 94 },
    { key: "wis", angle: Math.PI / 2, lx: 90, ly: 172 },
    { key: "cre", angle: Math.PI, lx: 12, ly: 94 },
  ];
  const polyPoints = axes
    .map((ax) => {
      const ratio = Math.max(0.18, state.stats[ax.key] / maxStat);
      const px = cx + Math.cos(ax.angle) * maxR * ratio;
      const py = cy + Math.sin(ax.angle) * maxR * ratio;
      return `${px.toFixed(1)},${py.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div className="grid gap-4 rounded-2xl border border-line/80 bg-surface-2/45 p-4 md:grid-cols-[200px_minmax(0,1fr)]">
      {/* 4-Axis SVG Radar */}
      <div className="flex flex-col items-center justify-center rounded-xl border border-line/60 bg-surface/70 p-3">
        <span className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent-soft/60 px-2.5 py-0.5 text-[11px] font-bold text-accent">
          <Trophy className="size-3.5 text-amber-400" aria-hidden="true" />
          {isVi ? hunter.titleVi : hunter.titleEn}
        </span>
        <svg viewBox="0 0 180 180" className="mt-2 h-40 w-40">
          {[0.33, 0.66, 1].map((ring) => (
            <polygon
              key={ring}
              points={axes
                .map(
                  (ax) =>
                    `${(cx + Math.cos(ax.angle) * maxR * ring).toFixed(1)},${(cy + Math.sin(ax.angle) * maxR * ring).toFixed(1)}`,
                )
                .join(" ")}
              fill="none"
              stroke="currentColor"
              className="text-line"
              strokeWidth="1"
            />
          ))}
          <polygon
            points={polyPoints}
            fill="rgba(56, 189, 248, 0.24)"
            stroke="#38bdf8"
            strokeWidth="2"
          />
          {axes.map((ax) => (
            <text
              key={ax.key}
              x={ax.lx}
              y={ax.ly}
              textAnchor="middle"
              className="fill-ink text-[11px] font-bold"
            >
              {STAT_META[ax.key].label}
            </text>
          ))}
        </svg>
      </div>

      {/* Stat Bars & Recent Stat Gain Feed */}
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-2">
          {keys.map((k) => {
            const meta = STAT_META[k];
            const lvl = getStatLevel(state.stats[k]);
            return (
              <div key={k} className="rounded-xl border border-line/70 bg-surface/80 p-2.5">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="font-bold text-ink">
                    {meta.label} ·{" "}
                    <span className="font-medium text-muted">{isVi ? meta.nameVi : meta.nameEn}</span>
                  </span>
                  <span className="font-mono text-[11px] font-bold text-ink tabular-nums">
                    Lv.{lvl.level}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${lvl.pct}%`, backgroundColor: meta.color }}
                  />
                </div>
                <p className="mt-1 font-mono text-[11px] text-muted tabular-nums">
                  {state.stats[k]} XP · {lvl.currentXp}/{lvl.nextLevelXp}
                </p>
              </div>
            );
          })}
        </div>

        {state.recentStatLogs.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-medium text-muted">
              {isVi ? "Gần nhất:" : "Recent:"}
            </span>
            {state.recentStatLogs.slice(0, 4).map((log, i) => (
              <span
                key={`${log.atMs}-${i}`}
                className="inline-flex items-center gap-1 rounded-full border border-line/70 bg-surface/80 px-2 py-0.5 text-[11px] font-medium text-ink-soft"
              >
                <span className="font-bold" style={{ color: STAT_META[log.stat].color }}>
                  +{log.delta} {STAT_META[log.stat].label}
                </span>
                <span className="max-w-[120px] truncate">{log.title}</span>
              </span>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-muted">
            {isVi
              ? "Hoàn thành task Học/Code (+INT), Tập gym (+STR), Focus (+WIS), hoặc Dự án (+CRE) để lên cấp chỉ số!"
              : "Complete Study (+INT), Gym (+STR), Focus (+WIS), or Project (+CRE) tasks to level up your stats!"}
          </p>
        )}
      </div>
    </div>
  );
}

export function SkillTreePanel({
  state,
  isVi,
  onStateChange,
}: {
  state: GameLoopState;
  isVi: boolean;
  onStateChange: (next: GameLoopState) => void;
}) {
  const toast = useToast();
  const branches: Array<{ id: SkillBranchId; titleVi: string; titleEn: string; icon: LucideIcon }> = [
    { id: "discipline", titleVi: "Nhánh Kỷ Luật", titleEn: "Discipline", icon: Swords },
    { id: "scholar", titleVi: "Nhánh Học Giả", titleEn: "Scholar", icon: BookOpen },
    { id: "architect", titleVi: "Kiến Trúc Sư 3D", titleEn: "3D Architect", icon: Home },
  ];

  function handleUnlock(node: SkillNodeSpec) {
    const res = unlockSkillNode(state, node.id);
    if (res.status === "unlocked") {
      saveGameLoopState(res.state);
      onStateChange(res.state);
      playLevelUpSfx();
      toast.push(
        "success",
        isVi
          ? `Đã mở kỹ năng "${node.nameVi}"!`
          : `Unlocked skill "${node.nameEn}"!`,
      );
    } else if (res.status === "insufficient") {
      toast.push(
        "error",
        isVi
          ? `Cần ${node.costSp} SP (hiện có ${state.skillPoints} SP). Hoàn thành thêm việc hoặc hạ Boss để nhận SP!`
          : `Need ${node.costSp} SP (you have ${state.skillPoints} SP).`,
      );
    } else if (res.status === "locked") {
      toast.push(
        "error",
        isVi ? "Hãy mở kỹ năng cấp trước trong nhánh này trước." : "Unlock the previous node in this branch first.",
      );
    }
  }

  return (
    <div className="space-y-3 rounded-2xl border border-line/80 bg-surface-2/45 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] font-medium text-ink-soft">
          {isVi
            ? "Mỗi 4 hành động hoàn thành hoặc hạ gục Boss Ngày sẽ nhận +1 Điểm Kỹ Năng (SP)."
            : "Earn +1 Skill Point (SP) every 4 completed actions or Daily Boss defeat."}
        </p>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 font-mono text-[11.5px] font-bold text-amber-300 tabular-nums">
          <Sparkles className="size-3.5" />
          {state.skillPoints} SP
        </span>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {branches.map((br) => {
          const BranchIcon = br.icon;
          const nodes = SKILL_TREE_NODES.filter((n) => n.branch === br.id);
          return (
            <div key={br.id} className="space-y-2 rounded-xl border border-line/70 bg-surface/75 p-3">
              <p className="flex items-center gap-1.5 text-[12px] font-bold text-ink">
                <BranchIcon className="size-3.5 text-accent" aria-hidden="true" />
                {isVi ? br.titleVi : br.titleEn}
              </p>
              <div className="space-y-2">
                {nodes.map((node) => {
                  const NodeIcon = SKILL_NODE_ICONS[node.id];
                  const unlocked = state.unlockedSkills.includes(node.id);
                  const prereqMet = !node.requires || state.unlockedSkills.includes(node.requires);
                  const canAfford = state.skillPoints >= node.costSp;
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => !unlocked && handleUnlock(node)}
                      className={cn(
                        "w-full rounded-xl border p-2.5 text-left transition-all",
                        unlocked
                          ? "border-success/50 bg-success-soft/35"
                          : prereqMet && canAfford
                            ? "border-accent/45 bg-surface-2/70 hover:border-accent active:scale-[0.98]"
                            : "border-line/70 bg-surface/40 opacity-70",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink">
                          <NodeIcon className="size-3.5 text-accent" aria-hidden="true" />
                          {isVi ? node.nameVi : node.nameEn}
                        </span>
                        {unlocked ? (
                          <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-success">
                            <Check className="size-3" aria-hidden="true" /> {isVi ? "Đã học" : "Active"}
                          </span>
                        ) : !prereqMet ? (
                          <Lock className="size-3 text-muted" aria-hidden="true" />
                        ) : (
                          <span className="rounded-full bg-amber-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                            {node.costSp} SP
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-muted">
                        {isVi ? node.descVi : node.descEn}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function LootVaultPanel({
  state,
  isVi,
  onOpenCrate,
  onStateChange,
}: {
  state: GameLoopState;
  isVi: boolean;
  onOpenCrate: (crate: UnopenedLootCrate) => void;
  onStateChange: (next: GameLoopState) => void;
}) {
  return (
    <div className="space-y-3 rounded-2xl border border-line/80 bg-surface-2/45 p-4">
      {/* Unopened Crates + Boss Trophies Counter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Gift className="size-4 text-accent" aria-hidden="true" />
          <span className="text-[12.5px] font-bold text-ink">
            {isVi
              ? `Hòm Chiến Lợi Phẩm (${state.unopenedCrates.length})`
              : `Unopened Loot Crates (${state.unopenedCrates.length})`}
          </span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-semibold text-ink-soft">
          <Trophy className="size-3 text-amber-400" aria-hidden="true" />
          {isVi ? `Boss đã hạ: ${state.bossesDefeated}` : `Bosses Defeated: ${state.bossesDefeated}`}
        </span>
      </div>

      {state.unopenedCrates.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {state.unopenedCrates.map((crate) => {
            const CrateIcon =
              crate.rarity === "legendary"
                ? Crown
                : crate.rarity === "epic"
                  ? Sparkles
                  : crate.rarity === "rare"
                    ? Gem
                    : Package;
            return (
              <button
                key={crate.id}
                type="button"
                onClick={() => onOpenCrate(crate)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-[12px] font-semibold transition-all hover:scale-[1.02] active:scale-95",
                  crate.rarity === "legendary"
                    ? "border-amber-400/70 bg-amber-500/15 text-amber-200"
                    : crate.rarity === "epic"
                      ? "border-purple-400/70 bg-purple-500/15 text-purple-200"
                      : crate.rarity === "rare"
                        ? "border-sky-400/60 bg-sky-500/15 text-sky-200"
                        : "border-line bg-surface text-ink",
                )}
              >
                <CrateIcon className="size-4" aria-hidden="true" />
                <span>{isVi ? "Mở Hòm" : "Open Crate"}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <p className="text-[11.5px] text-muted">
          {isVi
            ? "Chưa có hòm chưa mở. Hoàn thành task, hạ Boss Ngày hoặc xong Nhiệm Vụ Chớp Nhoáng để săn Hòm rơi Relic 3D hiếm!"
            : "No unopened crates yet. Finish tasks, defeat the Daily Boss, or complete Flash Bounties for rare 3D Relic drops!"}
        </p>
      )}

      {/* 4 Exclusive Loot-Only 3D Relics Collection */}
      <div className="border-t border-line/60 pt-3">
        <p className="mb-2 flex items-center gap-1.5 text-[11.5px] font-bold text-ink">
          <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
          {isVi
            ? `Bộ Sưu Tập Relic 3D Độc Quyền (${state.ownedRelicIds.length}/${LOOT_EXCLUSIVE_RELICS.length})`
            : `Exclusive 3D Relics (${state.ownedRelicIds.length}/${LOOT_EXCLUSIVE_RELICS.length})`}
        </p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {LOOT_EXCLUSIVE_RELICS.map((relic) => {
            const owned = state.ownedRelicIds.includes(relic.id);
            const equipped = state.activeRelicIds.includes(relic.id);
            const RelicIcon = owned ? (RELIC_ICONS[relic.id] ?? Sparkles) : Lock;
            return (
              <button
                key={relic.id}
                type="button"
                disabled={!owned}
                onClick={() => {
                  const next = toggleRelicEquipped(state, relic.id);
                  saveGameLoopState(next);
                  onStateChange(next);
                  playTabSwitchSfx();
                }}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-all",
                  equipped
                    ? "border-accent bg-accent-soft/55"
                    : owned
                      ? "border-line bg-surface hover:border-accent/45"
                      : "border-dashed border-line/70 bg-surface/35 opacity-60",
                )}
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 truncate text-[11.5px] font-semibold text-ink">
                    <RelicIcon
                      className={cn("size-3.5 shrink-0", owned ? "text-accent" : "text-muted")}
                      aria-hidden="true"
                    />
                    <span className="truncate">{isVi ? relic.nameVi : relic.nameEn}</span>
                  </p>
                  <p className="text-[11px] text-muted">
                    {owned
                      ? equipped
                        ? isVi
                          ? "Đang đặt trong phòng 3D"
                          : "Placed in 3D room"
                        : isVi
                          ? "Bấm để đặt vào phòng"
                          : "Click to place"
                      : isVi
                        ? "Chỉ rơi từ Hòm Báu"
                        : "Loot Crate exclusive"}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
