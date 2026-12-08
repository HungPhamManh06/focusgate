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
uniform vec4 uTrails[10]; // xy = ndc pos, zw = ndc velocity * strength
uniform float uGateUnlocked;

varying vec4 vRand;
varying float vDepth;
varying float vEnergy;

// Smooth 3D organic twist & curl displacement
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

  // Start on the sculpted hollow FocusGate portal ring
  vec3 pos = aBasePos;

  // Gentle breathing & organic curl flow along the ring
  float t = uTime * 0.55;
  pos += curlWave(pos * 0.9 + aRand.x * 0.35, t) * (0.045 + 0.035 * aRand.y);

  // Subtle slow sculptural rotation + cursor gaze parallax
  float ry = 0.45 + uTime * 0.085 - uGaze.x * 0.36;
  float rx = -0.34 + uGaze.y * 0.28 + sin(uTime * 0.22) * 0.06;
  pos.xz = rot2(ry) * pos.xz;
  pos.yz = rot2(rx) * pos.yz;

  // Slightly offset right-of-center to balance the sidebar on desktop
  vec3 worldPos = pos + vec3(0.18, 0.02, 0.0);

  // Perspective projection
  float camZ = 4.4;
  vec3 viewPos = worldPos - vec3(uGaze.x * 0.28, -uGaze.y * 0.22, camZ);
  float dist = max(0.8, -viewPos.z);
  float fovScale = 1.65;
  vec2 ndc = vec2(
    (viewPos.x * fovScale) / (dist * uAspect),
    (viewPos.y * fovScale) / dist
  );

  // Interactive cursor fluid wake: swirl & push particles along cursor velocity
  float energy = 0.0;
  vec2 flow = vec2(0.0);
  for (int i = 0; i < 10; i++) {
    vec4 tr = uTrails[i];
    vec2 diff = ndc - tr.xy;
    diff.x *= uAspect;
    float d2 = dot(diff, diff);
    float radius = 0.095 + 0.045 * aRand.z;
    float influence = exp(-d2 / radius);
    // Combine directional velocity push + tangential vortex swirl
    vec2 tangent = vec2(-diff.y, diff.x);
    float spd = length(tr.zw);
    flow += (tr.zw * 1.45 + tangent * spd * 1.35) * influence;
    energy += influence * min(1.0, spd * 6.5);
  }

  ndc.x += flow.x / uAspect;
  ndc.y += flow.y;

  // Sparse sparkling outliers drift slightly outward
  float sparkBoost = mix(1.0, 1.38, pow(aRand.y, 40.0));
  vDepth = clamp((dist - 2.6) / 3.2, 0.0, 1.0);
  vEnergy = clamp(energy, 0.0, 1.5);

  gl_Position = vec4(ndc, clamp((dist - 1.0) / 10.0, -0.99, 0.99), 1.0);
  float baseSize = mix(1.35, 3.15, aRand.z) * sparkBoost;
  gl_PointSize = clamp((baseSize * uDpr * (3.9 / dist)) + vEnergy * 2.2 * uDpr, 1.0, 9.0 * uDpr);
}
`;

const FRAGMENT_SHADER = `
precision mediump float;

uniform float uTime;
uniform float uGateUnlocked;

varying vec4 vRand;
varying float vDepth;
varying float vEnergy;

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float r2 = dot(uv, uv);
  if (r2 > 0.25) discard;

  // Soft spherical matcap-like falloff
  float soft = pow(max(0.0, 1.0 - r2 * 4.0), 1.65);

  // Silver-white core with sparse lavender (#aa88ff) and aqua-mint (#2dd4bf) sparks
  vec3 silver = vec3(0.78, 0.82, 0.88) * mix(0.35, 1.0, vRand.x);
  vec3 lavender = vec3(0.67, 0.53, 1.0);
  vec3 aqua = vec3(0.18, 0.83, 0.75);
  vec3 emerald = vec3(0.35, 0.92, 0.65);

  float isLavender = smoothstep(0.86, 0.97, vRand.w);
  float isAqua = smoothstep(0.76, 0.90, vRand.z) * (1.0 - isLavender);

  vec3 accentMix = mix(aqua, emerald, uGateUnlocked * 0.55);
  vec3 col = mix(silver, lavender, isLavender * 0.9);
  col = mix(col, accentMix, isAqua * 0.85);

  // Cursor turbulence illuminates particles in aqua-lavender
  col = mix(col, mix(accentMix, lavender, 0.35), clamp(vEnergy * 0.65, 0.0, 0.85));

  // Gentle twinkle
  float sparkle = 0.65 + 0.35 * sin(uTime * 3.2 + vRand.y * 24.0);
  float alpha = soft * sparkle * mix(0.88, 0.32, vDepth) * (0.72 + vEnergy * 0.45);

  gl_FragColor = vec4(col * (0.95 + vEnergy * 0.35), clamp(alpha, 0.0, 0.95));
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
 * Interactive 3D WebGL FocusGate Portal Particle Cloud.
 *
 * Mounts only when the user selects the VisionOS Smoked Glass (`smarthome`)
 * theme preset. Particles form a sculpted, hollow twisted ring behind the
 * translucent glass UI and swirl in response to cursor movement.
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

    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });
    if (!gl) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }

    const isMobile = window.innerWidth < 768;
    const count = isMobile ? 6000 : 20000;

    // Generate sculpted hollow twisted FocusGate portal ring (inspired by AXON)
    const positions = new Float32Array(count * 3);
    const randoms = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const u = Math.random() * Math.PI * 2;
      const v = Math.random() * Math.PI * 2;

      // Sculpted organic lobe variation around the hollow ring
      const majorR = 1.08 + 0.16 * Math.sin(u * 2.0 + 0.5) + 0.08 * Math.cos(u * 3.0);
      const minorR = (0.34 + 0.12 * Math.sin(u * 3.0 + v)) * (0.72 + 0.28 * Math.sqrt(Math.random()));
      const twist = v + u * 1.5;

      let x = (majorR + minorR * Math.cos(twist)) * Math.cos(u);
      let y = (majorR + minorR * Math.cos(twist)) * Math.sin(u) * 1.08;
      let z = minorR * Math.sin(twist) * 1.35 + 0.18 * Math.sin(u * 2.0);

      // Slight organic asymmetry & surface scatter
      const scatter = (Math.random() - 0.5) * 0.045;
      x += scatter;
      y += scatter;
      z += scatter;

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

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
    const uTrails = gl.getUniformLocation(program, "uTrails");
    const uGateUnlocked = gl.getUniformLocation(program, "uGateUnlocked");

    const TRAIL_COUNT = 10;
    const trails = new Float32Array(TRAIL_COUNT * 4);
    let trailIdx = 0;

    let targetGazeX = 0;
    let targetGazeY = 0;
    let gazeX = 0;
    let gazeY = 0;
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

      if (hasLast) {
        const dx = Math.max(-0.18, Math.min(0.18, ndcX - lastNdcX));
        const dy = Math.max(-0.18, Math.min(0.18, ndcY - lastNdcY));
        if (dx * dx + dy * dy > 0.000004) {
          trails[trailIdx * 4] = ndcX;
          trails[trailIdx * 4 + 1] = ndcY;
          trails[trailIdx * 4 + 2] = dx * 2.2;
          trails[trailIdx * 4 + 3] = dy * 2.2;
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
    const reducedMotion =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.getAttribute("data-motion") === "reduced";

    const renderFrame = (now: number) => {
      if (!document.hidden) {
        const elapsed = (now - start) * 0.001;
        gazeX += (targetGazeX - gazeX) * 0.05;
        gazeY += (targetGazeY - gazeY) * 0.05;

        // Smoothly heal/decay cursor fluid trails back to rest (~1.5s)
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
      gl.deleteShader(vs);
      gl.deleteShader(fs);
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
