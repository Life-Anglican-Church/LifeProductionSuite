# LifeLIGHT integration contract (review required)

Current adapter is intentionally connection-only. Do not enable production controls yet.

## Shared host change requested
The lead owns module-host.cjs. Introduce an optional per-module navigation predicate, default deny. For light, allow only the exact local entry and explicitly verified HTTPS origin, main frame only. Deny popups, external redirects and downloads. Do not relax sandbox, context isolation, node integration or permission denial. Keep the dedicated partition. No global certificate exception.

## Activation
Require explicit operator action before loading the host UI. Verify the certificate on every new connection; close existing sockets when changing trust. Electron certificate verification and caching must be tested against a rotated certificate, including OS-trusted but mismatched certificates. Never automatically arm on resume. Local IPC must remain unavailable to remote pages. Do not expose saved passwords to the remote renderer; use the host's existing login and session cookies pending review of credential integration.

## Suspension
Block outgoing control requests synchronously, abort discovery and pending connection attempts, discard the remote document and its queued operations. Verify upstream preview lease cancellation semantics before enabling editing; merely blocking heartbeat is not equivalent to immediate preview cancellation. In-flight commands cannot be recalled. Never stop the independent DMX/MIDI host. Test hide, crash, disconnect and dispose, including WebSocket traffic if present. Keep remote control disabled until these conditions are satisfied.

## Validation
Run node --test test/modules/light/*.test.cjs, then Electron integration on Windows with a mock HTTPS host. Confirm local file loading, sender/frame checks, certificate pinning, partition isolation, navigation and request interception. No live lighting tests without operator approval.

No upstream source is bundled. Confirm licensing before copying upstream code. The current vault supports optional encrypted account storage but is not connected to login. DNS remembered-host discovery is not yet implemented.
