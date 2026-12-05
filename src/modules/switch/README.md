# LifeSWITCH adapter
Independent implementation of the protocol at Life-Anglican-Church/LifeSwitch revision bfbec9380164391feafc9e0c5887ec2cb4111e24 (booth/server.js and windows/remote).
No upstream source or assets bundled. No new dependencies.

## Safety contract
The pinned booth grants a 5000 ms exclusive lease, renewed by GET /state from its owner. Disarm clears the matching lease; disconnect and command failure also clear it. Expiry is evaluated on subsequent requests using monotonic time. A command already accepted may complete after disarm; never interpret disarm as undo.
The adapter stops polling on suspend, invalidates its session immediately, waits for pending command completion and attempts remote release. Failed release blocks rearming and re-pairing until explicit retry succeeds. This latch is in memory; a restart relies on booth lease expiry and exclusivity. No automatic arming.
The transport is authenticated HTTP on port 8765, not encrypted on the wire. Use a trusted isolated production LAN. Pairing secrets are encrypted at rest via Electron safeStorage; insecure fallback is rejected.

## Integration
Register manifest.cjs only after lead review. Host must suspend on hide, minimize, lock, sleep, renderer crash and shutdown, and resume only when visible and safe. Await suspension before disposal where possible. A pending command plus disarm may take up to 21 seconds under network failure; host must not treat a timeout as confirmed release.
Run node --test test/modules/switch/engine.test.cjs. Tests authored but not yet executed in this chat. Windows Electron and physical equipment validation pending.
Do not modify upstream or merge without lead coordination.
