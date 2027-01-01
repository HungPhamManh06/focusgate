"use client";

import {AlarmPanel} from "@/components/domain/alarm-panel";
import {playChime,stopChime,unlockChime} from "@/lib/client/focus-chime";
import {useEffect, useRef, useState} from "react";
import {useSaved} from "../../(app)/focus/studio-tools";
import {Studio} from "../../(app)/focus/studio";
import {LanguageProvider} from "@/components/i18n/language-provider";
import {FocusSoundscape} from "@/components/focus-soundscape";
import {openFocusPipWindow,isFocusPipSupported,type FocusPipController} from "@/lib/client/focus-pip-window";

export default function Preview(){
  const [sessionId,setSessionId]=useState("");
  const [start,setStart]=useState(0);
  const [now,setNow]=useState(0);
  const [saved,setSaved]=useState(0);
  const [minutes,setMinutes]=useSaved("demoMinutes",25);
  const [history,save]=useSaved("demoHistory",{day:"",count:0,seconds:0});
  const day=new Date().toLocaleDateString("sv-SE");
  const {count,seconds}=history.day===day?history:{count:0,seconds:0};
  const [open,setOpen]=useState(true);
  const [supported,setSupported]=useState(false);
  const pip=useRef<FocusPipController|null>(null);
  const [alarm,setAlarm]=useState<"alarm"|"quiet"|null>(null);
  const [previewBreak,setPreviewBreak]=useState(0);
  const elapsed=Math.min(minutes*60000,start?Math.max(0,now-start):saved);
  useEffect(()=>{
    if(start&&elapsed>=minutes*60000){
      setStart(0);setSaved(minutes*60000);setAlarm("alarm");playChime();
    }
  },[elapsed,minutes,start]);
  useEffect(()=>()=>stopChime(),[]);
  const toggle=async()=>{
    unlockChime();
    const time=Date.now();
    if(!start && !saved)setSessionId(String(time));
    if(start) setSaved(Math.min(minutes*60000,time-start));
    setStart(start?0:time-saved);
    setNow(time);
    return !!start;
  };
  const finish=()=>{
    save({day,count:count+Math.floor(elapsed/(minutes*60000)),seconds:seconds+Math.floor(elapsed/1000)});
    setStart(0);
    setSaved(0);
    pip.current?.close();
  };
  const actions=useRef({toggle,finish});
  actions.current={toggle,finish};
  const source={title:"Pomodoro Timer",isVi:true,startedAtMs:(start||now-saved),pausedAtMs:start?null:now,
    status:start?"running" as const:"paused" as const,plannedSeconds:minutes*60,pausedSeconds:0,openEnded:false};
  useEffect(()=>{
    setSupported(isFocusPipSupported());
    return ()=>pip.current?.close();
  },[]);
  useEffect(()=>{pip.current?.update(source)});
  useEffect(()=>{
    if(!start)return;
    const id=setInterval(()=>setNow(Date.now()),500);
    return ()=>clearInterval(id);
  },[start]);
  async function float(){
    if(pip.current){pip.current.close();return;}
    pip.current=await openFocusPipWindow({source,finishLabel:"Đặt lại",onClosed:()=>{pip.current=null},
      onTogglePause:()=>void actions.current.toggle(),onFinish:()=>actions.current.finish()});
  }
  return <LanguageProvider language="vi">
    {open?<Studio previewBreak={previewBreak} sessionId={sessionId} closePip={()=>pip.current?.close()} active vi initial={!start&&!saved} completed={count} title="Pomodoro" intention="" tasks={[]}
      elapsed={Math.floor(elapsed/1000)} target={minutes*60} setMinutes={setMinutes} completedSeconds={seconds} paused={!start} busy={false} toggle={toggle}
      pip={supported?float:undefined} finish={finish} exit={()=>{pip.current?.close();setOpen(false)}}>
      <FocusSoundscape studio darkSurface/>
    </Studio>:<main className="grid min-h-dvh place-content-center gap-5 text-center">
      <button onClick={()=>setOpen(true)}>Mở lại bản xem thử Studio</button>
      <a href="/focus">Vào FocusGate để ghi nhận phiên</a>
    </main>}
    {alarm&&<AlarmPanel vi title="Pomodoro" minutes={minutes} quiet={alarm==="quiet"} pending={false} error=""
      onSilence={()=>{stopChime();setAlarm("quiet")}} onChoose={(action,n)=>{
        setAlarm(null);
        const time=Date.now();
        if(action==="extend"&&n){setMinutes(minutes+n);setStart(time-saved);setNow(time);return}
        finish();
        if(action==="break"){setPreviewBreak(time);return}
        setSessionId(String(time));setStart(time);setNow(time);
      }}/>}
  </LanguageProvider>;
}
