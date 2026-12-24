"use client";

import { CheckCircle2, Gift, Plus, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { formatMinutes } from "@/lib/data/format";
import { useLocale } from "@/components/i18n/language-provider";
import { playGateUnlockSfx } from "@/lib/domain/gate-sfx";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/components/ui/toast";

const SHOP_KEY = "focusgate:personal-reward-shop";
const CLAIMED_KEY = "focusgate:personal-reward-claimed";

interface PersonalRewardItem {
  id: string;
  emoji: string;
  title: string;
  costMinutes: number;
}

interface ClaimedRecord {
  id: string;
  title: string;
  emoji: string;
  costMinutes: number;
  claimedAt: string;
}

const DEFAULT_REWARDS_VI: PersonalRewardItem[] = [
  { id: "coffee", emoji: "", title: "Tự thưởng 1 ly cà phê / trà sữa ngon", costMinutes: 60 },
  { id: "movie", emoji: "", title: "Xem trọn 1 tập phim / anime tối nay", costMinutes: 90 },
  { id: "weekend", emoji: "", title: "Chơi game thả ga cuối tuần", costMinutes: 120 },
];

const DEFAULT_REWARDS_EN: PersonalRewardItem[] = [
  { id: "coffee", emoji: "", title: "Treat yourself to a favorite coffee / tea", costMinutes: 60 },
  { id: "movie", emoji: "", title: "Watch an episode / movie guilt-free", costMinutes: 90 },
  { id: "weekend", emoji: "", title: "Weekend gaming session", costMinutes: 120 },
];

export function RewardWishlistCard({ availableMinutes }: { availableMinutes: number }) {
  const isVi = useLocale() === "vi";
  const toast = useToast();
  const [items, setItems] = useState<PersonalRewardItem[]>(
    isVi ? DEFAULT_REWARDS_VI : DEFAULT_REWARDS_EN,
  );
  const [claimed, setClaimed] = useState<ClaimedRecord[]>([]);
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCost, setNewCost] = useState(60);

  useEffect(() => {
    try {
      const savedShop = JSON.parse(window.localStorage.getItem(SHOP_KEY) || "null") as
        | PersonalRewardItem[]
        | null;
      if (Array.isArray(savedShop) && savedShop.length > 0) setItems(savedShop);
      const savedClaimed = JSON.parse(window.localStorage.getItem(CLAIMED_KEY) || "[]") as
        | ClaimedRecord[]
        | null;
      if (Array.isArray(savedClaimed)) setClaimed(savedClaimed.slice(0, 8));
    } catch {
      // ignore
    }
  }, []);

  function persistItems(next: PersonalRewardItem[]) {
    setItems(next);
    try {
      window.localStorage.setItem(SHOP_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  }

  function addItem(e: React.FormEvent) {
    e.preventDefault();
    const clean = newTitle.trim();
    if (!clean) return;
    const clamped = Math.max(15, Math.min(600, Number(newCost) || 60));
    const next: PersonalRewardItem[] = [
      ...items,
      { id: `custom-${Date.now()}`, emoji: "", title: clean, costMinutes: clamped },
    ];
    persistItems(next);
    setNewTitle("");
    setNewCost(60);
    setAdding(false);
  }

  function removeItem(id: string) {
    persistItems(items.filter((i) => i.id !== id));
  }

  function claimReward(item: PersonalRewardItem) {
    playGateUnlockSfx();
    const entry: ClaimedRecord = {
      id: `${item.id}-${Date.now()}`,
      title: item.title,
      emoji: item.emoji,
      costMinutes: item.costMinutes,
      claimedAt: new Date().toLocaleDateString(isVi ? "vi-VN" : "en-US", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
    const nextClaimed = [entry, ...claimed].slice(0, 8);
    setClaimed(nextClaimed);
    try {
      window.localStorage.setItem(CLAIMED_KEY, JSON.stringify(nextClaimed));
    } catch {
      // ignore
    }
    toast.push(
      "success",
      isVi
        ? `Bạn xứng đáng! Đã ghi nhận tự thưởng: "${item.title}".`
        : `Well earned! Logged personal reward: "${item.title}".`,
    );
  }

  return (
    <Card className="mt-4">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2 text-[14.5px]">
            <Gift className="size-4 text-accent" />
            {isVi ? "Cửa hàng Tự thưởng Đời thực" : "Personal Real-Life Reward Shop"}
          </CardTitle>
          <p className="mt-0.5 text-[11.5px] text-muted">
            {isVi
              ? "Đặt giá cho những niềm vui ngoài đời thực — đủ phút khả dụng là tự thưởng xứng đáng."
              : "Price your real-life treats in earned minutes — unlock & claim guilt-free."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-ink-soft transition-colors hover:border-accent/45 hover:text-ink active:scale-95"
        >
          <Plus className="size-3" />
          {isVi ? "Thêm món thưởng" : "Add treat"}
        </button>
      </CardHeader>

      <CardContent className="space-y-3 pt-2">
        {adding ? (
          <form
            onSubmit={addItem}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-2/50 p-3"
          >
            <Input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="min-w-[180px] flex-1"
              placeholder={isVi ? "VD: Mua 1 cuốn sách mới, đi ăn ngon…" : "e.g. Buy a new book, nice dinner…"}
              autoFocus
            />
            <Input
              type="number"
              min={15}
              max={600}
              value={newCost}
              onChange={(e) => setNewCost(Number(e.target.value))}
              className="w-24"
              aria-label={isVi ? "Mốc phút" : "Target minutes"}
            />
            <Button type="submit" variant="accent" size="sm">
              {isVi ? "Lưu" : "Save"}
            </Button>
          </form>
        ) : null}

        <div className="grid gap-2.5 sm:grid-cols-3">
          {items.map((item) => {
            const pct = Math.min(100, Math.round((availableMinutes / Math.max(1, item.costMinutes)) * 100));
            const unlocked = availableMinutes >= item.costMinutes;
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-line bg-surface-2/40 p-3"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <p className="flex items-start gap-1.5 text-[12.5px] font-semibold leading-snug text-ink">
                      <Gift className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden="true" />
                      <span>{item.title}</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      aria-label={isVi ? "Xóa phần thưởng" : "Remove reward"}
                      className="rounded-md p-1 text-muted/70 transition-colors hover:bg-surface hover:text-danger"
                    >
                      <Trash2 className="size-3" />
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] tabular-nums text-muted">
                    <span>{formatMinutes(item.costMinutes)}</span>
                    <span className={unlocked ? "font-semibold text-success" : undefined}>{pct}%</span>
                  </div>
                  <Progress value={pct} tone={unlocked ? "success" : "accent"} className="mt-1.5 h-1.5" />
                </div>

                <div className="mt-3">
                  {unlocked ? (
                    <Button
                      type="button"
                      variant="accent"
                      size="sm"
                      onClick={() => claimReward(item)}
                      className="w-full active:scale-95"
                    >
                      <Sparkles className="size-3.5" />
                      {isVi ? "Tự thưởng ngay!" : "Claim treat!"}
                    </Button>
                  ) : (
                    <p className="text-center text-[11px] text-muted tabular-nums">
                      {isVi
                        ? `Cần thêm ${formatMinutes(item.costMinutes - availableMinutes)}`
                        : `${formatMinutes(item.costMinutes - availableMinutes)} more to unlock`}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {claimed.length > 0 ? (
          <div className="rounded-xl border border-line/70 bg-surface-2/30 px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-muted">
              {isVi ? "Lịch sử tự thưởng gần đây:" : "Recently claimed treats:"}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {claimed.slice(0, 4).map((c) => (
                <span
                  key={c.id}
                  className="inline-flex items-center gap-1 rounded-full border border-success/25 bg-success-soft/40 px-2.5 py-0.5 text-[11px] text-ink-soft"
                >
                  <CheckCircle2 className="size-3 text-success" aria-hidden="true" />
                  <span>{c.title}</span>
                  <span className="text-muted">· {c.claimedAt}</span>
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
