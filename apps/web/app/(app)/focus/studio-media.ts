import {useEffect, useRef, useState} from "react";
import {useBackgroundPolicy} from "@/components/shell/backdrop-host";
import {heavyVideo,nextBackground,rotationMinutes,storageSize} from "./studio-library";
import {initialLibrary,periodAt,readFile,removeTheme,rotate,selectTheme,updateLibrary,userTheme,type Library,type Look,type Theme} from "./studio-library";

export const mediaTypes = "image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime";

async function preview(file: File,approve?:(w:number,h:number)=>boolean) {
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
    if(media instanceof HTMLVideoElement && approve && heavyVideo(file.size,w,h) && !approve(w,h)) return "";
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

export function useStudioMedia(owner:string,active:boolean,vi:boolean,session:string,scope:"studio"|"workspace"="studio") {
  const {saver,hidden,studio}=useBackgroundPolicy();
  const covered=scope==="workspace" && studio;
  const suspended=covered || hidden || saver;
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
  const url=!covered && !saver && source?.key===key ? source.url : undefined;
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
    const scene=scope==="studio"?local<string>("scene","pastel"):"pastel";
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
    return ()=>{generation.current++};
  },[owner,active,scope]);

  useEffect(()=>{
    if(!active || suspended || lib.mode!=="schedule") return;
    const tick=()=>{const next=timeSlot();setSlot(old=>old.stamp===next.stamp?old:next)};
    tick();
    const interval=window.setInterval(tick,60000);
    return ()=>clearInterval(interval);
  },[active,suspended,lib.mode]);

  useEffect(()=>{
    if(!active || !shown.size || covered || saver) return;
    let cancelled=false;
    let src="";
    readFile(owner,shown.id).then(file=>{
      if(cancelled)return;
      src=URL.createObjectURL(file);
      setSource({key,url:src});
    }).catch(()=>{if(!cancelled)setFailure("missing")});
    return ()=>{cancelled=true;if(src)URL.revokeObjectURL(src);setSource(undefined)};
  },[owner,active,shown.id,shown.size,key,covered,saver]);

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
    if(!active || !ready || busy || suspended || document.hidden) return;
    const now=timeSlot();
    if((lib.mode==="random" && session && lib.lastSession!==session) ||
       (lib.mode==="schedule" && lib.lastPeriod!==now.stamp))
      void change(l=>rotate(l,session,now.period,now.stamp));
  },[active,ready,busy,suspended,session,slot,lib.mode,lib.lastSession,lib.lastPeriod]);

  const minutes=rotationMinutes(lib.intervalMinutes);
  const remaining=useRef(0);
  useEffect(()=>{
    remaining.current=minutes*60000;
  },[owner,active,lib.mode,lib.selected,minutes]);
  useEffect(()=>{
    if(!active || !ready || busy || peek || suspended || lib.mode!=="interval") return;
    const start=performance.now();
    const timer=window.setTimeout(()=>{
      if(document.hidden) return;
      void change(l=>l.selected===lib.selected && rotationMinutes(l.intervalMinutes)===minutes
        ? nextBackground(l) : l);
    },remaining.current);
    return ()=>{
      window.clearTimeout(timer);
      remaining.current=Math.max(0,remaining.current-(performance.now()-start));
    };
  },[active,ready,busy,peek,owner,lib.mode,lib.selected,minutes,suspended]);

  async function upload(files:File[]) {
    if(!files.length || busy || !ready)return;
    const epoch=generation.current;
    setBusy(true);
    setPeek("");
    const items:Theme[]=[];
    const add:{id:string;file:File}[]=[];
    let invalid=false;
    for(const file of files){
      try {
        const poster=await preview(file,(w,h)=>{
          if(epoch!==generation.current) return false;
          const info=file.name+" · "+storageSize(file.size)+" · "+w+" × "+h;
          return window.confirm(info+"\n"+(vi
            ?"Video lớn hoặc có độ phân giải cao có thể gây giật và hao pin. Vẫn thêm vào thư viện?"
            :"Large or high-resolution videos may stutter and drain the battery. Add anyway?"));
        });
        if(epoch!==generation.current)return;
        if(!poster)continue;
        const id=crypto.getRandomValues(new Uint32Array(4)).join("-");
        items.push(userTheme(id,file,poster,current));
        add.push({id,file});
      } catch { invalid=true; }
      if(epoch!==generation.current)return;
    }
    const ok=!items.length || await change(l=>selectTheme({...l,themes:[...l.themes,...items]},items[0]!.id),add);
    if(epoch===generation.current){
      if(ok && invalid)setFailure("format");
      setBusy(false);
    }
  }

  function style(patch:Partial<Look>) {
    void change(l=>({...l,themes:l.themes.map(t=>t.id===current.id?{...t,...patch}:t)}));
  }
  function mode(value:Library["mode"]) {
    setPeek("");
    const now=timeSlot();
    void change(l=>rotate({...l,mode:value,lastPeriod:undefined,lastSession:session},session,now.period,now.stamp));
  }
  function schedule(period:typeof slot.period,id:string) {
    const now=timeSlot();
    void change(l=>rotate({...l,schedule:{...l.schedule,[period]:id},lastPeriod:undefined},session,now.period,now.stamp));
  }
  return {lib,current,shown,url,busy,ready,saver,hidden,error:errors[failure],upload,style,mode,schedule,peek,setPeek,
    minutes, setMinutes:(value:number)=>void change(l=>({...l,intervalMinutes:rotationMinutes(value)})),
    choose:(id:string)=>{setPeek("");void change(l=>selectTheme(l,id))},
    favorite:(id:string)=>void change(l=>({...l,themes:l.themes.map(t=>t.id===id?{...t,favorite:!t.favorite}:t)})),
    remove:(id:string)=>{setPeek("");void change(l=>removeTheme(l,id),[],id)}
  };
}
