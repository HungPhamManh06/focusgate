import {useEffect, useRef, useState} from "react";
import {nextBackground,rotationMinutes} from "./studio-library";
import {initialLibrary,periodAt,readFile,removeTheme,rotate,selectTheme,updateLibrary,userTheme,type Library,type Look,type Theme} from "./studio-library";

export const mediaTypes = "image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime";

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
    const scale = Math.min(1, 520 / Math.max(w,h));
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


const defaults=initialLibrary("pastel",{digits:false,accent:"auto",effect:"snow"});
function local<T>(key:string,fallback:T):T {
  try {return JSON.parse(localStorage.getItem("studio:"+key)??"null") ?? fallback;}
  catch {return fallback;}
}

function timeSlot() {
  const now=new Date();
  const period=periodAt(now.getHours());
  if(now.getHours()<6) now.setDate(now.getDate()-1);
  return {period,stamp:now.toDateString()+period};
}

export function useStudioMedia(owner:string,active:boolean,vi:boolean,session:string) {
  const [saved,setSaved]=useState<{owner:string;lib:Library}>();
  const [busy,setBusy]=useState(false);
  const [failure,setFailure]=useState("");
  const [peek,setPeek]=useState("");
  const [source,setSource]=useState<{key:string;url:string}>();
  const [slot,setSlot]=useState(timeSlot);
  const ready=saved?.owner===owner;
  const lib=ready?saved.lib:defaults;
  const current=lib.themes.find(t=>t.id===lib.selected)!;
  const shown=lib.themes.find(t=>t.id===peek)??current;
  const key=owner+":"+shown.id;
  const url=source?.key===key ? source.url : undefined;
  const generation=useRef(0);
  const errors:Record<string,string>=vi ? {
    storage:"Không thể lưu thư viện. Hãy kiểm tra dung lượng và quyền lưu trữ của trình duyệt.",
    format:"Một số tệp không đọc được. Hãy thử JPG, PNG hoặc MP4 (H.264).",
    missing:"Không thể mở tệp nền đã lưu."
  } : {storage:"Check browser storage permissions and space.",format:"Some files could not be read. Try JPG, PNG or MP4 (H.264).",missing:"Cannot open the saved file."};

  useEffect(()=>{
    if(!active) return;
    setSaved(undefined);
    const epoch=++generation.current;
    setPeek("");
    setBusy(false);
    setFailure("");
    const scene=local<string>("scene","pastel");
    const look={accent:local("accent","auto"),effect:local("effect","snow"),digits:local("digits",false)};
    const seed=initialLibrary(scene,look);
    async function load(){
      let data=await updateLibrary(owner,seed,l=>l,[],undefined,scene==="custom");
      // Very old versions stored an inline image before the single IndexedDB slot.
      if(/^data:image\/(png|jpeg|webp);base64,/.test(scene) && !data.themes.some(t=>t.id==="inline")) {
        const blob=await (await fetch(scene)).blob();
        const file=new File([blob],"Studio."+blob.type.split("/")[1],{type:blob.type});
        const item=userTheme("inline",file,await preview(file),look);
        data=await updateLibrary(owner,seed,l=>l.themes.some(t=>t.id===item.id)?l:
          selectTheme({...l,themes:[...l.themes,item]},item.id),[{id:item.id,file}]);
      }
      if(epoch===generation.current) setSaved({owner,lib:data});
    }
    void load().catch(()=>{if(epoch===generation.current)setFailure("storage")});
    const tick=()=>{const next=timeSlot();setSlot(old=>old.stamp===next.stamp?old:next)};
    tick();
    const interval=window.setInterval(tick,60000);
    document.addEventListener("visibilitychange",tick);
    return ()=>{
      generation.current++;
      clearInterval(interval);
      document.removeEventListener("visibilitychange",tick);
    };
  },[owner,active]);

  useEffect(()=>{
    if(!active || !shown.size) return;
    let cancelled=false;
    let src="";
    readFile(owner,shown.id).then(file=>{
      if(cancelled)return;
      src=URL.createObjectURL(file);
      setSource({key,url:src});
    }).catch(()=>{if(!cancelled)setFailure("missing")});
    return ()=>{cancelled=true;if(src)URL.revokeObjectURL(src);setSource(undefined)};
  },[owner,active,shown.id,shown.size,key]);

  async function change(fn:(l:Library)=>Library,add:{id:string;file:File}[]=[],remove?:string) {
    if(!ready)return false;
    const epoch=generation.current;
    setFailure("");
    try {
      const next=await updateLibrary(owner,lib,fn,add,remove);
      if(epoch===generation.current)setSaved({owner,lib:next});
      return true;
    } catch {
      if(epoch===generation.current)setFailure("storage");
      return false;
    }
  }

  useEffect(()=>{
    if(!active || !ready || busy) return;
    if((lib.mode==="random" && session && lib.lastSession!==session) ||
       (lib.mode==="schedule" && lib.lastPeriod!==slot.stamp))
      void change(l=>rotate(l,session,slot.period,slot.stamp));
  },[active,ready,busy,session,slot,lib.mode,lib.lastSession,lib.lastPeriod]);

  const minutes=rotationMinutes(lib.intervalMinutes);
  useEffect(()=>{
    if(!active || !ready || busy || peek || lib.mode!=="interval") return;
    const timer=window.setInterval(()=>{
      void change(l=>l.selected===lib.selected && rotationMinutes(l.intervalMinutes)===minutes
        ? nextBackground(l) : l);
    },minutes*60000);
    return ()=>window.clearInterval(timer);
  },[active,ready,busy,peek,owner,lib.mode,lib.selected,minutes]);

  async function upload(files:File[]) {
    if(!files.length || busy || !ready)return;
    const epoch=generation.current;
    setBusy(true);
    setPeek("");
    const items:Theme[]=[];
    const add:{id:string;file:File}[]=[];
    for(const file of files){
      try {
        const id=crypto.getRandomValues(new Uint32Array(4)).join("-");
        items.push(userTheme(id,file,await preview(file),current));
        add.push({id,file});
      } catch { /* Keep valid files in a mixed selection. */ }
      if(epoch!==generation.current)return;
    }
    const ok=!items.length || await change(l=>selectTheme({...l,themes:[...l.themes,...items]},items[0]!.id),add);
    if(epoch===generation.current){
      if(ok && items.length!==files.length)setFailure("format");
      setBusy(false);
    }
  }

  function style(patch:Partial<Look>) {
    void change(l=>({...l,themes:l.themes.map(t=>t.id===current.id?{...t,...patch}:t)}));
  }
  function mode(value:Library["mode"]) {
    setPeek("");
    void change(l=>rotate({...l,mode:value,lastPeriod:undefined,lastSession:session},session,slot.period,slot.stamp));
  }
  function schedule(period:typeof slot.period,id:string) {
    void change(l=>rotate({...l,schedule:{...l.schedule,[period]:id},lastPeriod:undefined},session,slot.period,slot.stamp));
  }
  return {lib,current,shown,url,busy,ready,error:errors[failure],upload,style,mode,schedule,peek,setPeek,
    minutes, setMinutes:(value:number)=>void change(l=>({...l,intervalMinutes:rotationMinutes(value)})),
    choose:(id:string)=>{setPeek("");void change(l=>selectTheme(l,id))},
    favorite:(id:string)=>void change(l=>({...l,themes:l.themes.map(t=>t.id===id?{...t,favorite:!t.favorite}:t)})),
    remove:(id:string)=>{setPeek("");void change(l=>removeTheme(l,id),[],id)}
  };
}
