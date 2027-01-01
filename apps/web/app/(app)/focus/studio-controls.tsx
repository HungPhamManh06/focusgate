import { useEffect, useRef, useState } from "react";
import { Check, Flame, Globe, Keyboard, Database, X } from "lucide-react";
import s from "./studio.module.css";

export const defaults = { every:4, autoRest:false, autoFocus:false, sound:true, tone:3, volume:70, repeat:false, coach:true };
type Options = typeof defaults;

export function useStudioAlarm(active:boolean, options:Options) {
  const audio=useRef<AudioContext|null>(null);
  const [ringing,setRinging]=useState(false);
  const interval=useRef<number | undefined>(undefined);
  const limit=useRef<number | undefined>(undefined);
  function unlock(){
    if(!window.AudioContext) return;
    try {
      audio.current ??= new AudioContext();
      if(audio.current.state==="suspended") void audio.current.resume().catch(()=>{});
    } catch {}
  }
  function stop(){
    clearInterval(interval.current);
    clearTimeout(limit.current);
    setRinging(false);
  }
  function play(tone:number, volume:number){
    const ctx=audio.current;
    if(!ctx || !volume) return;
    const hz=[1047,659,880,523,392][tone]??523;
    const length=[.25,1.7,.16,1.3,1.5][tone]??1;
    const harmonics=tone===4?[1,2,3,4]:tone===1?[1,2.01,3.9]:[1];
    for (const h of harmonics){
      const osc=ctx.createOscillator(), gain=ctx.createGain();
      osc.type=tone===2?"triangle":"sine";
      osc.frequency.value=hz*h;
      const start=ctx.currentTime;
      gain.gain.setValueAtTime(0,start);
      gain.gain.linearRampToValueAtTime(volume*.002/(h*h),start+(tone===3?.09:.009));
      gain.gain.exponentialRampToValueAtTime(.00001,start+length);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start+length);
    }
  }
  function ring(){
    if(!options.sound) return;
    stop();
    const chime=()=>play(options.tone,options.volume);
    chime();
    if(options.repeat){
      setRinging(true);
      const end=Date.now()+180000;
      interval.current=window.setInterval(()=>Date.now()>=end?stop():chime(),2500);
      limit.current=window.setTimeout(stop,180000);
    }
  }
  useEffect(()=>{
    if(!active || !options.sound || !options.repeat) stop();
  },[active,options.sound,options.repeat]);
  useEffect(()=>()=>{clearInterval(interval.current);clearTimeout(limit.current);void audio.current?.close();audio.current=null},[]);
  return {unlock,ring,stop,ringing,play};
}

function Step({label,value,change,min=1,max=60,locked=false,unit=""}:{
  label:string;value:number;change:(v:number)=>void;min?:number;max?:number;locked?:boolean;unit?:string;
}){
  return <div className={s.step}>
    <button aria-label={"− "+label} disabled={locked||value<=min} onClick={()=>change(value-1)}>−</button>
    <strong>{value}<small>{unit}</small></strong>
    <button aria-label={"+ "+label} disabled={locked||value>=max} onClick={()=>change(value+1)}>+</button>
  </div>
}

export function Settings({vi,language,options:o,save,minutes,setMinutes,locked,reset,preview,notify,notifications,toggleNotify,blocked,elapsed}:{
  vi:boolean;language:(v:boolean)=>void;options:Options;save:(v:Options)=>void;minutes:number[];
  setMinutes:(i:number,v:number)=>void;locked:number;reset:()=>void;preview:(tone:number,v:number)=>void;
  notify:boolean;notifications:string;toggleNotify:()=>void;blocked:boolean;elapsed:number;
}){
  const t=(a:string,b:string)=>vi?a:b;
  const update=(change:Partial<Options>)=>save({...o,...change});
  function toggle(label:string,value:boolean,action:()=>void){
    return <label className={s.row}>{label}<input type="checkbox" role="switch" checked={value} onChange={action}/></label>
  }
  const names=vi?["Tập trung","Nghỉ ngắn","Nghỉ dài"]:["Focus","Short break","Long break"];
  return <div className={s.settings}>
    <label className={s.row}><Globe size={18}/>{t("Ngôn ngữ","Language")}
      <select value={vi?"vi":"en"} onChange={e=>language(e.target.value==="vi")}>
        <option value="vi">Tiếng Việt</option><option value="en">English</option>
      </select>
    </label>
    <hr/>
    <div className={s.row}>{t("Thời lượng phiên","Durations")}<button onClick={reset}>{t("Đặt lại bộ đếm hiện tại","Reset current timer")}</button></div>
    <div className={s.times}>{minutes.map((v,i)=><div key={i}>{names[i]}
      <Step label={names[i]!} value={v} locked={i===locked||(i===0&&locked>0)||!v} max={i===0?180:60} change={n=>setMinutes(i,n)} unit={v?t("phút","min"):"∞"}/>
    </div>)}</div>
    {locked>=0&&<small>{t("Thời lượng đang chạy đã khóa. Đặt lại chỉ khởi động lại bộ đếm Studio, giữ thời gian đã tập trung.","Current duration locked. Reset restarts the Studio timer and keeps focused time.")}</small>}
    <hr/><h4>{t("Chu kỳ","Cycles")}</h4>
    <div className={s.row}>{t("Số phiên trước khi nghỉ dài","Rounds before long break")}
      <Step label={t("Chu kỳ","Cycle")} value={o.every} max={12} change={every=>update({every})}/></div>
    {toggle(t("Tự động bắt đầu nghỉ","Auto-start breaks"),o.autoRest,()=>update({autoRest:!o.autoRest}))}
    {toggle(t("Tự động bắt đầu tập trung","Auto-start focus"),o.autoFocus,()=>update({autoFocus:!o.autoFocus}))}
    <hr/>{toggle(t("Chuông báo","Alarm"),o.sound,()=>update({sound:!o.sound}))}
    {o.sound&&<>
      <div className={s.tones}>{(vi?["Chuông ngắn","Chuông","Kỹ thuật số","Nhẹ nhàng","Piano"]:["Short","Bell","Digital","Gentle","Piano"]).map((name,i)=>
        <button key={name} aria-pressed={i===o.tone} onClick={()=>{update({tone:i});preview(i,o.volume)}}>{i===o.tone&&<Check size={13}/>}{name}</button>)}</div>
      <label className={s.row}>{t("Âm lượng","Volume")}<input type="range" value={o.volume} onChange={e=>update({volume:+e.target.value})}/>{o.volume}%</label>
      {toggle(t("Đổ chuông cho đến khi tôi tắt","Ring until dismissed"),o.repeat,()=>update({repeat:!o.repeat}))}
      <small>{t("Tự tắt sau 3 phút.","Stops after 3 minutes.")}</small>
    </>}
    <hr/>{toggle(notifications,notify,toggleNotify)}
    {blocked&&<small>{t("Trình duyệt chưa cho phép thông báo.","Notifications unavailable.")}</small>}
    {toggle(t("GateBot · Nhắc nghỉ","GateBot · Break coach"),o.coach!==false,()=>update({coach:o.coach===false}))}
    <small>{t("Cổ vũ và gợi ý một bài tập nhỏ mỗi lần nghỉ.","Encouragement and a small exercise each break.")}</small>
    <details><summary><Keyboard/>{t("Phím tắt","Shortcuts")}</summary>
      <p>{t("Phím cách · Tạm dừng / tiếp tục","Space · Pause / resume")}<br/>1 / 2 / 3 · {names.join(" / ")}<br/>Esc · {t("Đóng","Close")}</p></details>
    <details><summary><Database/>{t("Dữ liệu của bạn","Your data")}</summary>
      <p>{t("Thời gian tập trung hôm nay","Focus today")} · {Math.floor(elapsed/60)} min</p>
      <button onClick={()=>{
        const data=Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith("studio:")).map(k=>[k,localStorage.getItem(k)]));
        const a=document.createElement("a");
        a.href=URL.createObjectURL(new Blob([JSON.stringify({elapsed,data},null,2)],{type:"application/json"}));
        a.download="studio.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
      }}>{t("Tải dữ liệu Studio trên thiết bị","Download local Studio data")}</button>
      <button onClick={()=>save(defaults)}>{t("Khôi phục chu kỳ, chuông và Koko mặc định","Restore cycle, alarm and Koko defaults")}</button>
    </details>
  </div>
}

export function Challenge({vi,day,goal,seconds,accept,close}:{vi:boolean;day:string;goal:number;seconds:number;accept:(v:number)=>void;close:()=>void}){
  const [draft,set]=useState(goal||120);
  const t=(a:string,b:string)=>vi?a:b;
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const d=ref.current!;d.showModal();return ()=>d.close()},[]);
  const h=t("Giờ","Hours"),m=t("Phút","Minutes");
  return <dialog ref={ref} className={s.challenge} onCancel={close}>
    <header className={s.row}><strong>{t("Thử thách ","Challenge · ")}{day}</strong><button aria-label={t("Đóng","Close")} onClick={close}><X/></button></header>
    <p>{t("Hôm nay bạn muốn tập trung bao lâu? Các phiên được cộng dồn, thời gian nghỉ được loại trừ.","How long will you focus today? Breaks are excluded.")}</p>
    <div className={s.times}>
      <Step label={h} value={Math.floor(draft/60)} min={0} max={23} unit={h} change={n=>set(n*60+draft%60)}/>
      <Step label={m} value={draft%60} min={0} max={59} unit={m} change={n=>set(draft-draft%60+n)}/>
    </div>
    {goal>0&&<><progress max={goal*60} value={seconds}/><small>{Math.floor(seconds/60)} / {goal} min</small></>}
    <p>{goal&&seconds>=goal*60?t("🏅 Đã mở huy hiệu Ngôi sao tập trung","🏅 Focus Star unlocked"):t("🎁 Hoàn thành để mở huy hiệu Ngôi sao tập trung.","🎁 Complete to unlock the Focus Star badge.")}</p>
    <button className={s.accept} disabled={!draft} onClick={()=>{accept(draft);close()}}><Flame size={18}/>{goal?t("Cập nhật","Update"):t("Nhận thử thách","Accept challenge")}</button>
  </dialog>
}
