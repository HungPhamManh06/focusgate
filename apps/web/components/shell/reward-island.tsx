"use client";

import { useEffect, useState } from "react";
import { Trophy } from "lucide-react";
import { GAME_ACTION_EVENT, type GameActionEventDetail } from "@/lib/domain/game-loop-engine";
import { getRankDivisionProgress } from "@/lib/domain/rank-engine";
import { rankTierWithDivisionLabel } from "@/components/domain/rank/rank-labels";
import { useLocale } from "@/components/i18n/language-provider";

export function RewardIsland({owner,xp}:{owner:string;xp?:number}) {
  const [message,setMessage] = useState("");
  const vi = useLocale()==="vi";
  useEffect(()=>{
    let timer:number;
    function show(text:string) {
      clearTimeout(timer);
      setMessage(text);
      timer=window.setTimeout(()=>setMessage(""),4300);
    }
    function earn(event:Event) {
      const amount=(event as CustomEvent<GameActionEventDetail>).detail.coinsEarned;
      if (amount>0) show("+"+amount+(vi?" xu":" coins"));
    }
    if(xp===undefined) window.addEventListener(GAME_ACTION_EVENT,earn);
    if (xp!==undefined) {
      try {
        const key="fg-rank-view:"+owner;
        const previous=sessionStorage.getItem(key);
        sessionStorage.setItem(key,String(xp));
        if(previous!==null && xp>Number(previous)){
          const current=getRankDivisionProgress(xp);
          const old=getRankDivisionProgress(Number(previous));
          const promoted=current.tier!==old.tier || current.division!==old.division;
          show("+"+(xp-Number(previous))+" XP"+(promoted?" · "+rankTierWithDivisionLabel(current.tier,current.division,vi):""));
        }
      } catch { /* No comparison when storage is unavailable. */ }
    }
    return ()=>{ clearTimeout(timer); window.removeEventListener(GAME_ACTION_EVENT,earn); };
  },[owner,xp,vi]);
  return message?<div className="fg-reward" role="status"><Trophy size={17}/>{message}</div>:null;
}
