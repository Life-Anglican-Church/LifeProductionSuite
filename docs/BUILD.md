# Windows simulator preview

Life Production Suite 0.1.0-preview.2 is an offline simulator build. The workspace mounts the three adapters with simulated equipment. LifeSHOW uses in-process HTTP response and authenticated socket fixtures. LifeSWITCH uses an authenticated in-process booth with an exclusive expiring lease. LifeLIGHT runs a loopback HTTPS host through the real Chromium partition, certificate verifier and request filter. The bundled TLS certificate and public fixture key are for this disposable host. Production registration is disabled in the distributable.

## Build and verify

Use Node.js 22.12 or newer in the Node 22 line and npm. From the repository root:

```sh
npm ci
npm test
npm run test:electron
npm run dist:win
npm run verify:package
```

Run Electron tests on Windows with a desktop session or Linux with an X display. The smoke test uses temporary settings and responds to native test confirmation prompts. It never contacts production equipment. The Windows workflow additionally performs a silent NSIS install, launches the packaged executable, checks for its native window, closes it and uploads the installer and SHA-256 checksum. Download the ZIP under Artifacts in a successful Windows preview workflow run and extract the setup executable. The installer and executable are unsigned. Windows or organizational policy may prevent installation.

The app identifier and product name match the earlier preview. NSIS installs per user and creates a Start menu entry. The installer leaves Electron's user-data directory in place across upgrades. Existing layout and preset files remain compatible. Legacy detached bounds are read as a fallback. Windows never detach automatically at startup.

## Open the simulators

- LifeSHOW opens with a sample Sunday playlist. Review the current and next slides, then use **Arm simulator** to try slide selection and logo control. Open **Stage** to select the sample screen and monitor its layout, or use **Start preview** on the Remote tab.
- LifeSWITCH opens in monitor mode. Use **Arm**, confirm, select a preview input and use **CUT** or **AUTO** to send that selection to the simulated program output.
- LifeLIGHT starts disconnected. Select **Verify host** and confirm the loopback fixture certificate. Choose **Open read-only host** or **Arm simulator playback**, then sign in as the demo operator. Use **Connection** in the docked panel or **Return to connection** in the detached window menu to exit and disarm.

## Operator verification

1. Install on a non-production Windows x64 workstation. Verify the Start menu shortcut, branding, standard Windows permission behavior and clean uninstallation. Install over an older preview and confirm workspace settings survive.
2. Start with two monitors, including a monitor left of the primary display if possible. Use distinct DPI settings such as 100% and 150%. Resize panels and switch the primary panel. Save, rename by saving under a new name, apply and delete a preset. Lock the layout and verify menu, close, divider and workspace buttons honor the lock.
3. Detach each app. Confirm the remaining docked apps fill the workspace and the detached app is listed above it. Move and resize each window on the second monitor. Close to redock, detach again and confirm remembered bounds. Disconnect a screen with a detached app, restore a minimized detached window and confirm it remains reachable. Restart and confirm everything begins docked.
4. Arm a simulator deliberately. Verify detach, redock, module hide, window minimize, lock, sleep, reload, crash recovery and shutdown disarm the affected app. Check that minimizing the workspace leaves an independently visible detached app operating. Reopen or restore each app and confirm it is disarmed.
5. Test protected storage using authorized non-production pairing credentials before enabling any production registration. Confirm Windows DPAPI storage, wrong password handling, cancellation and absence of secrets in diagnostics, shell or other modules.
6. With an approved non-production ProPresenter installation, verify pairing, playlist and slide identity, whose stage screen is being monitored, authenticated stage and logo sockets, recovery after connection loss and command rejection after presentation changes. Check the external output directly.
7. With an approved isolated LifeSWITCH booth and standby hardware, exercise exclusive lease contention, preview selection and explicit CUT/AUTO to program, DSK, connection loss and ambiguous command outcome. Confirm lock or sleep revokes local authority immediately and releases the booth lease or reports an unconfirmed release.
8. With an approved spare LifeLIGHT host, verify exact origin and authentication, certificate rotation, OS-trusted incorrect pins, cached certificate decisions, storage isolation, redirects and current host request envelopes. Verify observation-only mode, separately armed play/hold/bounded master and blocked editing, blackout, takeover and release. Confirm an in-flight accepted host command may complete after disarm. Keep connection or observation fallback until approved.

Steps 5–8 are acceptance gates for a future controlled build with separately reviewed live registration. Keep standalone equipment services available. Live use also requires Windows operator acceptance, release signing and approval under the church's deployment process.
