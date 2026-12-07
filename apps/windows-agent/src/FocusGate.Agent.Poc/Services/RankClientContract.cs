using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace FocusGate.Agent.Poc.Services;

public sealed class RankContractException : Exception
{
    public RankContractException(string message) : base(message) { }
}

public sealed record RankTierSummary(
    string Tier,
    int TierIndex,
    string? NextTier,
    int? XpToNextTier,
    int PercentToNextTier,
    bool IsMaxTier);

public sealed record RankSeasonSummary(
    string Id,
    string Label,
    string StartsAt,
    string EndsAt,
    int TotalDays,
    int RemainingDays,
    string Timezone,
    bool IsActive);

public sealed record RankDomainSummary(
    string Domain,
    int Xp,
    string Tier,
    string? NextTier,
    int? XpToNextTier,
    int PercentToNextTier);

public sealed record RankChallengeBucket(int Total, int Completed);

public sealed record RankQuestSummary(
    string Id,
    string Title,
    string? TitleVi,
    string Period,
    string Domain,
    string Status,
    int Progress,
    int Target,
    int XpReward,
    int XpGranted,
    string ExpiresAt);

public sealed record RankChallengeSummary(
    RankChallengeBucket Daily,
    RankChallengeBucket Weekly,
    int DailyXp,
    int DailyCap,
    IReadOnlyList<RankQuestSummary> Active);

public sealed record RankBossSummary(
    string Title,
    string? TitleVi,
    string Domain,
    int Progress,
    int Target,
    int Percent,
    string Status,
    int XpReward,
    int XpGranted);

public sealed record RankCosmeticItem(
    string Title,
    string? TitleVi,
    string Icon,
    string Color);

public sealed record RankIdentitySummary(
    RankCosmeticItem? Badge,
    RankCosmeticItem? Title);

public sealed record RankAchievementActivity(
    string AchievementTitle,
    string? AchievementTitleVi,
    string? CosmeticTitle,
    string? CosmeticTitleVi,
    string? CosmeticIcon,
    string? CosmeticColor,
    string UnlockedAt,
    int XpGranted);

public sealed record RankClientSummary(
    int ContractVersion,
    int SeasonXp,
    int LifetimeXp,
    RankTierSummary Tier,
    RankSeasonSummary? Season,
    IReadOnlyList<RankDomainSummary> Domains,
    RankChallengeSummary Challenges,
    RankBossSummary? Boss,
    RankIdentitySummary Identity,
    IReadOnlyList<RankAchievementActivity> RecentAchievements,
    string UpdatedAt);

public sealed record StoredRankSnapshot(RankClientSummary Summary, DateTimeOffset FetchedAtUtc);

public enum RankLoadStatus
{
    Fresh,
    Unauthorized,
    Revoked,
    Failed,
}

public sealed record RankLoadResult(
    RankLoadStatus Status,
    RankClientSummary? Summary,
    DateTimeOffset? FetchedAtUtc,
    string? ErrorMessage)
{
    public static RankLoadResult Fresh(RankClientSummary summary, DateTimeOffset fetchedAtUtc) =>
        new(RankLoadStatus.Fresh, summary, fetchedAtUtc, null);

    public static RankLoadResult Unauthorized(string message) =>
        new(RankLoadStatus.Unauthorized, null, null, message);

    public static RankLoadResult Revoked(string message) =>
        new(RankLoadStatus.Revoked, null, null, message);

    public static RankLoadResult Failed(string message) =>
        new(RankLoadStatus.Failed, null, null, message);
}

/// <summary>
/// Strict runtime validator and parser for `GET /api/agent/rank` (Phase 8).
/// Mirrors `packages/shared-contracts/src/rank-client.ts` and rejects any
/// malformed, stale-version, or internally inconsistent payload instead of
/// fabricating Rank progress.
/// </summary>
public static class RankClientParser
{
    public const int SupportedContractVersion = 1;
    public const int MaxActiveQuests = 6;
    public const int MaxRecentAchievements = 5;

    private static readonly string[] Tiers =
    [
        "iron", "bronze", "silver", "gold", "platinum",
        "emerald", "diamond", "master", "grandmaster", "challenger",
    ];

    private static readonly HashSet<string> TierSet = new(Tiers, StringComparer.Ordinal);

    private static readonly HashSet<string> DomainSet = new(StringComparer.Ordinal)
    {
        "knowledge", "english", "career", "health", "personal",
    };

    private static readonly HashSet<string> QuestPeriods = new(StringComparer.Ordinal)
    {
        "daily", "weekly",
    };

    private static readonly HashSet<string> QuestStatuses = new(StringComparer.Ordinal)
    {
        "active", "completed", "expired",
    };

    private static readonly HashSet<string> BossStatuses = new(StringComparer.Ordinal)
    {
        "active", "defeated", "expired",
    };

    public static RankClientSummary Parse(string rawJson)
    {
        if (string.IsNullOrWhiteSpace(rawJson))
        {
            throw new RankContractException("Empty rank payload.");
        }

        JsonDocument doc;
        try
        {
            doc = JsonDocument.Parse(rawJson);
        }
        catch (JsonException ex)
        {
            throw new RankContractException($"Invalid rank JSON: {ex.Message}");
        }

        using (doc)
        {
            var root = RequireObject(doc.RootElement, "root");
            var version = RequireNonNegativeInt(root, "contractVersion");
            if (version != SupportedContractVersion)
            {
                throw new RankContractException($"Unsupported contractVersion {version}.");
            }

            var seasonXp = RequireNonNegativeInt(root, "seasonXp");
            var lifetimeXp = RequireNonNegativeInt(root, "lifetimeXp");
            if (lifetimeXp < seasonXp)
            {
                throw new RankContractException("lifetimeXp cannot be less than seasonXp.");
            }

            var tier = ParseTier(RequireObjectProp(root, "tier"));
            var season = ParseSeason(GetOptionalObjectProp(root, "season"));
            var domains = ParseDomains(RequireArrayProp(root, "domains"));
            var challenges = ParseChallenges(RequireObjectProp(root, "challenges"));
            var boss = ParseBoss(GetOptionalObjectProp(root, "boss"));
            var identity = ParseIdentity(RequireObjectProp(root, "identity"));
            var recent = ParseRecentAchievements(RequireArrayProp(root, "recentAchievements"));
            var updatedAt = RequireNonEmptyIso(root, "updatedAt");

            return new RankClientSummary(
                ContractVersion: version,
                SeasonXp: seasonXp,
                LifetimeXp: lifetimeXp,
                Tier: tier,
                Season: season,
                Domains: domains,
                Challenges: challenges,
                Boss: boss,
                Identity: identity,
                RecentAchievements: recent,
                UpdatedAt: updatedAt);
        }
    }

    private static RankTierSummary ParseTier(JsonElement obj)
    {
        var tier = RequireEnum(obj, "tier", TierSet);
        var tierIndex = RequireNonNegativeInt(obj, "tierIndex");
        if (tierIndex >= Tiers.Length || Tiers[tierIndex] != tier)
        {
            throw new RankContractException($"tierIndex {tierIndex} does not match tier {tier}.");
        }
        var isMaxTier = RequireBool(obj, "isMaxTier");
        if (isMaxTier != (tierIndex == Tiers.Length - 1))
        {
            throw new RankContractException($"isMaxTier ({isMaxTier}) does not match tier {tier}.");
        }
        var nextTier = GetOptionalEnum(obj, "nextTier", TierSet);
        var xpToNext = GetOptionalNonNegativeInt(obj, "xpToNextTier");
        if (isMaxTier)
        {
            if (nextTier is not null || xpToNext is not null)
            {
                throw new RankContractException("Max tier must have null nextTier and xpToNextTier.");
            }
        }
        else if (nextTier != Tiers[tierIndex + 1] || xpToNext is null)
        {
            throw new RankContractException("Non-max tier requires sequential nextTier and xpToNextTier.");
        }

        var pct = RequirePercent(obj, "percentToNextTier");
        return new RankTierSummary(tier, tierIndex, nextTier, xpToNext, pct, isMaxTier);
    }

    private static RankSeasonSummary? ParseSeason(JsonElement? maybeObj)
    {
        if (maybeObj is not { } obj) return null;
        var startsAt = RequireNonEmptyIso(obj, "startsAt");
        var endsAt = RequireNonEmptyIso(obj, "endsAt");
        var parsedStartsAt = DateTimeOffset.Parse(
            startsAt,
            CultureInfo.InvariantCulture,
            DateTimeStyles.None);
        var parsedEndsAt = DateTimeOffset.Parse(
            endsAt,
            CultureInfo.InvariantCulture,
            DateTimeStyles.None);
        if (parsedEndsAt <= parsedStartsAt)
        {
            throw new RankContractException("season.endsAt must be after season.startsAt.");
        }
        return new RankSeasonSummary(
            Id: RequireNonEmptyString(obj, "id"),
            Label: RequireNonEmptyString(obj, "label"),
            StartsAt: startsAt,
            EndsAt: endsAt,
            TotalDays: RequireNonNegativeInt(obj, "totalDays"),
            RemainingDays: RequireNonNegativeInt(obj, "remainingDays"),
            Timezone: RequireNonEmptyString(obj, "timezone"),
            IsActive: RequireBool(obj, "isActive"));
    }

    private static IReadOnlyList<RankDomainSummary> ParseDomains(JsonElement arr)
    {
        var list = new List<RankDomainSummary>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var item in arr.EnumerateArray())
        {
            var obj = RequireObject(item, "domains[]");
            var domain = RequireEnum(obj, "domain", DomainSet);
            if (!seen.Add(domain))
            {
                throw new RankContractException($"Duplicate domain {domain}.");
            }

            var domainTier = RequireEnum(obj, "tier", TierSet);
            var domainTierIdx = Array.IndexOf(Tiers, domainTier);
            var domainNext = GetOptionalEnum(obj, "nextTier", TierSet);
            var domainXpToNext = GetOptionalNonNegativeInt(obj, "xpToNextTier");
            if (domainTierIdx == Tiers.Length - 1)
            {
                if (domainNext is not null || domainXpToNext is not null)
                {
                    throw new RankContractException($"Max domain tier {domain} cannot have nextTier.");
                }
            }
            else if (domainNext != Tiers[domainTierIdx + 1] || domainXpToNext is null)
            {
                throw new RankContractException($"Non-max domain tier {domain} needs sequential nextTier.");
            }

            list.Add(new RankDomainSummary(
                Domain: domain,
                Xp: RequireNonNegativeInt(obj, "xp"),
                Tier: domainTier,
                NextTier: domainNext,
                XpToNextTier: domainXpToNext,
                PercentToNextTier: RequirePercent(obj, "percentToNextTier")));
        }

        if (list.Count != DomainSet.Count)
        {
            throw new RankContractException($"Expected {DomainSet.Count} domains, got {list.Count}.");
        }

        return list;
    }

    private static RankChallengeSummary ParseChallenges(JsonElement obj)
    {
        var daily = ParseBucket(RequireObjectProp(obj, "daily"), "challenges.daily");
        var weekly = ParseBucket(RequireObjectProp(obj, "weekly"), "challenges.weekly");
        var dailyXp = RequireNonNegativeInt(obj, "dailyXp");
        var dailyCap = RequireNonNegativeInt(obj, "dailyCap");

        var activeArr = RequireArrayProp(obj, "active");
        var active = new List<RankQuestSummary>();
        foreach (var item in activeArr.EnumerateArray())
        {
            var q = RequireObject(item, "challenges.active[]");
            var progress = RequireNonNegativeInt(q, "progress");
            var target = RequireNonNegativeInt(q, "target");
            if (target <= 0 || progress > target)
            {
                throw new RankContractException($"Invalid quest progress {progress}/{target}.");
            }

            active.Add(new RankQuestSummary(
                Id: RequireNonEmptyString(q, "id"),
                Title: RequireNonEmptyString(q, "title"),
                TitleVi: GetOptionalString(q, "titleVi"),
                Period: RequireEnum(q, "period", QuestPeriods),
                Domain: RequireEnum(q, "domain", DomainSet),
                Status: RequireEnum(q, "status", QuestStatuses),
                Progress: progress,
                Target: target,
                XpReward: RequireNonNegativeInt(q, "xpReward"),
                XpGranted: RequireNonNegativeInt(q, "xpGranted"),
                ExpiresAt: RequireNonEmptyIso(q, "expiresAt")));
        }

        if (active.Count > MaxActiveQuests)
        {
            throw new RankContractException($"Too many active quests ({active.Count} > {MaxActiveQuests}).");
        }

        return new RankChallengeSummary(daily, weekly, dailyXp, dailyCap, active);
    }

    private static RankChallengeBucket ParseBucket(JsonElement obj, string label)
    {
        var total = RequireNonNegativeInt(obj, "total");
        var completed = RequireNonNegativeInt(obj, "completed");
        if (completed > total)
        {
            throw new RankContractException($"{label}: completed ({completed}) exceeds total ({total}).");
        }
        return new RankChallengeBucket(total, completed);
    }

    private static RankBossSummary? ParseBoss(JsonElement? maybeObj)
    {
        if (maybeObj is not { } obj) return null;
        var progress = RequireNonNegativeInt(obj, "progress");
        var target = RequireNonNegativeInt(obj, "target");
        if (target <= 0 || progress > target)
        {
            throw new RankContractException($"Invalid boss progress {progress}/{target}.");
        }

        return new RankBossSummary(
            Title: RequireNonEmptyString(obj, "title"),
            TitleVi: GetOptionalString(obj, "titleVi"),
            Domain: RequireEnum(obj, "domain", DomainSet),
            Progress: progress,
            Target: target,
            Percent: RequirePercent(obj, "percent"),
            Status: RequireEnum(obj, "status", BossStatuses),
            XpReward: RequireNonNegativeInt(obj, "xpReward"),
            XpGranted: RequireNonNegativeInt(obj, "xpGranted"));
    }

    private static RankIdentitySummary ParseIdentity(JsonElement obj)
    {
        var badge = ParseCosmetic(GetOptionalObjectProp(obj, "badge"));
        var title = ParseCosmetic(GetOptionalObjectProp(obj, "title"));
        return new RankIdentitySummary(badge, title);
    }

    private static RankCosmeticItem? ParseCosmetic(JsonElement? maybeObj)
    {
        if (maybeObj is not { } obj) return null;
        return new RankCosmeticItem(
            Title: RequireNonEmptyString(obj, "title"),
            TitleVi: GetOptionalString(obj, "titleVi"),
            Icon: RequireNonEmptyString(obj, "icon"),
            Color: RequireNonEmptyString(obj, "color"));
    }

    private static IReadOnlyList<RankAchievementActivity> ParseRecentAchievements(JsonElement arr)
    {
        var list = new List<RankAchievementActivity>();
        foreach (var item in arr.EnumerateArray())
        {
            var obj = RequireObject(item, "recentAchievements[]");
            list.Add(new RankAchievementActivity(
                AchievementTitle: RequireNonEmptyString(obj, "achievementTitle"),
                AchievementTitleVi: GetOptionalString(obj, "achievementTitleVi"),
                CosmeticTitle: GetOptionalString(obj, "cosmeticTitle"),
                CosmeticTitleVi: GetOptionalString(obj, "cosmeticTitleVi"),
                CosmeticIcon: GetOptionalString(obj, "cosmeticIcon"),
                CosmeticColor: GetOptionalString(obj, "cosmeticColor"),
                UnlockedAt: RequireNonEmptyIso(obj, "unlockedAt"),
                XpGranted: RequireNonNegativeInt(obj, "xpGranted")));
        }

        if (list.Count > MaxRecentAchievements)
        {
            throw new RankContractException(
                $"Too many recent achievements ({list.Count} > {MaxRecentAchievements}).");
        }

        return list;
    }

    private static JsonElement RequireObject(JsonElement el, string name)
    {
        if (el.ValueKind != JsonValueKind.Object)
        {
            throw new RankContractException($"{name} must be a JSON object.");
        }
        return el;
    }

    private static JsonElement RequireObjectProp(JsonElement parent, string name)
    {
        if (!parent.TryGetProperty(name, out var prop) || prop.ValueKind != JsonValueKind.Object)
        {
            throw new RankContractException($"Missing or invalid object '{name}'.");
        }
        return prop;
    }

    private static JsonElement? GetOptionalObjectProp(JsonElement parent, string name)
    {
        if (!parent.TryGetProperty(name, out var prop) || prop.ValueKind == JsonValueKind.Null)
        {
            return null;
        }
        if (prop.ValueKind != JsonValueKind.Object)
        {
            throw new RankContractException($"'{name}' must be an object or null.");
        }
        return prop;
    }

    private static JsonElement RequireArrayProp(JsonElement parent, string name)
    {
        if (!parent.TryGetProperty(name, out var prop) || prop.ValueKind != JsonValueKind.Array)
        {
            throw new RankContractException($"Missing or invalid array '{name}'.");
        }
        return prop;
    }

    private static int RequireNonNegativeInt(JsonElement parent, string name)
    {
        if (!parent.TryGetProperty(name, out var prop) ||
            prop.ValueKind != JsonValueKind.Number ||
            !prop.TryGetInt32(out var value) ||
            value < 0)
        {
            throw new RankContractException($"Missing or invalid non-negative integer '{name}'.");
        }
        return value;
    }

    private static int? GetOptionalNonNegativeInt(JsonElement parent, string name)
    {
        if (!parent.TryGetProperty(name, out var prop) || prop.ValueKind == JsonValueKind.Null)
        {
            return null;
        }
        if (prop.ValueKind != JsonValueKind.Number || !prop.TryGetInt32(out var value) || value < 0)
        {
            throw new RankContractException($"Invalid non-negative integer '{name}'.");
        }
        return value;
    }

    private static int RequirePercent(JsonElement parent, string name)
    {
        var value = RequireNonNegativeInt(parent, name);
        if (value > 100)
        {
            throw new RankContractException($"'{name}' ({value}) cannot exceed 100.");
        }
        return value;
    }

    private static bool RequireBool(JsonElement parent, string name)
    {
        if (!parent.TryGetProperty(name, out var prop) ||
            (prop.ValueKind != JsonValueKind.True && prop.ValueKind != JsonValueKind.False))
        {
            throw new RankContractException($"Missing or invalid boolean '{name}'.");
        }
        return prop.GetBoolean();
    }

    private static string RequireNonEmptyString(JsonElement parent, string name)
    {
        if (!parent.TryGetProperty(name, out var prop) || prop.ValueKind != JsonValueKind.String)
        {
            throw new RankContractException($"Missing string '{name}'.");
        }
        var value = prop.GetString();
        if (string.IsNullOrWhiteSpace(value))
        {
            throw new RankContractException($"'{name}' cannot be empty.");
        }
        return value;
    }

    private static string? GetOptionalString(JsonElement parent, string name)
    {
        if (!parent.TryGetProperty(name, out var prop) || prop.ValueKind == JsonValueKind.Null)
        {
            return null;
        }
        if (prop.ValueKind != JsonValueKind.String)
        {
            throw new RankContractException($"'{name}' must be a string or null.");
        }
        var value = prop.GetString();
        return string.IsNullOrWhiteSpace(value) ? null : value.Trim();
    }

    private static string RequireEnum(JsonElement parent, string name, HashSet<string> allowed)
    {
        var value = RequireNonEmptyString(parent, name);
        if (!allowed.Contains(value))
        {
            throw new RankContractException($"Unknown value '{value}' for '{name}'.");
        }
        return value;
    }

    private static string? GetOptionalEnum(JsonElement parent, string name, HashSet<string> allowed)
    {
        var value = GetOptionalString(parent, name);
        if (value is null) return null;
        if (!allowed.Contains(value))
        {
            throw new RankContractException($"Unknown value '{value}' for '{name}'.");
        }
        return value;
    }

    private static readonly Regex StrictIsoTimestampRegex = new(
        @"^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,7}))?(Z|([+-])(\d{2}):(\d{2}))$",
        RegexOptions.Compiled | RegexOptions.CultureInvariant);

    public static bool IsValidIsoTimestamp(string value)
    {
        if (string.IsNullOrEmpty(value)) return false;

        var match = StrictIsoTimestampRegex.Match(value);
        if (!match.Success) return false;

        var year = int.Parse(match.Groups[1].ValueSpan, CultureInfo.InvariantCulture);
        var month = int.Parse(match.Groups[2].ValueSpan, CultureInfo.InvariantCulture);
        var day = int.Parse(match.Groups[3].ValueSpan, CultureInfo.InvariantCulture);
        var hour = int.Parse(match.Groups[4].ValueSpan, CultureInfo.InvariantCulture);
        var minute = int.Parse(match.Groups[5].ValueSpan, CultureInfo.InvariantCulture);
        var second = int.Parse(match.Groups[6].ValueSpan, CultureInfo.InvariantCulture);

        if (year < 1 || month < 1 || month > 12) return false;
        if (day < 1 || day > DateTime.DaysInMonth(year, month)) return false;
        if (hour > 23 || minute > 59 || second > 59) return false;

        if (match.Groups[9].Success)
        {
            var tzHour = int.Parse(match.Groups[10].ValueSpan, CultureInfo.InvariantCulture);
            var tzMinute = int.Parse(match.Groups[11].ValueSpan, CultureInfo.InvariantCulture);
            if (tzMinute > 59) return false;
            var totalOffsetMinutes = tzHour * 60 + tzMinute;
            if (totalOffsetMinutes > 14 * 60) return false;
        }

        return DateTimeOffset.TryParse(
            value,
            CultureInfo.InvariantCulture,
            DateTimeStyles.None,
            out _);
    }

    private static string RequireNonEmptyIso(JsonElement parent, string name)
    {
        var value = RequireNonEmptyString(parent, name);
        if (!IsValidIsoTimestamp(value))
        {
            throw new RankContractException($"Invalid ISO timestamp '{name}': {value}");
        }
        return value;
    }
}

public static class RankDisplayFormatter
{
    public static string TierLabel(string tier, bool isVi) => tier switch
    {
        "iron" => isVi ? "Sắt" : "Iron",
        "bronze" => isVi ? "Đồng" : "Bronze",
        "silver" => isVi ? "Bạc" : "Silver",
        "gold" => isVi ? "Vàng" : "Gold",
        "platinum" => isVi ? "Bạch kim" : "Platinum",
        "emerald" => isVi ? "Lục bảo" : "Emerald",
        "diamond" => isVi ? "Kim cương" : "Diamond",
        "master" => isVi ? "Cao thủ" : "Master",
        "grandmaster" => isVi ? "Đại cao thủ" : "Grandmaster",
        "challenger" => isVi ? "Thách đấu" : "Challenger",
        _ => tier,
    };

    public static string DomainLabel(string domain, bool isVi) => domain switch
    {
        "knowledge" => isVi ? "Kiến thức" : "Knowledge",
        "english" => isVi ? "Tiếng Anh" : "English",
        "career" => isVi ? "Sự nghiệp" : "Career",
        "health" => isVi ? "Sức khỏe" : "Health",
        "personal" => isVi ? "Cá nhân" : "Personal",
        _ => domain,
    };

    public static string TierEmblem(string tier) => tier switch
    {
        "challenger" => "♛",
        "platinum" or "emerald" or "diamond" => "✦",
        "master" or "grandmaster" => "✧",
        _ => "◆",
    };

    public static Color TierColor(string tier) => tier switch
    {
        "iron" => Color.FromArgb(148, 163, 184),
        "bronze" => Color.FromArgb(217, 119, 6),
        "silver" => Color.FromArgb(203, 213, 225),
        "gold" => Color.FromArgb(234, 179, 8),
        "platinum" => Color.FromArgb(45, 212, 191),
        "emerald" => Color.FromArgb(16, 185, 129),
        "diamond" => Color.FromArgb(56, 189, 248),
        "master" => Color.FromArgb(167, 139, 250),
        "grandmaster" => Color.FromArgb(225, 29, 72),
        "challenger" => Color.FromArgb(245, 158, 11),
        _ => Color.FromArgb(148, 163, 184),
    };
}
