using System.Text.Json;

namespace FocusGate.Agent.Poc.Services;

/// <summary>
/// Persists the last validated Rank payload separately from policy cache and
/// `OfflineUsageQueue`. Only snapshots that passed `RankClientParser.Parse`
/// are written here; any corrupt or legacy-contract payload is discarded cleanly.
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

    public void Save(string rawJson, DateTimeOffset fetchedAtUtc)
    {
        // Validate before caching so only contract-compliant payloads enter disk.
        _ = RankClientParser.Parse(rawJson);

        var dir = Path.GetDirectoryName(_filePath);
        if (!string.IsNullOrEmpty(dir))
        {
            Directory.CreateDirectory(dir);
        }

        var envelope = new CachedRankEnvelope(rawJson, fetchedAtUtc);
        File.WriteAllText(_filePath, JsonSerializer.Serialize(envelope, JsonOptions));
    }

    public StoredRankSnapshot? Load()
    {
        if (!File.Exists(_filePath)) return null;
        try
        {
            var content = File.ReadAllText(_filePath);
            if (string.IsNullOrWhiteSpace(content)) return null;
            var envelope = JsonSerializer.Deserialize<CachedRankEnvelope>(content, JsonOptions);
            if (envelope is null || string.IsNullOrWhiteSpace(envelope.RawJson))
            {
                Clear();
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

    private sealed record CachedRankEnvelope(string RawJson, DateTimeOffset FetchedAtUtc);
}
