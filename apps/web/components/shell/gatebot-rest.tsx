"use client";

import {useNextStop} from "./roadmap";
import { useEffect, useState } from "react";
import { ChevronDown, Pause, Play, X } from "lucide-react";
import { GateBotBreak } from "@/components/domain/gatebot-break";
import { useFocusSessionSnapshot } from "@/lib/client/focus-session-sync";
import { clearRest, mountRest, pauseOrResume, restClock, tickRest, useRest } from "@/lib/client/rest-clock";
import { playGateUnlockSfx } from "@/lib/domain/gate-sfx";

export function GateBotRest({ owner, vi }: { owner: string; vi: boolean }) {
  const [expanded, expand] = useState(true);
  const state = useRest();
  const session = useFocusSessionSnapshot();
  const next=useNextStop();
  const start = state?.rest.startedAt;
  const running = !!state?.left && state.rest.pausedMs === null;
  useEffect(() => mountRest(owner), [owner]);
  useEffect(() => {
    const show = () => expand(true);
    show();
    window.addEventListener("focusgate:show-break", show);
    return () => window.removeEventListener("focusgate:show-break", show);
  }, [start, !!state?.left]);
  useEffect(() => {
    if (session && start && Date.parse(session.startedAt) >= start) clearRest();
  }, [start, session]);
  useEffect(() => {
    if (!running) return;
    const tick = () => {
      if (tickRest() && !document.hidden && document.hasFocus()) playGateUnlockSfx();
    };
    tick();
    const timer = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [running, start]);
  if (!state) return null;
  const { rest, left } = state;
  const t = (vn: string, en: string) => vi ? vn : en;
  const end = t("Kết thúc nghỉ", "End break");
  return (
    <section hidden={!expanded} aria-label={t("Giờ nghỉ", "Break")}
      className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+5rem)] z-40 mx-auto max-h-[70dvh] max-w-sm overflow-y-auto rounded-3xl border border-line bg-surface p-3 text-sm text-ink shadow-lift lg:bottom-24">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span role="timer" className="mr-auto px-2 text-xl font-bold tabular-nums">{restClock(left)}</span>
        {left > 0 ? <>
          <button type="button" onClick={pauseOrResume} className="flex min-h-11 items-center gap-1 rounded-full bg-accent-soft px-3">
            {running ? <Pause size={16}/> : <Play size={16}/>}
            {running ? t("Tạm dừng", "Pause") : t("Tiếp tục", "Resume")}
          </button>
          <button type="button" onClick={() => expand(false)} aria-label={t("Thu gọn", "Collapse")} className="grid size-11 place-items-center"><ChevronDown/></button>
        </> : <button type="button" className="min-h-11 rounded-full bg-accent px-3 text-accent-ink" onClick={() => {
          clearRest();
          window.dispatchEvent(new Event("focusgate:open-plan"));
        }}>{t("Chọn việc tiếp theo", "Choose next task")}</button>}
        <button type="button" className="grid size-11 place-items-center" title={end} aria-label={end} onClick={clearRest}><X/></button>
      </div>
      {next&&!session&&<a className="block truncate rounded-xl bg-accent-soft p-3 text-sm font-semibold text-accent" href={"/focus?taskId="+next.task+(next.left?"&minutes="+Math.min(600,next.left):"")} onClick={()=>{if(!left)clearRest()}}>{t("Tiếp theo","Next")} · {next.title} ↗</a>}
      <GateBotBreak key={rest.startedAt} left={left} vi={vi} />
    </section>
  );
}
