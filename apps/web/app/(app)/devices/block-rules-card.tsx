"use client";

import { Loader2, Plus, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import {
  createBlockRuleAction,
  deleteBlockRuleAction,
  toggleBlockRuleAction,
} from "@/lib/actions/devices";
import type { BlockRuleRecord, DeviceRecord } from "@/lib/data/devices";
import { useLocale } from "@/components/i18n/language-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

export function BlockRulesCard({
  devices,
  rules,
}: {
  devices: DeviceRecord[];
  rules: BlockRuleRecord[];
}) {
  const isVi = useLocale() === "vi";
  const activeDevices = devices.filter((device) => device.status === "active");
  const [deviceId, setDeviceId] = useState(activeDevices[0]?.id ?? "");
  const [ruleType, setRuleType] = useState<"block" | "allow">("block");
  const [identifier, setIdentifier] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [category, setCategory] = useState<BlockRuleRecord["category"]>("games");
  const [action, setAction] = useState<BlockRuleRecord["action"]>("overlay");
  const [filterCat, setFilterCat] = useState<string>("all");
  const [quickDomain, setQuickDomain] = useState("");
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  function getBrandBadge(rule: BlockRuleRecord): { letter: string; bg: string } {
    const key = `${rule.displayName} ${rule.identifier}`.toLowerCase();
    if (key.includes("youtube")) return { letter: "YT", bg: "bg-red-600 text-white" };
    if (key.includes("facebook") || key.includes("fb")) return { letter: "FB", bg: "bg-blue-600 text-white" };
    if (key.includes("tiktok") || key.includes("musically")) return { letter: "TT", bg: "bg-zinc-900 text-white" };
    if (key.includes("instagram")) return { letter: "IG", bg: "bg-pink-600 text-white" };
    if (key.includes("reddit")) return { letter: "RD", bg: "bg-orange-600 text-white" };
    if (key.includes("discord")) return { letter: "DC", bg: "bg-indigo-600 text-white" };
    if (key.includes("steam")) return { letter: "ST", bg: "bg-slate-800 text-white" };
    if (key.includes("netflix")) return { letter: "NF", bg: "bg-red-700 text-white" };
    if (key.includes("twitch")) return { letter: "TW", bg: "bg-purple-600 text-white" };
    if (key.includes("twitter") || key.includes("x.com")) return { letter: "X", bg: "bg-zinc-900 text-white" };
    const ch = (rule.displayName || rule.identifier || "?").trim().slice(0, 2).toUpperCase();
    return { letter: ch, bg: "bg-surface-2 text-ink" };
  }

  const visibleRules =
    filterCat === "all" ? rules : rules.filter((r) => r.category === filterCat);

  function addRule(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await createBlockRuleAction({
        deviceId,
        ruleType,
        identifier,
        displayName,
        category,
        action,
      });
      if (result.error) {
        toast.push("error", result.error);
      } else {
        if (result.success) toast.push("success", result.success);
        setIdentifier("");
        setDisplayName("");
      }
    });
  }

  function toggle(rule: BlockRuleRecord) {
    startTransition(async () => {
      const result = await toggleBlockRuleAction(rule.id, !rule.isEnabled);
      if (result.error) toast.push("error", result.error);
      else if (result.success) toast.push("success", result.success);
    });
  }

  function remove(rule: BlockRuleRecord) {
    startTransition(async () => {
      const result = await deleteBlockRuleAction(rule.id);
      if (result.error) toast.push("error", result.error);
      else if (result.success) toast.push("success", result.success);
    });
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader>
        <div>
          <CardTitle>{isVi ? "Quy tắc khóa ứng dụng" : "App lock policy rules"}</CardTitle>
          <p className="mt-1 text-[12px] text-muted">
            {isVi
              ? "Cấu hình ứng dụng bị chặn hoặc cho phép đồng bộ tới Windows và Android qua "
              : "Configure blocked or allowlisted apps synced to Windows and Android agents via "}
            <code className="text-ink">/api/agent/policy</code>.
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className="text-[12px] text-muted">
            {rules.length} {isVi ? "quy tắc" : "rules"}
          </span>
          {(() => {
            const enabledBlocks = rules.filter((r) => r.ruleType === "block" && r.isEnabled).length;
            if (enabledBlocks === 0) return null;
            const estHoursWeek = Math.min(28, Math.round((enabledBlocks * 35 * 7) / 60 * 10) / 10);
            return (
              <span className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success-soft/60 px-2.5 py-0.5 text-[11px] font-semibold text-success tabular-nums">
                <ShieldCheck className="size-3" aria-hidden="true" />
                {isVi ? `Bảo vệ ~${estHoursWeek}h sâu/tuần` : `~${estHoursWeek}h/wk protected`}
              </span>
            );
          })()}
        </div>
      </CardHeader>

      <CardContent className="space-y-5 pt-4">
        {/* FocusGate 11.0: 1-Click Block Rule Category Presets */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-surface-2/50 px-3 py-2 text-[11px]">
          <span className="font-semibold text-muted">
            {isVi ? "Mẫu nhanh:" : "Quick presets:"}
          </span>
          {[
            { label: "Facebook", id: "facebook.com", name: "Facebook", cat: "social" as const },
            { label: "TikTok", id: "tiktok.com", name: "TikTok", cat: "video" as const },
            { label: "YouTube", id: "youtube.com", name: "YouTube", cat: "video" as const },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setRuleType("block");
                setIdentifier(p.id);
                setDisplayName(p.name);
                setCategory(p.cat);
              }}
              className="rounded-full border border-line bg-surface px-2.5 py-0.5 font-medium text-ink-soft transition-colors hover:border-accent/40 hover:text-accent"
            >
              + {p.label}
            </button>
          ))}
        </div>

        {/* FocusGate 27.0: 1-Line Quick Domain Block */}
        {deviceId ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = quickDomain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0] ?? "";
              if (!clean) return;
              startTransition(async () => {
                const res = await createBlockRuleAction({
                  deviceId,
                  ruleType: "block",
                  identifier: clean,
                  displayName: clean,
                  category: "other",
                  action: "overlay",
                });
                if (res.error) toast.push("error", res.error);
                else {
                  toast.push(
                    "success",
                    isVi ? `Đã chặn nhanh "${clean}"!` : `Quick-blocked "${clean}"!`,
                  );
                  setQuickDomain("");
                }
              });
            }}
            className="flex items-center gap-2"
          >
            <Input
              value={quickDomain}
              onChange={(e) => setQuickDomain(e.target.value)}
              disabled={pending}
              placeholder={
                isVi
                  ? "Chặn nhanh tên miền (vd: shopee.vn, reddit.com) · Enter"
                  : "Quick-block domain (e.g. reddit.com, x.com) · Enter"
              }
              className="h-9 text-[12px]"
            />
            <Button type="submit" variant="outline" size="sm" disabled={pending || !quickDomain.trim()}>
              <Plus className="size-3.5" /> {isVi ? "Chặn ngay" : "Block"}
            </Button>
          </form>
        ) : null}
        {activeDevices.length === 0 ? (
          <div className="flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-4 py-3 text-[12.5px] text-muted">
            <ShieldAlert className="size-4 shrink-0" />
            {isVi
              ? "Hãy đăng ký ít nhất một thiết bị đang hoạt động trước khi gắn quy tắc khóa."
              : "Register an active device first to attach app lock rules."}
          </div>
        ) : (
          <form onSubmit={addRule} className="grid gap-3 rounded-xl border border-line bg-surface-2/60 p-4 sm:grid-cols-2 lg:grid-cols-6">
            <div className="lg:col-span-2">
              <Label htmlFor="rule-device">{isVi ? "Thiết bị" : "Device"}</Label>
              <Select
                id="rule-device"
                value={deviceId}
                onChange={(event) => setDeviceId(event.target.value)}
              >
                {activeDevices.map((device) => (
                  <option key={device.id} value={device.id}>
                    {device.name} ({device.platform})
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <Label htmlFor="rule-type">{isVi ? "Loại" : "Type"}</Label>
              <Select
                id="rule-type"
                value={ruleType}
                onChange={(event) => setRuleType(event.target.value as "block" | "allow")}
              >
                <option value="block">{isVi ? "Chặn" : "Block"}</option>
                <option value="allow">{isVi ? "Cho phép" : "Allowlist"}</option>
              </Select>
            </div>

            <div>
              <Label htmlFor="rule-category">{isVi ? "Danh mục" : "Category"}</Label>
              <Select
                id="rule-category"
                value={category}
                onChange={(event) => setCategory(event.target.value as BlockRuleRecord["category"])}
              >
                <option value="games">{isVi ? "Trò chơi" : "Games"}</option>
                <option value="social">{isVi ? "Mạng xã hội" : "Social"}</option>
                <option value="video">Video</option>
                <option value="entertainment">{isVi ? "Giải trí" : "Entertainment"}</option>
                <option value="other">{isVi ? "Khác" : "Other"}</option>
              </Select>
            </div>

            <div>
              <Label htmlFor="rule-action">{isVi ? "Hành động" : "Action"}</Label>
              <Select
                id="rule-action"
                value={action}
                onChange={(event) => setAction(event.target.value as BlockRuleRecord["action"])}
              >
                <option value="overlay">{isVi ? "Che màn hình" : "Overlay"}</option>
                <option value="minimize">{isVi ? "Thu nhỏ" : "Minimize"}</option>
                <option value="terminate">{isVi ? "Đóng app" : "Terminate"}</option>
                <option value="notify">{isVi ? "Thông báo" : "Notify"}</option>
              </Select>
            </div>

            <div>
              <Label htmlFor="rule-display-name">{isVi ? "Tên hiển thị" : "Display name"}</Label>
              <Input
                id="rule-display-name"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="Steam / TikTok"
                maxLength={200}
                required
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <Label htmlFor="rule-identifier">
                {isVi ? "Tên tiến trình / gói ứng dụng" : "Process / package identifier"}
              </Label>
              <Input
                id="rule-identifier"
                value={identifier}
                onChange={(event) => setIdentifier(event.target.value)}
                placeholder="steam.exe or com.zhiliaoapp.musically"
                maxLength={256}
                required
              />
            </div>

            <div className="flex items-end sm:col-span-2">
              <Button type="submit" variant="primary" size="md" disabled={pending} className="w-full">
                {pending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                {isVi ? "Thêm quy tắc" : "Add rule"}
              </Button>
            </div>
          </form>
        )}

        {rules.length === 0 ? (
          <p className="py-4 text-center text-[12.5px] text-muted">
            {isVi ? "Chưa có quy tắc khóa ứng dụng nào." : "No app lock rules configured yet."}
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "all", label: isVi ? "Tất cả" : "All" },
                  { id: "social", label: isVi ? "Mạng xã hội" : "Social" },
                  { id: "video", label: "Video" },
                  { id: "games", label: isVi ? "Game" : "Games" },
                  { id: "other", label: isVi ? "Khác" : "Other" },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilterCat(chip.id)}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                    filterCat === chip.id
                      ? "border-accent bg-accent-soft text-accent"
                      : "border-line bg-surface text-muted hover:text-ink",
                  )}
                >
                  {chip.label}
                </button>
              ))}
            </div>
            <div className="divide-y divide-line rounded-xl border border-line bg-surface">
              {visibleRules.map((rule) => {
                const brand = getBrandBadge(rule);
                return (
                  <div
                    key={rule.id}
                    className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <span
                        aria-hidden
                        className={cn(
                          "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tracking-tight",
                          brand.bg,
                        )}
                      >
                        {brand.letter}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className={cn("text-[13.5px] font-medium", !rule.isEnabled && "text-muted line-through")}>
                            {rule.displayName}
                          </p>
                          <Badge tone={rule.ruleType === "block" ? "danger" : "success"}>
                            {rule.ruleType === "block"
                              ? isVi ? "Chặn" : "Block"
                              : isVi ? "Cho phép" : "Allow"}
                          </Badge>
                          {!rule.isEnabled ? (
                            <Badge tone="neutral">{isVi ? "Tạm dừng" : "Paused"}</Badge>
                          ) : null}
                        </div>
                        <p className="mt-1 text-[12px] text-muted">
                          <code className="text-ink-soft">{rule.identifier}</code> · {rule.deviceName} ·{" "}
                          {rule.category} · {rule.action}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={pending}
                        onClick={() => toggle(rule)}
                      >
                        {rule.isEnabled
                          ? isVi ? "Tắt" : "Disable"
                          : isVi ? "Bật" : "Enable"}
                      </Button>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => remove(rule)}
                        aria-label={`Delete ${rule.displayName}`}
                        className="flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-danger-soft hover:text-danger"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
