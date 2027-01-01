"use client";

import {createContext, useContext, useEffect, useLayoutEffect, useState, type ReactNode} from "react";

export const OverrideBackdrop = createContext<(active:boolean)=>void>(()=>{});
const BackgroundPolicy = createContext({
  studio:false, saver:false, hidden:false,
  setStudio:(_active:boolean)=>{}, setSaver:(_enabled:boolean)=>{}
});
export const useBackgroundPolicy = ()=>useContext(BackgroundPolicy);

export function useStudioForeground(active:boolean) {
  const {setStudio}=useBackgroundPolicy();
  useLayoutEffect(()=>{
    if(!active) return;
    setStudio(true);
    return ()=>setStudio(false);
  },[active,setStudio]);
}

const preference="focusgate:background-saver";

export function BackdropHost({children,defaults}:{children:ReactNode; defaults:ReactNode}) {
  const [custom,setCustom] = useState(false);
  const [studio,setStudio] = useState(false);
  const [hidden,setHidden] = useState(false);
  const [saver,save] = useState(false);
  useEffect(()=>{
    const visibility=()=>setHidden(document.hidden);
    const read=()=>{try {save(localStorage.getItem(preference)==="1");} catch {}};
    const storage=(event:StorageEvent)=>{if(event.key===preference)read()};
    read();
    visibility();
    document.addEventListener("visibilitychange",visibility);
    window.addEventListener("storage",storage);
    return ()=>{
      document.removeEventListener("visibilitychange",visibility);
      window.removeEventListener("storage",storage);
    };
  },[]);
  useEffect(()=>{
    const scheme=window.matchMedia("(prefers-color-scheme: dark)");
    const sync=()=>{
      const root=document.documentElement;
      if(root.dataset.preset==="mono") root.classList.toggle("dark",scheme.matches);
    };
    sync();
    scheme.addEventListener("change",sync);
    return ()=>scheme.removeEventListener("change",sync);
  },[]);
  useEffect(()=>{
    const root=document.documentElement;
    root.toggleAttribute("data-battery-saver",saver);
    return ()=>root.removeAttribute("data-battery-saver");
  },[saver]);
  function setSaver(enabled:boolean){
    save(enabled);
    try {localStorage.setItem(preference,enabled?"1":"0");} catch {}
  }
  return <OverrideBackdrop.Provider value={setCustom}>
    {!custom && !studio && !saver && !hidden && defaults}
    <BackgroundPolicy.Provider value={{studio,setStudio,saver,setSaver,hidden}}>
      {children}
    </BackgroundPolicy.Provider>
  </OverrideBackdrop.Provider>;
}
