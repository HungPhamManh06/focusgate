using System.Text.Json;

namespace FocusGate.Agent.Poc.Services;

/// <summary>
/// Persists the last validated Rank payload scoped strictly to `(userId, deviceId)`.
///
/// Only snapshots that passed `RankClientParser.Parse` are written here, alongside
/// `userId`, `deviceId`, `contractVersion`, and `fetchedAtUtc`. Missing identity,
/// account/device mismatch, corrupt JSON, or unsupported contract versions return
/// `null` so cached Rank data never leaks across accounts or devices.
/// </summary>
public sealed class RankCacheStore
{
    public static readonly TimeSpan MaxSnapshotAge = TimeSpan.FromMinutes(15);

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        WriteIndented = true,
    };

    private readonly string _filePath;

    public RankCacheStore(string? filePath = null)
    {
        _filePath = filePath ?? Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "FocusGate",
            "Agent",
            "rank-cache.json");
    }

    public string FilePath => _filePath;

    public static bool IsStale(DateTimeOffset fetchedAtUtc, DateTimeOffset? nowUtc = null)
    {
        var now = nowUtc ?? DateTimeOffset.UtcNow;
        return now - fetchedAtUtc > MaxSnapshotAge;
    }

    public void Save(string userId, string deviceId, string rawJson, DateTimeOffset fetchedAtUtc)
    {
        if (string.IsNullOrWhiteSpace(userId))
        {
            throw new ArgumentException("Authenticated userId is required to cache Rank.", nameof(userId));
        }
        if (string.IsNullOrWhiteSpace(deviceId))
        {
            throw new ArgumentException("DeviceId is required to cache Rank.", nameof(deviceId));
        }

        // Validate before caching so only contract-compliant payloads enter disk.
        var summary = RankClientParser.Parse(rawJson);

        var dir = Path.GetDirectoryName(_filePath);
        if (!string.IsNullOrEmpty(dir))
        {
            Directory.CreateDirectory(dir);
        }

        var envelope = new CachedRankEnvelope(
            UserId: userId,
            DeviceId: deviceId,
            ContractVersion: summary.ContractVersion,
            RawJson: rawJson,
            FetchedAtUtc: fetchedAtUtc);
        File.WriteAllText(_filePath, JsonSerializer.Serialize(envelope, JsonOptions));
    }

    public StoredRankSnapshot? Load(string? expectedUserId, string? expectedDeviceId)
    {
        if (string.IsNullOrWhiteSpace(expectedUserId) || string.IsNullOrWhiteSpace(expectedDeviceId))
        {
            return null;
        }
        if (!File.Exists(_filePath)) return null;

        try
        {
            var content = File.ReadAllText(_filePath);
            if (string.IsNullOrWhiteSpace(content)) return null;

            var envelope = JsonSerializer.Deserialize<CachedRankEnvelope>(content, JsonOptions);
            if (envelope is null ||
                string.IsNullOrWhiteSpace(envelope.UserId) ||
                string.IsNullOrWhiteSpace(envelope.DeviceId) ||
                string.IsNullOrWhiteSpace(envelope.RawJson) ||
                envelope.FetchedAtUtc == default)
            {
                Clear();
                return null;
            }

            if (envelope.ContractVersion != RankClientParser.SupportedContractVersion)
            {
                Clear();
                return null;
            }

            if (!string.Equals(envelope.UserId, expectedUserId, StringComparison.Ordinal) ||
                !string.Equals(envelope.DeviceId, expectedDeviceId, StringComparison.Ordinal))
            {
                return null;
            }

            var summary = RankClientParser.Parse(envelope.RawJson);
            return new StoredRankSnapshot(summary, envelope.FetchedAtUtc);
        }
        catch
        {
            Clear();
            return null;
        }
    }

    public void Clear()
    {
        try
        {
            if (File.Exists(_filePath))
            {
                File.Delete(_filePath);
            }
        }
        catch
        {
            // Ignore cleanup error on locked temp files.
        }
    }

    private sealed record CachedRankEnvelope(
        string UserId,
        string DeviceId,
        int ContractVersion,
        string RawJson,
        DateTimeOffset FetchedAtUtc);
}
