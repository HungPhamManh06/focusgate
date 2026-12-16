"use client";

import { InteractiveGateBuddy, type RobotMood } from "@/components/ui/ai-robot-avatar";

interface GateBuddyRoomDioramaProps {
  activeDecorIds: string[];
  buddyMood: RobotMood;
  buddyStageLevel: number;
  isVi: boolean;
  onBuddyInteract?: () => void;
}

export function GateBuddyRoomDiorama({
  activeDecorIds,
  buddyMood,
  buddyStageLevel,
  isVi,
  onBuddyInteract,
}: GateBuddyRoomDioramaProps) {
  const hasBonsai = activeDecorIds.includes("bonsai");
  const hasMatcha = activeDecorIds.includes("matcha");
  const hasNeon = activeDecorIds.includes("neon");
  const hasRain = activeDecorIds.includes("rain");
  const hasCat = activeDecorIds.includes("cat");
  const hasDualScreen = activeDecorIds.includes("dualscreen");
  const hasTrophy = activeDecorIds.includes("trophy");
  const hasGalaxy = activeDecorIds.includes("galaxy");

  return (
    <div className="relative w-full overflow-hidden rounded-2xl border border-line/80 bg-[#12101c] shadow-inner select-none">
      <style>{`
        @keyframes fgRainFall {
          0% { transform: translate(0px, -18px); opacity: 0; }
          20% { opacity: 0.75; }
          100% { transform: translate(-14px, 118px); opacity: 0; }
        }
        @keyframes fgSteamRise {
          0% { transform: translateY(0px) scale(0.85); opacity: 0; }
          35% { opacity: 0.65; }
          100% { transform: translateY(-22px) scale(1.25); opacity: 0; }
        }
        @keyframes fgStarTwinkle {
          0%, 100% { opacity: 0.25; transform: scale(0.85); }
          50% { opacity: 1; transform: scale(1.25); }
        }
        @keyframes fgCatBreathe {
          0%, 100% { transform: scaleY(1); }
          50% { transform: scaleY(1.045); }
        }
        @keyframes fgZzzFloat {
          0% { transform: translate(0px, 0px) scale(0.8); opacity: 0; }
          40% { opacity: 0.9; }
          100% { transform: translate(10px, -18px) scale(1.1); opacity: 0; }
        }
        @keyframes fgNeonFlicker {
          0%, 94%, 100% { opacity: 1; }
          96% { opacity: 0.78; }
          98% { opacity: 0.96; }
        }
      `}</style>

      {/* Full 2.5D Illustrated Cozy Study Room */}
      <svg
        viewBox="0 0 920 330"
        className="block h-[230px] w-full sm:h-[285px] md:h-[310px]"
        preserveAspectRatio="xMidYMid slice"
        role="img"
        aria-label={isVi ? "Phòng học 2.5D của GateBuddy" : "GateBuddy 2.5D Cozy Study Room"}
      >
        <defs>
          {/* Wall & Floor Gradients */}
          <linearGradient id="fgWallGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={hasGalaxy ? "#16132b" : "#1d1a2b"} />
            <stop offset="100%" stopColor={hasNeon ? "#261838" : "#252035"} />
          </linearGradient>
          <linearGradient id="fgFloorGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3b2820" />
            <stop offset="50%" stopColor="#2c1d17" />
            <stop offset="100%" stopColor="#1e130f" />
          </linearGradient>
          <linearGradient id="fgDeskTop" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#6b4733" />
            <stop offset="50%" stopColor="#7c533c" />
            <stop offset="100%" stopColor="#5c3c2a" />
          </linearGradient>
          <linearGradient id="fgSkyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={hasGalaxy ? "#090420" : hasRain ? "#142138" : "#182442"} />
            <stop offset="55%" stopColor={hasGalaxy ? "#271458" : hasRain ? "#213858" : "#2a3b64"} />
            <stop offset="100%" stopColor={hasGalaxy ? "#4c1d95" : hasRain ? "#2c4969" : "#4a5178"} />
          </linearGradient>
          <radialGradient id="fgNeonWash" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#c084fc" stopOpacity="0.42" />
            <stop offset="55%" stopColor="#9333ea" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#9333ea" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="fgScreenGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="fgTrophyGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fde047" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="fgWindowBeam" x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0%" stopColor={hasRain ? "#7dd3fc" : hasGalaxy ? "#c084fc" : "#fef3c7"} stopOpacity="0.16" />
            <stop offset="100%" stopColor={hasRain ? "#38bdf8" : "#fde68a"} stopOpacity="0" />
          </linearGradient>
          <clipPath id="fgWindowClip">
            <rect x="64" y="34" width="236" height="146" rx="10" />
          </clipPath>
          <filter id="fgSoftGlow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* 1. Back Wall & Architectural Trim */}
        <rect x="0" y="0" width="920" height="232" fill="url(#fgWallGrad)" />
        {/* Subtle vertical wallpaper ribs */}
        {[90, 180, 270, 360, 450, 540, 630, 720, 810].map((x) => (
          <line key={x} x1={x} y1="0" x2={x} y2="232" stroke="#ffffff" strokeOpacity="0.025" strokeWidth="1" />
        ))}
        {/* Lower wall wainscoting & trim */}
        <rect x="0" y="188" width="920" height="44" fill="#181424" fillOpacity="0.55" />
        <rect x="0" y="186" width="920" height="4" fill="#3b3152" fillOpacity="0.7" />
        <rect x="0" y="226" width="920" height="8" fill="#140f1c" />

        {/* Ceiling Galaxy Skylight (when Galaxy is active) */}
        {hasGalaxy ? (
          <g>
            <ellipse cx="470" cy="14" rx="260" ry="38" fill="#7c3aed" fillOpacity="0.22" />
            <ellipse cx="520" cy="10" rx="180" ry="22" fill="#38bdf8" fillOpacity="0.18" />
            {[
              { x: 350, y: 18, r: 1.8, d: "0s" },
              { x: 410, y: 11, r: 2.2, d: "0.6s" },
              { x: 475, y: 22, r: 1.5, d: "1.2s" },
              { x: 540, y: 14, r: 2.4, d: "0.3s" },
              { x: 615, y: 20, r: 1.7, d: "0.9s" },
              { x: 685, y: 12, r: 1.4, d: "1.5s" },
            ].map((s, idx) => (
              <circle
                key={idx}
                cx={s.x}
                cy={s.y}
                r={s.r}
                fill="#f8fafc"
                style={{
                  transformOrigin: `${s.x}px ${s.y}px`,
                  animation: `fgStarTwinkle 2.8s ease-in-out ${s.d} infinite`,
                }}
              />
            ))}
          </g>
        ) : null}

        {/* 2. Wooden Plank Floor */}
        <rect x="0" y="232" width="920" height="98" fill="url(#fgFloorGrad)" />
        {/* Perspective plank seams */}
        {[250, 270, 294, 318].map((y) => (
          <line key={y} x1="0" y1={y} x2="920" y2={y} stroke="#0f0907" strokeOpacity="0.45" strokeWidth="1.2" />
        ))}
        {[120, 260, 410, 580, 740, 860].map((x, idx) => (
          <line
            key={x}
            x1={x}
            y1="232"
            x2={x + (idx - 2.5) * 42}
            y2="330"
            stroke="#0f0907"
            strokeOpacity="0.32"
            strokeWidth="1"
          />
        ))}

        {/* 3. Panoramic Study Window (Left Wall) */}
        <g>
          {/* Outer wooden window casing */}
          <rect x="56" y="26" width="252" height="162" rx="14" fill="#3a271f" stroke="#5b3e31" strokeWidth="2.5" />
          {/* Sky inside window */}
          <g clipPath="url(#fgWindowClip)">
            <rect x="64" y="34" width="236" height="146" fill="url(#fgSkyGrad)" />

            {/* Galaxy Nebula inside Window */}
            {hasGalaxy ? (
              <g>
                <ellipse cx="170" cy="88" rx="115" ry="42" transform="rotate(-18 170 88)" fill="#a855f7" fillOpacity="0.34" />
                <ellipse cx="195" cy="96" rx="85" ry="26" transform="rotate(-18 195 96)" fill="#38bdf8" fillOpacity="0.28" />
                <line x1="255" y1="48" x2="215" y2="70" stroke="#fef08a" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.85" />
                {[
                  { x: 92, y: 52, r: 1.6, d: "0.2s" },
                  { x: 130, y: 74, r: 2.1, d: "0.8s" },
                  { x: 165, y: 48, r: 1.4, d: "1.4s" },
                  { x: 205, y: 66, r: 2.0, d: "0.5s" },
                  { x: 245, y: 84, r: 1.6, d: "1.1s" },
                  { x: 274, y: 54, r: 2.2, d: "0.3s" },
                  { x: 112, y: 112, r: 1.4, d: "1.7s" },
                  { x: 222, y: 110, r: 1.5, d: "0.9s" },
                ].map((st, idx) => (
                  <circle
                    key={idx}
                    cx={st.x}
                    cy={st.y}
                    r={st.r}
                    fill="#ffffff"
                    style={{
                      transformOrigin: `${st.x}px ${st.y}px`,
                      animation: `fgStarTwinkle 2.5s ease-in-out ${st.d} infinite`,
                    }}
                  />
                ))}
              </g>
            ) : (
              /* Calm Crescent Moon & soft stars */
              <g>
                <circle cx="242" cy="68" r="15" fill="#fef3c7" fillOpacity="0.92" />
                <circle cx="249" cy="63" r="13" fill={hasRain ? "#1b2d4a" : "#203055"} />
                <circle cx="110" cy="60" r="1.4" fill="#ffffff" fillOpacity="0.65" />
                <circle cx="156" cy="50" r="1.2" fill="#ffffff" fillOpacity="0.5" />
                <circle cx="192" cy="76" r="1.5" fill="#ffffff" fillOpacity="0.55" />
              </g>
            )}

            {/* Distant mountain ridge & trees */}
            <path d="M 64 152 Q 124 122 184 144 T 300 136 L 300 180 L 64 180 Z" fill="#13192b" fillOpacity="0.88" />
            <path d="M 64 166 Q 140 144 220 162 T 300 156 L 300 180 L 64 180 Z" fill="#0d1120" />

            {/* Animated Rain Streaks (when Rain is active) */}
            {hasRain ? (
              <g>
                {[82, 108, 134, 160, 186, 212, 238, 264, 286, 95, 148, 200, 252].map((rx, idx) => (
                  <line
                    key={rx}
                    x1={rx}
                    y1={36 + (idx % 3) * 18}
                    x2={rx - 6}
                    y2={54 + (idx % 3) * 18}
                    stroke="#bae6fd"
                    strokeWidth={idx % 2 === 0 ? "1.6" : "1.1"}
                    strokeLinecap="round"
                    style={{
                      animation: `fgRainFall ${0.95 + (idx % 4) * 0.22}s linear ${(idx % 5) * 0.18}s infinite`,
                    }}
                  />
                ))}
                {/* Glass rain condensation tint */}
                <rect x="64" y="34" width="236" height="146" fill="#38bdf8" fillOpacity="0.07" />
              </g>
            ) : null}

            {/* Window panes dividers */}
            <line x1="182" y1="34" x2="182" y2="180" stroke="#3a271f" strokeWidth="5" />
            <line x1="64" y1="112" x2="300" y2="112" stroke="#3a271f" strokeWidth="4.5" />
            {/* Glass reflection sheen */}
            <polygon points="74,34 118,34 86,180 64,180" fill="#ffffff" fillOpacity="0.05" />
          </g>
          {/* Window sill */}
          <rect x="48" y="184" width="268" height="11" rx="4" fill="#5e4032" stroke="#7a5644" strokeWidth="1" />
        </g>

        {/* Soft volumetric window light beam on floor */}
        <polygon points="62,195 304,195 385,330 22,330" fill="url(#fgWindowBeam)" />

        {/* 4. Wall Shelf (Right Wall) + Crystal Trophy */}
        <g>
          <rect x="600" y="96" width="218" height="10" rx="3" fill="#5e4032" stroke="#7c5441" strokeWidth="1" />
          <rect x="620" y="106" width="8" height="14" rx="2" fill="#3a251c" />
          <rect x="790" y="106" width="8" height="14" rx="2" fill="#3a251c" />
          {/* Tiny decorative stacked books always on left of shelf */}
          <rect x="614" y="84" width="38" height="12" rx="2" fill="#475569" />
          <rect x="618" y="75" width="30" height="9" rx="2" fill="#64748b" />

          {/* Crystal Trophy (when Trophy is active) */}
          {hasTrophy ? (
            <g>
              <circle cx="755" cy="70" r="32" fill="url(#fgTrophyGlow)" />
              {/* Pedestal */}
              <rect x="741" y="88" width="28" height="8" rx="2" fill="#451a03" />
              <rect x="745" y="84" width="20" height="5" rx="1" fill="#d97706" />
              {/* Stem */}
              <rect x="752" y="74" width="6" height="10" fill="#fbbf24" />
              {/* Cup body */}
              <path d="M 741 52 L 769 52 L 764 72 Q 755 78 746 72 Z" fill="#fde047" stroke="#f59e0b" strokeWidth="1.5" />
              {/* Handles */}
              <path d="M 742 56 Q 733 58 736 67 Q 739 71 745 69" fill="none" stroke="#fbbf24" strokeWidth="2.5" />
              <path d="M 768 56 Q 777 58 774 67 Q 771 71 765 69" fill="none" stroke="#fbbf24" strokeWidth="2.5" />
              {/* Crystal star glint */}
              <path d="M 755 56 L 757 61 L 762 63 L 757 65 L 755 70 L 753 65 L 748 63 L 753 61 Z" fill="#ffffff" />
            </g>
          ) : null}
        </g>

        {/* 5. Violet Neon Lamp Sign (Wall center-right, when Neon is active) */}
        {hasNeon ? (
          <g style={{ animation: "fgNeonFlicker 6s ease-in-out infinite" }}>
            <circle cx="468" cy="84" r="96" fill="url(#fgNeonWash)" />
            <rect
              x="408"
              y="54"
              width="120"
              height="48"
              rx="14"
              fill="#190d29"
              fillOpacity="0.65"
              stroke="#c084fc"
              strokeWidth="2.6"
              filter="url(#fgSoftGlow)"
            />
            {/* Glowing lightning/focus emblem + FOCUS neon text */}
            <path
              d="M 432 67 L 424 79 L 431 79 L 427 90 L 439 76 L 432 76 Z"
              fill="#e879f9"
              filter="url(#fgSoftGlow)"
            />
            <text
              x="448"
              y="84"
              fill="#f5d0fe"
              fontSize="16"
              fontWeight="800"
              letterSpacing="2.4"
              fontFamily="monospace"
              filter="url(#fgSoftGlow)"
            >
              FOCUS
            </text>
          </g>
        ) : null}

        {/* 6. Cozy Study Desk (Right-Center) */}
        <g>
          {/* Desk floor shadow */}
          <ellipse cx="696" cy="274" rx="185" ry="16" fill="#090605" fillOpacity="0.58" />
          {/* Desk legs */}
          <rect x="536" y="198" width="12" height="74" rx="2" fill="#3a2319" />
          <rect x="844" y="198" width="12" height="74" rx="2" fill="#3a2319" />
          <rect x="548" y="210" width="296" height="10" fill="#2c1a12" />
          {/* Desk tabletop (3D beveled edge) */}
          <rect x="520" y="186" width="352" height="12" rx="4" fill="url(#fgDeskTop)" />
          <rect x="520" y="195" width="352" height="6" rx="2" fill="#462d20" />

          {/* Dual-Screen Coding Rig (Center of Desk, when dualscreen is active) */}
          {hasDualScreen ? (
            <g>
              {/* Soft cyan monitor glow */}
              <ellipse cx="695" cy="154" rx="95" ry="44" fill="url(#fgScreenGlow)" />
              {/* Monitor Stands */}
              <rect x="655" y="176" width="12" height="10" fill="#334155" />
              <rect x="644" y="184" width="34" height="3" rx="1.5" fill="#475569" />
              <rect x="726" y="176" width="12" height="10" fill="#334155" />
              <rect x="715" y="184" width="34" height="3" rx="1.5" fill="#475569" />

              {/* Left Screen: Dark-mode Code Editor */}
              <rect x="622" y="128" width="76" height="49" rx="5" fill="#0f172a" stroke="#64748b" strokeWidth="2" />
              <rect x="630" y="136" width="24" height="3" rx="1.5" fill="#38bdf8" />
              <rect x="630" y="143" width="42" height="3" rx="1.5" fill="#a78bfa" />
              <rect x="636" y="150" width="32" height="3" rx="1.5" fill="#34d399" />
              <rect x="636" y="157" width="48" height="3" rx="1.5" fill="#f472b6" />
              <rect x="630" y="164" width="28" height="3" rx="1.5" fill="#94a3b8" />

              {/* Right Screen: FocusGate Live Chart */}
              <rect x="702" y="131" width="66" height="46" rx="5" fill="#0f172a" stroke="#64748b" strokeWidth="2" />
              <rect x="710" y="158" width="8" height="12" rx="1.5" fill="#34d399" />
              <rect x="722" y="150" width="8" height="20" rx="1.5" fill="#34d399" />
              <rect x="734" y="144" width="8" height="26" rx="1.5" fill="#86efac" />
              <rect x="746" y="139" width="8" height="31" rx="1.5" fill="#38bdf8" />

              {/* Mechanical Keyboard with RGB underglow */}
              <rect x="664" y="186" width="62" height="5" rx="2" fill="#1e293b" stroke="#38bdf8" strokeWidth="0.9" />
            </g>
          ) : null}

          {/* Zen Bonsai Tree (Left edge of Desk, when bonsai is active) */}
          {hasBonsai ? (
            <g>
              {/* Pot shadow */}
              <ellipse cx="566" cy="187" rx="24" ry="4" fill="#1c110b" fillOpacity="0.6" />
              {/* Ceramic terracotta bonsai pot */}
              <path d="M 546 172 L 586 172 L 581 186 L 551 186 Z" fill="#9a4b32" stroke="#c26a4a" strokeWidth="1.2" />
              <rect x="544" y="169" width="44" height="4" rx="2" fill="#b85c3e" />
              {/* Gnarled dark bonsai trunk */}
              <path
                d="M 566 170 C 566 158 556 152 558 142 C 560 134 574 134 574 124"
                fill="none"
                stroke="#4a2e1d"
                strokeWidth="6.5"
                strokeLinecap="round"
              />
              <path
                d="M 562 150 C 554 146 547 146 542 142"
                fill="none"
                stroke="#4a2e1d"
                strokeWidth="4"
                strokeLinecap="round"
              />
              {/* 3 Lush layered moss foliage clouds */}
              <ellipse cx="543" cy="138" rx="17" ry="9" fill="#15803d" />
              <ellipse cx="541" cy="135" rx="13" ry="6" fill="#22c55e" />
              <ellipse cx="574" cy="121" rx="21" ry="11" fill="#166534" />
              <ellipse cx="572" cy="118" rx="16" ry="7.5" fill="#4ade80" />
              <ellipse cx="584" cy="133" rx="14" ry="7.5" fill="#15803d" />
              <ellipse cx="583" cy="131" rx="10" ry="5" fill="#22c55e" />
            </g>
          ) : null}

          {/* Matcha Tea Set (Right side of Desk, when matcha is active) */}
          {hasMatcha ? (
            <g>
              {/* Bamboo tray */}
              <rect x="794" y="183" width="58" height="4" rx="2" fill="#a16207" />
              {/* Stoneware Teapot */}
              <ellipse cx="814" cy="175" rx="13" ry="9" fill="#1f2937" stroke="#475569" strokeWidth="1.2" />
              <path d="M 802 174 Q 795 170 798 165" fill="none" stroke="#334155" strokeWidth="2.5" strokeLinecap="round" />
              <path d="M 806 167 Q 814 156 822 167" fill="none" stroke="#a16207" strokeWidth="2" />
              <circle cx="814" cy="166" r="2.2" fill="#64748b" />
              {/* Matcha ceramic cup */}
              <rect x="833" y="172" width="13" height="11" rx="3" fill="#d6d3d1" />
              <ellipse cx="839.5" cy="172" rx="6.5" ry="2.2" fill="#4ade80" />
              {/* Animated rising steam wisps */}
              {[837, 841, 814].map((sx, idx) => (
                <path
                  key={sx}
                  d={`M ${sx} 166 Q ${sx + 3} 159 ${sx - 1} 153`}
                  fill="none"
                  stroke="#e2e8f0"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  style={{
                    animation: `fgSteamRise 2.4s ease-out ${idx * 0.55}s infinite`,
                  }}
                />
              ))}
            </g>
          ) : null}
        </g>

        {/* 7. Woven Circular Floor Rug (Center, where GateBuddy stands) */}
        <g>
          <ellipse cx="385" cy="282" rx="156" ry="30" fill="#2e233b" stroke="#4c3a61" strokeWidth="2" />
          <ellipse cx="385" cy="282" rx="132" ry="23" fill="none" stroke="#a78bfa" strokeOpacity="0.25" strokeDasharray="6 6" strokeWidth="1.5" />
          {/* Grounded shadow under GateBuddy */}
          <ellipse cx="385" cy="279" rx="34" ry="8" fill="#09060d" fillOpacity="0.55" />
        </g>

        {/* 8. Sleepy Ginger Cat on Cushion (Left Floor Rug, when cat is active) */}
        {hasCat ? (
          <g>
            {/* Plush cushion */}
            <ellipse cx="182" cy="285" rx="46" ry="14" fill="#4c1d95" stroke="#7c3aed" strokeWidth="1.5" />
            <g
              style={{
                transformOrigin: "182px 282px",
                animation: "fgCatBreathe 3.2s ease-in-out infinite",
              }}
            >
              {/* Curled ginger body */}
              <ellipse cx="184" cy="276" rx="28" ry="15" fill="#ea8c38" />
              {/* Tabby stripes */}
              <path d="M 178 263 Q 182 269 178 274" fill="none" stroke="#b45309" strokeWidth="2.5" strokeLinecap="round" />
              <path d="M 188 262 Q 192 268 188 273" fill="none" stroke="#b45309" strokeWidth="2.5" strokeLinecap="round" />
              {/* Head */}
              <circle cx="164" cy="272" r="13" fill="#f59e0b" />
              {/* Ears */}
              <polygon points="154,264 157,252 164,261" fill="#ea8c38" />
              <polygon points="166,261 172,252 175,264" fill="#ea8c38" />
              {/* Closed happy sleeping eyes */}
              <path d="M 157 273 Q 160 276 163 273" fill="none" stroke="#451a03" strokeWidth="1.6" strokeLinecap="round" />
              <path d="M 166 273 Q 169 276 172 273" fill="none" stroke="#451a03" strokeWidth="1.6" strokeLinecap="round" />
              {/* Curled tail */}
              <path d="M 210 276 Q 222 271 218 282 Q 212 288 198 286" fill="none" stroke="#d97706" strokeWidth="5" strokeLinecap="round" />
            </g>
            {/* Floating zZz */}
            <text
              x="146"
              y="250"
              fill="#fde68a"
              fontSize="11"
              fontWeight="700"
              style={{ animation: "fgZzzFloat 2.8s ease-out infinite" }}
            >
              zZz
            </text>
          </g>
        ) : null}
      </svg>

      {/* Living GateBuddy Positioned Directly Inside the 2.5D Room on the Rug */}
      <div
        onClick={onBuddyInteract}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onBuddyInteract?.();
          }
        }}
        title={isVi ? "Chạm để chơi với GateBuddy" : "Tap to interact with GateBuddy"}
        className="absolute bottom-[13%] left-[42%] z-20 -translate-x-1/2 cursor-pointer transition-transform hover:scale-105 active:scale-95"
      >
        {/* Evolution aura for Lv.3 & Lv.4 */}
        {buddyStageLevel >= 3 ? (
          <div
            aria-hidden
            className="pointer-events-none absolute -inset-3 rounded-full bg-accent/25 blur-xl"
          />
        ) : null}
        <InteractiveGateBuddy size={92} baseMood={buddyMood} isVi={isVi} />
      </div>
    </div>
  );
}
