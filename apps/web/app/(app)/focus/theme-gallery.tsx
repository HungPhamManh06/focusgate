import {useEffect,useState} from "react";
import {Check,Eye,Heart,ImagePlus,Play,Trash2} from "lucide-react";
import {mediaTypes,type useStudioMedia} from "./studio-media";
import {presets,storageSize,type Theme,type Library} from "./studio-library";
import s from "./studio.module.css";
import {useBackgroundPolicy} from "@/components/shell/backdrop-host";

export function BatterySaver({vi}:{vi:boolean}) {
  const {saver,setSaver}=useBackgroundPolicy();
  return <label className="my-3 flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm">
    <span>{vi?"Tiết kiệm pin":"Battery saver"}
      <span className="mt-1 block text-xs opacity-80">{vi?"Dùng nền tĩnh và tạm dừng đổi nền trên cả web và Studio.":"Use still backgrounds and pause rotation in both the workspace and Studio."}</span>
    </span>
    <input type="checkbox" role="switch" checked={saver} onChange={e=>setSaver(e.target.checked)}
      className="size-5 shrink-0 accent-emerald-500"/>
  </label>;
}


function normalize(text:string){
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"").replaceAll("đ","d");
}

export function ThemeGallery({vi,library,workspace=false}:{vi:boolean;library:ReturnType<typeof useStudioMedia>;workspace?:boolean}) {
  const {lib,current,ready,busy,error,setPeek,peek}=library;
  const [tab,setTab]=useState(current.size?1:0);
  const [query,setQuery]=useState("");
  const [confirm,setConfirm]=useState("");
  const t=(a:string,b:string)=>vi?a:b;
  const names=vi?["Mộng mơ","Hùng tráng","Pastel","Lofi","Kỳ ảo","Cyberpunk","Rừng xanh"]:
    ["Dreamy","Epic","Pastel","Lofi","Fantasy","Cyberpunk","Forest"];
  const title=(item:Theme)=>names[presets.indexOf(item.id)]??item.name;
  const personal=lib.themes.filter(item=>item.size);
  const total=personal.reduce((sum,item)=>sum+item.size,0);
  const [free,setFree]=useState<number>();
  useEffect(()=>{
    if(!ready || busy || !navigator.storage?.estimate) return;
    let cancelled=false;
    navigator.storage.estimate().then(({quota,usage})=>{
      if(!cancelled && quota!==undefined && usage!==undefined)setFree(Math.max(0,quota-usage));
    }).catch(()=>{if(!cancelled)setFree(undefined)});
    return ()=>{cancelled=true};
  },[ready,busy,total]);
  const groups=[lib.themes.filter(item=>!item.size),personal,lib.themes.filter(item=>item.favorite)];
  const tabs=vi?["Có sẵn","Của tôi","Yêu thích"]:["Presets","Mine","Favorites"];
  const filtered=groups[tab]!.filter(item=>normalize(title(item)).includes(normalize(query.trim())));
  if(tab!==0)filtered.sort((a,b)=>b.used-a.used);
  useEffect(()=>()=>setPeek(""),[setPeek,tab,query]);
  const disabled=busy||!ready;
  function switchTab(i:number){setTab(i);setQuery("");setConfirm("");}
  return <div className={s.gallery}>
    {!workspace && <BatterySaver vi={vi}/>}
    <h4>{t("Thư viện hình nền","Background library")}</h4>
    <div className={s.tabs}>{tabs.map((label,i)=>
      <button key={i} aria-pressed={i===tab} onClick={()=>switchTab(i)}>{label} {i>0 && groups[i]!.length}</button>)}</div>
    <label className={s.upload}><ImagePlus size={19}/>
      {busy?t("Đang xử lý…","Processing…"):t("Thêm ảnh hoặc video","Add images or videos")}
      <input type="file" multiple disabled={disabled} accept={mediaTypes} onChange={e=>{
        const files=Array.from(e.currentTarget.files??[]);
        e.currentTarget.value="";
        if(files.length){switchTab(1);void library.upload(files)}
      }}/>
    </label>
    <small>{t("Tệp trong thư viện","Library files")} · {storageSize(total)}<br/>
      {free===undefined?t("Trình duyệt chưa cung cấp dung lượng còn lại.","Available space unavailable."):
        t("Còn khoảng ","About ")+storageSize(free)+t(" cho toàn bộ trang web."," available for this site.")}
      <br/>{t("Chỉ lưu trong trình duyệt này","Stored only in this browser")}
    </small>
    {error && <p role="alert">{error}</p>}
    <input type="search" aria-label={t("Tìm hình nền","Find a background")} value={query}
      placeholder={t("Tìm theo tên…","Search by name…")} onChange={e=>{setQuery(e.target.value);setConfirm("")}}/>
    {!!tab && filtered.length>0 && <small>{t("Dùng gần đây nhất trước","Recently used first")}</small>}
    {!filtered.length && !busy && <p>{query?t("Không tìm thấy nền phù hợp.","No matches."):
      tab===2?t("Bấm trái tim để lưu nền yêu thích.","Tap a heart to save a favorite."):t("Thêm ảnh hoặc video đầu tiên của bạn.","Add your first image or video.")}</p>}
    <div className={s.tiles}>{filtered.map(item=>{
      const name=title(item);
      const selected=current.id===item.id;
      return <article key={item.id} data-selected={selected}>
        <button className={s.cover} disabled={disabled} aria-pressed={selected} title={name}
          onMouseEnter={()=>{if(item.video && matchMedia("(hover:hover)").matches)setPeek(item.id)}}
          onMouseLeave={()=>{if(item.video)setPeek("")}}
          onClick={()=>library.choose(item.id)}>
          <i style={{backgroundImage:'url("'+item.poster+'")'}}>
            {item.video && <Play size={17} fill="currentColor"/>}
            {selected && <Check size={22}/>}
          </i>
          <span>{name}</span>
        </button>
        <div className={s.actions}>
          <button disabled={disabled} aria-label={t("Yêu thích ","Favorite ")+name} aria-pressed={item.favorite}
            onClick={()=>library.favorite(item.id)}><Heart size={17} fill={item.favorite?"currentColor":"none"}/></button>
          {!!item.size && <>
            <button disabled={disabled} aria-label={t("Xem thử ","Preview ")+name} aria-pressed={peek===item.id}
              onClick={()=>setPeek(peek===item.id?"":item.id)}><Eye size={18}/></button>
            <button disabled={disabled} aria-label={t("Xóa ","Delete ")+name} onClick={()=>setConfirm(item.id)}><Trash2 size={16}/></button>
          </>}
        </div>
        {confirm===item.id && <div className={s.confirm}>
          <span>{t("Xóa nền này?","Delete background?")}</span>
          <button onClick={()=>setConfirm("")}>{t("Hủy","Cancel")}</button>
          <button onClick={()=>{library.remove(item.id);setConfirm("")}}>{t("Xóa","Delete")}</button>
        </div>}
      </article>;
    })}</div>
    {!workspace && <small>{t("Màu nhấn, hiệu ứng và kiểu đồng hồ được lưu riêng cho từng nền.","Each theme saves its accent, effects and clock style.")}</small>}
    <h4>{t("Tự động đổi nền","Rotation")}</h4>
    {library.saver && <small>{t("Đang tạm dừng để tiết kiệm pin.","Paused for battery saver.")}</small>}
    <select aria-label={t("Tự động đổi nền","Rotation")} value={lib.mode} disabled={disabled || library.saver}
      onChange={e=>library.mode(e.target.value as Library["mode"])}>
      <option value="manual">{t("Tắt · Giữ nền đã chọn","Off · Keep selected background")}</option>
      <option value="interval">{t("Đổi sau mỗi khoảng thời gian","Rotate every few minutes")}</option>
      <option value="random">{workspace?t("Ngẫu nhiên mỗi lần mở web","Shuffle on page load"):t("Ngẫu nhiên mỗi phiên","Shuffle each session")}</option>
      <option value="schedule">{t("Theo buổi trong ngày","Time of day")}</option>
    </select>
    {lib.mode==="interval" && <>
      <label className={s.period}>
        {t("Đổi sau (phút)","Every (minutes)")}
        <input type="number" inputMode="numeric" min={1} max={1440} step={1} required
          disabled={disabled || library.saver} defaultValue={library.minutes}
          onChange={e=>{if(e.currentTarget.validity.valid) library.setMinutes(e.currentTarget.valueAsNumber)}}
          onBlur={e=>{if(!e.currentTarget.validity.valid) e.currentTarget.value=String(library.minutes)}}/>
      </label>
      <small>{t("Từ 1 đến 1.440 phút. Lần lượt dùng nền yêu thích nếu có ít nhất 2, sau đó ưu tiên bộ Của tôi nếu có từ 2 nền, còn lại dùng toàn bộ thư viện.",
        "1–1,440 minutes. Cycles through favorites if you have at least two, otherwise your uploads if you have two or more, or the full library.")}</small>
    </>}
    {lib.mode==="random" && <small>{t("Ưu tiên nền yêu thích, bỏ qua nền đang dùng.","Prefers favorites and skips the current theme.")}</small>}
    {lib.mode==="schedule" && <>
      <small>{t("Theo giờ trên thiết bị","Device time")}</small>
      {(["morning","afternoon","evening"] as const).map((period,i)=>
        <label className={s.period} key={period}>{(vi?["Sáng · 06–12h","Chiều · 12–18h","Tối · 18–06h"]:["06:00–12:00","12:00–18:00","18:00–06:00"])[i]}
          <select disabled={disabled || library.saver} value={lib.schedule[period]} onChange={e=>library.schedule(period,e.target.value)}>
            {lib.themes.map(item=><option key={item.id} value={item.id}>{title(item)}</option>)}
          </select>
        </label>)}
    </>}
  </div>;
}
