"use client";

import { useEffect, useRef, useState } from "react";
import { AiRobotAvatar, useBotGaze, type RobotMood } from "@/components/ui/ai-robot-avatar";
import { isDrag, placeBot, type Point } from "@/lib/domain/gatebot-position";

const key = "focusgate:studio-bot";
function save(point: Point | null) {
  try {
    if (point) localStorage.setItem(key, JSON.stringify(point));
    else localStorage.removeItem(key);
  } catch { /* Device storage may be disabled. */ }
}

export function StudioGateBot({ vi, mood, onTasks }: {
  vi: boolean; mood: RobotMood; onTasks: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const gaze = useBotGaze(button);
  const [position, move] = useState<Point | null>(null);
  const [petted, pet] = useState(false);
  const preferred = useRef<Point | null>(null);
  const drag = useRef<{ id: number; from: Point; origin: Point } | null>(null);
  const moved = useRef(false);

  function place(point: Point | null) {
    const bot = button.current;
    const stage = bot?.closest("dialog");
    if (!bot || !stage || !point) return null;
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft ?? 0, top = viewport?.offsetTop ?? 0;
    const area = {
      left: left + 12, top: top + 12,
      right: left + (viewport?.width ?? innerWidth) - 12,
      bottom: top + (viewport?.height ?? innerHeight) - 24,
    };
    const boxes = Array.from(stage.querySelectorAll(
      ":scope > header, :scope > aside, :scope > footer, :scope > button, :scope > div:not([hidden]), nav, [role=timer], .gb-break",
    )).map(el => el.getBoundingClientRect()).filter(r =>
      r.width && r.height && !(r.width >= stage.clientWidth && r.height >= stage.clientHeight)
    );
    return placeBot(point, area, bot.offsetWidth, bot.offsetHeight, boxes);
  }

  useEffect(() => {
    if (!petted) return;
    const timer = setTimeout(() => pet(false), 650);
    return () => clearTimeout(timer);
  }, [petted]);

  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(key) || "null");
      if (Number.isFinite(p?.x) && Number.isFinite(p?.y)) preferred.current = p;
    } catch { /* Use the header. */ }
    const stage = button.current?.closest("dialog");
    const reflow = () => {
      if (!drag.current) move(place(preferred.current));
    };
    reflow();
    const observer = new ResizeObserver(reflow);
    if (stage) {
      for (const el of stage.children) observer.observe(el);
      stage.addEventListener("scroll", reflow);
    }
    window.addEventListener("resize", reflow);
    window.visualViewport?.addEventListener("resize", reflow);
    return () => {
      observer.disconnect();
      stage?.removeEventListener("scroll", reflow);
      window.removeEventListener("resize", reflow);
      window.visualViewport?.removeEventListener("resize", reflow);
    };
  }, []);

  function commit(p: Point | null) {
    preferred.current = p;
    save(p);
    move(place(p));
  }
  const label = vi
    ? "GateBot · Mở hoặc đóng công việc. Kéo hoặc dùng phím mũi tên để di chuyển, Home để về góc."
    : "GateBot · Toggle tasks. Drag or use arrows to move, Home to dock.";
  return (
    <span className="inline-flex size-11 shrink-0">
      <button type="button" ref={button} title={label} aria-label={label}
        className="touch-none select-none"
        style={position ? { position: "fixed", left: position.x, top: position.y, zIndex: 1 } : undefined}
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0) return;
          const r = e.currentTarget.getBoundingClientRect();
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { id: e.pointerId, from: { x: e.clientX, y: e.clientY }, origin: { x: r.left, y: r.top } };
          moved.current = false;
        }}
        onPointerMove={e => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          const dx = e.clientX - d.from.x, dy = e.clientY - d.from.y;
          moved.current ||= isDrag(dx, dy);
          if (moved.current) move({ x: d.origin.x + dx, y: d.origin.y + dy });
        }}
        onPointerUp={e => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          drag.current = null;
          if (moved.current) commit(place({ x: d.origin.x + e.clientX - d.from.x, y: d.origin.y + e.clientY - d.from.y }));
        }}
        onPointerCancel={() => { drag.current = null; move(place(preferred.current)); }}
        onKeyDown={e => {
          const delta: Record<string, [number, number]> = { ArrowUp: [0,-48], ArrowDown: [0,48], ArrowLeft: [-48,0], ArrowRight: [48,0] };
          if (e.key === "Home") { e.preventDefault(); commit(null); return; }
          const step = delta[e.key];
          if (!step) return;
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          commit(place({ x: r.left + step[0], y: r.top + step[1] }));
        }}
        onClick={e => {
          if (e.detail && moved.current) return;
          pet(true);
          onTasks();
        }}>
        <AiRobotAvatar size={42} mood={mood} petted={petted} eyeOffset={gaze}/>
      </button>
    </span>
  );
}
