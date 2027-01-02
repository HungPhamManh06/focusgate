# FocusGate Android

Kotlin/Jetpack Compose app-lock module. Two deployment flavours share the same
policy UI:

- **personal** (`com.focusgate.app`): Usage Access + a full-screen overlay.
- **managed** (`com.focusgate.app.managed`): Device Owner
  `setPackagesSuspended` for real platform enforcement on provisioned devices.

There is **no AccessibilityService**. Google Play limits the Accessibility API
to accessibility purposes, so FocusGate uses Usage Access to observe the
foreground app and a user-granted `TYPE_APPLICATION_OVERLAY` to present the
block screen. No `QUERY_ALL_PACKAGES`, no root, no exploit.

## Requirements

- JDK 17 (AGP 8.13 / Gradle 8.13 are not compatible with JDK 27).
- Android SDK Platform 36 and Build Tools 36.
- `local.properties` with `sdk.dir` (git-ignored) or `ANDROID_HOME`.

## Build and test

```bash
cd apps/android
./gradlew :app:assemblePersonalDebug :app:assembleManagedDebug \
  :app:testPersonalDebugUnitTest :app:testManagedDebugUnitTest
./gradlew :app:connectedPersonalDebugAndroidTest   # device/emulator required
```

APKs:

- `app/build/outputs/apk/personal/debug/app-personal-debug.apk`
- `app/build/outputs/apk/managed/debug/app-managed-debug.apk`

The Android 16 (API 36) emulator run and Milestone 1.2.3 unit test suite are
documented in [`../../docs/ANDROID_LOCK.md`](../../docs/ANDROID_LOCK.md) and
[`../../docs/MILESTONE1_2_3_TEST_REPORT.md`](../../docs/MILESTONE1_2_3_TEST_REPORT.md):
build, **103/103 unit tests per flavour** (`ManagedSuspensionReconcilerTest` 40,
`PolicyOperationCoordinatorTest` 26, `PolicyEvaluatorTest` 13,
`ProtectionEvaluatorTest` 21, `EmergencyAccessTest` 3), onboarding, block
overlay, emergency access presentation/notifications, permission revocation,
Device Owner loss recovery, reboot restore, Device Owner suspension, serialized
policy transitions, and managed reboot restore. Physical-device testing
(Redmi Note 13 / Android 15) has **not** been executed yet.

### Review the native glass screens

From `apps/android`, build Personal with a separate package for UI review.

```bash
./gradlew -PglassPreview=true :app:assemblePersonalDebug :app:assemblePersonalDebugAndroidTest
adb install -r app/build/outputs/apk/personal/debug/app-personal-debug.apk
adb install -r -t app/build/outputs/apk/androidTest/personal/debug/app-personal-debug-androidTest.apk
```

The preview uses `com.focusgate.app.preview` and its own local data. Build without
`-PglassPreview=true` to restore the normal output at the same path. Keep a copy
of the preview APK before switching builds. The in-app production updater is
disabled for the preview.

Run the following on a disposable emulator. The connected test task removes
its test installation. The overlay check runs when the preview has the
display-over-other-apps permission. The optional live player test requires
`tiktokId` and `tiktokAuthor` instrumentation arguments.

```bash
./gradlew -PglassPreview=true :app:connectedPersonalDebugAndroidTest
```

Use `-e glassCapture light` or `-e glassCapture dark` with `adb shell am instrument -w`
for `DashboardLaunchTest`, `BlockingSurfacesTest`, `GlassSurfacesTest` and
`GlassJourneyTest`. Set system night mode separately. Screenshots are stored
in the target app's private cache. Use an emulator with synthetic data.

## Personal Strict Mode

1. Onboarding explains local usage monitoring and collects explicit consent.
2. The user grants **Usage Access** (foreground detection) and **Display over
   other apps** (block screen). Notifications are optional.
3. The user selects restricted apps and optionally exempt apps, then saves the
   policy and enables monitoring.
4. `AppUsageMonitorService` polls `UsageStatsManager.queryEvents` every second
   and adds a full-screen Compose overlay when a restricted package comes to the
   foreground.
5. Status is always derived from real state: `Protected`, `Degraded` (a required
   permission or the service is missing) or `Off`.

### Manual check

```bash
adb install -r app/build/outputs/apk/personal/debug/app-personal-debug.apk
adb shell appops set com.focusgate.app GET_USAGE_STATS allow
adb shell appops set com.focusgate.app SYSTEM_ALERT_WINDOW allow
adb shell pm grant com.focusgate.app android.permission.POST_NOTIFICATIONS
```

Then complete onboarding, restrict an app and open it. The overlay must appear
within about a second. Revoking Usage Access must hide the overlay, post a
"Protection lost" notification and change the status to `Degraded`.

## Managed Device mode

Only provision a device you control (typically factory-reset, no accounts):

```bash
adb install -r app/build/outputs/apk/managed/debug/app-managed-debug.apk
adb shell dpm set-device-owner \
  com.focusgate.app.managed/com.focusgate.app.admin.FocusGateDeviceAdminReceiver
```

Open the managed app, complete setup, select apps, and enable
**Apply Device Owner policy**. Android then refuses to launch the selected
packages and shows its own "Blocked by work policy" dialog. Emergency access
clears suspensions for 10 minutes; expiry or reboot re-applies them.

## Device test notes

- `TYPE_APPLICATION_OVERLAY` requires the user-granted overlay app-op.
- A reboot during emergency ends the pause by design (boot count check).
- The overlay is not touch-focusable; the home/recents keys still leave the
  blocked app, which is intended.
- Google Play: declare the `specialUse` foreground-service type and justify
  Usage Access/overlay in the listing. See the policy section in
  `docs/ANDROID_LOCK.md`.

## Known limits

FocusGate is a friction layer, not an uninstall-proof lock. The user can revoke
permissions, force-stop the app, use safe mode or a custom ROM. OEM

## Random Restart / Mood Recovery

The Today screen includes a native **Random Restart · Mood Recovery** card that
opens `MoodRecoverySheetContent` (`ui/MoodRecoverySheet.kt`):

- **Challenge pool:** mirrors the web 31 challenges across Environment, Energy,
  Brain, Action and Mind with EN/VI copy (`util/RandomRestartEngine.kt`).
- **Spin and flow:** weighted category pick, recent-history skip, preview,
  `I'M READY` countdown, skip, mark complete and return to idle. The session is
  stored locally and resets the daily completed count on date rollover.
- **Return to work:** choose an open task (active task first) and start a native
  1-minute or 5-minute focus block, which records through the existing
  `/api/agent/focus-session` flow. Linked challenges can open Chill Lounge
  breathing or the soundscape mixer.
- **Economy:** XP shown on the card is a preview only. Spinning or completing
  awards no XP or coins locally.
- **Unit tests:** `RandomRestartEngineTest` covers the pool, weighted pick,
  recent skip, state transitions, date rollover, serialization validation and
  task preference order.

## Cross-platform LIFE RANK summary (Phase 8)

The Today screen includes a read-only `RankSummaryCard` (`ui/rank/`) positioned
below the gate hero and active task flow:

- **Source of truth:** Reads `GET /api/agent/rank` via `RankRepository` using the
  user's Bearer token and device ID. Never computes XP, tier thresholds, or
  unlocks locally, and never mutates Rank state.
- **Strict contract:** `RankSnapshotParser` mirrors `packages/shared-contracts/src/rank-client.ts`
  (`contractVersion = 1`) and rejects invalid payloads rather than rendering
  fabricated `0 XP`.
- **Cache & offline state:** `RankSnapshotCache` stores only the last valid
  JSON response + fetch timestamp in `focusgate_rank` (cleared on sign-out).
  Snapshots older than 15 minutes (`RankFreshness`) or failing a refresh keep
  the saved view visible with an explicit offline/stale badge and last sync time.
- **Refresh policy:** Loads cached data once at startup and refreshes on screen
  appearance, `ON_RESUME`, explicit refresh tap, or manual Web sync — never on a
  background polling timer and completely separate from `AppUsageMonitorService`.
- **Full dashboard:** Tapping "Open web rank" navigates `WebDashboardScreen`
  directly to `/rank`.
- **Unit tests:** `RankClientTest` verifies parsing, strict rejection, EN/VI
  labels, 401/403/5xx handling, and stale fallback across both `personal` and
  `managed` build flavors.
autostart/battery settings can stop the service; the status screen must show
that rather than claim protection. Physical-device testing is still required
before release.
