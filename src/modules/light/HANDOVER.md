# LifeLIGHT integration handover

The adapter is ready for lead review and integration into the suite's read-only monitor mode. The production registry remains under lead ownership. This pass modifies only `src/modules/light/` and `test/modules/light/` on `adapter/light`. Review the final branch head in [PR #2](https://github.com/Life-Anglican-Church/LifeProductionSuite/pull/2).

## Delivered

- Compatibility with the existing suite Connections manager and simulator and monitor registries. Remembered hosts renew a verified observation session without rearming. The embedded upstream view shows its mode and provides a return to settings.
- Exact origin and pin verification, fresh certificate probes, cancellation of browser connections on revocation and isolated cookies. Only the expiring upstream session cookie may be restored from protected storage. Its origin and certificate must both match.
- Playback admission requires a verified 0.8.2 host, explicit operator confirmation and a current upstream login. Chromium must provide a valid upload body, and the POST is checked again for sender, epoch, exact endpoint and JSON headers before transmission.
- Concurrent initial 401 responses cannot invalidate a newer login. Current authentication rejection, renderer navigation or crash revokes arming. Chromium teardown runs outside its notification callback.
- The restricted operator allowlist and upstream role enforcement remain in place. The host's live preview, draft mutations, takeover, hardware release and administration remain gated.

## Verification

| Evidence | Result |
| --- | --- |
| Specialist branch | 60 Node tests passed, including 53 LifeLIGHT tests. JavaScript syntax checks passed. |
| Composed checkout | 112 Node tests passed with only the adapter directories overlaid on the lead's shared host at `a00f1431c3eef7eed00cfb67b6e51371061699af`. Both composed Electron smoke tests passed on Linux. |
| Pinned upstream | Electron 45.6.1 on Linux ran the real LifeLight `6dac12fdcc724a7fc3fd9a718169c1824e062856` web interface and simulated server. Discovery, native prompt responses, actual login, upstream controls and CSRF, renderer crash and remount, sealed session restoration and certificate rotation with an active pool passed. |
| Hosted Windows | The isolated `validation/lifelight-be6445e` overlay at `c33f22e405ee06a851f3ad43c3c80cf0a0f7ebab` passed composed simulator and live-monitor tests. Windows protected storage and rejection of an OS-trusted replacement certificate were exercised by the composed test. The Windows build uses loopback fixtures. |

[Source checks](https://github.com/Life-Anglican-Church/LifeProductionSuite/actions/runs/47580298813) · [Hosted Windows validation](https://github.com/Life-Anglican-Church/LifeProductionSuite/actions/runs/47580305469)

## Integration sequence

1. Apply the two LifeLIGHT directories to the current lead branch and retain its read-only registration. The current shared host already has the exact-origin navigation contract and calls the synchronous `deactivate()` hook. The older branch scaffold requires those lead changes before registration.
2. Repeat the [Windows operator checks](RUNTIME-VALIDATION.md) with the exact pinned web host on an isolated bench. Physical equipment behaviour, Windows restart persistence under the intended operator account, and onsite LAN/displays/power events still need acceptance.
3. Consider armed deployment separately. Verify the actual desk version and user role. Agree on blackout, dark output, master and override-release behaviour with the operator. A command already accepted by the host can execute after client suspension.
4. Keep editing off until the host supports ordered and owner-scoped cancellation. The [preview safety analysis](PREVIEW-SAFETY.md) explains the late-command blocker and host protocol proposal.

No changes were needed to the current lead-owned host. Packaging may exclude this module's test harness after integration.
