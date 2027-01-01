import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/newsreader";
import "@fontsource/instrument-serif/latin-400.css";
import { FrostgateBackdrop } from "@/components/shell/frostgate-backdrop";
import { MatchaVideoBackdrop } from "@/components/shell/matcha-video-backdrop";
import { MossTerrariumBackdrop } from "@/components/shell/moss-terrarium-backdrop";
import { VisionGateBackdrop } from "@/components/shell/vision-gate-backdrop";
import "./globals.css";
import { BackdropHost } from "@/components/shell/backdrop-host";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Let the shell reach under notches and home indicators; mobile nav uses env(safe-area-inset-bottom).
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4efee" },
    { media: "(prefers-color-scheme: dark)", color: "#060a07" },
  ],
};

export const metadata: Metadata = {
  title: {
    default: "FocusGate — Finish your tasks. Earn your freedom.",
    template: "%s · FocusGate",
  },
  description:
    "FocusGate turns focused work into earned entertainment time. Plan the day, protect your attention, and unlock what you actually want to do.",
  applicationName: "FocusGate",
};

const themeBootstrap = `(function(){try{var stored=localStorage.getItem("focusgate-theme");var preset=localStorage.getItem("focusgate-preset");var density=localStorage.getItem("focusgate-density");var font=localStorage.getItem("focusgate-font");var accent=localStorage.getItem("focusgate-accent");var radius=localStorage.getItem("focusgate-radius");var texture=localStorage.getItem("focusgate-texture");var contrast=localStorage.getItem("focusgate-contrast");var motion=localStorage.getItem("focusgate-motion");var textSize=localStorage.getItem("focusgate-text-size");var compactWin=localStorage.getItem("focusgate-compact-window");var autoSunset=localStorage.getItem("focusgate-auto-sunset")==="1";var hr=new Date().getHours();if(!preset&&!stored&&!autoSunset)preset="mono";var mono=preset==="mono";if(mono)autoSunset=false;var dark=mono?window.matchMedia("(prefers-color-scheme: dark)").matches:autoSunset?(hr>=19||hr<6):(stored?stored==="dark":window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",dark);if(!autoSunset&&(mono||preset==="obsidian"||preset==="matcha"||preset==="nordic"||preset==="wellness"||preset==="velvet"||preset==="smarthome")){document.documentElement.setAttribute("data-preset",preset);}if(density==="compact"){document.documentElement.setAttribute("data-density","compact");}if(font==="sans"){document.documentElement.setAttribute("data-font","sans");}if(accent&&accent!=="default"){document.documentElement.setAttribute("data-accent",accent);}if(radius==="sharp"){document.documentElement.setAttribute("data-radius","sharp");}if(texture==="dots"||texture==="paper"){document.documentElement.setAttribute("data-texture",texture);}if(contrast==="high"){document.documentElement.setAttribute("data-contrast","high");}if(motion==="reduced"){document.documentElement.setAttribute("data-motion","reduced");}if(textSize==="sm"||textSize==="lg"){document.documentElement.setAttribute("data-text-size",textSize);}if(compactWin==="1"){document.documentElement.setAttribute("data-compact-window","1");}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body>
        <BackdropHost defaults={<>
          <VisionGateBackdrop />
          <FrostgateBackdrop />
          <MatchaVideoBackdrop />
          <MossTerrariumBackdrop />
        </>}>{children}</BackdropHost>
      </body>
    </html>
  );
}
