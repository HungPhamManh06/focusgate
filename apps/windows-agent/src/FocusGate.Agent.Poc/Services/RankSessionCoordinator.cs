namespace FocusGate.Agent.Poc.Services;

public sealed record RankSessionSnapshot(
    string? UserId,
    string? DeviceId,
    string? AccessToken,
    string? RefreshToken,
    string? ApiBaseUrl,
    bool SessionInvalidated);

public sealed record RankSessionState(
    RankClientSummary? Summary,
    DateTimeOffset? FetchedAtUtc,
    bool IsStale,
    string? ErrorMessage,
    RankLoadStatus? LastStatus,
    bool IsLoading,
    bool SessionVerified,
    long Generation)
{
    public static readonly RankSessionState Empty = new(
        Summary: null,
        FetchedAtUtc: null,
        IsStale: false,
        ErrorMessage: null,
        LastStatus: null,
        IsLoading: false,
        SessionVerified: false,
        Generation: 0);
}

/// <summary>
/// Thread-safe coordinator for Windows Rank session transitions and async fetches (Phase 9).
///
/// Guarantees:
/// - Snapshots `(UserId, DeviceId, AccessToken, ApiBaseUrl)` at request start.
/// - Cancels prior requests and increments monotonic generation on sign-out, account
///   switch, device change, or new refresh without blocking the new session.
/// - Marshals UI state notifications safely via the provided UI dispatcher and checks
///   disposal + generation + identity before applying any result.
/// - Handles 401 refresh-once (with same-account verification), 403 targeted cache
///   invalidation, and offline/5xx stale fallback only for verified non-invalidated sessions.
/// </summary>
public sealed class RankSessionCoordinator : IDisposable
{
    private readonly RankRepository _repository;
    private readonly Action<AgentCredentials>? _saveCredentials;
    private readonly Action? _clearCredentials;
    private readonly Func<string, CancellationToken, Task<SupabaseAuthResult?>>? _refreshSessionAsync;
    private readonly Action<Action> _dispatchToUi;
    private readonly object _gate = new();

    private AgentCredentials? _credentials;
    private RankSessionState _state = RankSessionState.Empty;
    private CancellationTokenSource? _activeRankCts;
    private CancellationTokenSource? _activeTransitionCts;
    private long _requestGeneration;
    private long _transitionGeneration;
    private bool _disposed;

    public RankSessionCoordinator(
        RankRepository repository,
        Action<AgentCredentials>? saveCredentials = null,
        Action? clearCredentials = null,
        Func<string, CancellationToken, Task<SupabaseAuthResult?>>? refreshSessionAsync = null,
        Action<Action>? dispatchToUi = null)
    {
        _repository = repository;
        _saveCredentials = saveCredentials;
        _clearCredentials = clearCredentials;
        _refreshSessionAsync = refreshSessionAsync;
        _dispatchToUi = dispatchToUi ?? (action => action());
    }

    public event Action<RankSessionState>? StateChanged;

    public RankSessionState CurrentState
    {
        get
        {
            lock (_gate)
            {
                return _state;
            }
        }
    }

    public AgentCredentials? CurrentCredentials
    {
        get
        {
            lock (_gate)
            {
                return _credentials;
            }
        }
    }

    /// <summary>
    /// Replaces the active credentials (for startup load or session update) without
    /// ever displaying cached Rank before verification.
    /// </summary>
    public void SetCredentials(AgentCredentials? credentials, bool forceReset = false)
    {
        CancellationTokenSource? toCancelRank = null;
        RankSessionState? stateToEmit = null;

        lock (_gate)
        {
            if (_disposed) return;

            var identityChanged =
                forceReset ||
                !string.Equals(_credentials?.UserId, credentials?.UserId, StringComparison.Ordinal) ||
                !string.Equals(_credentials?.DeviceId, credentials?.DeviceId, StringComparison.Ordinal) ||
                credentials is null;

            _credentials = credentials;

            if (identityChanged || credentials?.SessionInvalidated == true)
            {
                toCancelRank = _activeRankCts;
                _activeRankCts = null;
                var gen = ++_requestGeneration;

                _state = new RankSessionState(
                    Summary: null,
                    FetchedAtUtc: null,
                    IsStale: false,
                    ErrorMessage: credentials?.SessionInvalidated == true
                        ? "Session expired — please sign in again."
                        : null,
                    LastStatus: credentials?.SessionInvalidated == true
                        ? RankLoadStatus.Unauthorized
                        : null,
                    IsLoading: false,
                    SessionVerified: false,
                    Generation: gen);
                stateToEmit = _state;
            }
        }

        SafeCancel(toCancelRank);
        if (stateToEmit is not null)
        {
            EmitState(stateToEmit);
        }
    }

    /// <summary>
    /// Full reset-and-reload transition for WebView sign-in / account switch / device change.
    /// Cancels any older session transition or Rank request and discards stale results.
    /// </summary>
    public async Task<AgentCredentials?> ApplySessionTransitionAsync(
        string accessToken,
        string? refreshToken,
        string? sessionUserId,
        string apiBaseUrl,
        string deviceName,
        Func<string, string, string, CancellationToken, Task<DeviceRegistrationResult>> registerDeviceAsync,
        Func<AgentCredentials, CancellationToken, Task>? afterRegisteredAsync = null,
        CancellationToken externalToken = default)
    {
        if (string.IsNullOrWhiteSpace(accessToken))
        {
            return null;
        }

        using var transitionCts = CancellationTokenSource.CreateLinkedTokenSource(externalToken);
        CancellationTokenSource? prevTransitionCts;
        CancellationTokenSource? prevRankCts;
        long myTransitionGen;

        lock (_gate)
        {
            if (_disposed) return null;

            // Fast no-op when the exact same verified token & userId are already active.
            if (_credentials is not null &&
                !_credentials.SessionInvalidated &&
                string.Equals(_credentials.AccessToken, accessToken, StringComparison.Ordinal) &&
                !string.IsNullOrWhiteSpace(_credentials.UserId))
            {
                return _credentials;
            }

            prevTransitionCts = _activeTransitionCts;
            _activeTransitionCts = transitionCts;
            myTransitionGen = ++_transitionGeneration;

            prevRankCts = _activeRankCts;
            _activeRankCts = null;
            _requestGeneration++;
        }

        SafeCancel(prevTransitionCts);
        SafeCancel(prevRankCts);

        try
        {
            var reg = await registerDeviceAsync(apiBaseUrl, accessToken, deviceName, transitionCts.Token);
            var resolvedUserId = !string.IsNullOrWhiteSpace(reg.UserId) ? reg.UserId : sessionUserId;

            AgentCredentials? oldCreds;
            AgentCredentials newCreds;
            RankSessionState? resetState = null;

            lock (_gate)
            {
                if (_disposed ||
                    transitionCts.IsCancellationRequested ||
                    myTransitionGen != _transitionGeneration)
                {
                    return null;
                }

                oldCreds = _credentials;
                if (oldCreds is not null &&
                    (!string.Equals(oldCreds.UserId, resolvedUserId, StringComparison.Ordinal) ||
                     !string.Equals(oldCreds.DeviceId, reg.DeviceId, StringComparison.Ordinal)))
                {
                    _repository.ClearCacheIfMatches(oldCreds.UserId, oldCreds.DeviceId);
                }

                newCreds = new AgentCredentials(
                    ApiBaseUrl: apiBaseUrl,
                    DeviceId: reg.DeviceId,
                    DeviceName: reg.Name,
                    AccessToken: accessToken,
                    RefreshToken: refreshToken,
                    RegisteredAtUtc: DateTimeOffset.UtcNow,
                    UserId: resolvedUserId,
                    SessionInvalidated: false);

                _credentials = newCreds;
                var gen = ++_requestGeneration;
                _state = new RankSessionState(
                    Summary: null,
                    FetchedAtUtc: null,
                    IsStale: false,
                    ErrorMessage: null,
                    LastStatus: null,
                    IsLoading: false,
                    SessionVerified: false,
                    Generation: gen);
                resetState = _state;
            }

            _saveCredentials?.Invoke(newCreds);
            if (resetState is not null)
            {
                EmitState(resetState);
            }

            if (afterRegisteredAsync is not null)
            {
                await afterRegisteredAsync(newCreds, transitionCts.Token);
            }

            if (IsTransitionCurrent(myTransitionGen, transitionCts.Token))
            {
                await RefreshAsync(transitionCts.Token);
            }

            return newCreds;
        }
        finally
        {
            lock (_gate)
            {
                if (ReferenceEquals(_activeTransitionCts, transitionCts))
                {
                    _activeTransitionCts = null;
                }
            }
        }
    }

    public void SignOut()
    {
        CancellationTokenSource? prevTransitionCts;
        CancellationTokenSource? prevRankCts;
        string? prevUserId;
        string? prevDeviceId;
        RankSessionState stateToEmit;

        lock (_gate)
        {
            if (_disposed) return;

            prevTransitionCts = _activeTransitionCts;
            _activeTransitionCts = null;
            _transitionGeneration++;

            prevRankCts = _activeRankCts;
            _activeRankCts = null;
            var gen = ++_requestGeneration;

            prevUserId = _credentials?.UserId;
            prevDeviceId = _credentials?.DeviceId;
            _credentials = null;

            _state = RankSessionState.Empty with { Generation = gen };
            stateToEmit = _state;
        }

        SafeCancel(prevTransitionCts);
        SafeCancel(prevRankCts);

        _clearCredentials?.Invoke();
        _repository.ClearCacheIfMatches(prevUserId, prevDeviceId);
        EmitState(stateToEmit);
    }

    public async Task RefreshAsync(CancellationToken externalToken = default)
    {
        using var requestCts = CancellationTokenSource.CreateLinkedTokenSource(externalToken);
        CancellationTokenSource? previousCts;
        RankSessionSnapshot snapshot;
        long myGen;
        RankSessionState initialState;

        lock (_gate)
        {
            if (_disposed) return;

            previousCts = _activeRankCts;
            _activeRankCts = requestCts;
            myGen = ++_requestGeneration;

            if (_credentials is null ||
                string.IsNullOrWhiteSpace(_credentials.AccessToken) ||
                _credentials.SessionInvalidated)
            {
                _activeRankCts = null;
                var isInvalidated = _credentials?.SessionInvalidated == true;
                _state = new RankSessionState(
                    Summary: null,
                    FetchedAtUtc: null,
                    IsStale: false,
                    ErrorMessage: isInvalidated ? "Session expired — please sign in again." : null,
                    LastStatus: isInvalidated ? RankLoadStatus.Unauthorized : null,
                    IsLoading: false,
                    SessionVerified: false,
                    Generation: myGen);
                initialState = _state;
                snapshot = new RankSessionSnapshot(null, null, null, null, null, isInvalidated);
            }
            else
            {
                snapshot = new RankSessionSnapshot(
                    UserId: _credentials.UserId,
                    DeviceId: _credentials.DeviceId,
                    AccessToken: _credentials.AccessToken,
                    RefreshToken: _credentials.RefreshToken,
                    ApiBaseUrl: _credentials.ApiBaseUrl,
                    SessionInvalidated: _credentials.SessionInvalidated);

                _state = _state with
                {
                    IsLoading = true,
                    Generation = myGen,
                };
                initialState = _state;
            }
        }

        // Always cancel the older in-flight request without blocking this new session's fetch.
        SafeCancel(previousCts);
        EmitState(initialState);

        if (string.IsNullOrWhiteSpace(snapshot.AccessToken) || snapshot.SessionInvalidated)
        {
            return;
        }

        try
        {
            RankLoadResult result;
            try
            {
                result = await _repository.LoadAsync(
                    snapshot.ApiBaseUrl,
                    snapshot.AccessToken,
                    snapshot.UserId,
                    snapshot.DeviceId,
                    requestCts.Token,
                    canPersistCache: () => IsCurrentRequest(myGen, snapshot, requestCts.Token));
            }
            catch (OperationCanceledException)
            {
                return;
            }

            if (!IsCurrentRequest(myGen, snapshot, requestCts.Token))
            {
                return;
            }

            if (result.Status == RankLoadStatus.Unauthorized)
            {
                // Immediately wipe any in-memory Rank data from UI on 401.
                RankSessionState? immediateClearState = null;
                lock (_gate)
                {
                    if (!IsCurrentRequestUnsafe(myGen, snapshot, requestCts.Token)) return;
                    _state = new RankSessionState(
                        Summary: null,
                        FetchedAtUtc: null,
                        IsStale: false,
                        ErrorMessage: result.ErrorMessage,
                        LastStatus: RankLoadStatus.Unauthorized,
                        IsLoading: !string.IsNullOrWhiteSpace(snapshot.RefreshToken) && _refreshSessionAsync is not null,
                        SessionVerified: false,
                        Generation: myGen);
                    immediateClearState = _state;
                }
                if (immediateClearState is not null) EmitState(immediateClearState);

                // Attempt refresh-token recovery if available, then verify same account before retry.
                if (!string.IsNullOrWhiteSpace(snapshot.RefreshToken) && _refreshSessionAsync is not null)
                {
                    SupabaseAuthResult? refreshed = null;
                    try
                    {
                        refreshed = await _refreshSessionAsync(snapshot.RefreshToken, requestCts.Token);
                    }
                    catch (OperationCanceledException)
                    {
                        return;
                    }
                    catch
                    {
                        refreshed = null;
                    }

                    if (!IsCurrentRequest(myGen, snapshot, requestCts.Token))
                    {
                        return;
                    }

                    if (refreshed is not null &&
                        !string.IsNullOrWhiteSpace(refreshed.AccessToken) &&
                        !string.IsNullOrWhiteSpace(snapshot.UserId) &&
                        !string.IsNullOrWhiteSpace(refreshed.UserId) &&
                        string.Equals(refreshed.UserId, snapshot.UserId, StringComparison.Ordinal))
                    {
                        RankLoadResult retryResult;
                        try
                        {
                            retryResult = await _repository.LoadAsync(
                                snapshot.ApiBaseUrl,
                                refreshed.AccessToken,
                                snapshot.UserId,
                                snapshot.DeviceId,
                                requestCts.Token,
                                canPersistCache: () => IsCurrentRequest(myGen, snapshot, requestCts.Token));
                        }
                        catch (OperationCanceledException)
                        {
                            return;
                        }

                        if (!IsCurrentRequest(myGen, snapshot, requestCts.Token))
                        {
                            return;
                        }

                        if (retryResult.Status == RankLoadStatus.Fresh)
                        {
                            AgentCredentials? updatedCreds = null;
                            RankSessionState? freshAfterRefresh = null;
                            lock (_gate)
                            {
                                if (!IsCurrentRequestUnsafe(myGen, snapshot, requestCts.Token)) return;
                                if (_credentials is not null)
                                {
                                    _credentials = _credentials with
                                    {
                                        AccessToken = refreshed.AccessToken,
                                        RefreshToken = refreshed.RefreshToken ?? _credentials.RefreshToken,
                                        SessionInvalidated = false,
                                    };
                                    updatedCreds = _credentials;
                                }
                                _state = new RankSessionState(
                                    Summary: retryResult.Summary,
                                    FetchedAtUtc: retryResult.FetchedAtUtc,
                                    IsStale: false,
                                    ErrorMessage: null,
                                    LastStatus: RankLoadStatus.Fresh,
                                    IsLoading: false,
                                    SessionVerified: true,
                                    Generation: myGen);
                                freshAfterRefresh = _state;
                            }
                            if (updatedCreds is not null)
                            {
                                _saveCredentials?.Invoke(updatedCreds);
                            }
                            if (freshAfterRefresh is not null) EmitState(freshAfterRefresh);
                            return;
                        }

                        result = retryResult;
                    }
                }

                if (result.Status == RankLoadStatus.Unauthorized)
                {
                    AgentCredentials? invalidatedCreds = null;
                    RankSessionState? unauthState = null;
                    lock (_gate)
                    {
                        if (!IsCurrentRequestUnsafe(myGen, snapshot, requestCts.Token)) return;
                        if (_credentials is not null)
                        {
                            _credentials = _credentials with { SessionInvalidated = true };
                            invalidatedCreds = _credentials;
                        }
                        _state = new RankSessionState(
                            Summary: null,
                            FetchedAtUtc: null,
                            IsStale: false,
                            ErrorMessage: result.ErrorMessage ?? "Session expired — please sign in again.",
                            LastStatus: RankLoadStatus.Unauthorized,
                            IsLoading: false,
                            SessionVerified: false,
                            Generation: myGen);
                        unauthState = _state;
                    }
                    if (invalidatedCreds is not null)
                    {
                        _saveCredentials?.Invoke(invalidatedCreds);
                    }
                    // Delete only the cache belonging to this exact invalidated `(userId, deviceId)`.
                    _repository.ClearCacheIfMatches(snapshot.UserId, snapshot.DeviceId);
                    if (unauthState is not null) EmitState(unauthState);
                    return;
                }
            }

            if (result.Status == RankLoadStatus.Revoked)
            {
                AgentCredentials? revokedCreds = null;
                RankSessionState? revokedState = null;
                // Delete stored cache strictly for this revoked `(userId, deviceId)`.
                _repository.ClearCacheIfMatches(snapshot.UserId, snapshot.DeviceId);
                lock (_gate)
                {
                    if (!IsCurrentRequestUnsafe(myGen, snapshot, requestCts.Token)) return;
                    if (_credentials is not null)
                    {
                        _credentials = _credentials with { SessionInvalidated = true };
                        revokedCreds = _credentials;
                    }
                    _state = new RankSessionState(
                        Summary: null,
                        FetchedAtUtc: null,
                        IsStale: false,
                        ErrorMessage: result.ErrorMessage ?? "Device revoked or unknown",
                        LastStatus: RankLoadStatus.Revoked,
                        IsLoading: false,
                        SessionVerified: false,
                        Generation: myGen);
                    revokedState = _state;
                }
                if (revokedCreds is not null)
                {
                    _saveCredentials?.Invoke(revokedCreds);
                }
                if (revokedState is not null) EmitState(revokedState);
                return;
            }

            if (result.Status == RankLoadStatus.Fresh)
            {
                AgentCredentials? clearedInvalidationCreds = null;
                RankSessionState? freshState = null;
                lock (_gate)
                {
                    if (!IsCurrentRequestUnsafe(myGen, snapshot, requestCts.Token)) return;
                    if (_credentials is not null && _credentials.SessionInvalidated)
                    {
                        _credentials = _credentials with { SessionInvalidated = false };
                        clearedInvalidationCreds = _credentials;
                    }
                    _state = new RankSessionState(
                        Summary: result.Summary,
                        FetchedAtUtc: result.FetchedAtUtc,
                        IsStale: false,
                        ErrorMessage: null,
                        LastStatus: RankLoadStatus.Fresh,
                        IsLoading: false,
                        SessionVerified: true,
                        Generation: myGen);
                    freshState = _state;
                }
                if (clearedInvalidationCreds is not null)
                {
                    _saveCredentials?.Invoke(clearedInvalidationCreds);
                }
                if (freshState is not null) EmitState(freshState);
                return;
            }

            // Network error / Timeout / 5xx: preserve valid same-identity cache only for
            // non-invalidated sessions with verified `(userId, deviceId)`.
            StoredRankSnapshot? offlineSnapshot = null;
            if (!snapshot.SessionInvalidated &&
                !string.IsNullOrWhiteSpace(snapshot.UserId) &&
                !string.IsNullOrWhiteSpace(snapshot.DeviceId))
            {
                offlineSnapshot = _repository.Cached(snapshot.UserId, snapshot.DeviceId);
            }

            RankSessionState? failedState = null;
            lock (_gate)
            {
                if (!IsCurrentRequestUnsafe(myGen, snapshot, requestCts.Token)) return;

                var preservedSummary = offlineSnapshot?.Summary ?? (_state.SessionVerified ? _state.Summary : null);
                var preservedFetchedAt = offlineSnapshot?.FetchedAtUtc ?? (_state.SessionVerified ? _state.FetchedAtUtc : null);
                var hasValidOffline = preservedSummary is not null && !snapshot.SessionInvalidated;

                _state = new RankSessionState(
                    Summary: hasValidOffline ? preservedSummary : null,
                    FetchedAtUtc: hasValidOffline ? preservedFetchedAt : null,
                    IsStale: hasValidOffline,
                    ErrorMessage: result.ErrorMessage,
                    LastStatus: RankLoadStatus.Failed,
                    IsLoading: false,
                    SessionVerified: hasValidOffline && _state.SessionVerified,
                    Generation: myGen);
                failedState = _state;
            }
            if (failedState is not null) EmitState(failedState);
        }
        finally
        {
            lock (_gate)
            {
                if (ReferenceEquals(_activeRankCts, requestCts))
                {
                    _activeRankCts = null;
                }
            }
        }
    }

    private bool IsTransitionCurrent(long myTransitionGen, CancellationToken token)
    {
        lock (_gate)
        {
            return !_disposed && !token.IsCancellationRequested && myTransitionGen == _transitionGeneration;
        }
    }

    private bool IsCurrentRequest(long myGen, RankSessionSnapshot snapshot, CancellationToken token)
    {
        lock (_gate)
        {
            return IsCurrentRequestUnsafe(myGen, snapshot, token);
        }
    }

    private bool IsCurrentRequestUnsafe(long myGen, RankSessionSnapshot snapshot, CancellationToken token)
    {
        if (_disposed || token.IsCancellationRequested) return false;
        if (myGen != _requestGeneration) return false;
        if (_credentials is null || string.IsNullOrWhiteSpace(_credentials.AccessToken)) return false;
        return string.Equals(_credentials.UserId, snapshot.UserId, StringComparison.Ordinal) &&
               string.Equals(_credentials.DeviceId, snapshot.DeviceId, StringComparison.Ordinal);
    }

    private void EmitState(RankSessionState state)
    {
        _dispatchToUi(() =>
        {
            lock (_gate)
            {
                if (_disposed) return;
                // Only emit if the state matches the latest generation (or is newer).
                if (state.Generation < _state.Generation) return;
            }
            StateChanged?.Invoke(state);
        });
    }

    private static void SafeCancel(CancellationTokenSource? cts)
    {
        if (cts is null) return;
        try
        {
            cts.Cancel();
        }
        catch (ObjectDisposedException)
        {
            // Already disposed by owning async call.
        }
    }

    public void Dispose()
    {
        CancellationTokenSource? rankCts;
        CancellationTokenSource? transitionCts;
        lock (_gate)
        {
            if (_disposed) return;
            _disposed = true;
            _requestGeneration++;
            _transitionGeneration++;
            rankCts = _activeRankCts;
            _activeRankCts = null;
            transitionCts = _activeTransitionCts;
            _activeTransitionCts = null;
        }
        SafeCancel(rankCts);
        SafeCancel(transitionCts);
    }
}
