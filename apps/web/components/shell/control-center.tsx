"use client";

import { useEffect, useState } from "react";
import { Moon, SlidersHorizontal, Sun, X } from "lucide-react";
import { DialogShell } from "@/components/ui/dialog-shell";
import { THEME_PRESETS, applyThemePreset, readCurrentThemePreset } from "@/lib/theme-presets";
import { useLocale } from "@/components/i18n/language-provider";
import { useBackgroundPolicy } from "./backdrop-host";
import { GlassSettings } from "./glass-settings";
import { ZenViewToggle } from "./zen-view-toggle";
import { useWallpaper } from "./workspace-background";

export function ControlCenter() {
  const vi = useLocale()==="vi";
  const [open,setOpen] = useState(false);
  const [dark,setDark] = useState(false);
  const [preset,setPreset] = useState(readCurrentThemePreset);
  const {saver,setSaver} = useBackgroundPolicy();
  const photo = useWallpaper();
  function switchLight() {
    const next = dark ? "crimson" : "espresso";
    try {
      const key = "focusgate:last-opposite-preset";
      const previous = THEME_PRESETS.find(p=>p.id===localStorage.getItem(key));
      const wasDark = previous?.id==="mono" ? matchMedia("(prefers-color-scheme: dark)").matches : previous?.isDark;
      localStorage.setItem(key,preset);
      applyThemePreset(previous && wasDark!==dark ? previous.id : next);
    } catch { applyThemePreset(next); }
  }
  const title = vi?"Trung tâm điều khiển":"Control Center";
  useEffect(()=>{
    if (!open) return;
    const root = document.documentElement;
    function sync() {
      setPreset(readCurrentThemePreset());
      setDark(root.classList.contains("dark"));
    }
    sync();
    const observer=new MutationObserver(sync);
    observer.observe(root,{attributes:true,attributeFilter:["class","data-preset"]});
    return ()=>observer.disconnect();
  },[open]);
  return <>
    <button type="button" onClick={()=>setOpen(true)} title={title} aria-label={title}
      aria-haspopup="dialog" className="fg-control-trigger flex size-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-accent-soft">
      <SlidersHorizontal size={19}/>
    </button>
    <DialogShell open={open} onClose={()=>setOpen(false)} ariaLabel={title}
      overlayClassName="flex justify-end items-end sm:items-start bg-black/30 p-2 sm:p-5"
      className="fg-glass fg-controls fg-animate-panel w-full max-w-sm overflow-y-auto rounded-3xl p-4 text-ink">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">{title}</h2>
        <button type="button" aria-label={vi?"Đóng":"Close"} onClick={()=>setOpen(false)} className="grid size-11 place-items-center rounded-full bg-surface-2"><X size={19}/></button>
      </div>
      <div className="fg-switches grid grid-cols-2 gap-2">
        <button type="button" aria-pressed={dark} onClick={switchLight}>
          {dark?<Moon size={16}/>:<Sun size={16}/>}{vi?"Nền tối":"Dark"}
        </button>
        <ZenViewToggle/>
        <button type="button" aria-pressed={!!photo?.enabled} onClick={photo?.toggle}>{vi?"Hình nền":"Wallpaper"}</button>
        <button type="button" aria-pressed={saver} onClick={()=>setSaver(!saver)}>{vi?"Tiết kiệm pin":"Battery saver"}</button>
      </div>
      <label className="my-4 flex items-center justify-between gap-2 text-sm">{vi?"Chủ đề":"Theme"}
        <select value={preset} onChange={e=>applyThemePreset(e.target.value as typeof preset)} className="min-h-11 min-w-0 rounded-xl border border-line bg-surface px-2">
          {THEME_PRESETS.map(p=><option key={p.id} value={p.id}>{vi?p.label:p.labelEn}</option>)}
        </select>
      </label>
      <div id="fg-control-audio" ref={()=>queueMicrotask(()=>window.dispatchEvent(new Event("focusgate:audio-slot")))} className="mb-4"/>
      <GlassSettings vi={vi} quick/>
    </DialogShell>
  </>;
}
