import { RoomMusicProvider } from "@/components/shell/room-music-provider";
import { ToastProvider } from "@/components/ui/toast";
import { SessionPreview } from "./preview";
import { ControlCenter } from "@/components/shell/control-center";
import { notFound } from "next/navigation";
import { ThemePreviewPicker } from "@/components/domain/theme-preview-picker";
import { LanguageProvider } from "@/components/i18n/language-provider";
import { MobileNav } from "@/components/shell/mobile-nav";
import { Sidebar } from "@/components/shell/sidebar";
import { WorkspaceBackground } from "@/components/shell/workspace-background";

export default function ThemeReview() {
  if (process.env.NODE_ENV !== "development") notFound();

  return (
    <LanguageProvider language="vi">
      <WorkspaceBackground owner="theme-preview" vi>
        <div className="relative z-10 min-h-screen lg:grid lg:grid-cols-[var(--sidebar-w,250px)_minmax(0,1fr)]">
          <Sidebar displayName="FocusGate" availableMinutes={25} language="vi" />
          <main className="fg-review min-w-0 px-3 pt-3 pb-32 lg:px-6">
            <header className="fg-glass relative z-20 flex items-center justify-between rounded-full px-5 py-3">
              <h1 className="font-semibold">Giao diện &amp; Chủ đề</h1>
              <div className="lg:hidden"><ControlCenter /></div>
              <a href="/settings" className="hidden lg:block rounded-full bg-accent px-4 py-2 text-sm font-semibold text-accent-ink">Cài đặt</a>
            </header>
            <ToastProvider><RoomMusicProvider><SessionPreview /></RoomMusicProvider></ToastProvider>
            <ThemePreviewPicker />
          </main>
          <MobileNav language="vi" />
        </div>
      </WorkspaceBackground>
    </LanguageProvider>
  );
}
