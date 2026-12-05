using System.Net;

namespace FocusGate.Agent.Poc.Services;

/// <summary>
/// Read-only coordinator for Windows LIFE RANK summaries (Phase 8).
///
/// Mirrors the Android `RankRepository`: performs one authenticated GET against
/// `/api/agent/rank`, validates the response strictly, caches the last valid
/// snapshot scoped to `(userId, deviceId)`, and never fabricates XP or mutates
/// Rank state on failure.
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

    public StoredRankSnapshot? Cached(string? userId, string? deviceId) =>
        _cache.Load(userId, deviceId);

    public bool ClearCacheIfMatches(string? userId, string? deviceId) =>
        _cache.ClearIfMatches(userId, deviceId);

    public void ClearCache() => _cache.Clear();

    public async Task<RankLoadResult> LoadAsync(
        string? apiBaseUrl,
        string? accessToken,
        string? userId,
        string? deviceId,
        CancellationToken cancellationToken = default,
        Func<bool>? canPersistCache = null)
    {
        if (string.IsNullOrWhiteSpace(accessToken))
        {
            return RankLoadResult.Unauthorized("Not signed in");
        }
        if (string.IsNullOrWhiteSpace(apiBaseUrl))
        {
            return RankLoadResult.Failed("Missing API base URL");
        }
        if (string.IsNullOrWhiteSpace(deviceId))
        {
            return RankLoadResult.Failed("Missing device registration");
        }

        string rawJson;
        try
        {
            rawJson = await _client.PullRankRawAsync(apiBaseUrl, accessToken, deviceId, cancellationToken);
        }
        catch (HttpRequestException ex)
        {
            if (cancellationToken.IsCancellationRequested)
            {
                throw new OperationCanceledException(cancellationToken);
            }
            if (ex.StatusCode == HttpStatusCode.Unauthorized)
            {
                return RankLoadResult.Unauthorized("Unauthorized");
            }
            if (ex.StatusCode == HttpStatusCode.Forbidden)
            {
                if (canPersistCache is null || canPersistCache())
                {
                    _cache.ClearIfMatches(userId, deviceId);
                }
                return RankLoadResult.Revoked("Device revoked or unknown");
            }
            return RankLoadResult.Failed($"Rank request failed ({(int?)ex.StatusCode ?? 0}): {ex.Message}");
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return RankLoadResult.Failed("Rank request timed out");
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception ex)
        {
            return RankLoadResult.Failed(ex.Message);
        }

        cancellationToken.ThrowIfCancellationRequested();

        RankClientSummary summary;
        try
        {
            summary = RankClientParser.Parse(rawJson);
        }
        catch (RankContractException ex)
        {
            return RankLoadResult.Failed(ex.Message);
        }

        cancellationToken.ThrowIfCancellationRequested();

        var fetchedAt = _utcNow();
        if (!string.IsNullOrWhiteSpace(userId) && (canPersistCache is null || canPersistCache()))
        {
            _cache.Save(userId, deviceId, rawJson, fetchedAt);
        }
        return RankLoadResult.Fresh(summary, fetchedAt);
    }
}
