# LifeLIGHT adapter

LifeLIGHT embeds the desktop host's own interface in a dedicated Electron partition. Use LAN discovery or enter an HTTPS address, then compare its certificate fingerprint with the host's settings. Only the verified origin is reachable. The adapter uses upstream sign-in and roles. It can restore the expiring host-only session cookie from protected storage for the exact origin and pin. Credentials from the login form stay on the upstream HTTPS path.

## Operation

- **Monitor mode** allows upstream sign-in and observation. The released suite's live monitor registry retains its command lock.
- **Arm lighting controls** requires separate native confirmation, a verified 0.8.2 host and a current upstream sign-in. On the pinned protocol, the restricted allowlist covers scene recall without takeover, master brightness, hold, blackout, dark output, service dimming, MIDI cue muting, bounded manual fixture changes and releasing overrides. The upstream host enforces its permissions and channel policy. Releasing overrides can raise light output. The suite simulator has its own scene, master and hold scope.
- The embedded view includes a **Connection settings** button and **Ctrl+Shift+L**. Switching away, transport loss, navigation, authentication loss, a crash and suspension revoke arming. When supported by the suite registry, a remembered host reconnects in observation mode after pin and version verification.
- Preview work, hardware takeover and release, and host administration are blocked. Another desk version, including the Lighting 1.2.x control-grant protocol, remains observation-only pending a protocol review.

## Integration

Use the shared host from `integration/preview` at `a00f1431c3eef7eed00cfb67b6e51371061699af` or a reviewed successor. It has the synchronous `verifiedOrigin()` navigation contract, a dedicated sandboxed and context-isolated partition, disabled Node integration, and synchronous suspension on hide and transfer. The older shared scaffold on this adapter branch lacks these guarantees. If integrating into another host, call `deactivate()` synchronously before queuing suspension or transfer, then await `suspend(reason)` for document and socket cleanup.

The adapter implements the existing Connections manager contract and remains compatible with the `monitorOnly` preview registry. Bring over only the two adapter-owned directories and keep the released live monitor registry's command lock. A future controlled operator build needs independent review, Windows acceptance, and explicit registration and arming. Consider excluding the standalone acceptance harness `runtime-check.cjs` from packaged application assets. The harness stays in source for repeatable checks.

See [runtime validation](RUNTIME-VALIDATION.md) and [preview safety](PREVIEW-SAFETY.md).
