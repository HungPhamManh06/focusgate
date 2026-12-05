using System.Net;
using System.Text;
using System.Text.Json;
using FocusGate.Agent.Poc.Services;
using Xunit;

namespace FocusGate.Agent.Tests;

public sealed class RankClientTests : IDisposable
{
    private readonly string _tempDir;

    public RankClientTests()
    {
        _tempDir = Path.Combine(Path.GetTempPath(), $"focusgate-rank-test-{Guid.NewGuid():N}");
        Directory.CreateDirectory(_tempDir);
    }

    public void Dispose()
    {
        if (Directory.Exists(_tempDir))
        {
            Directory.Delete(_tempDir, recursive: true);
        }
    }

    private static string ValidPayload(
        int contractVersion = 1,
        int seasonXp = 640,
        int lifetimeXp = 1200,
        int questProgress = 1,
        int questTarget = 2,
        int dailyCompleted = 1,
        int dailyTotal = 2,
        bool extraActiveQuest = false,
        bool incompleteDomains = false)
    {
        var domains = incompleteDomains
            ? new object[]
            {
                new { domain = "knowledge", xp = 210, tier = "bronze", nextTier = "silver", xpToNextTier = 290, percentToNextTier = 42 },
            }
            : new object[]
            {
                new { domain = "knowledge", xp = 210, tier = "bronze", nextTier = "silver", xpToNextTier = 290, percentToNextTier = 42 },
                new { domain = "english", xp = 150, tier = "bronze", nextTier = "silver", xpToNextTier = 350, percentToNextTier = 30 },
                new { domain = "career", xp = 180, tier = "bronze", nextTier = "silver", xpToNextTier = 320, percentToNextTier = 36 },
                new { domain = "health", xp = 60, tier = "iron", nextTier = "bronze", xpToNextTier = 40, percentToNextTier = 60 },
                new { domain = "personal", xp = 40, tier = "iron", nextTier = "bronze", xpToNextTier = 60, percentToNextTier = 40 },
            };

        var active = new List<object>
        {
            new
            {
                id = "q-1",
                title = "Deep Work Sprint",
                titleVi = "Phiên Tập Trung Sâu",
                period = "daily",
                domain = "career",
                status = "active",
                progress = questProgress,
                target = questTarget,
                xpReward = 30,
                xpGranted = 0,
                expiresAt = "2026-12-05T16:59:59.000Z",
            },
        };

        if (extraActiveQuest)
        {
            for (var i = 2; i <= 7; i++)
            {
                active.Add(new
                {
                    id = $"q-{i}",
                    title = $"Quest {i}",
                    titleVi = $"Nhiệm vụ {i}",
                    period = "daily",
                    domain = "knowledge",
                    status = "active",
                    progress = 0,
                    target = 1,
                    xpReward = 20,
                    xpGranted = 0,
                    expiresAt = "2026-12-05T16:59:59.000Z",
                });
            }
        }

        var payload = new
        {
            contractVersion,
            seasonXp,
            lifetimeXp,
            tier = new
            {
                tier = "silver",
                tierIndex = 2,
                nextTier = "gold",
                xpToNextTier = 360,
                percentToNextTier = 28,
                isMaxTier = false,
            },
            season = new
            {
                id = "2026-s1",
                label = "Season 1 · Discipline",
                startsAt = "2026-01-01T00:00:00.000Z",
                endsAt = "2026-04-01T00:00:00.000Z",
                totalDays = 90,
                remainingDays = 18,
                timezone = "Asia/Ho_Chi_Minh",
                isActive = true,
            },
            domains,
            challenges = new
            {
                daily = new { total = dailyTotal, completed = dailyCompleted },
                weekly = new { total = 2, completed = 1 },
                dailyXp = 90,
                dailyCap = 180,
                active,
            },
            boss = new
            {
                title = "Weekly Deep Output",
                titleVi = "Boss Tuần Chuyên Sâu",
                domain = "career",
                progress = 3,
                target = 5,
                percent = 60,
                status = "active",
                xpReward = 120,
                xpGranted = 0,
            },
            identity = new
            {
                badge = new
                {
                    title = "First Spark",
                    titleVi = "Tia Lửa Đầu",
                    icon = "✦",
                    color = "#f59e0b",
                },
                title = new
                {
                    title = "Night Builder",
                    titleVi = "Người Xây Đêm",
                    icon = "◆",
                    color = "#38bdf8",
                },
            },
            recentAchievements = new[]
            {
                new
                {
                    achievementTitle = "Career Builder",
                    achievementTitleVi = "Xây Dựng Sự Nghiệp",
                    cosmeticTitle = "First Spark",
                    cosmeticTitleVi = "Tia Lửa Đầu",
                    cosmeticIcon = "✦",
                    cosmeticColor = "#f59e0b",
                    unlockedAt = "2026-12-05T07:30:00.000Z",
                    xpGranted = 25,
                },
            },
            updatedAt = "2026-12-05T08:00:00.000Z",
        };

        return JsonSerializer.Serialize(payload);
    }

    [Fact]
    public void RankClientParser_ParsesValidContractAndPreservesBilingualFields()
    {
        var summary = RankClientParser.Parse(ValidPayload());

        Assert.Equal(1, summary.ContractVersion);
        Assert.Equal(640, summary.SeasonXp);
        Assert.Equal(1200, summary.LifetimeXp);
        Assert.Equal("silver", summary.Tier.Tier);
        Assert.Equal("gold", summary.Tier.NextTier);
        Assert.Equal(360, summary.Tier.XpToNextTier);
        Assert.Equal(28, summary.Tier.PercentToNextTier);
        Assert.Equal(18, summary.Season?.RemainingDays);
        Assert.Equal(5, summary.Domains.Count);
        Assert.Equal(1, summary.Challenges.Daily.Completed);
        Assert.Equal(2, summary.Challenges.Daily.Total);
        Assert.Equal("Phiên Tập Trung Sâu", summary.Challenges.Active[0].TitleVi);
        Assert.Equal("Boss Tuần Chuyên Sâu", summary.Boss?.TitleVi);
        Assert.Equal("Tia Lửa Đầu", summary.Identity.Badge?.TitleVi);
        Assert.Equal("Xây Dựng Sự Nghiệp", summary.RecentAchievements[0].AchievementTitleVi);
    }

    [Fact]
    public void RankClientParser_RejectsMalformedAndInconsistentPayloads()
    {
        Assert.Throws<RankContractException>(() => RankClientParser.Parse("{not json"));
        Assert.Throws<RankContractException>(() => RankClientParser.Parse(ValidPayload(contractVersion: 2)));
        Assert.Throws<RankContractException>(() => RankClientParser.Parse(ValidPayload(seasonXp: 500, lifetimeXp: 400)));
        Assert.Throws<RankContractException>(() => RankClientParser.Parse(ValidPayload(questProgress: 5, questTarget: 2)));
        Assert.Throws<RankContractException>(() => RankClientParser.Parse(ValidPayload(dailyCompleted: 3, dailyTotal: 2)));
        Assert.Throws<RankContractException>(() => RankClientParser.Parse(ValidPayload(extraActiveQuest: true)));
        Assert.Throws<RankContractException>(() => RankClientParser.Parse(ValidPayload(incompleteDomains: true)));
    }

    [Fact]
    public async Task RankRepository_SendsGetWithBearerTokenAndPreservesCacheOn401And403()
    {
        var cache = new RankCacheStore(Path.Combine(_tempDir, "rank-cache.json"));
        var queue = new OfflineUsageQueue(Path.Combine(_tempDir, "usage-queue.json"));
        var seenMethods = new List<HttpMethod>();
        var seenAuth = new List<string?>();
        var seenUris = new List<string>();
        var statusToReturn = HttpStatusCode.OK;
        var bodyToReturn = ValidPayload();

        using var http = new HttpClient(new StubHandler(req =>
        {
            seenMethods.Add(req.Method);
            seenAuth.Add(req.Headers.Authorization?.ToString());
            seenUris.Add(req.RequestUri?.ToString() ?? "");
            return new HttpResponseMessage(statusToReturn)
            {
                Content = new StringContent(bodyToReturn, Encoding.UTF8, "application/json"),
            };
        }));
        using var client = new AgentSyncClient(http);
        var now = new DateTimeOffset(2026, 12, 5, 8, 5, 0, TimeSpan.Zero);
        var repo = new RankRepository(client, cache, () => now);

        // Fresh 200 GET
        var fresh = await repo.LoadAsync("http://localhost:3000", "jwt-abc", "user-1", "dev-win-1");
        Assert.Equal(RankLoadStatus.Fresh, fresh.Status);
        Assert.Equal(640, fresh.Summary?.SeasonXp);
        Assert.Equal([HttpMethod.Get], seenMethods);
        Assert.Equal(["Bearer jwt-abc"], seenAuth);
        Assert.Contains("/api/agent/rank?deviceId=dev-win-1", seenUris[0]);
        Assert.Equal(0, queue.Count); // Read-only Rank never writes to usage queue

        // 401 Unauthorized -> explicit error, does not wipe prior valid cache or emit 0 XP
        statusToReturn = HttpStatusCode.Unauthorized;
        bodyToReturn = """{"error":"unauthorized"}""";
        var unauth = await repo.LoadAsync("http://localhost:3000", "bad-jwt", "user-1", "dev-win-1");
        Assert.Equal(RankLoadStatus.Unauthorized, unauth.Status);
        Assert.Null(unauth.Summary);
        Assert.Equal(640, repo.Cached("user-1", "dev-win-1")?.Summary.SeasonXp);

        // 403 Revoked -> explicit revoked status
        statusToReturn = HttpStatusCode.Forbidden;
        bodyToReturn = """{"error":"revoked"}""";
        var revoked = await repo.LoadAsync("http://localhost:3000", "jwt-abc", "user-1", "dev-win-1");
        Assert.Equal(RankLoadStatus.Revoked, revoked.Status);
        Assert.Null(revoked.Summary);
    }

    [Fact]
    public async Task RankRepository_ReturnsFailedOnMalformedOr503WithoutReplacingCache()
    {
        var cachePath = Path.Combine(_tempDir, "rank-cache.json");
        var cache = new RankCacheStore(cachePath);
        cache.Save("user-1", "dev-1", ValidPayload(seasonXp: 520, lifetimeXp: 900), new DateTimeOffset(2026, 12, 5, 7, 0, 0, TimeSpan.Zero));

        using var http503 = new HttpClient(new StubHandler(_ =>
            new HttpResponseMessage(HttpStatusCode.ServiceUnavailable)
            {
                Content = new StringContent("""{"error":{"code":"rank_read_failed"}}""", Encoding.UTF8, "application/json"),
            }));
        using var client503 = new AgentSyncClient(http503);
        var repo503 = new RankRepository(client503, cache);
        var fail503 = await repo503.LoadAsync("http://localhost:3000", "jwt", "user-1", "dev-1");
        Assert.Equal(RankLoadStatus.Failed, fail503.Status);
        Assert.Equal(520, cache.Load("user-1", "dev-1")?.Summary.SeasonXp);

        // Corrupted cache file is discarded cleanly on Load() rather than crashing.
        File.WriteAllText(cachePath, "{corrupt");
        Assert.Null(cache.Load("user-1", "dev-1"));
        Assert.False(File.Exists(cachePath));

        // Network failure (offline / DNS / socket error) keeps valid cache intact.
        cache.Save("user-1", "dev-1", ValidPayload(seasonXp: 610, lifetimeXp: 1100), new DateTimeOffset(2026, 12, 5, 7, 30, 0, TimeSpan.Zero));
        using var httpOffline = new HttpClient(new StubHandler(_ => throw new HttpRequestException("Network unreachable")));
        using var clientOffline = new AgentSyncClient(httpOffline);
        var repoOffline = new RankRepository(clientOffline, cache);
        var failOffline = await repoOffline.LoadAsync("http://localhost:3000", "jwt", "user-1", "dev-1");
        Assert.Equal(RankLoadStatus.Failed, failOffline.Status);
        Assert.Equal(610, cache.Load("user-1", "dev-1")?.Summary.SeasonXp);
    }

    [Fact]
    public void RankCacheStore_IsolatesByAccountAndDeviceAndRejectsUnsupportedVersions()
    {
        var cachePath = Path.Combine(_tempDir, "rank-cache-isolated.json");
        var cache = new RankCacheStore(cachePath);
        var fetched = new DateTimeOffset(2026, 12, 5, 8, 0, 0, TimeSpan.Zero);

        cache.Save("user-A", "dev-A1", ValidPayload(seasonXp: 640, lifetimeXp: 1200), fetched);

        // Same account + same device -> cache hit.
        Assert.Equal(640, cache.Load("user-A", "dev-A1")?.Summary.SeasonXp);

        // Same account + different device -> cache miss.
        Assert.Null(cache.Load("user-A", "dev-A2"));

        // Different account -> cannot read account A's cache.
        Assert.Null(cache.Load("user-B", "dev-A1"));
        Assert.Null(cache.Load("user-B", "dev-B1"));

        // Account switch: clearing and saving user B never surfaces user A's data.
        cache.Clear();
        cache.Save("user-B", "dev-B1", ValidPayload(seasonXp: 120, lifetimeXp: 240), fetched);
        Assert.Null(cache.Load("user-A", "dev-A1"));
        Assert.Equal(120, cache.Load("user-B", "dev-B1")?.Summary.SeasonXp);

        // Missing credentials / unknown userId -> never leaks cached Rank data.
        Assert.Null(cache.Load(null, "dev-B1"));
        Assert.Null(cache.Load("", "dev-B1"));
        Assert.Null(cache.Load("user-B", null));

        // Legacy un-enveloped raw summary JSON without userId/deviceId -> discarded cleanly.
        File.WriteAllText(cachePath, ValidPayload());
        Assert.Null(cache.Load("user-B", "dev-B1"));
        Assert.False(File.Exists(cachePath));

        // Envelope missing fetchedAtUtc -> discarded cleanly.
        var missingFetchedAt = JsonSerializer.Serialize(new
        {
            userId = "user-B",
            deviceId = "dev-B1",
            contractVersion = 1,
            rawJson = ValidPayload(),
        });
        File.WriteAllText(cachePath, missingFetchedAt);
        Assert.Null(cache.Load("user-B", "dev-B1"));
        Assert.False(File.Exists(cachePath));

        // Unsupported contractVersion in envelope -> discarded cleanly.
        var badEnvelope = JsonSerializer.Serialize(new
        {
            userId = "user-B",
            deviceId = "dev-B1",
            contractVersion = 99,
            rawJson = ValidPayload(),
            fetchedAtUtc = fetched,
        });
        File.WriteAllText(cachePath, badEnvelope);
        Assert.Null(cache.Load("user-B", "dev-B1"));
        Assert.False(File.Exists(cachePath));
    }

    [Fact]
    public void RankClientParser_MatchesSharedCrossPlatformFixtures()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        string? fixturePath = null;
        while (dir is not null)
        {
            var candidate = Path.Combine(dir.FullName, "packages", "shared-contracts", "fixtures", "rank-client-fixtures.json");
            if (File.Exists(candidate))
            {
                fixturePath = candidate;
                break;
            }
            dir = dir.Parent;
        }
        Assert.NotNull(fixturePath);

        using var doc = JsonDocument.Parse(File.ReadAllText(fixturePath!));
        var fixtures = doc.RootElement.GetProperty("fixtures");
        Assert.True(fixtures.GetArrayLength() >= 30);

        foreach (var entry in fixtures.EnumerateArray())
        {
            var name = entry.GetProperty("name").GetString()!;
            var expectedValid = entry.GetProperty("valid").GetBoolean();
            var rawPayload = entry.GetProperty("payload").GetRawText();

            var actualValid = true;
            try
            {
                RankClientParser.Parse(rawPayload);
            }
            catch (RankContractException)
            {
                actualValid = false;
            }
            Assert.True(expectedValid == actualValid, $"Fixture '{name}' expected valid={expectedValid}, got {actualValid}");
        }
    }

    [Fact]
    public void RankClientParser_EnforcesStrictIso8601WithExplicitTimezoneAndValidCalendarDay()
    {
        Assert.True(RankClientParser.IsValidIsoTimestamp("2026-12-05T08:00:00.000Z"));
        Assert.True(RankClientParser.IsValidIsoTimestamp("2026-12-05T15:00:00+07:00"));
        Assert.True(RankClientParser.IsValidIsoTimestamp("2026-12-05T14:32:38.917+00:00"));
        Assert.True(RankClientParser.IsValidIsoTimestamp("2024-02-29T08:00:00Z"));

        Assert.False(RankClientParser.IsValidIsoTimestamp("2026-12-05"));
        Assert.False(RankClientParser.IsValidIsoTimestamp("2026-12-05T08:00:00"));
        Assert.False(RankClientParser.IsValidIsoTimestamp("2026-02-30T08:00:00Z"));
        Assert.False(RankClientParser.IsValidIsoTimestamp("2026-02-29T08:00:00Z"));
        Assert.False(RankClientParser.IsValidIsoTimestamp("not-a-timestamp"));
        Assert.False(RankClientParser.IsValidIsoTimestamp(""));
        Assert.False(RankClientParser.IsValidIsoTimestamp("2026-12-05T08:00:00+20:00"));
    }

    [Fact]
    public async Task RankSessionCoordinator_DiscardsStaleSlowResponseAfterAccountSwitchAndDoesNotBlockNewSession()
    {
        var cache = new RankCacheStore(Path.Combine(_tempDir, "race-switch-cache.json"));
        var userATcs = new TaskCompletionSource<HttpResponseMessage>(TaskCreationOptions.RunContinuationsAsynchronously);
        var userARequestStarted = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var seenTokens = new List<string>();

        using var http = new HttpClient(new AsyncStubHandler(async (req, ct) =>
        {
            var token = req.Headers.Authorization?.Parameter ?? "";
            seenTokens.Add(token);
            if (token == "token-A")
            {
                userARequestStarted.TrySetResult();
                // Intentionally wait on TCS without obeying ct to simulate a slow/hung transport
                // that still resolves later after account switch!
                return await userATcs.Task;
            }
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(ValidPayload(seasonXp: 120, lifetimeXp: 240), Encoding.UTF8, "application/json"),
            };
        }));
        using var client = new AgentSyncClient(http);
        var repo = new RankRepository(client, cache);
        using var coordinator = new RankSessionCoordinator(repo);

        coordinator.SetCredentials(new AgentCredentials(
            "http://localhost:3000", "dev-A", "PC-A", "token-A", "ref-A", DateTimeOffset.UtcNow, "user-A"));

        var slowTaskA = coordinator.RefreshAsync();
        await userARequestStarted.Task;

        // Account switch while Account A's request is still hung: must NOT block Account B!
        coordinator.SetCredentials(new AgentCredentials(
            "http://localhost:3000", "dev-B", "PC-B", "token-B", "ref-B", DateTimeOffset.UtcNow, "user-B"));
        await coordinator.RefreshAsync();

        Assert.Equal(RankLoadStatus.Fresh, coordinator.CurrentState.LastStatus);
        Assert.Equal(120, coordinator.CurrentState.Summary?.SeasonXp);
        Assert.True(coordinator.CurrentState.SessionVerified);
        Assert.Equal(120, cache.Load("user-B", "dev-B")?.Summary.SeasonXp);

        // Now Account A's slow request finally returns 640 XP -> must be discarded completely!
        userATcs.TrySetResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(ValidPayload(seasonXp: 640, lifetimeXp: 1200), Encoding.UTF8, "application/json"),
        });
        await slowTaskA;

        Assert.Equal(120, coordinator.CurrentState.Summary?.SeasonXp);
        Assert.Equal("user-B", coordinator.CurrentCredentials?.UserId);
        Assert.Equal(120, cache.Load("user-B", "dev-B")?.Summary.SeasonXp);
        Assert.Null(cache.Load("user-A", "dev-A"));
        Assert.Equal(["token-A", "token-B"], seenTokens);
    }

    [Fact]
    public async Task RankSessionCoordinator_DiscardsSlowResponseAfterSignOut()
    {
        var cache = new RankCacheStore(Path.Combine(_tempDir, "race-signout-cache.json"));
        var userATcs = new TaskCompletionSource<HttpResponseMessage>(TaskCreationOptions.RunContinuationsAsynchronously);
        var userARequestStarted = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var clearedCreds = false;

        using var http = new HttpClient(new AsyncStubHandler(async (_, _) =>
        {
            userARequestStarted.TrySetResult();
            return await userATcs.Task;
        }));
        using var client = new AgentSyncClient(http);
        var repo = new RankRepository(client, cache);
        using var coordinator = new RankSessionCoordinator(
            repo,
            clearCredentials: () => clearedCreds = true);

        coordinator.SetCredentials(new AgentCredentials(
            "http://localhost:3000", "dev-A", "PC-A", "token-A", "ref-A", DateTimeOffset.UtcNow, "user-A"));
        var slowTask = coordinator.RefreshAsync();
        await userARequestStarted.Task;

        coordinator.SignOut();
        Assert.True(clearedCreds);
        Assert.Null(coordinator.CurrentCredentials);
        Assert.Null(coordinator.CurrentState.Summary);
        Assert.False(coordinator.CurrentState.SessionVerified);

        userATcs.TrySetResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(ValidPayload(seasonXp: 640, lifetimeXp: 1200), Encoding.UTF8, "application/json"),
        });
        await slowTask;

        Assert.Null(coordinator.CurrentState.Summary);
        Assert.False(coordinator.CurrentState.SessionVerified);
        Assert.Null(cache.Load("user-A", "dev-A"));
    }

    [Fact]
    public async Task RankSessionCoordinator_401RefreshesSameAccountAndRetriesOnce()
    {
        var cache = new RankCacheStore(Path.Combine(_tempDir, "refresh-ok-cache.json"));
        AgentCredentials? persisted = null;
        var seenTokens = new List<string>();

        using var http = new HttpClient(new StubHandler(req =>
        {
            var token = req.Headers.Authorization?.Parameter ?? "";
            seenTokens.Add(token);
            if (token == "expired-jwt")
            {
                return new HttpResponseMessage(HttpStatusCode.Unauthorized)
                {
                    Content = new StringContent("""{"error":"expired"}""", Encoding.UTF8, "application/json"),
                };
            }
            return new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(ValidPayload(seasonXp: 777, lifetimeXp: 1400), Encoding.UTF8, "application/json"),
            };
        }));
        using var client = new AgentSyncClient(http);
        var repo = new RankRepository(client, cache);
        using var coordinator = new RankSessionCoordinator(
            repo,
            saveCredentials: creds => persisted = creds,
            refreshSessionAsync: (_, _) =>
                Task.FromResult<SupabaseAuthResult?>(new SupabaseAuthResult("fresh-jwt", "fresh-ref", "user-1")));

        coordinator.SetCredentials(new AgentCredentials(
            "http://localhost:3000", "dev-1", "PC-1", "expired-jwt", "old-ref", DateTimeOffset.UtcNow, "user-1"));

        await coordinator.RefreshAsync();

        Assert.Equal(["expired-jwt", "fresh-jwt"], seenTokens);
        Assert.Equal(RankLoadStatus.Fresh, coordinator.CurrentState.LastStatus);
        Assert.Equal(777, coordinator.CurrentState.Summary?.SeasonXp);
        Assert.True(coordinator.CurrentState.SessionVerified);
        Assert.Equal("fresh-jwt", persisted?.AccessToken);
        Assert.Equal("fresh-ref", persisted?.RefreshToken);
        Assert.False(persisted?.SessionInvalidated ?? true);
    }

    [Fact]
    public async Task RankSessionCoordinator_401RejectsMismatchedRefreshUserAndFailedRefreshNeverShowsCache()
    {
        var cache = new RankCacheStore(Path.Combine(_tempDir, "refresh-fail-cache.json"));
        cache.Save("user-1", "dev-1", ValidPayload(seasonXp: 500, lifetimeXp: 900), DateTimeOffset.UtcNow);
        AgentCredentials? persisted = null;

        using var http = new HttpClient(new StubHandler(_ =>
            new HttpResponseMessage(HttpStatusCode.Unauthorized)
            {
                Content = new StringContent("""{"error":"unauthorized"}""", Encoding.UTF8, "application/json"),
            }));
        using var client = new AgentSyncClient(http);
        var repo = new RankRepository(client, cache);

        // Case 1: Refresh returns a DIFFERENT userId -> must NOT retry under old account!
        using var mismatchCoord = new RankSessionCoordinator(
            repo,
            saveCredentials: creds => persisted = creds,
            refreshSessionAsync: (_, _) =>
                Task.FromResult<SupabaseAuthResult?>(new SupabaseAuthResult("other-jwt", "other-ref", "user-2")));
        mismatchCoord.SetCredentials(new AgentCredentials(
            "http://localhost:3000", "dev-1", "PC-1", "expired-jwt", "old-ref", DateTimeOffset.UtcNow, "user-1"));
        await mismatchCoord.RefreshAsync();

        Assert.Equal(RankLoadStatus.Unauthorized, mismatchCoord.CurrentState.LastStatus);
        Assert.Null(mismatchCoord.CurrentState.Summary);
        Assert.False(mismatchCoord.CurrentState.SessionVerified);
        Assert.True(persisted?.SessionInvalidated ?? false);
        Assert.Null(cache.Load("user-1", "dev-1"));

        // Case 2: Restart with invalidated credentials while offline -> NEVER shows cache!
        using var offlineHttp = new HttpClient(new StubHandler(_ => throw new HttpRequestException("Offline")));
        using var offlineClient = new AgentSyncClient(offlineHttp);
        var offlineRepo = new RankRepository(offlineClient, cache);
        using var restartedCoord = new RankSessionCoordinator(offlineRepo);
        restartedCoord.SetCredentials(persisted);
        await restartedCoord.RefreshAsync();

        Assert.Equal(RankLoadStatus.Unauthorized, restartedCoord.CurrentState.LastStatus);
        Assert.Null(restartedCoord.CurrentState.Summary);
        Assert.False(restartedCoord.CurrentState.SessionVerified);
    }

    [Fact]
    public void RankCacheStore_ClearIfMatchesNeverDeletesNewlySignedInSessionCache()
    {
        var cache = new RankCacheStore(Path.Combine(_tempDir, "conditional-clear-cache.json"));
        var now = DateTimeOffset.UtcNow;

        cache.Save("user-B", "dev-B1", ValidPayload(seasonXp: 320, lifetimeXp: 640), now);

        // Old session cleanup for (user-A, dev-A1) or (user-B, dev-B2) must NOT delete user-B's dev-B1 cache
        Assert.False(cache.ClearIfMatches("user-A", "dev-A1"));
        Assert.False(cache.ClearIfMatches("user-B", "dev-B2"));
        Assert.Equal(320, cache.Load("user-B", "dev-B1")?.Summary.SeasonXp);

        // Exact match (user-B, dev-B1) deletes it
        Assert.True(cache.ClearIfMatches("user-B", "dev-B1"));
        Assert.Null(cache.Load("user-B", "dev-B1"));
    }

    [Fact]
    public async Task RankSessionCoordinator_403RevokedDeletesCacheAndRestartDoesNotResurfaceIt()
    {
        var cachePath = Path.Combine(_tempDir, "revoked-cache.json");
        var cache = new RankCacheStore(cachePath);
        cache.Save("user-1", "dev-revoked", ValidPayload(seasonXp: 880, lifetimeXp: 1500), DateTimeOffset.UtcNow);
        AgentCredentials? persisted = null;

        using var http = new HttpClient(new StubHandler(_ =>
            new HttpResponseMessage(HttpStatusCode.Forbidden)
            {
                Content = new StringContent("""{"error":{"code":"device_revoked"}}""", Encoding.UTF8, "application/json"),
            }));
        using var client = new AgentSyncClient(http);
        var repo = new RankRepository(client, cache);
        using var coordinator = new RankSessionCoordinator(
            repo,
            saveCredentials: creds => persisted = creds);

        coordinator.SetCredentials(new AgentCredentials(
            "http://localhost:3000", "dev-revoked", "PC-1", "jwt-1", "ref-1", DateTimeOffset.UtcNow, "user-1"));
        await coordinator.RefreshAsync();

        Assert.Equal(RankLoadStatus.Revoked, coordinator.CurrentState.LastStatus);
        Assert.Null(coordinator.CurrentState.Summary);
        Assert.False(coordinator.CurrentState.SessionVerified);
        Assert.False(File.Exists(cachePath));
        Assert.Null(cache.Load("user-1", "dev-revoked"));

        // Simulated restart with saved invalidated credentials -> never falls back to revoked snapshot
        using var restarted = new RankSessionCoordinator(repo);
        restarted.SetCredentials(persisted);
        await restarted.RefreshAsync();
        Assert.Null(restarted.CurrentState.Summary);
    }

    [Fact]
    public async Task RankSessionCoordinator_NetworkOr5xxPreservesValidSameIdentityCacheAsStale()
    {
        var cache = new RankCacheStore(Path.Combine(_tempDir, "offline-cache.json"));
        var savedAt = new DateTimeOffset(2026, 12, 5, 7, 45, 0, TimeSpan.Zero);
        cache.Save("user-1", "dev-1", ValidPayload(seasonXp: 640, lifetimeXp: 1200), savedAt);

        using var http503 = new HttpClient(new StubHandler(_ =>
            new HttpResponseMessage(HttpStatusCode.ServiceUnavailable)
            {
                Content = new StringContent("""{"error":{"code":"rank_read_failed"}}""", Encoding.UTF8, "application/json"),
            }));
        using var client503 = new AgentSyncClient(http503);
        var repo503 = new RankRepository(client503, cache);
        using var coordinator = new RankSessionCoordinator(repo503);

        coordinator.SetCredentials(new AgentCredentials(
            "http://localhost:3000", "dev-1", "PC-1", "jwt-1", "ref-1", DateTimeOffset.UtcNow, "user-1"));
        // Before verification, cache is not exposed
        Assert.Null(coordinator.CurrentState.Summary);

        await coordinator.RefreshAsync();

        Assert.Equal(RankLoadStatus.Failed, coordinator.CurrentState.LastStatus);
        Assert.True(coordinator.CurrentState.IsStale);
        Assert.Equal(640, coordinator.CurrentState.Summary?.SeasonXp);
        Assert.Equal(savedAt, coordinator.CurrentState.FetchedAtUtc);
    }

    [Fact]
    public async Task RankSessionCoordinator_MarshalsStateUpdatesToUiDispatcherAndStopsAfterDispose()
    {
        var cache = new RankCacheStore(Path.Combine(_tempDir, "ui-dispatch-cache.json"));
        var dispatchedCount = 0;
        var seenStates = new List<RankSessionState>();
        using var http = new HttpClient(new StubHandler(_ =>
            new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(ValidPayload(seasonXp: 420, lifetimeXp: 800), Encoding.UTF8, "application/json"),
            }));
        using var client = new AgentSyncClient(http);
        var repo = new RankRepository(client, cache);
        using var coordinator = new RankSessionCoordinator(
            repo,
            dispatchToUi: action =>
            {
                Interlocked.Increment(ref dispatchedCount);
                action();
            });
        coordinator.StateChanged += s => seenStates.Add(s);

        coordinator.SetCredentials(new AgentCredentials(
            "http://localhost:3000", "dev-1", "PC-1", "jwt-1", null, DateTimeOffset.UtcNow, "user-1"));
        await coordinator.RefreshAsync();

        Assert.True(dispatchedCount >= 2);
        Assert.Contains(seenStates, s => s.LastStatus == RankLoadStatus.Fresh && s.Summary?.SeasonXp == 420);

        var countBeforeDispose = seenStates.Count;
        coordinator.Dispose();
        coordinator.SignOut();
        Assert.Equal(countBeforeDispose, seenStates.Count);
    }

    [Fact]
    public void RankSummaryPresenter_FormatsFreshStaleAndErrorStatesDistinctly()
    {
        var summary = RankClientParser.Parse(ValidPayload());
        var fetched = new DateTimeOffset(2026, 12, 5, 8, 0, 0, TimeSpan.Zero);

        var liveEn = RankSummaryPresenter.Format(summary, fetched, stale: false, errorMessage: null, isVi: false, loading: false);
        Assert.True(liveEn.HasData);
        Assert.False(liveEn.IsStale);
        Assert.Contains("Silver", liveEn.Headline);
        Assert.Contains("640 XP", liveEn.Headline);
        Assert.Contains("18d left", liveEn.Headline);
        Assert.Contains("Quests D 1/2", liveEn.Subline);
        Assert.Contains("Boss 3/5", liveEn.Subline);

        var staleVi = RankSummaryPresenter.Format(summary, fetched, stale: true, errorMessage: "Offline", isVi: true, loading: false);
        Assert.True(staleVi.IsStale);
        Assert.Contains("Bạc", staleVi.Headline);
        Assert.Contains("Ngoại tuyến", staleVi.StatusBadge);

        var errEn = RankSummaryPresenter.Format(summary: null, fetchedAtUtc: null, stale: false, errorMessage: "Server error (503)", isVi: false, loading: false);
        Assert.False(errEn.HasData);
        Assert.True(errEn.IsError);
        Assert.Equal(0, errEn.ProgressPercent);
        Assert.DoesNotContain("0 XP", errEn.Headline);

        var revokedEn = RankSummaryPresenter.Format(summary: null, fetchedAtUtc: null, stale: false, errorMessage: "Device revoked", isVi: false, loading: false, lastStatus: RankLoadStatus.Revoked);
        Assert.False(revokedEn.HasData);
        Assert.True(revokedEn.IsError);
        Assert.Equal("Revoked", revokedEn.StatusBadge);
        Assert.Contains("revoked", revokedEn.Headline, StringComparison.OrdinalIgnoreCase);

        var unauthEn = RankSummaryPresenter.Format(summary: null, fetchedAtUtc: null, stale: false, errorMessage: "Unauthorized", isVi: false, loading: false, lastStatus: RankLoadStatus.Unauthorized);
        Assert.False(unauthEn.HasData);
        Assert.True(unauthEn.IsError);
        Assert.Equal("Sign in required", unauthEn.StatusBadge);
        Assert.Contains("Sign in", unauthEn.Headline);
    }

    [Fact]
    public async Task RankSessionCoordinator_WebViewTransitionDiscardedWhenSignedOutMidRegistration()
    {
        var cache = new RankCacheStore(Path.Combine(_tempDir, "transition-signout-cache.json"));
        var regTcs = new TaskCompletionSource<DeviceRegistrationResult>(TaskCreationOptions.RunContinuationsAsynchronously);
        var regStarted = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var savedCount = 0;

        using var http = new HttpClient(new StubHandler(_ =>
            new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(ValidPayload(seasonXp: 999, lifetimeXp: 1500), Encoding.UTF8, "application/json"),
            }));
        using var client = new AgentSyncClient(http);
        var repo = new RankRepository(client, cache);
        using var coordinator = new RankSessionCoordinator(
            repo,
            saveCredentials: _ => Interlocked.Increment(ref savedCount));

        var transitionTask = coordinator.ApplySessionTransitionAsync(
            accessToken: "token-A",
            refreshToken: "ref-A",
            sessionUserId: "user-A",
            apiBaseUrl: "http://localhost:3000",
            deviceName: "PC-A",
            registerDeviceAsync: async (_, _, _, _) =>
            {
                regStarted.TrySetResult();
                return await regTcs.Task;
            });

        await regStarted.Task;
        coordinator.SignOut();

        regTcs.TrySetResult(new DeviceRegistrationResult("dev-A", "PC-A", "windows", "active", "user-A"));
        var applied = await transitionTask;

        Assert.Null(applied);
        Assert.Equal(0, savedCount);
        Assert.Null(coordinator.CurrentCredentials);
        Assert.Null(coordinator.CurrentState.Summary);
    }

    private sealed class StubHandler(Func<HttpRequestMessage, HttpResponseMessage> responder) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            => Task.FromResult(responder(request));
    }

    private sealed class AsyncStubHandler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> responder) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            => responder(request, cancellationToken);
    }
}
