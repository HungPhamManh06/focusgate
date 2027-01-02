import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "FocusGate — Finish your tasks. Earn your freedom.",
    short_name: "FocusGate",
    description:
      "FocusGate turns focused work into earned entertainment time. Plan the day, protect your attention, and unlock what you actually want to do.",
    start_url: "/",
    display: "standalone",
    background_color: "#15161b",
    theme_color: "#15161b",
    icons: [
      {
        src: "/open-gate.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
      { src: "/open-gate-192.png", sizes: "192x192", type: "image/png" },
      { src: "/open-gate-512.png", sizes: "512x512", type: "image/png" },
      { src: "/open-gate-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
