import { memo, useEffect, useState, type CSSProperties } from "react";
import s from "./studio-landscape.module.css";

// All coordinates are relative to the uncropped artwork, including on portrait screens.
function Motion({scene}:{scene:string}) {
  switch(scene) {
    case "dusk":
    case "pastel":
      return <>
        <i className={s.clouds}/>
        <i className={s.water}/>
        <i className={s.glints}/>
        {scene==="pastel" ? <i className={s.beacon}/> : <i className={s.sail}/>}
      </>;
    case "epic":
      return <>
        <i className={s.vortex}/>
        <i className={s.moon}/>
        <i className={s.starlight}/>
      </>;
    case "lofi":
      return <>
        <i className={s.lamp}/>
        <i className={s.windows}/>
        <i className={s.steam}/>
        <i className={s.cat}/>
      </>;
    case "fantasy":
      return <>
        <i className={s.cape}/>
        <i className={s.fog}/>
        <i className={s.mist}/>
      </>;
    case "cyberpunk":
      return <>
        <i className={s.neon}/>
        <i className={s.reflection}/>
        <i className={s.showers}/>
      </>;
    case "forest":
      return <>
        <i className={s.canopy}/>
        <i className={s.rays}/>
        <i className={s.stream}/>
      </>;
    default: return null;
  }
}

export const StudioLandscape = memo(function StudioLandscape({picture,scene,moving}:{
  picture:string; scene:string; moving:boolean;
}){
  const [hidden,setHidden]=useState(false);
  useEffect(()=>{
    if(!moving)return;
    const sync=()=>setHidden(document.hidden);
    sync();
    document.addEventListener("visibilitychange",sync);
    return ()=>document.removeEventListener("visibilitychange",sync);
  },[moving]);
  return <div aria-hidden="true" className={s.frame} data-running={moving&&!hidden}
    style={{"--art":'url("'+picture+'")'} as CSSProperties}>
    <div key={scene} data-scene={scene} className={s.art}>
      {moving && <Motion scene={scene}/>}
    </div>
  </div>;
});
