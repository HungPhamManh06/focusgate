namespace FocusGate.Agent.Poc.Services;

public sealed record RankPresentation(
    string Headline,
    string Subline,
    string? StatusBadge,
    int ProgressPercent,
    Color AccentColor,
    bool HasData,
    bool IsError,
    bool IsStale);

/// <summary>
/// Formats read-only Rank data for Windows WinForms labels and tray items.
/// Never computes XP or tiers: reads only values sent by the server contract.
/// </summary>
public static class RankSummaryPresenter
{
    private static readonly Color DefaultAccent = Color.FromArgb(148, 163, 184);
    private static readonly Color ErrorAccent = Color.FromArgb(248, 113, 113);

    public static RankPresentation Format(
        RankClientSummary? summary,
        DateTimeOffset? fetchedAtUtc,
        bool stale,
        string? errorMessage,
        bool isVi,
        bool loading,
        RankLoadStatus? lastStatus = null)
    {
        string Tr(string en, string vi) => isVi ? vi : en;

        if (summary is null)
        {
            if (loading)
            {
                return new RankPresentation(
                    Headline: Tr("Loading LIFE RANK...", "Đang tải LIFE RANK..."),
                    Subline: Tr("Fetching latest progression from FocusGate Web.", "Đang lấy tiến độ mới nhất từ FocusGate Web."),
                    StatusBadge: Tr("Syncing", "Đang tải"),
                    ProgressPercent: 0,
                    AccentColor: DefaultAccent,
                    HasData: false,
                    IsError: false,
                    IsStale: false);
            }

            if (lastStatus == RankLoadStatus.Unauthorized)
            {
                return new RankPresentation(
                    Headline: Tr("Sign in to view LIFE RANK", "Đăng nhập để xem LIFE RANK"),
                    Subline: string.IsNullOrWhiteSpace(errorMessage)
                        ? Tr("Session expired — please sign in again.", "Phiên đăng nhập đã hết hạn — vui lòng đăng nhập lại.")
                        : errorMessage,
                    StatusBadge: Tr("Sign in required", "Cần đăng nhập"),
                    ProgressPercent: 0,
                    AccentColor: ErrorAccent,
                    HasData: false,
                    IsError: true,
                    IsStale: false);
            }

            if (lastStatus == RankLoadStatus.Revoked)
            {
                return new RankPresentation(
                    Headline: Tr("Device revoked", "Thiết bị đã bị thu hồi"),
                    Subline: string.IsNullOrWhiteSpace(errorMessage)
                        ? Tr("This device has been revoked. Register it again to view LIFE RANK.", "Thiết bị này đã bị thu hồi. Hãy đăng ký lại để xem LIFE RANK.")
                        : errorMessage,
                    StatusBadge: Tr("Revoked", "Đã thu hồi"),
                    ProgressPercent: 0,
                    AccentColor: ErrorAccent,
                    HasData: false,
                    IsError: true,
                    IsStale: false);
            }

            if (!string.IsNullOrWhiteSpace(errorMessage))
            {
                return new RankPresentation(
                    Headline: Tr("LIFE RANK unavailable", "Chưa tải được LIFE RANK"),
                    Subline: errorMessage,
                    StatusBadge: Tr("Unavailable", "Lỗi tải"),
                    ProgressPercent: 0,
                    AccentColor: ErrorAccent,
                    HasData: false,
                    IsError: true,
                    IsStale: false);
            }

            return new RankPresentation(
                Headline: Tr("Sign in to view LIFE RANK", "Đăng nhập để xem LIFE RANK"),
                Subline: Tr("Connect your FocusGate account to see seasonal tier, quests, and boss progress.", "Kết nối tài khoản FocusGate để xem hạng mùa, nhiệm vụ và boss."),
                StatusBadge: null,
                ProgressPercent: 0,
                AccentColor: DefaultAccent,
                HasData: false,
                IsError: false,
                IsStale: false);
        }

        var tierLabel = RankDisplayFormatter.TierLabel(summary.Tier.Tier, isVi);
        var emblem = RankDisplayFormatter.TierEmblem(summary.Tier.Tier);
        var accent = RankDisplayFormatter.TierColor(summary.Tier.Tier);

        var headlineParts = new List<string>
        {
            $"{emblem} {tierLabel} · {summary.SeasonXp:N0} XP",
        };
        if (summary.Season is not null)
        {
            headlineParts.Add(isVi
                ? $"còn {summary.Season.RemainingDays} ngày"
                : $"{summary.Season.RemainingDays}d left");
        }
        var badge = summary.Identity.Badge;
        var title = summary.Identity.Title;
        if (badge is not null)
        {
            var badgeTitle = isVi ? badge.TitleVi ?? badge.Title : badge.Title;
            headlineParts.Add($"{badge.Icon} {badgeTitle}");
        }
        else if (title is not null)
        {
            var titleText = isVi ? title.TitleVi ?? title.Title : title.Title;
            headlineParts.Add(titleText);
        }

        var subParts = new List<string>();
        if (summary.Tier.IsMaxTier)
        {
            subParts.Add(isVi
                ? $"Hạng tối đa · Tổng {summary.LifetimeXp:N0} XP"
                : $"Max tier · {summary.LifetimeXp:N0} lifetime XP");
        }
        else if (!string.IsNullOrWhiteSpace(summary.Tier.NextTier) && summary.Tier.XpToNextTier is { } xpLeft)
        {
            var nextLabel = RankDisplayFormatter.TierLabel(summary.Tier.NextTier, isVi);
            subParts.Add(isVi
                ? $"Còn {xpLeft:N0} XP lên {nextLabel} ({summary.Tier.PercentToNextTier}%)"
                : $"{xpLeft:N0} XP to {nextLabel} ({summary.Tier.PercentToNextTier}%)");
        }

        subParts.Add(isVi
            ? $"NV Ngày {summary.Challenges.Daily.Completed}/{summary.Challenges.Daily.Total} · Tuần {summary.Challenges.Weekly.Completed}/{summary.Challenges.Weekly.Total}"
            : $"Quests D {summary.Challenges.Daily.Completed}/{summary.Challenges.Daily.Total} · W {summary.Challenges.Weekly.Completed}/{summary.Challenges.Weekly.Total}");

        if (summary.Boss is { } boss)
        {
            subParts.Add($"Boss {boss.Progress}/{boss.Target} ({boss.Percent}%)");
        }

        if (summary.RecentAchievements.Count > 0)
        {
            var latest = summary.RecentAchievements[0];
            var unlockTitle = isVi ? latest.AchievementTitleVi ?? latest.AchievementTitle : latest.AchievementTitle;
            subParts.Add(isVi ? $"Mở khóa: {unlockTitle}" : $"Unlock: {unlockTitle}");
        }

        var localTime = fetchedAtUtc?.ToLocalTime().ToString("HH:mm");
        string? statusBadge = null;
        if (loading)
        {
            statusBadge = Tr("Refreshing…", "Đang làm mới…");
        }
        else if (stale || !string.IsNullOrWhiteSpace(errorMessage))
        {
            statusBadge = localTime is null
                ? Tr("Offline · saved data", "Ngoại tuyến · dữ liệu cũ")
                : isVi
                    ? $"Ngoại tuyến · lưu {localTime}"
                    : $"Offline · saved {localTime}";
        }
        else if (localTime is not null)
        {
            statusBadge = isVi ? $"Cập nhật {localTime}" : $"Updated {localTime}";
        }

        return new RankPresentation(
            Headline: string.Join(" · ", headlineParts),
            Subline: string.Join("  |  ", subParts),
            StatusBadge: statusBadge,
            ProgressPercent: Math.Clamp(summary.Tier.PercentToNextTier, 0, 100),
            AccentColor: accent,
            HasData: true,
            IsError: false,
            IsStale: stale || !string.IsNullOrWhiteSpace(errorMessage));
    }

    public static string FormatTrayLine(
        RankClientSummary? summary,
        bool stale,
        string? errorMessage,
        bool isVi,
        RankLoadStatus? lastStatus = null)
    {
        if (summary is null)
        {
            if (lastStatus == RankLoadStatus.Revoked)
            {
                return isVi ? "LIFE RANK: Thiết bị đã bị thu hồi" : "LIFE RANK: Device revoked";
            }
            if (lastStatus == RankLoadStatus.Unauthorized)
            {
                return isVi ? "LIFE RANK: Cần đăng nhập" : "LIFE RANK: Sign in required";
            }
            return string.IsNullOrWhiteSpace(errorMessage)
                ? (isVi ? "LIFE RANK: Chưa đăng nhập" : "LIFE RANK: Sign in to view")
                : (isVi ? "LIFE RANK: Chưa tải được" : "LIFE RANK: Unavailable");
        }

        var tierLabel = RankDisplayFormatter.TierLabel(summary.Tier.Tier, isVi);
        var suffix = stale || !string.IsNullOrWhiteSpace(errorMessage)
            ? (isVi ? " (lưu offline)" : " (cached)")
            : "";
        return summary.Season is { } season
            ? (isVi
                ? $"LIFE RANK: {tierLabel} · {summary.SeasonXp:N0} XP · còn {season.RemainingDays}n{suffix}"
                : $"LIFE RANK: {tierLabel} · {summary.SeasonXp:N0} XP · {season.RemainingDays}d left{suffix}")
            : $"LIFE RANK: {tierLabel} · {summary.SeasonXp:N0} XP{suffix}";
    }
}
