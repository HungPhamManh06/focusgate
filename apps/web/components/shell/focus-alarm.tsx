"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlarmPanel, type Choice } from "@/components/domain/alarm-panel";
import {
  alarmClient,
  playChime,
  stopChime,
  unlockChime,
} from "@/lib/client/focus-chime";
import {
  broadcastFocusGateSync,
  useFocusSessionSnapshot,
} from "@/lib/client/focus-session-sync";
import { deadline, nextCheck } from "@/lib/domain/focus-deadline";
import { nextRecoveryStage } from "@/lib/domain/momentum-system";
import { advanceRecoveryAction } from "@/lib/actions/focus";
import { useNextStop } from "./roadmap";
import { useToast } from "@/components/ui/toast";

type Report = {
  phase: "running" | "paused" | "alarm" | "silenced" | "ended";
  plannedMinutes: number;
  ringing: boolean;
  owner: boolean;
  choice: Choice | null;
  decidedAt: string | null;
  dueAt: string | null;
  serverNow: string;
  coinsEarned?: number;
};
type Command = Choice | "claim" | "ringing" | "fail" | "silence" | "status";
type Controls = {
  mute: () => void;
  choose: (action: Choice | "advance", minutes?: number) => void;
};
export function FocusAlarm({ vi }: { vi: boolean }) {
  const session = useFocusSessionSnapshot();
  const next=useNextStop(session?.taskId);
  const router = useRouter();
  const toast = useToast();
  const notify = useRef(toast);
  notify.current = toast;
  const previous = useRef<{ id: string; target: number } | null>(null);
  const controls = useRef<Controls | null>(null);
  const [phase, show] = useState<"alarm" | "silenced" | null>(null);
  const [busy, setBusy] = useState(false);
  const [blocked, block] = useState(false);
  const [error, warn] = useState("");
  const id = session?.id,
    target = session?.plannedMinutes,
    due = session ? deadline(session) : null;
  useEffect(() => {
    window.addEventListener("pointerdown", unlockChime, true);
    window.addEventListener("keydown", unlockChime, true);
    return () => {
      window.removeEventListener("pointerdown", unlockChime, true);
      window.removeEventListener("keydown", unlockChime, true);
    };
  }, []);
  useEffect(() => {
    show(null);
    setBusy(false);
    warn("");
    block(false);
    const prior = previous.current;
    previous.current = null;
    if (prior && session === null) {
      // A different device may have saved the session while this tab was hidden.
      void fetch("/api/agent/focus-alarm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: prior.id,
          plannedMinutes: prior.target,
          clientId: alarmClient(),
          action: "status",
        }),
      })
        .then(async (res) => {
          if (!res.ok) return;
          const result: Report = await res.json();
          if (result.choice === "break" && result.decidedAt) {
            const endsAt = Date.parse(result.decidedAt) + 300000;
            if (endsAt > Date.now())
              window.dispatchEvent(
                new CustomEvent("focusgate:start-break", {
                  detail: { minutes: 5, endsAt },
                }),
              );
          }
        })
        .catch(() => {});
    }
    if (!id || !target || due === null) return;
    previous.current = { id, target };
    const clientId = alarmClient();
    const key = "fg-alarm-silent:" + id + ":" + target;
    const url = "/api/agent/focus-alarm";
    const body = (action: Command, minutes?: number) =>
      JSON.stringify({
        action,
        clientId,
        sessionId: id,
        plannedMinutes: target,
        minutes,
      });
    const channel =
      typeof BroadcastChannel === "undefined"
        ? null
        : new BroadcastChannel(key);
    let token = 0,
      dead = false,
      playing = false,
      quiet = false,
      submitting = false,
      announced = false,
      finished = false;
    let timer: number;
    let acknowledged = false;
    function stop() {
      playing = false;
      stopChime();
    }
    function remember(value: boolean) {
      quiet = value;
      try {
        if (value) localStorage.setItem(key, "1");
        else localStorage.removeItem(key);
      } catch {}
    }
    try {
      quiet = localStorage.getItem(key) === "1";
    } catch {}
    function schedule(delay: number) {
      clearTimeout(timer);
      if (!dead && !finished)
        timer = window.setTimeout(
          () => void request(quiet ? "silence" : "claim"),
          Math.max(100, delay),
        );
    }
    function muted() {
      if (dead || finished) return;
      stop();
      remember(true);
      show("silenced");
      warn("");
    }
    function mute() {
      if (quiet || finished) return;
      muted();
      channel?.postMessage("mute");
      void request("silence");
    }
    function finish(r: Partial<Report>) {
      if (finished) return;
      previous.current = null;
      finished = true;
      clearTimeout(timer);
      stop();
      remember(false);
      show(null);
      if (r.choice === "break" && r.decidedAt) {
        const endsAt = Date.parse(r.decidedAt) + 300000;
        if (endsAt > Date.now())
          window.dispatchEvent(
            new CustomEvent("focusgate:start-break", {
              detail: { minutes: 5, endsAt },
            }),
          );
      }
      if (r.coinsEarned)
        notify.current.push(
          "success",
          "+" + r.coinsEarned + (vi ? " xu" : " coins"),
        );
      broadcastFocusGateSync();
      router.refresh();
    }
    async function request(action: Command, minutes?: number) {
      if (dead || finished) return;
      clearTimeout(timer);
      const turn = ++token;
      let status = 0;
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: body(action, minutes),
          signal: AbortSignal.timeout(6500),
        });
        status = response.status;
        if (!response.ok) throw Error(String(status));
        const r: Report = await response.json();
        if (dead || turn !== token) return;
        warn("");
        if (r.phase === "ended" || r.plannedMinutes !== target || r.choice) {
          finish(r);
          return;
        }
        if (r.phase === "running" || r.phase === "paused") {
          stop();
          show(null);
          remember(false);
          if (r.phase === "running" && r.dueAt)
            schedule(Date.parse(r.dueAt) - Date.parse(r.serverNow));
          else broadcastFocusGateSync();
          return;
        }
        if (r.phase === "silenced") {
          acknowledged = true;
          if (!quiet) muted();
          else show("silenced");
          // The existing session snapshot subscription watches for a remote choice.
          if (action === "silence") channel?.postMessage("quiet");
          return;
        }
        if (quiet) {
          schedule(1500);
          return;
        }
        show("alarm");
        if (!announced) {
          announced = true;
          broadcastFocusGateSync();
          try {
            if (
              r.owner &&
              localStorage.getItem("studio:notifications") === "true" &&
              Notification.permission === "granted"
            )
              new Notification(vi ? "Hết giờ tập trung" : "Focus complete", {
                tag: key,
              });
          } catch {}
        }
        if (r.owner) {
          playing = playChime();
          if (!playing) {
            stop();
            block(true);
            void request("fail");
            return;
          }
          if (!r.ringing && action !== "ringing") {
            void request("ringing");
            return;
          }
        } else stop();
        schedule(
          nextCheck(
            Date.parse(r.dueAt ?? "") || due!,
            Date.parse(r.serverNow),
            r.ringing,
          ),
        );
      } catch {
        if (dead || turn !== token) return;
        if (!quiet && Date.now() >= due!) {
          show("alarm");
          if (!playing) {
            try {
              playing = playChime();
            } catch {}
            block(!playing);
          }
        }
        if (status === 503 || status === 401 || status === 403) {
          warn(
            status === 503
              ? vi
                ? "Máy chủ chưa có chức năng lưu phiên từ chuông báo. Cần cập nhật dữ liệu 0058 rồi thử lại."
                : "Alarm saving requires database update 0058. Retry after the update."
              : vi
                ? "Không có quyền lưu phiên. Kiểm tra tài khoản và đăng nhập lại."
                : "Check your account and sign in again.",
          );
          return;
        }
        warn(
          status >= 400
            ? vi
              ? "Máy chủ chưa xác nhận lưu phiên. Vui lòng thử lại."
              : "The server has not confirmed the save. Please retry."
            : vi
              ? "Chưa đồng bộ được. Kiểm tra kết nối rồi thử lại."
              : "Sync unavailable. Check your connection and retry.",
        );
        // Do not clear a failed save by silently retrying only the mute command.
        if (!quiet) schedule(6000);
      }
    }
    async function choose(action: Choice | "advance", minutes?: number) {
      if (submitting || !quiet || finished) return;
      submitting = true;
      setBusy(true);
      try {
        if (!acknowledged) await request("silence");
        if (!acknowledged || dead || finished) return;
        if (action !== "advance") return await request(action, minutes);
        const result = await advanceRecoveryAction(id!, target!, clientId);
        if (result === "saved") {
          notify.current.push("info", vi ? "Đã lưu chặng. Hãy chọn lại chặng tiếp theo trong Studio." : "Stage saved. Select the next stage in Studio.");
        }
        if (!dead) finish({});
      } catch {
        broadcastFocusGateSync();
        if (!dead) warn(vi ? "Chưa xác nhận được chặng tiếp theo. Vui lòng thử lại." : "Could not confirm the next stage. Please retry.");
      } finally {
        submitting = false;
        if (!dead) setBusy(false);
      }
    }
    function check() {
      if (submitting || finished) return;
      if (Date.now() < due!) {
        schedule(due! - Date.now());
        return;
      }
      void request(quiet ? "silence" : "claim");
    }
    function release() {
      ++token;
      clearTimeout(timer);
      if (playing && navigator.sendBeacon)
        navigator.sendBeacon(
          url,
          new Blob([body("fail")], { type: "application/json" }),
        );
      stop();
    }
    if (channel)
      channel.onmessage = (e) => {
        if (e.data === "quiet") acknowledged = true;
        if (e.data === "mute" || e.data === "quiet") {
          if (!quiet) {
            ++token;
            clearTimeout(timer);
            muted();
          }
        }
      };
    controls.current = { mute, choose };
    schedule(due - Date.now());
    window.addEventListener("online", check);
    window.addEventListener("pageshow", check);
    window.addEventListener("pagehide", release);
    document.addEventListener("visibilitychange", check);
    return () => {
      dead = true;
      controls.current = null;
      clearTimeout(timer);
      stop();
      channel?.close();
      window.removeEventListener("online", check);
      window.removeEventListener("pageshow", check);
      window.removeEventListener("pagehide", release);
      document.removeEventListener("visibilitychange", check);
    };
  }, [id, target, due, router, vi]);
  if (!session || !phase) return null;
  return (
    <AlarmPanel
      nextTitle={next ? next.title + (next.left ? " · " + next.left + (vi ? " phút" : " min") : "") : undefined}
      key={id + ":" + target}
      vi={vi}
      title={session.taskTitle || (vi ? "Tập trung tự do" : "Free focus")}
      minutes={session.plannedMinutes}
      quiet={phase === "silenced"}
      onSilence={() => controls.current?.mute()}
      onChoose={(a, n) => controls.current?.choose(a, n)}
      nextStage={nextRecoveryStage(session)}
      onAdvance={() => controls.current?.choose("advance")}
      pending={busy}
      error={error}
      blocked={blocked}
    />
  );
}
