using System.Net;

namespace FocusGate.Agent.Poc.Services;

/// <summary>
/// Read-only coordinator for Windows LIFE RANK summaries (Phase 8).
///
/// Mirrors the Android `RankRepository`: performs one authenticated GET against
/// `/api/agent/rank`, validates the response strictly, caches the last valid
/// snapshot separately from policy and usage queues, and never fabricates XP or
/// mutates Rank state on failure.
/// </summary>
public sealed class RankRepository
{
    private readonly AgentSyncClient _client;
    private readonly RankCacheStore _cache;
    private readonly Func<DateTimeOffset> _utcNow;

    public RankRepository(
        AgentSyncClient client,
        RankCacheStore cache,
        Func<DateTimeOffset>? utcNow = null)
    {
        _client = client;
        _cache = cache;
        _utcNow = utcNow ?? (() => DateTimeOffset.UtcNow);
    }

    public StoredRankSnapshot? Cached() => _cache.Load();

    public void ClearCache() => _cache.Clear();

    public async Task<RankLoadResult> LoadAsync(
        string? apiBaseUrl,
        string? accessToken,
        string? deviceId,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(accessToken))
        {
            return RankLoadResult.Unauthorized("Not signed in");
        }
        if (string.IsNullOrWhiteSpace(apiBaseUrl))
        {
            return RankLoadResult.Failed("Missing API base URL");
        }

        string rawJson;
        try
        {
            rawJson = await _client.PullRankRawAsync(apiBaseUrl, accessToken, deviceId, cancellationToken);
        }
        catch (HttpRequestException ex)
        {
            return ex.StatusCode switch
            {
                HttpStatusCode.Unauthorized => RankLoadResult.Unauthorized("Unauthorized"),
                HttpStatusCode.Forbidden => RankLoadResult.Revoked("Device revoked or unknown"),
                _ => RankLoadResult.Failed($"Rank request failed ({(int?)ex.StatusCode ?? 0}): {ex.Message}"),
            };
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return RankLoadResult.Failed("Rank request timed out");
        }
        catch (Exception ex)
        {
            return RankLoadResult.Failed(ex.Message);
        }

        RankClientSummary summary;
        try
        {
            summary = RankClientParser.Parse(rawJson);
        }
        catch (RankContractException ex)
        {
            return RankLoadResult.Failed(ex.Message);
        }

        var fetchedAt = _utcNow();
        _cache.Save(rawJson, fetchedAt);
        return RankLoadResult.Fresh(summary, fetchedAt);
    }
}
