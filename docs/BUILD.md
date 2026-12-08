# Windows simulator and live monitor preview

Life Production Suite 0.2.0-preview.1 starts in **Simulator** mode for a fresh profile. **Live monitor** connects to operator-approved hosts while keeping equipment control locked. The two modes use the same workspace layouts and separate connection behavior. Changing mode restarts the suite.

## Build and verify

Use Node.js 22.12 or newer in the Node 22 line and npm. From the repository root:

```sh
npm ci
npm test
npm run test:electron
npm run test:monitor
npm run dist:win
npm run verify:package
```

Run Electron tests on Windows with a desktop session or Linux with an X display. Both smoke tests use temporary settings and respond to native test confirmation prompts. The live monitor test exercises the production adapters against loopback fixtures exclusively. Hosted Windows exercises DPAPI and tests pin rejection against a fixture certificate temporarily trusted on the disposable runner. The Windows workflow additionally performs a silent NSIS install, launches the packaged executable, checks for its native window, closes it and uploads the installer and SHA-256 checksum. Use the direct installer asset on the GitHub preview release when available. A successful Windows build also carries an Actions artifact with the installer and checksum. The installer and executable are unsigned. Windows or organizational policy may prevent installation.

The app identifier and product name match the earlier preview. NSIS installs per user and creates a Start menu entry. The installer leaves Electron's user-data directory in place across upgrades. Existing layout and preset files remain compatible. Legacy detached bounds are read as a fallback. Windows never detach automatically at startup.

## Open the simulators

- LifeSHOW opens with a sample Sunday playlist. Review the current and next slides, then use **Arm simulator** to try slide selection and logo control. Open **Stage** to select the sample screen and monitor its layout, or use **Start preview** on the Remote tab.
- LifeSWITCH opens in monitor mode. Use **Arm simulator**, confirm, select a preview input and use **CUT** or **AUTO** to send that selection to the simulated program output.
- LifeLIGHT starts disconnected. Select **Verify host** and confirm the loopback fixture certificate. Choose **Open read-only host** or **Arm simulator playback**, then sign in as the demo operator. Use **Connection** in the docked panel or **Return to connection** in the detached window menu to exit and disarm.

## Connect to real hosts for monitoring

1. Open **Connections**, choose **Switch to live monitor**, and confirm the restart. The window title and toolbar identify live monitor mode and the equipment control lock.
2. Select **LifeSHOW**. Enter the address and API port from ProPresenter Network settings and choose **Test and save**. Add the Stage App password and optional port if you need stage frames. Credentials for an unchanged address and port stay saved when the password fields are blank. An ordinary ProPresenter API check and the authenticated Stage App preview verify different services.
3. Select **LifeSWITCH**. From the booth tray open **Pair a device**. Use its address and pairing code, select a PNG screenshot of the booth QR, or import `%APPDATA%\LifeSWITCH Remote\remote-settings.json` under the same Windows account. The suite uses authenticated status reads on the trusted booth LAN and keeps the booth service in charge of the switcher.
4. Select **LifeLIGHT**. The first visit searches the LAN when there is no saved host. Select a result or enter its HTTPS address manually. Compare the SHA-256 fingerprint against host Settings and approve it. Sign in with your existing LifeLIGHT account on the panel. The same protected session is reused until the host expires it. Disconnect clears that local sign-in. Verify a changed certificate or host address in Connections.
5. Use **Reconnect** or **Disconnect** per app. Enabled visible panels retry remembered connections during outages and after unlocking. Disconnect pauses retries for that module, including on restart. The detached window menu opens its connection settings.

LifeSHOW and the Windows LifeSWITCH remote use manual host entry in the audited versions. LifeSWITCH supports the booth QR provider. LifeSHOW stores only its last address and port in Chromium local storage. LifeLIGHT stores the standalone account separately from the host identity. The suite imports the same-user DPAPI booth pairing. It obtains LifeSHOW credentials from the operator and establishes its own pinned LifeLIGHT session.

## Operator verification

1. Install on a non-production Windows x64 workstation. Verify the Start menu shortcut, branding, standard Windows permission behavior and clean uninstallation. Install over an older preview and confirm workspace settings survive.
2. Start with two monitors, including a monitor left of the primary display if possible. Use distinct DPI settings such as 100% and 150%. Resize panels and switch the primary panel. Save, rename by saving under a new name, apply and delete a preset. Lock the layout and verify menu, close, divider and workspace buttons honor the lock.
3. Detach each app. Confirm the remaining docked apps fill the workspace and the detached app is listed above it. Move and resize each window on the second monitor. Close to redock, detach again and confirm remembered bounds. Disconnect a screen with a detached app, restore a minimized detached window and confirm it remains reachable. Restart and confirm everything begins docked.
4. Arm a simulator deliberately. Verify detach, redock, module hide, window minimize, lock, sleep, reload, crash recovery and shutdown disarm the affected app. Check that minimizing the workspace leaves an independently visible detached app operating. Reopen or restore each app and confirm it is disarmed.
5. Test protected storage using authorized non-production pairing credentials before approving this preview for regular live monitoring. Confirm Windows DPAPI storage, wrong password handling, cancellation and absence of secrets in diagnostics, shell or other modules.
6. With an approved non-production ProPresenter installation, verify pairing, playlist and slide identity, whose stage screen is being monitored, authenticated stage and logo sockets, recovery after connection loss and command rejection after presentation changes. Check the external output directly.
7. With an approved isolated LifeSWITCH booth and standby hardware, exercise exclusive lease contention, preview selection and explicit CUT/AUTO to program, DSK, connection loss and ambiguous command outcome. Confirm lock or sleep revokes local authority immediately and releases the booth lease or reports an unconfirmed release.
8. With an approved spare LifeLIGHT host, verify exact origin and authentication, certificate rotation, OS-trusted incorrect pins, cached certificate decisions, storage isolation, redirects and current host request envelopes. Verify observation-only mode, separately armed play/hold/bounded master and blocked editing, blackout, takeover and release. Confirm an in-flight accepted host command may complete after disarm. Keep connection or observation fallback until approved.

Steps 5–8 include the bench gates for a future build with armed live control. This preview supports controlled read-only checks with approved hosts. Use the standalone apps for live control. Routine deployment requires Windows operator acceptance, release signing and approval under the church’s deployment process.


## Phase 2 bench and release checks

The Windows workflow uses the exact pinned standalone booth and lighting hosts in loopback simulation. It runs the consolidated simulator and monitor smoke tests, tests supervised LifeSWITCH arming/CUT/AUTO/Lower Thirds and lease handling, then exercises Chromium against the actual LifeLIGHT web console. It checks Windows protected storage and verifies a pin mismatch even when Windows trusts the replacement fixture certificate. The installed Electron executable loads `ws` from its installed `app.asar` and completes a loopback exchange. Fixture credentials and upstream checkouts are disposable.

For local repetitions, set `LIFESWITCH_UPSTREAM` to LifeSwitch `bfbec9380164391feafc9e0c5887ec2cb4111e24` with its booth dependencies installed. Run `npm run test:switch-control`. See [LifeLIGHT runtime validation](../src/modules/light/RUNTIME-VALIDATION.md) for the corresponding pinned lighting harness.

Dispatch **Windows preview build** on `integration/phase-2` with **publish_preview** selected to publish the verified executable and checksum as an unsigned GitHub prerelease. Publishing runs after the Windows test, build, install and packaged WebSocket gates. The suite retains its per-user app ID and settings location. Restart the installed application and confirm layout, pairing and pin persistence during physical acceptance.

## Supervised physical acceptance

1. Confirm booth one-owner behaviour on the isolated service network with the operator at the physical multiview. Use approved fixture access to validate Preview, CUT, AUTO, DSK and lease release, including loss during an in-flight action. Check actual switcher output after an unconfirmed result. The suite never retries the action.
2. Confirm the exact lighting desk version and account. Verify stage and per-fixture scope, master, hold, blackout, dark output, cue muting and release of overrides on a safe bench. Releasing overrides can raise output. Confirm workstation lock, hide, detach, reboot and reconnect all start disarmed. Verify DPAPI persistence under the intended Windows account.
3. Validate native confirmation ergonomics, mixed-DPI displays, display removal, sleep/wake, discovery and routed LAN configuration onsite. Stage App and LifeSHOW-specific operator acceptance stay with the lead stream.
4. Review the working setup before enabling a supervised registry on the appointed bench. This installer exposes the simulator and live-monitor registries. LifeSWITCH's gated supervised adapter and LifeLIGHT's restricted controls are exercised by the test harnesses. LifeLIGHT preview editing and hardware takeover remain disabled pending the [host sequencing gate](../src/modules/light/PREVIEW-SAFETY.md).

Successful tests and packaging establish suitability for simulator use and controlled read-only live monitoring. Physical supervised control and production use require the separate acceptance above.
