# LifeLIGHT adapter integration contract

## Current implementation
Connection-only fallback, LAN and remembered-host discovery, explicit certificate trust, encrypted identity storage, embedded observation and separately confirmed restricted playback are implemented. Source checks passed at 1c3a352 (CI #143). Production registration remains a lead decision after runtime validation.

## Shared host
The approved synchronous verifiedOrigin() contract permits the exact verified HTTPS origin only while the adapter is active. Keep the dedicated partition, sandbox, context isolation, disabled Node integration and permission denial. No global certificate exception.

## Activation and authentication
Explicit native confirmation is required before remote navigation or playback arming. The host login and session cookies retain upstream authentication and role enforcement. Dedicated browser storage is cleared on first activation and identity changes. No saved passwords are exposed to remote pages. Local IPC is sender/frame/entry scoped.

## Control boundary
Armed requests permit play (takeover false only), hold and master (0..1), with strict operation-specific fields. Other commands including preview, blackout, hardware takeover and release remain blocked. The upstream UI may still display unsupported controls. Suspend synchronously revokes permission, aborts discovery and connection, discards the remote document and closes connections. Resume never arms. Already accepted server commands cannot be recalled. Never stop the independent lighting host.

## Required runtime validation
Use a mock HTTPS host on Windows Electron before production registration. Confirm local assets, IPC isolation, certificate rotation/cache invalidation, OS-trusted mismatched certificates, storage isolation, exact navigation, request uploadData interception, actual upstream payloads, suspend/crash/dispose and queued commands. Preview editing must remain disabled until authenticated lease cancellation and ordering are verified. No physical lighting tests without operator approval.

No upstream source is bundled. Confirm licensing before copying upstream code. The optional encrypted account vault is not wired to login.
