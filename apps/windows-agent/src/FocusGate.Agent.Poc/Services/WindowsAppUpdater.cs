using System.Diagnostics;
using System.Reflection;
using System.Text.Json;

namespace FocusGate.Agent.Poc.Services;

public sealed record WindowsUpdateInfo(
    string TagName,
    string DownloadUrl,
    bool IsDirectExe,
    bool IsNewerThanCurrent);

/// <summary>
/// Checks GitHub Releases for newer FocusGate Windows Agent (`windows-v*`) builds
/// and performs 1-click in-place self-update (download -> swap EXE -> relaunch).
/// </summary>
public static class WindowsAppUpdater
{
    private const string ReleasesListApi =
        "https://api.github.com/repos/HungPhamManh06/focusgate/releases?per_page=15";

    public static Version CurrentVersion =>
        Assembly.GetExecutingAssembly().GetName().Version ?? new Version(0, 1, 0);

    public static async Task<WindowsUpdateInfo?> CheckLatestReleaseAsync(
        HttpClient? httpClient = null,
        CancellationToken cancellationToken = default)
    {
        using var owned = httpClient is null ? new HttpClient { Timeout = TimeSpan.FromSeconds(12) } : null;
        var client = httpClient ?? owned!;
        using var request = new HttpRequestMessage(HttpMethod.Get, ReleasesListApi);
        request.Headers.UserAgent.ParseAdd("FocusGate-WindowsAgent/1.0");
        request.Headers.Accept.ParseAdd("application/vnd.github+json");

        try
        {
            using var response = await client.SendAsync(request, cancellationToken);
            if (!response.IsSuccessStatusCode) return null;
            using var doc = JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancellationToken));
            if (doc.RootElement.ValueKind != JsonValueKind.Array) return null;

            foreach (var release in doc.RootElement.EnumerateArray())
            {
                var tag = release.TryGetProperty("tag_name", out var t) ? t.GetString() ?? "" : "";
                var htmlUrl = release.TryGetProperty("html_url", out var h) ? h.GetString() ?? "" : "";

                string? exeUrl = null;
                if (release.TryGetProperty("assets", out var assets) && assets.ValueKind == JsonValueKind.Array)
                {
                    foreach (var asset in assets.EnumerateArray())
                    {
                        var name = asset.TryGetProperty("name", out var n) ? n.GetString() ?? "" : "";
                        if (name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
                        {
                            exeUrl = asset.TryGetProperty("browser_download_url", out var u) ? u.GetString() : null;
                            break;
                        }
                    }
                }

                if (!tag.StartsWith("windows-", StringComparison.OrdinalIgnoreCase) && string.IsNullOrWhiteSpace(exeUrl))
                {
                    continue;
                }

                var isDirectExe = !string.IsNullOrWhiteSpace(exeUrl);
                var target = isDirectExe ? exeUrl! : htmlUrl;
                if (string.IsNullOrWhiteSpace(tag) || string.IsNullOrWhiteSpace(target)) continue;

                return new WindowsUpdateInfo(
                    TagName: tag,
                    DownloadUrl: target,
                    IsDirectExe: isDirectExe,
                    IsNewerThanCurrent: IsNewerTag(tag, CurrentVersion));
            }
            return null;
        }
        catch
        {
            return null;
        }
    }

    public static bool IsNewerTag(string tagName, Version currentVersion)
    {
        var numeric = tagName
            .Replace("windows-v", "", StringComparison.OrdinalIgnoreCase)
            .Replace("v", "", StringComparison.OrdinalIgnoreCase)
            .Trim();
        if (!Version.TryParse(numeric, out var remoteVer)) return true;
        var cur = new Version(
            Math.Max(0, currentVersion.Major),
            Math.Max(0, currentVersion.Minor),
            Math.Max(0, currentVersion.Build));
        var rem = new Version(
            Math.Max(0, remoteVer.Major),
            Math.Max(0, remoteVer.Minor),
            Math.Max(0, remoteVer.Build));
        return rem > cur;
    }

    /// <summary>
    /// Downloads the new FocusGate.exe to %TEMP%, launches a detached self-swap script,
    /// and invokes <paramref name="exitCurrentApp"/> so the running executable replaces itself in place.
    /// </summary>
    public static async Task DownloadAndInstallInPlaceAsync(
        WindowsUpdateInfo update,
        IProgress<int>? progress,
        Action exitCurrentApp,
        CancellationToken cancellationToken = default)
    {
        if (!update.IsDirectExe)
        {
            OpenDownload(update.DownloadUrl);
            return;
        }

        var currentExePath = Environment.ProcessPath;
        if (string.IsNullOrWhiteSpace(currentExePath) ||
            !currentExePath.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
        {
            OpenDownload(update.DownloadUrl);
            return;
        }

        var tempExePath = Path.Combine(Path.GetTempPath(), $"FocusGate-update-{Guid.NewGuid():N}.exe");
        var scriptPath = Path.Combine(Path.GetTempPath(), $"focusgate-swap-{Guid.NewGuid():N}.ps1");

        using (var handler = new SocketsHttpHandler
        {
            AllowAutoRedirect = true,
            MaxConnectionsPerServer = 12,
            EnableMultipleHttp2Connections = true,
            PooledConnectionLifetime = TimeSpan.FromMinutes(10),
            ConnectTimeout = TimeSpan.FromSeconds(15),
        })
        using (var client = new HttpClient(handler) { Timeout = TimeSpan.FromMinutes(15) })
        {
            client.DefaultRequestHeaders.UserAgent.ParseAdd("FocusGate-WindowsAgent/1.0");
            await DownloadFileAcceleratedAsync(client, update.DownloadUrl, tempExePath, progress, cancellationToken);
        }

        var pid = Environment.ProcessId;
        var escapedTemp = tempExePath.Replace("'", "''");
        var escapedTarget = currentExePath.Replace("'", "''");
        var script = $$"""
            $ErrorActionPreference = 'SilentlyContinue'
            $targetPid = {{pid}}
            $src = '{{escapedTemp}}'
            $dst = '{{escapedTarget}}'

            # Wait up to 8s for the exiting FocusGate process
            for ($i = 0; $i -lt 16; $i++) {
                if (-not (Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) { break }
                Start-Sleep -Milliseconds 500
            }

            # Close any stray FocusGate process still locking the same EXE path
            Get-Process -Name 'FocusGate' -ErrorAction SilentlyContinue | ForEach-Object {
                try {
                    if ($_.Path -and ($_.Path -ieq $dst)) {
                        Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
                    }
                } catch {}
            }
            Start-Sleep -Milliseconds 600

            # Replace EXE in place with retries
            $replaced = $false
            for ($attempt = 0; $attempt -lt 15; $attempt++) {
                try {
                    Copy-Item -LiteralPath $src -Destination $dst -Force -ErrorAction Stop
                    $replaced = $true
                    break
                } catch {
                    Start-Sleep -Milliseconds 500
                }
            }

            if ($replaced) {
                Remove-Item -LiteralPath $src -Force -ErrorAction SilentlyContinue
            }
            Start-Process -FilePath $dst
            Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue
            """;
        await File.WriteAllTextAsync(scriptPath, script, System.Text.Encoding.UTF8, cancellationToken);

        Process.Start(new ProcessStartInfo
        {
            FileName = "powershell.exe",
            Arguments = $"-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"{scriptPath}\"",
            UseShellExecute = false,
            CreateNoWindow = true,
            WindowStyle = ProcessWindowStyle.Hidden,
        });

        exitCurrentApp();
    }

    /// <summary>
    /// Downloads a release asset using up to 6 parallel HTTP Range streams when supported
    /// (GitHub Releases CDN supports Range requests), falling back cleanly to single-stream.
    /// Dramatically accelerates downloads on throttled international routes (e.g. VN -> GitHub).
    /// </summary>
    private static async Task DownloadFileAcceleratedAsync(
        HttpClient client,
        string url,
        string destinationPath,
        IProgress<int>? progress,
        CancellationToken cancellationToken)
    {
        long totalBytes = -1;
        bool supportsRanges = false;
        string finalUrl = url;

        try
        {
            using var probeReq = new HttpRequestMessage(HttpMethod.Get, url);
            probeReq.Headers.Range = new System.Net.Http.Headers.RangeHeaderValue(0, 0);
            using var probeResp = await client.SendAsync(probeReq, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
            if (probeResp.RequestMessage?.RequestUri is Uri resolved)
            {
                finalUrl = resolved.AbsoluteUri;
            }
            if (probeResp.StatusCode == System.Net.HttpStatusCode.PartialContent &&
                probeResp.Content.Headers.ContentRange?.Length is long len && len > 0)
            {
                totalBytes = len;
                supportsRanges = true;
            }
            else if (probeResp.IsSuccessStatusCode &&
                     probeResp.Content.Headers.ContentLength is long fullLen && fullLen > 0)
            {
                totalBytes = fullLen;
            }
        }
        catch
        {
            // Fall back to standard single-stream download below
        }

        if (supportsRanges && totalBytes >= 4 * 1024 * 1024)
        {
            // FocusGate 28.2: 8 independent HTTP/1.1 TCP workers pulling 2MB chunks
            // dynamically (work-stealing queue) so one slow TCP stream never stalls at 69%.
            const int parallelWorkers = 8;
            const long chunkBytes = 2L * 1024 * 1024; // 2 MB dynamic chunks
            const int bufferSize = 262144; // 256 KB
            long downloaded = 0;
            int lastPercent = -1;

            var queue = new System.Collections.Concurrent.ConcurrentQueue<(long Start, long End)>();
            for (long offset = 0; offset < totalBytes; offset += chunkBytes)
            {
                long end = Math.Min(totalBytes - 1, offset + chunkBytes - 1);
                queue.Enqueue((offset, end));
            }

            using (var handle = File.OpenHandle(
                destinationPath,
                FileMode.Create,
                FileAccess.Write,
                FileShare.None,
                FileOptions.Asynchronous,
                preallocationSize: totalBytes))
            {
                var workers = new Task[parallelWorkers];
                for (int i = 0; i < parallelWorkers; i++)
                {
                    workers[i] = Task.Run(async () =>
                    {
                        var buf = new byte[bufferSize];
                        while (queue.TryDequeue(out var chunk))
                        {
                            long writeOffset = chunk.Start;
                            int attempt = 0;
                            while (true)
                            {
                                try
                                {
                                    using var req = new HttpRequestMessage(HttpMethod.Get, finalUrl)
                                    {
                                        Version = System.Net.HttpVersion.Version11,
                                        VersionPolicy = HttpVersionPolicy.RequestVersionExact,
                                    };
                                    req.Headers.Range = new System.Net.Http.Headers.RangeHeaderValue(writeOffset, chunk.End);

                                    using var connectCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
                                    connectCts.CancelAfter(TimeSpan.FromSeconds(15));
                                    using var resp = await client.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, connectCts.Token);
                                    resp.EnsureSuccessStatusCode();

                                    await using var stream = await resp.Content.ReadAsStreamAsync(connectCts.Token);
                                    while (true)
                                    {
                                        // 12s per-read idle watchdog: kills half-open stalled TCP sockets immediately!
                                        using var readCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
                                        readCts.CancelAfter(TimeSpan.FromSeconds(12));
                                        int read = await stream.ReadAsync(buf, readCts.Token);
                                        if (read <= 0) break;

                                        await RandomAccess.WriteAsync(handle, buf.AsMemory(0, read), writeOffset, cancellationToken);
                                        writeOffset += read;
                                        var totalSoFar = Interlocked.Add(ref downloaded, read);
                                        var pct = (int)Math.Clamp((totalSoFar * 100L) / totalBytes, 0, 100);
                                        var prev = Volatile.Read(ref lastPercent);
                                        if (pct > prev && Interlocked.CompareExchange(ref lastPercent, pct, prev) == prev)
                                        {
                                            progress?.Report(pct);
                                        }
                                    }
                                    break;
                                }
                                catch when (attempt < 5 && !cancellationToken.IsCancellationRequested)
                                {
                                    attempt++;
                                    await Task.Delay(300 * attempt, cancellationToken);
                                }
                            }
                        }
                    }, cancellationToken);
                }
                await Task.WhenAll(workers);
            }
            progress?.Report(100);
            return;
        }

        // Single-stream fallback with 256KB buffer
        using var response = await client.GetAsync(finalUrl, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
        response.EnsureSuccessStatusCode();
        var fallbackTotal = response.Content.Headers.ContentLength ?? totalBytes;
        await using var remoteStream = await response.Content.ReadAsStreamAsync(cancellationToken);
        await using var fileStream = new FileStream(destinationPath, FileMode.Create, FileAccess.Write, FileShare.None, 262144, true);

        var buffer = new byte[262144];
        long singleDownloaded = 0;
        int singleLastPct = -1;
        int bytesRead;
        while ((bytesRead = await remoteStream.ReadAsync(buffer, cancellationToken)) > 0)
        {
            await fileStream.WriteAsync(buffer.AsMemory(0, bytesRead), cancellationToken);
            singleDownloaded += bytesRead;
            if (fallbackTotal > 0)
            {
                var pct = (int)Math.Clamp((singleDownloaded * 100L) / fallbackTotal, 0, 100);
                if (pct != singleLastPct)
                {
                    singleLastPct = pct;
                    progress?.Report(pct);
                }
            }
        }
        progress?.Report(100);
    }

    public static void OpenDownload(string url)
    {
        Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
    }
}
