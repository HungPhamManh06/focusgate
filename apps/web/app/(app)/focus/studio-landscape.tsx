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
    const allowed = () => !document.hidden && !reduced.matches &&
      document.documentElement.dataset.motion !== "reduced";
    let lastTime = -1;
    let lastFrames = -1;
    let stalled = 0;
    let reloads = 0;
    let blocked = false;
    let disposed = false;
    const play = () => {
      if (disposed || !allowed()) return;
      el.muted = true;
      if (el.ended) el.currentTime = 0;
      void el.play().catch(error => {
        if (error.name === "NotAllowedError") blocked = true;
      });
    };
    let watchdog:number | undefined;
    const sync = () => {
      window.clearInterval(watchdog);
      stalled = reloads = 0;
      blocked = false;
      if (allowed()) {
        play();
        watchdog=window.setInterval(recover,2500);
      }
      else el.pause();
    };
    const recover = () => {
      if (!allowed() || blocked) return;
      const frames = el.getVideoPlaybackQuality?.().totalVideoFrames ?? 0;
      if (el.currentTime !== lastTime || frames !== lastFrames) {
        lastTime = el.currentTime;
        lastFrames = frames;
        stalled = 0;
        if (el.currentTime > 0 && !el.paused) reloads = 0;
      } else {
        stalled++;
      }
      // Some decoders stay in "playing" at a loop boundary. Reopen the
      // same local blob only after two consecutive samples without progress.
      if (stalled >= 2 && reloads < 2) {
        stalled = 0;
        reloads++;
        el.load();
        play();
      } else if (el.paused && reloads < 2) play();
    };
    const retry = () => { if (blocked || el.paused || reloads >= 2) sync(); };
    sync();
    el.addEventListener("ended", play);
    window.addEventListener("pageshow", sync);
    document.addEventListener("pointerdown", retry);
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement,{attributes:true,attributeFilter:["data-motion"]});
    reduced.addEventListener("change",sync);
    document.addEventListener("visibilitychange",sync);
    return () => {
      disposed = true;
      window.clearInterval(watchdog);
      el.removeEventListener("ended", play);
      window.removeEventListener("pageshow", sync);
      document.removeEventListener("pointerdown", retry);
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
