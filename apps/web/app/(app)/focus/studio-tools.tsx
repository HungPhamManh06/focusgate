import { useEffect, useState } from "react";
import { Check, ImagePlus, Play, Plus, X } from "lucide-react";
import { mediaTypes, type useStudioMedia } from "./studio-media";
import styles from "./studio.module.css";

export function useSaved<T>(key:string, initial:T) {
  const [value,set] = useState(initial);
  useEffect(()=>{
    try {
      const raw = localStorage.getItem("studio:"+key);
      if(raw) set(JSON.parse(raw));
    } catch {}
  },[key]);
  return [value,(next:T)=>{
    set(next);
    try { localStorage.setItem("studio:"+key,JSON.stringify(next)); } catch {}
  }] as const;
}

export const scenes = ["dusk","epic","pastel","lofi","fantasy","cyberpunk","forest"];
export function Appearance({vi,scene,choose,digits,setDigits,custom,effect,setEffect,accent,setAccent,picture}:{
  custom:ReturnType<typeof useStudioMedia>;
  vi:boolean;scene:string;choose:(s:string)=>void;digits:boolean;setDigits:(x:boolean)=>void;effect:string;setEffect:(x:string)=>void;accent:string;setAccent:(x:string)=>void;picture:string;
}) {
  const names = vi ? ["Mộng mơ","Hùng tráng","Pastel","Lofi","Kỳ ảo","Cyberpunk","Rừng xanh"] : ["Dreamy","Epic","Pastel","Lofi","Fantasy","Cyberpunk","Forest"];
  return <>
    <h4>{vi?"Kiểu bộ hẹn giờ":"Timer style"}</h4>
    <div className={styles.grid}>{[false,true].map((n,i)=>
      <button key={i} aria-pressed={digits===n} onClick={()=>setDigits(n)}>
        <b><span className={n?undefined:styles.sample}>25:00</span></b>
        <span>{n?(vi?"Chỉ hiển thị số":"Digits only"):(vi?"Vòng tròn":"Circle")}</span>
        {digits===n && <Check/>}
      </button>)}</div>
    <h4>{vi?"Hình nền":"Background"}</h4>
    {custom.media && <div className={styles.personal}>
      <button disabled={custom.busy} aria-pressed={scene==="custom"} onClick={()=>choose("custom")}>
        <i style={{backgroundImage:"url("+custom.media.poster+")"}}>{custom.video && <Play size={16}/>}</i>
        <span>{custom.media.file.name}</span>
        {scene==="custom" && <Check size={18}/>}
      </button>
      <button disabled={custom.busy} onClick={()=>{
        if(window.confirm(vi?"Xóa nền cá nhân khỏi trình duyệt này?":"Remove your background from this browser?")) void custom.change(null);
      }}>{vi?"Xóa":"Remove"}</button>
    </div>}
    <label className={styles.upload}><ImagePlus size={20}/>
      {custom.busy ? (vi?"Đang xử lý…":"Processing…") : custom.media ? (vi?"Đổi ảnh hoặc video":"Replace image or video") : (vi?"Thêm ảnh hoặc video":"Add image or video")}
      <input type="file" disabled={custom.busy} accept={mediaTypes} onChange={e=>{
        const file=e.currentTarget.files?.[0];
        e.currentTarget.value="";
        if(file) void custom.change(file);
      }}/>
    </label>
    <small>{vi?"Chỉ lưu trên trình duyệt này. Video phát lặp và tắt tiếng.":"Saved in this browser only. Videos loop without sound."}</small>
    {custom.error && <p role="alert">{custom.error}</p>}
    <h4>{vi?"Nền có sẵn":"Presets"}</h4>
    <div className={styles.grid}>{scenes.map((name,i)=>
      <button key={name} disabled={custom.busy} aria-pressed={scene===name} onClick={()=>choose(name)}>
        <i style={{backgroundImage:"url(/studio-"+name+".webp)"}}/><span>{names[i]}</span>
        {scene===name && <Check/>}
      </button>)}</div>
    <h4>{vi?"Màu nhấn":"Accent color"}</h4>
    <div className={styles.colors}>{["auto","#f3cb70","#eca368","#f7b4be","#e585ce","#c49bef","#8895f7","#91d9ff","#bee68c","#f6e4bc"].map((c,i)=>
      <button key={c} aria-label={(vi?["Theo nền","Vàng","Cam","Hồng","Hồng tím","Tím","Chàm","Xanh trời","Xanh lá","Kem"]:["Auto","Gold","Orange","Pink","Magenta","Purple","Indigo","Sky","Green","Cream"])[i]}
        aria-pressed={accent===c} style={{background:c==="auto"?"url("+picture+") center/cover":c}} onClick={()=>setAccent(c)}>
        {accent===c&&<Check size={17}/>}</button>)}</div>
    <h4>{vi?"Hiệu ứng nền":"Effects"}</h4>
    <div className={styles.effects}>{["off","dust","stars","rain","bubbles","snow"].map((name,i)=>
      <button key={name} aria-pressed={effect===name} onClick={()=>setEffect(name)}>
        {effect===name&&<Check size={14}/>}{(vi?["Tắt","Hạt bụi","Sao trời","Mưa","Bong bóng","Tuyết"]:["Off","Dust","Stars","Rain","Bubbles","Snow"])[i]}</button>)}</div>
  </>;
}

function mediaUrl(raw:string) {
  try {
    const u=new URL(raw);
    if(u.protocol!=="https:") return;
    const host=u.hostname.replace(/^(www|m|music)\./,"");
    const [,type,id]=u.pathname.split("/");
    if(host==="open.spotify.com" && /^(playlist|album|track|episode|show)$/.test(type??"") && /^[A-Za-z0-9]+$/.test(id??""))
      return "https://open.spotify.com/embed/"+type+"/"+id;
    if(host!=="youtube.com" && host!=="youtu.be") return;
    const video=host==="youtu.be"?type:u.searchParams.get("v")||id;
    if(video && /^[\w-]{11}$/.test(video)) return "https://www.youtube-nocookie.com/embed/"+video;
    const list=u.searchParams.get("list");
    if(list && /^[\w-]+$/.test(list)) return "https://www.youtube-nocookie.com/embed/videoseries?list="+list;
  } catch {}
}
export function MusicLinks({vi}:{vi:boolean}) {
  const [links,save]=useSaved<string[]>("links",[]);
  const [value,setValue]=useState("");
  const [current,play]=useState("");
  const [error,setError]=useState(false);
  return <>
    <h4>{vi?"Liên kết của bạn":"Your links"}</h4>
    <form className={styles.add} onSubmit={e=>{
      e.preventDefault();
      const url=value.trim();
      setError(!mediaUrl(url));
      if(!mediaUrl(url)) return;
      save([url,...links.filter(x=>x!==url)]);
      setValue("");
    }}>
      <input type="url" required placeholder={vi?"Dán liên kết YouTube hoặc Spotify":"YouTube or Spotify URL"} value={value} onChange={e=>setValue(e.target.value)}/>
      <button aria-label={vi?"Thêm":"Add"}><Plus/></button>
    </form>
    {error && <small role="alert">{vi?"Kiểm tra lại liên kết.":"Check your link."}</small>}
    <small>{vi?"Liên kết lưu trên thiết bị này. Trình phát chỉ tải khi bạn chọn phát.":"Saved on this device. Players load only on request."}</small>
    {links.map(url=><div key={url} className={styles.add}>
      <button onClick={()=>play(current===url?"":url)} aria-label={vi?"Mở hoặc đóng":"Open or close"}>{current===url?<X/>:<Play/>}</button>
      <span className="truncate">{url}</span>
      <button aria-label={vi?"Xóa":"Delete"} onClick={()=>{if(current===url) play(""); save(links.filter(x=>x!==url))}}><X/></button>
    </div>)}
    {current && <iframe title="Studio" src={mediaUrl(current)} width="100%" height="200" allow="encrypted-media; fullscreen; picture-in-picture"/>}
  </>;
}

export function Checklist({vi}:{vi:boolean}) {
  const [items,save]=useSaved<{text:string;done:boolean}[]>("steps",[]);
  const [text,setText]=useState("");
  return <>
    <form className={styles.add} onSubmit={e=>{e.preventDefault(); if(text.trim())save([...items,{text:text.trim(),done:false}]);setText("")}}>
      <input placeholder={vi?"Thêm bước nhỏ trên máy này":"Add a local step"} value={text} onChange={e=>setText(e.target.value)}/>
      <button aria-label={vi?"Thêm":"Add"}><Plus/></button>
    </form>
    {items.map((item,i)=><div key={i} className={styles.add}>
      <label style={{flex:1,textDecoration:item.done?"line-through":"none"}}><input type="checkbox" checked={item.done} onChange={()=>save(items.map((x,j)=>j===i?{...x,done:!x.done}:x))}/> {item.text}</label>
      <button aria-label={vi?"Xóa":"Remove"} onClick={()=>save(items.filter((_,j)=>j!==i))}><X/></button>
    </div>)}
  </>;
}
