export const presets = ["dusk","epic","pastel","lofi","fantasy","cyberpunk","forest"];
export type Look = { digits:boolean; accent:string; effect:string };
export type Theme = Look & {
  id:string; name:string; poster:string; video:boolean; size:number; favorite:boolean; used:number;
};
export type Period = "morning" | "afternoon" | "evening";
export type Library = {
  themes:Theme[];
  selected:string;
  mode:"manual" | "random" | "schedule" | "interval";
  intervalMinutes?:number;
  schedule:Record<Period,string>;
  lastPeriod?:string;
  lastSession?:string;
};

export function userTheme(id:string, file:File, poster:string, look:Look):Theme {
  return {id,name:file.name,poster,video:file.type.startsWith("video/"),size:file.size,
    digits:look.digits,accent:look.accent,effect:look.effect,favorite:false,used:0};
}

export function initialLibrary(scene:string,look:Look):Library {
  const themes = presets.map(id=>({...look,id,name:id,poster:"/studio-"+id+".webp",video:false,size:0,favorite:false,used:0}));
  const selected = presets.includes(scene) ? scene : "pastel";
  return {themes,selected,mode:"manual",schedule:{morning:"dusk",afternoon:"forest",evening:"lofi"}};
}

export function selectTheme(lib:Library,id:string):Library {
  if(!lib.themes.some(t=>t.id===id)) return lib;
  return {...lib,selected:id,themes:lib.themes.map(t=>t.id===id?{...t,used:Date.now()}:t)};
}

export function removeTheme(lib:Library,id:string):Library {
  if(!lib.themes.some(t=>t.id===id && t.size)) return lib;
  const schedule = {...lib.schedule};
  for(const period of Object.keys(schedule) as Period[]) if(schedule[period]===id) schedule[period]="pastel";
  const next={...lib,schedule,themes:lib.themes.filter(t=>t.id!==id)};
  return lib.selected===id ? selectTheme(next,"pastel") : next;
}

export function periodAt(hour:number):Period {
  return hour>=6 && hour<12 ? "morning" : hour>=12 && hour<18 ? "afternoon" : "evening";
}

export function storageSize(bytes:number){
  if(bytes<1024) return bytes+" B";
  if(bytes<1048576) return (bytes/1024).toFixed(1)+" KB";
  return bytes>=1073741824 ? (bytes/1073741824).toFixed(1)+" GB" : (bytes/1048576).toFixed(1)+" MB";
}

export function heavyVideo(bytes:number,width:number,height:number) {
  return bytes>=50*1024*1024 || Math.max(width,height)>1920 || Math.min(width,height)>1080;
}

export function rotationMinutes(value?:number) {
  return value && Number.isInteger(value) && value>=1 && value<=1440 ? value : 5;
}

export function nextBackground(lib:Library):Library {
  if(lib.mode!=="interval") return lib;
  // Cycle in library order, independent of the gallery's recent-use sorting.
  const favorites=lib.themes.filter(t=>t.favorite);
  const uploads=lib.themes.filter(t=>t.size);
  const pool=favorites.length>=2 ? favorites : uploads.length>=2 ? uploads : lib.themes;
  const index=pool.findIndex(t=>t.id===lib.selected);
  const next=pool[(index+1)%pool.length];
  return next && next.id!==lib.selected ? selectTheme(lib,next.id) : lib;
}

export function randomTheme(lib:Library):Library {
  const others=lib.themes.filter(t=>t.id!==lib.selected);
  const favorites=others.filter(t=>t.favorite);
  const pool=favorites.length?favorites:others;
  const next=pool[Math.floor(Math.random()*pool.length)];
  return next ? selectTheme(lib,next.id) : lib;
}

export function rotate(lib:Library,session:string,period:Period,stamp:string):Library {
  if(lib.mode==="random" && session && lib.lastSession!==session)
    return {...randomTheme(lib),lastSession:session};
  if(lib.mode==="schedule" && lib.lastPeriod!==stamp)
    return {...selectTheme(lib,lib.schedule[period]),lastPeriod:stamp};
  return lib;
}

type Legacy = {file:File;poster:string};
type Change = (current:Library)=>Library;
async function openLibrary() {
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const open=indexedDB.open("focusgate-studio",1);
    open.onupgradeneeded=()=>open.result.createObjectStore("backgrounds");
    open.onsuccess=()=>resolve(open.result);
    open.onerror=()=>reject(open.error);
  });
}

// Keep metadata separate so selecting a theme never rewrites the video files.
// Compound keys coexist with the old plain owner key until migration commits.
export async function updateLibrary(owner:string,seed:Library,change:Change,
  add: {id:string;file:File}[]=[],remove?:string,legacySelected=false) {
  const db=await openLibrary();
  try {
    return await new Promise<Library>((resolve,reject)=>{
      const tx=db.transaction("backgrounds","readwrite");
      const store=tx.objectStore("backgrounds");
      const key=[owner,"library"];
      const read=store.get(key);
      let result:Library;
      function apply(lib:Library) {
        result=change(lib);
        if(result!==lib || !read.result) store.put(result,key);
        for(const entry of add) store.put(entry.file,[owner,entry.id]);
        if(remove && !result.themes.some(t=>t.id===remove)) store.delete([owner,remove]);
      }
      read.onsuccess=()=>{
        if(read.result) return apply(read.result);
        const old=store.get(owner);
        old.onsuccess=()=>{
          const prior:Legacy|undefined=old.result;
          if(!prior) return apply(seed);
          const theme=userTheme("legacy",prior.file,prior.poster,seed.themes[0]!);
          store.put(prior.file,[owner,theme.id]);
          store.delete(owner);
          apply({...seed,selected:legacySelected?theme.id:seed.selected,themes:[...seed.themes,theme]});
        };
      };
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(tx.error);
    });
  } finally {db.close();}
}

export async function readFile(owner:string,id:string) {
  const db=await openLibrary();
  try {
    return await new Promise<File>((resolve,reject)=>{
      const request=db.transaction("backgrounds").objectStore("backgrounds").get([owner,id]);
      request.onsuccess=()=>request.result ? resolve(request.result) : reject(Error("missing"));
      request.onerror=()=>reject(request.error);
    });
  } finally {db.close();}
}
