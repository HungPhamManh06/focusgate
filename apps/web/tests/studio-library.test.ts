import assert from "node:assert/strict";
import test from "node:test";
import {heavyVideo} from "../app/(app)/focus/studio-library.ts";

test("warn on large or above-Full-HD clips in either orientation",()=>{
  assert.equal(heavyVideo(1024,1080,1920),false);
  assert.equal(heavyVideo(1024,1920,1080),false);
  assert.equal(heavyVideo(50*1048576,640,360),true);
  assert.equal(heavyVideo(1024,2160,3840),true);
  assert.equal(heavyVideo(1024,1440,1440),true);
});
import { initialLibrary,periodAt,rotate,selectTheme,removeTheme,userTheme,nextBackground,rotationMinutes } from "../app/(app)/focus/studio-library.ts";

const look={digits:false,effect:"snow",accent:"auto"};
const base=initialLibrary("pastel",look);
const clip=userTheme("clip",new File(["test"],"a.mp4",{type:"video/mp4"}),"poster",
  {digits:true,effect:"rain",accent:"#123456"});
const gallery={...base,themes:[...base.themes,clip]};

test("minute rotation cycles uploaded backgrounds, prioritizes a favorite set and stops in manual mode",()=>{
  const second={...clip,id:"second"};
  const lib={...gallery,mode:"interval" as const,selected:"clip",themes:[...gallery.themes,second]};
  const next=nextBackground(lib);
  assert.equal(next.selected,"second");
  assert.equal(nextBackground(next).selected,"clip");
  const favorites={...lib,themes:lib.themes.map(t=>({...t,favorite:["clip","forest"].includes(t.id)}))};
  assert.equal(nextBackground(favorites).selected,"forest");
  const stopped={...next,mode:"manual" as const};
  assert.equal(nextBackground(stopped),stopped);
  assert.notEqual(nextBackground(removeTheme(lib,"second")).selected,"clip");
});

test("old libraries default to five minutes and only whole minutes are accepted",()=>{
  assert.equal(rotationMinutes(base.intervalMinutes),5);
  for(const n of [0,-2,1.5,1441]) assert.equal(rotationMinutes(n),5);
  for(const n of [1,12,1440]) assert.equal(rotationMinutes(n),n);
});

test("theme selection restores independent settings and marks last use",()=>{
  const a=selectTheme(gallery,"clip");
  const b=selectTheme(a,"pastel");
  assert.equal(a.themes.at(-1)?.video,true);
  assert.ok(a.themes.at(-1)!.used>0);
  assert.equal(b.themes.find(t=>t.id===b.selected)?.effect,"snow");
  assert.equal(b.themes.at(-1)?.effect,"rain");
  assert.equal(b.themes.at(-1)?.accent,"#123456");
  assert.equal(b.themes.at(-1)?.digits,true);
  assert.equal(selectTheme(b,"invalid"),b);
});

test("deleting a selected theme repairs the schedule and protects presets",()=>{
  const lib={...gallery,selected:"clip",schedule:{...base.schedule,morning:"clip",evening:"clip"}};
  const next=removeTheme(lib,"clip");
  assert.equal(next.selected,"pastel");
  assert.deepEqual(next.schedule,{morning:"pastel",afternoon:"forest",evening:"pastel"});
  assert.equal(next.themes.length,7);
  assert.equal(removeTheme(next,"pastel"),next);
});

test("shuffle prefers favorites and does not repeat on resume",()=>{
  const lib={...gallery,mode:"random" as const,themes:gallery.themes.map(t=>({...t,favorite:t.id==="clip"}))};
  const first=rotate(lib,"s1","morning","day");
  assert.equal(first.selected,"clip");
  assert.equal(rotate(first,"s1","morning","day"),first);
  assert.notEqual(rotate(first,"s2","morning","day").selected,"clip");
  assert.equal(rotate(lib,"","morning","day"),lib);
});

test("device-hour schedule respects manual choices until the next period",()=>{
  assert.deepEqual([0,5,6,11,12,17,18,23].map(periodAt),
    ["evening","evening","morning","morning","afternoon","afternoon","evening","evening"]);
  const dawn=rotate({...base,mode:"schedule"},"","morning","today-am");
  assert.equal(dawn.selected,"dusk");
  const manual=selectTheme(dawn,"forest");
  assert.equal(rotate(manual,"s","morning","today-am"),manual);
  assert.equal(rotate(manual,"s","evening","today-pm").selected,"lofi");
});
