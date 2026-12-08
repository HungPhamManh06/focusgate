"use client";

import { useEffect, useRef, useState } from "react";

const VERTEX_SHADER = `
precision highp float;

attribute vec3 aBasePos;
attribute vec4 aRand;

uniform float uTime;
uniform float uDpr;
uniform float uAspect;
uniform vec2 uGaze;
uniform vec2 uMouse;
uniform float uMouseActive;
uniform vec4 uTrails[12]; // xy = ndc pos, zw = ndc velocity * strength
uniform float uGateUnlocked;

varying vec4 vRand;
varying float vDepth;
varying float vEnergy;

vec3 curlWave(vec3 p, float t) {
  float x = sin(p.y * 2.4 + t * 0.7) * cos(p.z * 2.1 - t * 0.5);
  float y = sin(p.z * 2.3 - t * 0.6) * cos(p.x * 2.2 + t * 0.4);
  float z = sin(p.x * 2.5 + t * 0.5) * cos(p.y * 2.0 - t * 0.65);
  return vec3(x, y, z);
}

mat2 rot2(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

void main() {
  vRand = aRand;

  vec3 pos = aBasePos;

  // Gentle organic curl drift along the FocusGate portal ring
  float t = uTime * 0.6;
  pos += curlWave(pos * 0.95 + aRand.x * 0.35, t) * (0.048 + 0.036 * aRand.y);

  // Sculptural rotation + smooth cursor gaze parallax
  float ry = 0.42 + uTime * 0.09 - uGaze.x * 0.42;
  float rx = -0.30 + uGaze.y * 0.32 + sin(uTime * 0.24) * 0.06;
  pos.xz = rot2(ry) * pos.xz;
  pos.yz = rot2(rx) * pos.yz;

  // Offset slightly right-of-center to balance the desktop sidebar
  vec3 worldPos = pos + vec3(0.16, 0.02, 0.0);

  // Perspective projection
  float camZ = 4.1;
  vec3 viewPos = worldPos - vec3(uGaze.x * 0.32, -uGaze.y * 0.24, camZ);
  float dist = max(0.8, -viewPos.z);
  float fovScale = 1.75;
  vec2 ndc = vec2(
    (viewPos.x * fovScale) / (dist * uAspect),
    (viewPos.y * fovScale) / dist
  );

  // 1) Live cursor magnetic vortex field (reacts immediately even on slow motion)
  float energy = 0.0;
  vec2 flow = vec2(0.0);
  if (uMouseActive > 0.01) {
    vec2 mDiff = ndc - uMouse;
    mDiff.x *= uAspect;
    float md2 = dot(mDiff, mDiff);
    float mInf = exp(-md2 / (0.075 + 0.04 * aRand.z)) * uMouseActive;
    vec2 mDir = normalize(mDiff + vec2(0.0001));
    vec2 mTan = vec2(-mDir.y, mDir.x);
    flow += (mDir * 0.12 + mTan * 0.14) * mInf;
    energy += mInf * 0.75;
  }

  // 2) Fluid wake trails (dramatic swirl & drift that heals back over ~1.5s)
  for (int i = 0; i < 12; i++) {
    vec4 tr = uTrails[i];
    float spd = length(tr.zw);
    if (spd > 0.0005) {
      vec2 diff = ndc - tr.xy;
      diff.x *= uAspect;
      float d2 = dot(diff, diff);
      float radius = 0.11 + 0.05 * aRand.z;
      float influence = exp(-d2 / radius);
      vec2 tangent = vec2(-diff.y, diff.x);
      flow += (tr.zw * 2.8 + tangent * spd * 2.6) * influence;
      energy += influence * min(1.3, spd * 11.0);
    }
  }

  ndc.x += flow.x / uAspect;
  ndc.y += flow.y;

  float sparkBoost = mix(1.0, 1.45, pow(aRand.y, 32.0));
  vDepth = clamp((dist - 2.3) / 3.2, 0.0, 1.0);
  vEnergy = clamp(energy, 0.0, 1.6);

  gl_Position = vec4(ndc, clamp((dist - 1.0) / 10.0, -0.99, 0.99), 1.0);
  float baseSize = mix(1.6, 3.6, aRand.z) * sparkBoost;
  gl_PointSize = clamp((baseSize * uDpr * (4.1 / dist)) + vEnergy * 2.8 * uDpr, 1.2, 11.0 * uDpr);
}
`;

// IMPORTANT: Precision MUST match VERTEX_SHADER (`highp`) for shared uniforms
// (`uTime`, `uGateUnlocked`) in WebGL 1.0 / GLSL ES 1.00 (ANGLE on Windows).
const FRAGMENT_SHADER = `
precision highp float;

uniform float uTime;
uniform float uGateUnlocked;

varying vec4 vRand;
varying float vDepth;
varying float vEnergy;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float r2 = dot(uv, uv);
  if (r2 > 0.25) discard;

  float soft = pow(max(0.0, 1.0 - r2 * 4.0), 1.5);

  vec3 silver = vec3(0.84, 0.87, 0.94) * mix(0.45, 1.0, vRand.x);
  vec3 lavender = vec3(0.67, 0.53, 1.0);
  vec3 aqua = vec3(0.18, 0.85, 0.76);
  vec3 emerald = vec3(0.38, 0.94, 0.66);

  float isLavender = smoothstep(0.83, 0.96, vRand.w);
  float isAqua = smoothstep(0.72, 0.88, vRand.z) * (1.0 - isLavender);

  vec3 accentMix = mix(aqua, emerald, uGateUnlocked * 0.55);
  vec3 col = mix(silver, lavender, isLavender * 0.92);
  col = mix(col, accentMix, isAqua * 0.88);

  // Cursor turbulence illuminates particles vividly in aqua-lavender
  col = mix(col, mix(accentMix, lavender, 0.4), clamp(vEnergy * 0.72, 0.0, 0.92));

  float sparkle = 0.68 + 0.32 * sin(uTime * 3.4 + vRand.y * 24.0);
  float alpha = soft * sparkle * mix(0.95, 0.36, vDepth) * (0.78 + vEnergy * 0.45);

  gl_FragColor = vec4(col * (1.0 + vEnergy * 0.45), clamp(alpha, 0.0, 1.0));
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * Interactive 3D FocusGate Portal Particle Cloud.
 *
 * Mounts whenever the user selects the VisionOS Smoked Glass (`smarthome`)
 * theme preset. Uses WebGL (with matching highp precision for Windows ANGLE)
 * and automatically falls back to Canvas 2D if WebGL is unavailable.
 */
export function VisionGateBackdrop({ gateUnlocked = false }: { gateUnlocked?: boolean }) {
  const [active, setActive] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gateUnlockedRef = useRef(gateUnlocked);
  gateUnlockedRef.current = gateUnlocked;

  useEffect(() => {
    const check = () => {
      const preset = document.documentElement.getAttribute("data-preset");
      setActive(preset === "smarthome");
    };
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-preset", "data-motion"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reducedMotion =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.getAttribute("data-motion") === "reduced";

    const isMobile = window.innerWidth < 768;

    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });

    let program: WebGLProgram | null = null;
    let vs: WebGLShader | null = null;
    let fs: WebGLShader | null = null;

    if (gl) {
      vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
      fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      if (vs && fs) {
        const linked = gl.createProgram();
        if (linked) {
          gl.attachShader(linked, vs);
          gl.attachShader(linked, fs);
          gl.linkProgram(linked);
          if (gl.getProgramParameter(linked, gl.LINK_STATUS)) {
            program = linked;
          } else {
            gl.deleteProgram(linked);
          }
        }
      }
    }

    // Shared pointer state (used by WebGL or 2D fallback)
    const TRAIL_COUNT = 12;
    const trails = new Float32Array(TRAIL_COUNT * 4);
    let trailIdx = 0;
    let targetGazeX = 0;
    let targetGazeY = 0;
    let gazeX = 0;
    let gazeY = 0;
    let mouseNdcX = 0;
    let mouseNdcY = 0;
    let mouseActive = 0;
    let lastNdcX = 0;
    let lastNdcY = 0;
    let hasLast = false;

    const pushPointer = (clientX: number, clientY: number) => {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const ndcX = (clientX / w) * 2 - 1;
      const ndcY = -((clientY / h) * 2 - 1);

      targetGazeX = ndcX;
      targetGazeY = ndcY;
      mouseNdcX = ndcX;
      mouseNdcY = ndcY;
      mouseActive = 1.0;

      if (hasLast) {
        const dx = Math.max(-0.22, Math.min(0.22, ndcX - lastNdcX));
        const dy = Math.max(-0.22, Math.min(0.22, ndcY - lastNdcY));
        if (dx * dx + dy * dy > 0.000001) {
          trails[trailIdx * 4] = ndcX;
          trails[trailIdx * 4 + 1] = ndcY;
          trails[trailIdx * 4 + 2] = dx * 2.6;
          trails[trailIdx * 4 + 3] = dy * 2.6;
          trailIdx = (trailIdx + 1) % TRAIL_COUNT;
        }
      }
      lastNdcX = ndcX;
      lastNdcY = ndcY;
      hasLast = true;
    };

    const onPointerMove = (e: PointerEvent) => pushPointer(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (t) pushPointer(t.clientX, t.clientY);
    };

    // --- Path A: WebGL GPU Renderer (24,000 desktop / 7,000 mobile particles) ---
    if (gl && program) {
      const count = isMobile ? 7000 : 24000;
      const positions = new Float32Array(count * 3);
      const randoms = new Float32Array(count * 4);

      for (let i = 0; i < count; i++) {
        const u = Math.random() * Math.PI * 2;
        const v = Math.random() * Math.PI * 2;

        const majorR = 1.12 + 0.17 * Math.sin(u * 2.0 + 0.5) + 0.09 * Math.cos(u * 3.0);
        const minorR = (0.36 + 0.13 * Math.sin(u * 3.0 + v)) * (0.7 + 0.3 * Math.sqrt(Math.random()));
        const twist = v + u * 1.5;

        const scatter = (Math.random() - 0.5) * 0.045;
        positions[i * 3] = (majorR + minorR * Math.cos(twist)) * Math.cos(u) + scatter;
        positions[i * 3 + 1] = (majorR + minorR * Math.cos(twist)) * Math.sin(u) * 1.08 + scatter;
        positions[i * 3 + 2] = minorR * Math.sin(twist) * 1.35 + 0.18 * Math.sin(u * 2.0) + scatter;

        randoms[i * 4] = Math.random();
        randoms[i * 4 + 1] = Math.random();
        randoms[i * 4 + 2] = Math.random();
        randoms[i * 4 + 3] = Math.random();
      }

      const posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);

      const randBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, randBuf);
      gl.bufferData(gl.ARRAY_BUFFER, randoms, gl.STATIC_DRAW);

      const aBasePos = gl.getAttribLocation(program, "aBasePos");
      const aRand = gl.getAttribLocation(program, "aRand");
      const uTime = gl.getUniformLocation(program, "uTime");
      const uDpr = gl.getUniformLocation(program, "uDpr");
      const uAspect = gl.getUniformLocation(program, "uAspect");
      const uGaze = gl.getUniformLocation(program, "uGaze");
      const uMouse = gl.getUniformLocation(program, "uMouse");
      const uMouseActive = gl.getUniformLocation(program, "uMouseActive");
      const uTrails = gl.getUniformLocation(program, "uTrails");
      const uGateUnlocked = gl.getUniformLocation(program, "uGateUnlocked");

      let dpr = Math.min(window.devicePixelRatio || 1, 2);
      const resize = () => {
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(window.innerWidth * dpr);
        canvas.height = Math.floor(window.innerHeight * dpr);
        gl.viewport(0, 0, canvas.width, canvas.height);
      };
      resize();

      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("touchmove", onTouchMove, { passive: true });
      window.addEventListener("resize", resize);

      gl.useProgram(program);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.disable(gl.DEPTH_TEST);

      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.enableVertexAttribArray(aBasePos);
      gl.vertexAttribPointer(aBasePos, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, randBuf);
      gl.enableVertexAttribArray(aRand);
      gl.vertexAttribPointer(aRand, 4, gl.FLOAT, false, 0, 0);

      let rafId = 0;
      const start = performance.now();

      const renderFrame = (now: number) => {
        if (!document.hidden) {
          const elapsed = (now - start) * 0.001;
          gazeX += (targetGazeX - gazeX) * 0.06;
          gazeY += (targetGazeY - gazeY) * 0.06;
          mouseActive *= 0.982;

          for (let i = 0; i < TRAIL_COUNT; i++) {
            trails[i * 4 + 2] = (trails[i * 4 + 2] ?? 0) * 0.945;
            trails[i * 4 + 3] = (trails[i * 4 + 3] ?? 0) * 0.945;
          }

          gl.clearColor(0.016, 0.02, 0.028, 1.0);
          gl.clear(gl.COLOR_BUFFER_BIT);

          gl.uniform1f(uTime, reducedMotion ? 1.2 : elapsed);
          gl.uniform1f(uDpr, dpr);
          gl.uniform1f(uAspect, Math.max(0.5, canvas.width / Math.max(1, canvas.height)));
          gl.uniform2f(uGaze, gazeX, gazeY);
          gl.uniform2f(uMouse, mouseNdcX, mouseNdcY);
          gl.uniform1f(uMouseActive, mouseActive);
          gl.uniform4fv(uTrails, trails);
          gl.uniform1f(uGateUnlocked, gateUnlockedRef.current ? 1.0 : 0.0);

          gl.drawArrays(gl.POINTS, 0, count);
        }

        if (!reducedMotion) {
          rafId = window.requestAnimationFrame(renderFrame);
        }
      };

      rafId = window.requestAnimationFrame(renderFrame);

      return () => {
        window.cancelAnimationFrame(rafId);
        window.removeEventListener("pointermove", onPointerMove);
        window.removeEventListener("touchmove", onTouchMove);
        window.removeEventListener("resize", resize);
        gl.deleteBuffer(posBuf);
        gl.deleteBuffer(randBuf);
        gl.deleteProgram(program);
        if (vs) gl.deleteShader(vs);
        if (fs) gl.deleteShader(fs);
      };
    }

    // --- Path B: Automatic Canvas 2D Fallback (if WebGL is unavailable) ---
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const fallbackCount = isMobile ? 450 : 1100;
    const pts = Array.from({ length: fallbackCount }, () => {
      const u = Math.random() * Math.PI * 2;
      const v = Math.random() * Math.PI * 2;
      const majorR = 1.1 + 0.16 * Math.sin(u * 2 + 0.5);
      const minorR = 0.34 * (0.7 + 0.3 * Math.sqrt(Math.random()));
      const twist = v + u * 1.5;
      const roll = Math.random();
      return {
        x: (majorR + minorR * Math.cos(twist)) * Math.cos(u),
        y: (majorR + minorR * Math.cos(twist)) * Math.sin(u) * 1.08,
        z: minorR * Math.sin(twist) * 1.3,
        size: 1.1 + Math.random() * 1.8,
        phase: Math.random() * 6.28,
        color: roll > 0.85 ? "#aa88ff" : roll > 0.7 ? "#2dd4bf" : "#dde3ee",
      };
    });

    const resize2d = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize2d();

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("resize", resize2d);

    let raf2d = 0;
    const start2d = performance.now();

    const render2d = (now: number) => {
      if (!document.hidden) {
        const elapsed = reducedMotion ? 1.2 : (now - start2d) * 0.001;
        gazeX += (targetGazeX - gazeX) * 0.06;
        gazeY += (targetGazeY - gazeY) * 0.06;
        mouseActive *= 0.97;

        const w = window.innerWidth;
        const h = window.innerHeight;
        ctx.fillStyle = "#040507";
        ctx.fillRect(0, 0, w, h);

        const cx = w * 0.54;
        const cy = h * 0.5;
        const sc = Math.min(w, h) * 0.34;
        const rotY = 0.42 + elapsed * 0.1 - gazeX * 0.4;
        const rotX = -0.3 + gazeY * 0.3;
        const cosY = Math.cos(rotY);
        const sinY = Math.sin(rotY);
        const cosX = Math.cos(rotX);
        const sinX = Math.sin(rotX);

        const mx = (mouseNdcX * 0.5 + 0.5) * w;
        const my = (-mouseNdcY * 0.5 + 0.5) * h;

        for (const p of pts) {
          const x1 = p.x * cosY - p.z * sinY;
          const z1 = p.x * sinY + p.z * cosY;
          const y2 = p.y * cosX - z1 * sinX;
          const z2 = p.y * sinX + z1 * cosX;
          const dist = Math.max(1.2, 4.0 - z2);
          const persp = 3.5 / dist;
          let sx = cx + x1 * sc * persp;
          let sy = cy + y2 * sc * persp;

          if (mouseActive > 0.02) {
            const dx = sx - mx;
            const dy = sy - my;
            const d2 = (dx * dx + dy * dy) / (Math.min(w, h) * Math.min(w, h) * 0.045);
            const inf = Math.exp(-d2) * mouseActive;
            sx += (dx * 0.22 - dy * 0.26) * inf;
            sy += (dy * 0.22 + dx * 0.26) * inf;
          }

          ctx.globalAlpha = Math.min(0.95, 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(elapsed * 3 + p.phase)));
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(sx, sy, p.size * persp * 0.85, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      if (!reducedMotion) {
        raf2d = window.requestAnimationFrame(render2d);
      }
    };

    raf2d = window.requestAnimationFrame(render2d);

    return () => {
      window.cancelAnimationFrame(raf2d);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("resize", resize2d);
    };
  }, [active]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
}
