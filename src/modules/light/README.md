# LifeLIGHT adapter

The adapter embeds the upstream LifeLIGHT console over pinned HTTPS in the suite's dedicated lighting partition. It can discover a desk, accept a manual HTTPS address and ask the operator to verify the certificate. The approved certificate and origin are stored together. The adapter uses upstream authentication and cookies. Password autofill is deliberately unconnected; an existing valid upstream session already supports reconnecting without exposing saved passwords.

## Operator behaviour

- **Open read-only host** allows login and observation. **Arm lighting controls** is a separate native confirmation. Closing, suspending, losing the connection, or returning to settings discards arming. Use **Ctrl+Shift+L** to return to connection settings.
- For the pinned desk protocol (reported version **0.8.2**), armed operations include scene recall without takeover, master brightness, hold, blackout and dark output, service dimming, MIDI cue muting, manual fixture changes and release of manual overrides. The upstream desk still enforces roles and fixture channel restrictions. Releases can restore light output. The adapter does not allow USB arm/release, host administration, editing, or preview mutations.
- A different host version is observation-only until its control protocol is validated. In particular, the newer Lighting 1.2.x desktop protocol has its own remote-control grant. This adapter does not claim write compatibility with it.
- The notice over the upstream console shows Monitor Mode or armed status. Common unsupported controls are hidden or made inactive. The network boundary rejects unsupported operations even if upstream UI still shows an action.

## Lead integration requirements

No registry, shared host, package, workflow or other adapter changes accompany this branch. LifeProductionSuite main `a05e94e1590f2e31256f7a751c6c628c5b8a5f16` already supplies the approved synchronous `verifiedOrigin()` policy. The adapter branch's older shared scaffold does not include it. Use the lead's current shared host, isolated sandboxed partition and disabled Node integration. Register only the explicit light manifest after runtime acceptance.

For production, call `entry.adapter?.deactivate?.()` **synchronously** when a module is hidden, transferred or removed, before awaiting its lifecycle chain. Continue to call `suspend(reason)` for asynchronous cleanup. The adapter immediately revokes before sending headers when those hooks run, but the current shared host queues `suspend()` and may briefly delay invocation behind another lifecycle operation. Once Chromium sends a request, only the upstream desk can determine whether it executed. Consider scoping the shared session's download-denial listener to one partition owner so repeated mounting cannot accumulate shared listeners.

See [runtime validation](RUNTIME-VALIDATION.md), [preview safety](PREVIEW-SAFETY.md) and [handover](HANDOVER.md).
