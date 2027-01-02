"use client";

import { X } from "lucide-react";
import { useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { useStudioForeground } from "@/components/shell/backdrop-host";
import { studioAccent } from "@/lib/client/studio-accent";
import { FocusStarter } from "./focus-starter";
import { StudioLandscape } from "./studio-landscape";
import { useStudioMedia } from "./studio-media";
import styles from "./focus-ready-studio.module.css";

export function FocusReadyStudio({ openStudio, ...props }: ComponentProps<typeof FocusStarter> & { openStudio?: boolean }) {
  const vi = useLocale() === "vi";
  const [open, setOpen] = useState(!!props.openRecovery || !!openStudio);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useStudioForeground(open);
  const media = useStudioMedia(props.userId ?? "demo", open, vi, "");
  const tint = studioAccent(media.current.accent, media.current.id);

  useLayoutEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (!open) {
      el.setAttribute("open", "");
      if (wasOpen.current) trigger.current?.focus();
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.removeAttribute("open");
    el.showModal();
    return () => {
      el.close();
      document.body.style.overflow = overflow;
    };
  }, [open]);

  return <div className={styles.launcher}>
    <dialog ref={dialog} open className={open ? styles.stage : styles.inline}
      style={{"--studio": tint} as React.CSSProperties}
      aria-label={open ? (vi ? "Buồng lái Studio" : "Focus Studio") : undefined}
      onCancel={event => { event.preventDefault(); setOpen(false); }}>
      {open && <>
        <StudioLandscape picture={!media.shown.video && media.url ? media.url : media.shown.poster}
          video={media.shown.video ? media.url : undefined} />
        <header className={styles.header}>
          <div><strong>{vi ? "Buồng lái Studio" : "Focus Studio"}</strong>
            <p>{vi ? "Chuẩn bị phiên tập trung" : "Prepare your focus session"}</p></div>
          <button type="button" onClick={() => setOpen(false)} aria-label={vi ? "Thoát Studio" : "Exit Studio"}><X size={22}/></button>
        </header>
      </>}
      <div className={open ? styles.form : undefined}>
        <FocusStarter {...props} studio={open} studioTriggerRef={trigger} onOpenStudio={() => setOpen(true)}/>
      </div>
    </dialog>
  </div>;
}
