"use client";

import {createContext, useContext, useEffect, useState, type ReactNode} from "react";
import {GlassProvider} from "./glass-settings";
import {Images} from "lucide-react";
import {StudioLandscape} from "@/app/(app)/focus/studio-landscape";
import {useStudioMedia} from "@/app/(app)/focus/studio-media";
import {BatterySaver,ThemeGallery} from "@/app/(app)/focus/theme-gallery";
import styles from "@/app/(app)/focus/studio.module.css";
import {OverrideBackdrop,useBackgroundPolicy} from "./backdrop-host";

const Background = createContext<{
  vi:boolean;
  enabled:boolean;
  toggle:()=>void;
  library:ReturnType<typeof useStudioMedia>;
} | null>(null);

export const useWallpaper = () => useContext(Background);

export function WorkspaceBackground({owner,vi,children}:{owner:string;vi:boolean;children:ReactNode}) {
  const override = useContext(OverrideBackdrop);
  const {studio}=useBackgroundPolicy();
  const key = "workspace:"+owner;
  const [enabled,setEnabled] = useState(false);
  const [visit,setVisit] = useState("");
  useEffect(()=>{
    setVisit(String(performance.timeOrigin));
    try { setEnabled(localStorage.getItem(key+":enabled")==="1"); } catch {}
  },[key]);
  const library = useStudioMedia(key,enabled,vi,visit,"workspace");
  const {shown,url,ready} = library;
  const visible = enabled && ready;
  useEffect(()=>{
    if(!visible) return;
    override(true);
    return ()=>override(false);
  },[override,visible]);
  function toggle(){
    setEnabled(!enabled);
    try { localStorage.setItem(key+":enabled",enabled?"0":"1"); } catch {}
  }
  return <Background.Provider value={{vi,enabled,toggle,library}}>
    <GlassProvider poster={visible ? shown.poster : undefined}>
    {visible && !studio && <div className="pointer-events-none fixed inset-0 z-0 isolate bg-black" aria-hidden="true">
      <div className="fg-photo absolute inset-0"><StudioLandscape picture={!shown.video && url ? url : shown.poster} video={shown.video ? url : undefined}/></div>
      <div className="absolute inset-0 bg-white/60 dark:bg-black/40"/>
    </div>}
    {children}
    </GlassProvider>
  </Background.Provider>;
}

export function WorkspaceBackgroundSettings(){
  const context = useContext(Background);
  if(!context) return null;
  const {vi,enabled,toggle,library} = context;
  const title = vi?"Hình nền không gian làm việc":"Workspace background";
  return <section className="col-span-full min-w-0 rounded-2xl border border-line bg-surface/80 p-3 sm:p-4">
    <div className="flex items-center justify-between gap-3">
      <div>
        <h3 className="flex items-center gap-2 text-sm font-semibold text-ink"><Images size={17}/>{title}</h3>
        <p className="mt-1 text-xs text-muted">{vi?"Dùng ảnh hoặc video riêng cho các trang bên ngoài Studio. Tắt để dùng nền gốc của chủ đề.":"Use photos or videos outside Studio. Turn off to restore the preset background."}</p>
      </div>
      <button type="button" role="switch" aria-checked={enabled} aria-label={title} onClick={toggle}
        className="inline-flex min-h-11 shrink-0 items-center gap-2 text-xs font-medium text-ink">
        {enabled?(vi?"Bật":"On"):(vi?"Tắt":"Off")}
        <span className={`flex w-11 rounded-full p-1 ${enabled?"justify-end bg-accent":"bg-ink/30"}`}>
          <span className="size-4 rounded-full bg-white shadow-sm"/>
        </span>
      </button>
    </div>
    <BatterySaver vi={vi}/>
    {enabled && <div className={styles.workspace+" mt-3"}>
      {library.ready ? <ThemeGallery vi={vi} library={library} workspace/> :
        <p role="status">{library.error || (vi?"Đang mở thư viện…":"Opening library…")}</p>}
    </div>}
  </section>;
}
