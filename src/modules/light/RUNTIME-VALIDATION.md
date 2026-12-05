# Repeatable Electron acceptance

Use a disposable test profile and simulated lighting. The harness renders the upstream web pages from the pinned host, with that host in its hardware-disabled test mode and both network listeners bound to loopback. It never reads the operator's LifeLIGHT settings.

## Setup and tests

- Check out LifeLight at `6dac12fdcc724a7fc3fd9a718169c1824e062856`.
- Use the shared ModuleHost and navigation policy from suite `integration/preview` at `a00f1431c3eef7eed00cfb67b6e51371061699af` or a reviewed successor. The adapter branch itself has an older host.
- Use the lead build's Electron version (the tested version is 45.6.1), OpenSSL with `req -addext` support, and a desktop or Xvfb. Keep UDP port 47833 free for loopback discovery. HTTPS endpoints use loopback ephemeral ports.

With Node installed, run `npm test` from the adapter checkout. From the same directory on Windows PowerShell:

```powershell
$env:LIFELIGHT_UPSTREAM = 'C:\test\LifeLight-pinned'
$env:LIFELIGHT_SHARED_SRC = 'C:\test\LifeProductionSuite-preview\src'
& C:\test\LifeProductionSuite-preview\node_modules\.bin\electron.cmd .\src\modules\light\runtime-check.cjs
```

For Linux use the same two environment variables with local paths and invoke Electron from the suite checkout. The harness uses Electron protected storage on Windows and fails if it is unavailable. On headless Linux without a usable keyring it uses a disposable AES-GCM implementation of the same storage interface.

The harness tests loopback discovery, declined and accepted trust, authenticated upstream login, encrypted session restoration after renderer crash and remount, the exact Chromium upload and header boundary, real scene and master UI controls, the restricted operator allowlist, CSRF, another operator's preview ownership, session teardown and same-origin certificate rotation. Its rotation server checks whether the replacement received any prior cookie. The test automates answers to the Electron confirmation dialog.

## Windows acceptance

1. Run the composed suite's existing `npm test`, `npm run test:electron` and `npm run test:monitor` on hosted Windows. In the Windows preview workflow the monitor test uses Windows protected storage and verifies that an OS-trusted fixture certificate is still rejected on a pin mismatch. Keep any scratch validation ref on the lead registry's read-only monitor setting.
2. Run the pinned upstream harness under an ordinary Windows test account with sandboxing enabled. For the separate OS-trust case, pre-provision a disposable loopback fixture certificate in the test machine's trust store. Set `LIFELIGHT_TRUSTED_ROTATION_CERT` and `LIFELIGHT_TRUSTED_ROTATION_KEY` to its PEM files. The harness first checks ordinary Chromium accepts the replacement and then checks the adapter's cookie isolation and explicit reapproval. Remove the fixture root after testing. Use a test system.
3. On an approved simulated bench, confirm a remembered Windows protected-storage session survives a complete restart for the same origin and pin. Verify actual native prompts, cancellation, local LAN discovery and firewall/VPN configuration.
4. In the composed build, test docking, detaching, module visibility, display changes, workstation lock, and sleep/wake. Confirm suspension revokes admission synchronously and returns to monitoring without arming. Commands admitted before suspension may already be executing at the host.
5. Confirm the deployed desk protocol and role with the operator. Validate dark output, blackout, release of overrides and cue muting on bench hardware before approving them for controlled operation. Maintain the preview and takeover lock.

The physical lighting host remains independent throughout testing.
