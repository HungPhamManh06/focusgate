import { useEffect, useState } from "react";

export const mediaTypes = "image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime";
type Background = { file: File; poster: string };

// One local slot per profile. Only replace the previous file after decoding succeeds.
async function storage(key: string, value?: Background | null): Promise<Background | null> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open("focusgate-studio", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("backgrounds");
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<Background | null>((resolve, reject) => {
      const tx = db.transaction("backgrounds", value === undefined ? "readonly" : "readwrite");
      const store = tx.objectStore("backgrounds");
      const request = value === undefined ? store.get(key) : value ? store.put(value, key) : store.delete(key);
      tx.oncomplete = () => resolve(value === undefined ? request.result ?? null : value);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function preview(file: File) {
  if (!file.size || !mediaTypes.split(",").includes(file.type)) throw Error("format");
  const url = URL.createObjectURL(file);
  const media = file.type.startsWith("video/") ? document.createElement("video") : new Image();
  try {
    if (media instanceof HTMLVideoElement) {
      media.muted = true;
      media.playsInline = true;
      media.preload = "auto";
      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(reject, 15000);
        media.onloadeddata = () => { clearTimeout(timeout); resolve(); };
        media.onerror = () => { clearTimeout(timeout); reject(); };
        media.src = url;
      });
    } else {
      media.src = url;
      await media.decode();
    }
    const [w,h] = media instanceof HTMLVideoElement ? [media.videoWidth,media.videoHeight] : [media.naturalWidth,media.naturalHeight];
    if (!w || !h) throw Error("format");
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 1280 / Math.max(w,h));
    canvas.width = Math.max(1, Math.round(w*scale));
    canvas.height = Math.max(1, Math.round(h*scale));
    const context = canvas.getContext("2d");
    if (!context) throw Error("preview");
    context.drawImage(media,0,0,canvas.width,canvas.height);
    return canvas.toDataURL("image/jpeg",0.84);
  } finally {
    media.removeAttribute("src");
    if (media instanceof HTMLVideoElement) media.load();
    URL.revokeObjectURL(url);
  }
}

export function useStudioMedia(owner: string, active: boolean, vi: boolean, choose: (scene:string)=>void, scene:string) {
  const [saved,setSaved] = useState<{owner:string; media: Background | null}>();
  const [url,setUrl] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const media = saved?.owner === owner ? saved.media : null;
  useEffect(() => {
    if (!active || saved?.owner === owner) return;
    let cancelled = false;
    storage(owner).then(result => {
      if (!cancelled) setSaved({owner,media:result});
    }).catch(() => {
      if (!cancelled) setSaved({owner,media:null});
    });
    return () => { cancelled = true; };
  },[active,owner,saved]);
  useEffect(() => {
    if (!active || !media || scene !== "custom") { setUrl(""); return; }
    const src = URL.createObjectURL(media.file);
    setUrl(src);
    return () => URL.revokeObjectURL(src);
  },[media,active,scene]);

  async function change(file: File | null) {
    setBusy(true);
    setError("");
    let next: Background | null = null;
    try {
      if (file) next = {file,poster:await preview(file)};
    } catch {
      setError(vi ? "Không đọc được tệp. Hãy thử ảnh JPG, PNG hoặc video MP4 (H.264)." : "Cannot read this file. Try JPG, PNG or MP4 (H.264).");
      setBusy(false);
      return;
    }
    try {
      await storage(owner,next);
      setSaved({owner,media:next});
      if (next) choose("custom");
      else if (scene === "custom") choose("pastel");
    } catch {
      setError(vi ? "Không thể lưu thay đổi. Kiểm tra dung lượng và quyền lưu trữ trình duyệt." : "Check browser storage space and permissions.");
    } finally {
      setBusy(false);
    }
  }
  return {media,url,busy,error,change,video:media?.file.type.startsWith("video/") ?? false};
}
