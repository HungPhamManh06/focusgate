"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useCompanionSurface } from "@/components/shell/use-companion";
import { GateBotBreak } from "@/components/domain/gatebot-break";
import { StudioRecovery } from "./studio-recovery";
import { StudioGateBot } from "@/components/domain/studio-gatebot";
import { Challenge, defaults, Settings, useStudioAlarm } from "./studio-controls";
import { LanguageProvider } from "@/components/i18n/language-provider";
import { localDateKeyInTimezone } from "@/lib/domain/focus-tracking";
import { Appearance, Checklist, MusicLinks, useSaved } from "./studio-tools";
import { MiniRoadmap } from "./studio-roadmap-mini";
import { StudioRoadmap } from "./studio-roadmap";
import { useRoadmap } from "@/components/shell/roadmap";
import { Sparkles, Route, Monitor, Flame, Maximize, ListChecks, Music2, Palette, PictureInPicture2, Settings2, Square, X, Trophy } from "lucide-react";
import { studioAccent, publishStudioAccent } from "@/lib/client/studio-accent";
import { formatClock } from "@/lib/data/format";
import { useStudioMedia } from "./studio-media";
import { StudioLandscape } from "./studio-landscape";
import { useStudioForeground } from "@/components/shell/backdrop-host";
import { studioQuote } from "./studio-quotes";
import styles from "./studio.module.css";

type Props = {
  openRecovery?: boolean;
  momentum?: boolean;
  completed?:number;
  initial?:boolean;
  closePip:()=>void;
  timezone?:string;
  owner?:string;
  sessionId?:string;
  taskId?:string|null;
  completedSeconds?:number;
  setMinutes?:(n:number)=>void;
  previewBreak?:number;
  active: boolean;
  vi: boolean;
  title: string;
  intention: string;
  tasks: { id: string; title: string; requiredMinutes: number }[];
  elapsed: number;
  target: number | null;
  paused: boolean;
  busy: boolean;
  pip?: () => void;
  toggle: () => Promise<boolean | undefined>;
  finish: () => void;
  exit: () => void;
  children: ReactNode;
};

export function Studio(p: Props) {
  useStudioForeground(p.active);
  const roadmap = useRoadmap();
  const [roadSelection,selectRoad]=useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const [panel, setPanel] = useState("");
  useEffect(() => {
    if (p.openRecovery) setPanel("recovery");
  }, [p.openRecovery]);
  const [vi,setVi]=useSaved("vi",p.vi);
  const [options,save]=useSaved("options",defaults);
  const sound=useStudioAlarm(p.active,options);
  const [challenge,showChallenge]=useState(false);
  const [hint,dismiss]=useSaved("hint",true);
  const [notify,setNotify]=useSaved("notifications",false);
  const timezone=p.timezone||Intl.DateTimeFormat().resolvedOptions().timeZone;
  const day=localDateKeyInTimezone(timezone,Date.now());
  const [record,saveGoal]=useSaved("challenge:"+(p.owner??"demo"),{day:"",minutes:0});
  const goal=record.day===day?record.minutes:0;
  const [baseDay]=useState(day);
  const baseline=useRef({day:baseDay,start:0});
  if(baseline.current.day!==day)baseline.current={day,start:p.elapsed};
  const today=(baseDay===day?p.completedSeconds??0:0)+Math.max(0,p.elapsed-baseline.current.start);
  const won=goal>0&&today>=goal*60;
  const [blocked,setBlocked]=useState(false);
  const session=p.sessionId && !p.initial ? p.sessionId+":0" : "";
  const custom=useStudioMedia(p.owner??"demo",p.active,vi,session);
  const {digits,accent,id:scene}=custom.current;
  const effect=custom.saver || custom.hidden ? "off" : custom.current.effect;
  const tint=studioAccent(accent,scene);
  useEffect(()=>{
    if(!p.active || !custom.ready)return;
    publishStudioAccent(tint);
    try {
      localStorage.setItem("studio:accent",JSON.stringify(accent));
      localStorage.setItem("studio:scene",JSON.stringify(scene));
    } catch {}
  },[p.active,custom.ready,tint,scene,accent]);
  const [durations, setDurations] = useSaved("durations",[5, 15]);
  const [rest, setRest] = useState<{index:number; end:number; seconds:number; frozen?:number} | null>(null);
  const [now, setNow] = useState(Date.now);
  const [waiting, setWaiting] = useState(false);
  const t = (vietnamese:string, english:string) => vi ? vietnamese : english;
  const modes = [t("Tập trung","Focus"), t("Nghỉ ngắn","Short break"), t("Nghỉ dài","Long break")];
  const mode = rest?.index ?? 0;
  const left = rest ? rest.frozen ?? Math.max(0, Math.ceil((rest.end-now)/1000)) : 0;
  const finished = rest && left === 0;
  const focused=Math.max(0,p.elapsed);
  const seconds = rest ? left : p.target === null ? focused : Math.max(0,p.target-focused);
  const fraction = rest ? left/rest.seconds : p.target ? seconds/p.target : 1;
  const clock = formatClock(seconds);
  const alarm = useRef(false);
  const disabled = waiting || p.busy;
  function advance(){
    setRest(null);
  }
  function reset(){
    if(!p.setMinutes&&!rest)return;
    sound.stop();
    if(rest){
      const duration=(durations[rest.index-1]??5)*60;
      setRest({...rest,end:Date.now()+duration*1000,seconds:duration,frozen:duration});
    }else if(p.setMinutes){p.finish();}

  }
  useEffect(()=>{
    if(seconds>0 || (!rest && !p.target)){alarm.current=false;return;}
    if(!p.active || disabled || alarm.current) return;
    alarm.current=true;
    if(!rest){setPanel("");showChallenge(false);return;}
    sound.ring();
    if(rest){
      if(options.autoFocus && p.paused){ advance(); void p.toggle(); }
    }
    if(notify && "Notification" in window && Notification.permission==="granted") {
      try { new Notification(rest?t("Hết giờ nghỉ","Break over"):t("Đã hết phiên tập trung · Đến giờ nghỉ","Focus complete · Time for a break")); } catch {}
    }
  },[seconds,p.active,p.target,notify,rest,vi,disabled]);
  const togglePanel = (name:string) => setPanel(panel === name ? "" : name);

  // Keep the sound player mounted when moving it into the browser's top layer.
  useEffect(() => {
    const el = dialog.current!;
    if (!p.active) {
      showChallenge(false);
      el.setAttribute("open", "");
      setPanel("");
      return () => el.close();
    }
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    return () => {
      el.close();
      document.body.style.overflow = overflow;
    };
  }, [p.active]);

  useEffect(() => {
    if (!p.paused || !p.active) setRest(null);
  }, [p.paused, p.active]);
  useEffect(() => {
    if (!rest || rest.frozen !== undefined || finished) return;
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [rest, finished]);

  async function select(index:number, manual=true) {
    if (disabled || index === mode) return;
    if (manual) sound.stop();
    if (!index) { advance(); return; }
    const minutes = durations[index-1];
    if (!minutes) return;
    setWaiting(true);
    try {
      if (!p.paused && !(await p.toggle())) return;
      p.closePip();
      const seconds = minutes*60;
      const start = Date.now();
      setNow(start);
      setRest({index, seconds, end:start+seconds*1000});
      setPanel("");
    } finally { setWaiting(false); }
  }
  function primary() {
    if (!rest || finished) {
      if(finished) advance();
      void p.toggle(); return;
    }
    const time = Date.now();
    setNow(time);
    setRest(rest.frozen === undefined
      ? {...rest, frozen: Math.max(0,Math.ceil((rest.end-time)/1000))}
      : {...rest, frozen:undefined, end:time+rest.frozen*1000});
  }
  useEffect(()=>{if(p.previewBreak){const start=Date.now();setNow(start);setRest({index:1,seconds:300,end:start+300000})}},[p.previewBreak]);
  const resume = rest ? finished || rest.frozen !== undefined : p.paused;
  const recovery = t("Hồi Mood","Mood Recovery");
  const audio = t("Nhạc","Music");
  const tasks = t("Công việc","Tasks");
  const settings = t("Cài đặt","Settings");
  const stats = t("Tiến độ","Progress");
  const beauty=t("Thẩm mỹ","Appearance");
  const notifications=t("Thông báo trên màn hình","Desktop notifications");
  const completed=p.completed??0;
  const coach=useCompanionSurface("studio") && options.coach!==false;
  const showCoach=coach&&!finished&&!!rest;
  function closePanel(){setPanel("");}
  const dataSide=panel===audio?"music":panel===tasks?"tasks":"left";
  return <dialog ref={dialog} style={{"--studio":tint} as React.CSSProperties}
    onPointerDownCapture={sound.unlock}
    onKeyDownCapture={sound.unlock} className={p.active ? styles.stage : styles.inlineAudio}
    aria-label={p.active ? "Focus Studio" : audio}
    onKeyDown={event=>{
      if(!p.active || !event.currentTarget.contains(event.target as Node))return;
      if(event.key==="Escape" && (challenge||panel||sound.ringing)){
        event.preventDefault(); event.stopPropagation();
        if(challenge)showChallenge(false);else if(sound.ringing)sound.stop();else closePanel();
        return;
      }
      if(challenge){event.stopPropagation();return;}
      if(event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement).matches("input,select,textarea"))return;
      if(["1","2","3"].includes(event.key)){event.preventDefault();void select(Number(event.key)-1);return;}
      if (event.code !== "Space" || (event.target as HTMLElement).closest("button,summary")) return;
      event.preventDefault();
      if (!disabled && !event.repeat) primary();
    }}
    onCancel={e=>{e.preventDefault(); p.exit();}}>
    {p.active && <>
      <link rel="stylesheet" href="/studio-fonts/fonts.css" />
      <StudioLandscape picture={!custom.shown.video && custom.url ? custom.url : custom.shown.poster}
        video={custom.shown.video ? custom.url : undefined}/>
      {sound.ringing && <button className={styles.silence} onClick={sound.stop}>{t("Tắt chuông","Silence alarm")}</button>}
      {challenge && <Challenge vi={vi} day={new Date().toLocaleDateString(vi?"vi-VN":"en-US",{weekday:"long",timeZone:timezone})}
        goal={goal} seconds={today} accept={minutes=>saveGoal({day,minutes})} close={()=>showChallenge(false)}/>}
      {effect!=="off" && <div className={styles.snow} data-effect={effect} aria-hidden="true">{Array.from({length:74},(_,i)=><i key={i} style={{left:(i*73.73%100)+"%",animationDelay:-i*2.37+"s",animationDuration:(effect==="rain"?.7+i%6/10:effect==="stars"?2+i%5:12+i%16)+"s",top:effect==="stars"?(i*41.51%100)+"%":0,width:effect==="bubbles"?8+i%23:effect==="rain"?1:1+i%5}}/>)}</div>}
      {hint && !notify && panel!=="recovery" && panel!==beauty && panel!==settings && panel!=="Roadmap" && <div className={styles.hint}>
        <Monitor/><div><strong>{notifications}</strong><p>{t("Nhận thông báo khi hết giờ tập trung hoặc giờ nghỉ, kể cả khi bạn chuyển thẻ.","Get an alert when focus or break ends in another tab.")}</p>
        <button onClick={()=>setPanel(settings)}>{t("Mở cài đặt","Open settings")}</button></div>
        <button aria-label={t("Đóng","Close")} onClick={()=>dismiss(false)}><X size={16}/></button>
      </div>}
      <header><strong className={styles.brand}>{coach&&<StudioGateBot vi={vi} mood={sound.ringing?"alarm":rest?"sleepy":p.initial?"idle":"focus"} onTasks={()=>togglePanel(tasks)} />}{p.momentum ? "Mood Recovery" : "Pomodoro Timer"}</strong>
        {p.owner && !rest && (p.target === null || seconds > 0) && <button className={styles.recoveryButton} aria-label={recovery} aria-pressed={panel==="recovery"} onClick={()=>togglePanel("recovery")}><Sparkles size={18}/><span>{recovery}</span></button>}
        <button onClick={p.exit} aria-label={t("Thoát Studio","Exit Studio")}><X/></button>
      </header>
      <aside className={styles.glass}>
        <button aria-label={t("Thử thách","Challenge")} title={t("Thử thách","Challenge")} onClick={()=>showChallenge(true)}>{won?"🏅":<Trophy/>}</button>
        <button aria-label={t("Mục tiêu hôm nay","Daily goal")} onClick={()=>togglePanel(stats)}><Flame color="#ffc363"/><small>{completed}</small></button>
        {roadmap && <button title="Roadmap" aria-label="Roadmap" aria-pressed={panel==="Roadmap"} onClick={()=>{selectRoad("");togglePanel("Roadmap")}}><Route/></button>}
        <button aria-label={beauty} title={beauty} aria-pressed={panel===beauty} onClick={()=>togglePanel(beauty)}><Palette/></button>
        <button aria-label={settings} title={settings} onClick={()=>togglePanel(settings)}><Settings2/></button>
        <button aria-label={t("Toàn màn hình","Fullscreen")} onClick={()=>void (document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen?.())?.catch(()=>{})}><Maximize/></button>
      </aside>
      <section data-road={!!roadmap} data-coaching={showCoach}>
        <nav>{modes.map((label,i)=><button disabled={disabled} key={i} aria-pressed={i===mode} onClick={()=>void select(i)}>{label}{i===0 && <small>{completed}</small>}</button>)}</nav>
        <div className={styles.dial} data-paused={rest ? rest.frozen !== undefined : p.paused && !p.initial} data-digits={digits}>
          <svg viewBox="0 0 200 200" aria-hidden="true">
            <circle cx="100" cy="100" r="97" stroke="#ffffff45"/>
            <circle cx="100" cy="100" r="97" stroke="var(--studio)" strokeWidth="2.4" pathLength="1" strokeDasharray={fraction+" 1"}/>
            <circle cx="197" cy="100" r="2.8" fill="white" transform={"rotate("+fraction*360+" 100 100)"}/>
          </svg>
          <span role="timer" aria-label={clock} style={{fontSize:clock.length>5?"19cqi":"29cqi"}}>
            {clock.split("").map((char,i)=>char===":"?<b key={i}>:</b>:char)}
          </span>
        </div>
        {showCoach ? <GateBotBreak key={completed} vi={vi} round={completed} left={left}/> : <p role="status">{finished ? t("Hết giờ nghỉ · Tiếp tục khi sẵn sàng","Break over · Resume when ready") :
          rest ? t("Thả lỏng vai và nhìn ra xa","Relax your shoulders and look away") :
          seconds===0 && p.target ? t("Đã đạt mục tiêu","Target reached") :
          studioQuote(p.sessionId ?? "", p.elapsed, vi, p.intention)}</p>}
      </section>
      {p.active && roadmap && <MiniRoadmap state={roadmap} vi={vi} taskId={p.taskId}
        hidden={!!panel||challenge} running={!p.initial&&!rest&&!p.paused&&seconds>0}
        open={(id)=>{selectRoad(id);setPanel("Roadmap")}}/>}
      <footer className={styles.glass}>
        <button aria-label={audio} onClick={()=>togglePanel(audio)}><Music2/><span>{audio}</span></button>
        <button disabled={disabled} aria-label={t("Kết thúc phiên","Finish session")} onClick={()=>{sound.stop();if(rest){advance();return;}p.finish()}}><Square size={16} fill="currentColor"/></button>
        <button disabled={disabled} className={styles.primary} onClick={primary}>{p.initial && !rest?t("Bắt đầu","Start"):resume?t("Tiếp tục","Resume"):t("Tạm dừng","Pause")}</button>
        {p.pip && !rest && <button aria-label={t("Đồng hồ nổi","Float timer")} onClick={p.pip}><PictureInPicture2/></button>}
        <button aria-label={tasks} onClick={()=>togglePanel(tasks)}><ListChecks/><span>{tasks}</span></button>
      </footer>
    </>}
    <div data-side={dataSide} className={p.active ? styles.panel : undefined} hidden={p.active && !panel}>
      {p.active && <header><strong>{panel==="recovery" ? recovery : panel}</strong><button key={panel} autoFocus={panel==="Roadmap"} aria-label={t("Đóng","Close")} onClick={()=>setPanel("")}><X/></button></header>}
      {p.active && panel === "recovery" && (
        <div className={styles.recovery}>
          <p>{p.title}</p>
          {p.paused && !disabled ? (
            <LanguageProvider language={vi ? "vi" : "en"} syncDocument={false}>
              <StudioRecovery vi={vi} timezone={timezone} taskId={p.taskId ?? ""}
                candidates={p.taskId ? [{ id: p.taskId, title: p.title, status: "in_progress", inTodayPlan: false }] : []}
                paused onReturn={closePanel} />
            </LanguageProvider>
          ) : (
            <>
              <small>{t("Tạm dừng đồng hồ để thử một thử thách, hít thở hoặc chia nhỏ công việc.", "Pause the timer for a random challenge, breathing or a smaller step.")}</small>
              <button className={styles.pauseRecovery} disabled={disabled} onClick={async () => {
                if (await p.toggle()) p.closePip();
              }}>{t("Tạm dừng và Hồi Mood", "Pause for Mood Recovery")}</button>
            </>
          )}
        </div>
      )}
      {p.active && panel==="Roadmap" && roadmap && <StudioRoadmap initial={roadSelection} vi={vi} taskId={p.taskId} state={roadmap}/>}
      {p.active && panel===beauty && <Appearance vi={vi} custom={custom}/>}
      <div hidden={p.active && panel!==audio}>
        {p.active && <h4>{t("Kênh","Channels")}</h4>}
        <LanguageProvider language={(p.active?vi:p.vi)?"vi":"en"} syncDocument={false}>{p.children}</LanguageProvider>
        {p.active && <MusicLinks vi={vi}/>}
      </div>
      {p.active && panel===tasks && <Checklist vi={vi}/>}
      {p.active && panel===stats && <button onClick={()=>{closePanel();showChallenge(true)}}>{t("Thử thách hôm nay","Today's challenge")} · {Math.floor(today/60)} / {goal||"–"} min {won&&"🏅"}</button>}
      {p.active && panel===settings && <Settings vi={vi} options={options} save={save} elapsed={today}
        language={value=>{setVi(value);setPanel(value?"Cài đặt":"Settings")}}
        minutes={[p.target?Math.round(p.target/60):0,...durations]}
        locked={mode|| (p.initial?-1:0)}
        setMinutes={(i,v)=>{if(!i){if(p.initial)p.setMinutes?.(v);return;} setDurations(durations.map((x,j)=>j===i-1?v:x))}}
        reset={p.setMinutes||rest?reset:undefined} preview={sound.play} notify={notify} notifications={notifications} blocked={blocked} toggleNotify={async()=>{
        if(notify){setNotify(false);return;}
        const granted="Notification" in window && await Notification.requestPermission().catch(()=>"denied")==="granted";
        setNotify(granted);setBlocked(!granted);
      }}/> }
      {p.active && panel===tasks && <><strong>{p.title}</strong>{p.tasks.filter(item=>item.title!==p.title).map(item=><p key={item.id}>{item.title} · {item.requiredMinutes} min</p>)}</>}
      {p.active && panel===stats && <p>{p.title} · {formatClock(p.elapsed)} {p.target!==null && " / "+formatClock(p.target)}</p>}

    </div>
  </dialog>;
}
