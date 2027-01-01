"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Copy, RotateCcw, Trash2 } from "lucide-react";
import { applyThemePreset, getThemePreset, readCurrentThemePreset, type ThemePresetId } from "@/lib/theme-presets";

const defaults = { transparency: 22, blur: 18, radius: 26, edge: 55, wallpaper: 0, brightness: 100, shadow: 1, motion: 2, adaptive: false };
type Look = typeof defaults;
type Profile = { name: string; look: Look; preset: ThemePresetId; accent: string };
const key = "focusgate:glass-v1";
const Settings = createContext<{
  look: Look; update: (patch: Partial<Look>) => void;
  profiles: Profile[]; save: (list: Profile[]) => void; error: boolean;
} | null>(null);

function readLook(value: Partial<Look>) {
  const result = { ...defaults, adaptive: value.adaptive === true };
  for (const [name,min,max] of ranges) {
    const n = value[name];
    if (typeof n === "number" && Number.isFinite(n)) result[name] = Math.min(max, Math.max(min, Math.round(n)));
  }
  return result;
}
const ranges = [
  ["transparency",0,100,"Độ trong suốt","Transparency","%"],
  ["blur",0,32,"Độ mờ kính","Glass blur","px"],
  ["radius",12,36,"Bo góc","Radius","px"],
  ["edge",0,100,"Ánh viền","Highlights","%"],
  ["wallpaper",0,24,"Độ mờ hình nền","Wallpaper blur","px"],
  ["brightness",40,140,"Độ sáng hình nền","Brightness","%"],
  ["shadow",0,2,"Bóng đổ","Shadow",""],
  ["motion",0,2,"Chuyển động","Motion",""],
] as const;

export function GlassProvider({ children, poster }: { children: ReactNode; poster?: string }) {
  const [look,setLook] = useState(defaults);
  const [profiles,setProfiles] = useState<Profile[]>([]);
  const [ready,setReady] = useState(false);
  const [error,setError] = useState(false);
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || "{}");
      if (raw.look) setLook(readLook(raw.look));
      if (Array.isArray(raw.profiles)) setProfiles(raw.profiles.filter((p: Profile) =>
        p && typeof p.name === "string" && typeof p.accent === "string" && p.look && getThemePreset(p.preset)));
    } catch { setError(true); }
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const root = document.documentElement;
    const vars = {
      "--fg-alpha": (100 - look.transparency * .47) + "%",
      "--fg-blur": look.blur + "px", "--fg-radius": look.radius + "px",
      "--fg-edge": look.edge + "%", "--fg-photo": look.wallpaper + "px",
      "--fg-bright": look.brightness + "%", "--fg-depth": ["0 0 transparent","var(--shadow-card)","var(--shadow-lift)"][look.shadow]!,
    };
    for (const [name,value] of Object.entries(vars)) root.style.setProperty(name,value);
    root.dataset.glassMotion = String(look.motion);
    function persist() {
      try { localStorage.setItem(key, JSON.stringify({look,profiles})); }
      catch { setError(true); }
    }
    const timer = setTimeout(persist,120);
    window.addEventListener("pagehide",persist);
    return () => {
      window.removeEventListener("pagehide",persist);
      clearTimeout(timer);
      for (const name of Object.keys(vars)) root.style.removeProperty(name);
      delete root.dataset.glassMotion;
    };
  }, [ready,look,profiles]);
  useEffect(() => {
    if (!poster || !look.adaptive) return;
    const root = document.documentElement;
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 12;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img,0,0,12,12);
        const pixels = ctx.getImageData(0,0,12,12).data;
        let chroma = -1, hue = 0, light = 0;
        for (let i=0;i<pixels.length;i+=4) {
          const r=pixels[i]!, g=pixels[i+1]!, b=pixels[i+2]!;
          light += (r+g+b)/3;
          const delta = Math.max(r,g,b)-Math.min(r,g,b);
          if (delta > chroma) {
            chroma = delta;
            hue = Math.atan2(Math.sqrt(3)*(g-b),2*r-g-b)*180/Math.PI;
          }
        }
        if (chroma > 12) root.style.setProperty("--photo-hue", String(Math.round(hue)));
        root.dataset.photo = light/144 > 135 ? "light" : "dark";
      } catch { /* Keep the preset palette if the image is unavailable. */ }
    };
    img.src = poster;
    return () => { img.onload=null; root.style.removeProperty("--photo-hue"); delete root.dataset.photo; };
  }, [poster,look.adaptive]);
  return <Settings.Provider value={{look,update: patch=>setLook(prev=>readLook({...prev,...patch})),profiles,save:next=>{
    setProfiles(next);
    try {localStorage.setItem(key,JSON.stringify({look,profiles:next}));} catch {setError(true);}
  },error}}>{children}</Settings.Provider>;
}

export function GlassSettings({vi,quick=false}:{vi:boolean;quick?:boolean}) {
  const context = useContext(Settings);
  const [name,setName] = useState("");
  if (!context) return null;
  const {look,update,profiles,save,error} = context;
  function restore(p?:Profile) {
    update(p ? readLook(p.look) : defaults);
    applyThemePreset(p?.preset ?? "mono");
    const root = document.documentElement;
    if (p?.accent) root.dataset.accent=p.accent;
    else delete root.dataset.accent;
    root.removeAttribute("data-radius");
    try {
      localStorage.setItem("focusgate-accent",p?.accent || "default");
      localStorage.removeItem("focusgate-radius");
    } catch {}
    window.dispatchEvent(new Event("focusgate:glass-restored"));
  }
  return <section className="fg-settings col-span-full min-w-0">
    {!quick && <h3 className="mb-3 font-semibold">{vi?"Tùy chỉnh kính":"Glass appearance"}</h3>}
    <div className={quick?"grid gap-3":"grid gap-x-8 gap-y-4 sm:grid-cols-2"}>
      {ranges.map(([id,min,max,label,en,unit])=>{
        if (quick && !["transparency","wallpaper","brightness"].includes(id)) return null;
        const values = id==="motion" ? (vi?["Tắt","Nhẹ","Mượt"]:["Off","Light","Smooth"]) : (vi?["Tắt","Nhẹ","Sâu"]:["Off","Soft","Deep"]);
        return <label key={id} className="grid gap-1 text-sm">
          <span className="flex justify-between gap-2">{vi?label:en}<span className="text-muted tabular-nums">{unit?look[id]+unit:values[look[id]]}</span></span>
          <input type="range" min={min} max={max} value={look[id]} aria-valuetext={unit?look[id]+unit:values[look[id]]} onChange={e=>update({[id]:Number(e.target.value)})}/>
        </label>;
      })}
    </div>
    <label className="mt-3 flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={look.adaptive} onChange={e=>update({adaptive:e.target.checked})}/>{vi?"Lấy màu nhấn từ hình nền riêng":"Match custom wallpaper"}</label>
    {!quick && <>
      <div className="my-2 flex flex-wrap gap-2">
        <input aria-label={vi?"Tên giao diện":"Style name"} maxLength={40} placeholder={vi?"Tên giao diện":"Style name"} className="min-w-0 flex-1 rounded-full border border-line bg-surface px-4" value={name} onChange={e=>setName(e.target.value)}/>
        <button type="button" disabled={!name.trim()} onClick={()=>{save([{name:name.trim(),look,preset:readCurrentThemePreset(),accent:document.documentElement.dataset.accent||""},...profiles]);setName("")}}>{vi?"Lưu":"Save"}</button>
        <button type="button" onClick={()=>restore()}><RotateCcw size={15}/>{vi?"Mặc định":"Reset"}</button>
      </div>
      {profiles.map((p,i)=><div className="mt-2 flex gap-2" key={i}>
        <button type="button" className="min-w-0 flex-1" onClick={()=>restore(p)}><span className="truncate">{p.name}</span></button>
        <button type="button" aria-label={(vi?"Sao chép ":"Copy ")+p.name} onClick={()=>save([...profiles,{...p,name:p.name+" (2)"}])}><Copy size={16}/></button>
        <button type="button" aria-label={(vi?"Xóa ":"Delete ")+p.name} onClick={()=>save(profiles.filter((_,j)=>i!==j))}><Trash2 size={16}/></button>
      </div>)}
    </>}
    {error && <p role="alert">{vi?"Không thể lưu vào trình duyệt.":"Browser storage unavailable."}</p>}
  </section>;
}
