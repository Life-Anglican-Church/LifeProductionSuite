# Repeatable Electron acceptance

Use disposable simulated lighting only. This harness mounts the adapter with the approved ModuleHost, launches actual Chromium in Electron and serves the real upstream pages from a local HTTPS test host. It is not included in the adapter registration.

## Inputs

- Adapter branch `adapter/light`.
- Separate LifeLight checkout at `6dac12fdcc724a7fc3fd9a718169c1824e062856`.
- Separate LifeProductionSuite shared checkout at `a05e94e1590f2e31256f7a751c6c628c5b8a5f16` or the equivalent approved lead integration revision. Use its `src` directory for the ModuleHost and navigation policy.
- Electron 39 and OpenSSL (on Windows, OpenSSL from Git for Windows can be placed on PATH). Reserve loopback UDP port 47833. The HTTPS endpoints choose ephemeral loopback ports.

In PowerShell at the adapter checkout:

```powershell
npm install --no-package-lock
npm test
$env:LIFELIGHT_UPSTREAM = 'C:\test\LifeLight-pinned'
$env:LIFELIGHT_SHARED_SRC = 'C:\test\LifeProductionSuite-main\src'
& .\node_modules\.bin\electron.cmd .\src\modules\light\runtime-check.cjs
```

On Linux, use the same environment variables pointing at the actual checkouts and run `node_modules/.bin/electron src/modules/light/runtime-check.cjs` on a graphical desktop or Xvfb. The managed Linux run used Electron 39.8.10 with Xvfb and Chromium's OS sandbox disabled solely for this disposable test environment. The separate Chromium process, context isolation and IPC gates were exercised. Do not use the test flag for production.

## Acceptance

The harness tests loopback UDP discovery, local connection, certificate approval and decline (automated dialog responses), embedded upstream login and cookie reuse, remote IPC isolation, Chromium POST upload filtering, CSRF enforcement, read-only denial, actual scene and master UI events, hold, service dimming, cue muting, manual adjustment, release and dark output. It also tests rejection of takeover/preview, cross-origin fetches and popups, suspension, renderer crash, remount, and same-origin certificate rotation with an active pool and cookie.

Before registering in production on Windows:

1. Run the harness under an ordinary Windows account with sandboxing enabled. Confirm Windows secure storage and Chromium cookies stay isolated and survive a normal restart for the same pin and origin.
2. Repeat rotation with the replacement certificate trusted by Windows. Compare the fingerprints, verify the adapter rejects the changed certificate, and confirm the replacement receives no prior session cookie. Trust it explicitly, then confirm a fresh login is required.
3. Verify real native approval prompts, cancellation and reconnect UX, actual Windows Firewall/VPN/LAN discovery, and module switching and detachment in the lead's composed build.
4. Use a simulated host to check arming races across tabs and sleep/wake. Account for commands already accepted by the host. Keep preview and hardware takeover disabled.
5. Confirm the actual desk software version. The write allowlist was validated for the pinned LifeLight 0.8.2 protocol. Validate a different protocol separately before enabling its writes.
