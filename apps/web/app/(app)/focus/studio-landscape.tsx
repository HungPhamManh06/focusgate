import { memo, useEffect, useRef } from "react";
import s from "./studio-landscape.module.css";

export const StudioLandscape = memo(function StudioLandscape({picture,video}:{
  picture:string; video?:string;
}) {
  const player = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = player.current;
    if (!el || !video) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      if (document.hidden || reduced.matches || document.documentElement.dataset.motion === "reduced") {
        el.pause();
      } else {
        el.muted = true;
        void el.play().catch(() => { /* Keep the first frame if autoplay is blocked. */ });
      }
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement,{attributes:true,attributeFilter:["data-motion"]});
    reduced.addEventListener("change",sync);
    document.addEventListener("visibilitychange",sync);
    return () => {
      el.pause();
      observer.disconnect();
      reduced.removeEventListener("change",sync);
      document.removeEventListener("visibilitychange",sync);
    };
  },[video]);
  return <div aria-hidden="true" className={s.frame} style={{backgroundImage:'url("'+picture+'")'}}>
    {video && <video key={video} ref={player} src={video} poster={picture} muted playsInline loop disablePictureInPicture/>}
  </div>;
});
