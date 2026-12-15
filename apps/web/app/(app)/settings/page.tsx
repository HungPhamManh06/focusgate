import { AvatarUploadCard } from "@/components/domain/avatar-upload-card";
import { PersonalBackupCard } from "@/components/domain/personal-backup-card";
import { ThemePreviewPicker } from "@/components/domain/theme-preview-picker";
import { V5IntegrationsCard } from "@/components/domain/v5-integrations-card";
import { PageHeader } from "@/components/ui/page-header";
import { getRankSeasonRecaps } from "@/lib/data/rank-recap";
import { getV2Settings } from "@/lib/data/v2-settings";
import { getWorkspace } from "@/lib/data/workspace";
import { SettingsForm } from "./settings-form";
import { SettingsTabsShell } from "./settings-tabs-shell";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const [workspace, settings, recaps] = await Promise.all([
    getWorkspace(),
    getV2Settings(),
    getRankSeasonRecaps().catch(() => ({ seasons: [], equippedFrame: null })),
  ]);
  const isVi = settings.language === "vi";
  const completedSeasons = recaps.seasons.filter((s) => s.status === "completed");

  return (
    <div className="mx-auto w-full max-w-[1280px] px-5 py-8 sm:px-8 sm:py-10">
      <PageHeader
        eyebrow={isVi ? "Cài đặt" : "Settings"}
        title={isVi ? "Cá nhân hóa FocusGate." : "Personalize FocusGate."}
        description={
          isVi
            ? "Chuyển đổi ngôn ngữ Tiếng Việt / English và đặt mục tiêu tập trung, sức khỏe hằng ngày."
            : "Switch between English and Vietnamese, and configure your daily focus and health targets."
        }
      />

      <div className="mt-6">
        <AvatarUploadCard
          displayName={workspace.profile.displayName}
          initialAvatarUrl={workspace.profile.avatarUrl}
          initialFrame={recaps.equippedFrame}
          completedSeasons={completedSeasons}
          isVi={isVi}
        />
      </div>

      <SettingsTabsShell
        appearancePanel={<ThemePreviewPicker />}
        goalsPanel={
          <SettingsForm
            settings={settings}
            displayName={workspace.profile.displayName}
            timezone={workspace.profile.timezone}
          />
        }
        integrationsPanel={
          <>
            <V5IntegrationsCard
              initialCalendarIcsUrl={settings.calendarIcsUrl}
              initialCalendarAutoLock={settings.calendarAutoLock}
              initialDiscordWebhookUrl={settings.discordWebhookUrl}
              initialTelegramChatId={settings.telegramChatId}
            />
            <PersonalBackupCard />
          </>
        }
      />
    </div>
  );
}
